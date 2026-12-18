<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use App\Plugin\Data\PluginDataTableInterface;
use App\Plugin\Data\PluginRecordFilesInterface;
use App\Plugin\Users\PluginRecordWriterInterface;
use App\Service\CMS\DataQuery\DataFilter;
use App\Service\CMS\DataQuery\DataFilterGroup;
use App\Service\CMS\DataQuery\DataQuery;
use App\Service\CMS\DataQuery\DataQueryEngine;
use App\Service\CMS\DataQuery\DataSort;
use App\Exception\ServiceException;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Humdek\SurveyJsBundle\Entity\Survey;
use App\Service\CMS\Effective\PublicSectionScope;

/**
 * The one home of survey responses: one row per response in the core data
 * store, table `tpfwb_surveyjs_<survey id>` (concept section 4).
 *
 * A response is written through the host's record writer (rule 7.16, C20), so
 * actions, audit, cache, history ("via plugin") and user cleanup work with no
 * plugin code; every write names the survey version it was answered on (C19).
 * It is read through {@see DataQueryEngine} (rule 2.7). The row's trigger says
 * where it stands: `started` (first progress save), `updated` (later saves),
 * `finished` (submitted). Besides the answers (keyed by the immutable question
 * name) each row carries the reserved columns {@see self::RESERVED_COLUMNS}.
 * A guest's row has no owner; it is found again by the hash of its guest key,
 * or by its link code and claim token ({@see SurveyClaim}).
 */
class SurveyResponseStore
{
    public const COL_RESPONSE_ID = 'response_id';
    public const COL_REVISION = 'survey_revision';
    public const COL_GUEST_KEY = 'guest_key';
    /** Hash of a guest's claim token, on rows opened by a link code ({@see SurveyClaim}). */
    public const COL_CLAIM = 'claim_token';
    public const COL_LANGUAGE = 'language';
    public const COL_PAGE = 'page_no';
    /** Every file uploaded to the response (core form file keys), written on upload so no file is left unnamed. */
    public const COL_UPLOADS = 'uploaded_files';
    /** Uploads one response may hold, so nobody can fill the disk through one survey. */
    public const MAX_UPLOADS = 50;

    /** Columns the plugin writes on every response; a question may not use these names. */
    public const RESERVED_COLUMNS = [
        self::COL_RESPONSE_ID,
        self::COL_REVISION,
        self::COL_GUEST_KEY,
        self::COL_CLAIM,
        self::COL_LANGUAGE,
        self::COL_PAGE,
        self::COL_UPLOADS,
    ];

    /** Keys the core data store reads as row values, not cells. */
    public const SYSTEM_COLUMNS = ['record_id', 'id_users', 'trigger_type', 'entry_date', 'user_name', 'user_code', 'triggerType', 'id_action_trigger_types'];

    /** Trigger types of a row (the core's `actionTriggerTypes` lookup codes). */
    public const TRIGGER_STARTED = 'started';
    public const TRIGGER_UPDATED = 'updated';
    public const TRIGGER_FINISHED = 'finished';

    private const PLUGIN_ID = SurveyAccessService::PLUGIN_ID;
    private const DATA_TABLE_PREFIX = 'tpfwb_surveyjs_';
    private const UNFINISHED_TRIGGERS = [self::TRIGGER_STARTED, self::TRIGGER_UPDATED];

    public function __construct(
        private readonly DataQueryEngine $queries,
        private readonly PluginRecordWriterInterface $writer,
        private readonly PluginDataTableInterface $tables,
        private readonly PluginRecordFilesInterface $files,
        private readonly SurveyFileAnswers $fileAnswers,
        private readonly SurveyAccessService $access,
    ) {
    }

    /** The survey version an answer is written for (C19), so a participant who started keeps it. */
    public static function contentRef(Survey $survey, int $revision): string
    {
        return sprintf('res:%s:%d@v%d', SurveyAccessService::RESOURCE_TYPE, (int) $survey->getId(), $revision);
    }

    /**
     * A row keeps the guest key only while a guest writes it: a signed-in
     * participant is found by user, and a key left on their row would let the
     * next person on the same browser match it. A guest who signs in takes the
     * response over and the key is cleared.
     */
    public static function guestKeyToStore(?int $userId, ?string $guestKey): ?string
    {
        return $userId === null ? $guestKey : null;
    }

    /** The core's key rule for a data column: a question name must pass it. */
    public static function isStorableKey(string $key): bool
    {
        return preg_match('/^[A-Za-z][A-Za-z0-9_.]{0,254}$/', $key) === 1;
    }

    /**
     * The column an answer key is stored under. SurveyJS keeps the comment of
     * an "Other" choice as `<question>-Comment`; the runtime sets the suffix
     * to `_Comment`, and a client still sending the old one is mapped to it.
     * Null for a key the core cannot store (a definition published before the
     * name guard): it is skipped rather than failing the whole save.
     */
    public static function storedKey(string $key): ?string
    {
        if (str_ends_with($key, '-Comment')) {
            $key = substr($key, 0, -strlen('-Comment')) . '_Comment';
        }

        return self::isStorableKey($key) ? $key : null;
    }

    public static function tableNameFor(Survey $survey): string
    {
        return self::DATA_TABLE_PREFIX . strtolower($survey->getSurveyId());
    }

    /**
     * Saves progress (`$finished` false) or the submitted response (true).
     * A new response gets trigger `started`, a known one `updated`; a submit
     * always ends as `finished`. Updating names the row by its record id.
     *
     * @param list<array{name: string, type: string, value: mixed, title?: string|null}> $cells normalized answers
     * @param array{0: string, 1: string}|null $rowKey column and value that name the row (stored as a cell)
     * @param SurveyClaim|null $claim the caller's claim token, needed with a row key
     * @param PublicSectionScope|null $section the checked page and section; the host stores the page version served (C15)
     */
    public function save(
        Survey $survey,
        SurveyVersion $version,
        array $cells,
        string $responseId,
        ?string $guestKey,
        ?string $language,
        int $pageNo,
        bool $finished,
        ?SurveyResponseRecord $existing = null,
        ?int $userId = null,
        ?array $rowKey = null,
        ?PublicSectionScope $section = null,
        ?SurveyClaim $claim = null,
        ?string $prompt = null,
    ): SurveyResponseRecord {
        $tableName = self::tableNameFor($survey);
        // The roles that may edit the survey get its new answers table (F15).
        $this->tables->ensure(self::PLUGIN_ID, $tableName, $survey->getName(), SurveyAccessService::RESOURCE_TYPE, (int) $survey->getId());
        // A file answer may only name files uploaded to this response.
        $owns = fn (string $key): bool => $existing !== null
            && $this->files->belongsToRecord(self::PLUGIN_ID, $tableName, $existing->recordId, $key);
        $fileColumns = [];

        // The storage key is the immutable question name; the title travels as
        // the column's display label (core keeps an admin-curated label). A
        // question may not take a reserved or system column (publish refuses
        // such names; this guards older definitions).
        $data = [];
        $labels = [];
        foreach ($cells as $cell) {
            $key = self::storedKey($cell['name']);
            if (
                $key === null
                || in_array($key, self::RESERVED_COLUMNS, true)
                || in_array($key, self::SYSTEM_COLUMNS, true)
                || $this->tables->isReservedColumnKey($key)
            ) {
                continue;
            }
            $data[$key] = self::stringify($this->fileAnswers->toStored($cell['value'], $owns));
            if ($this->files->keysIn($data[$key]) !== []) {
                $fileColumns[] = $key;
            }
            $title = $cell['title'] ?? null;
            if (is_string($title) && $title !== '') {
                $labels[$key] = $title;
            }
        }
        // The row key (`update_based_on`, `auto_session_key`) is a cell of the
        // row, so the next visit with the same link finds it.
        if ($rowKey !== null && !in_array($rowKey[0], [...self::RESERVED_COLUMNS, ...self::SYSTEM_COLUMNS], true)) {
            $data[$rowKey[0]] = $rowKey[1];
        }
        // A signed-in participant owns the row by account: a claim made as a guest ends.
        if ($userId !== null) {
            $data[self::COL_CLAIM] = '';
        } elseif ($rowKey !== null) {
            $data[self::COL_CLAIM] = ($claim ?? new SurveyClaim())->cellFor($existing?->claim);
        }
        $data += [
            self::COL_RESPONSE_ID => $responseId,
            self::COL_REVISION => (string) $version->getRevision(),
            self::COL_GUEST_KEY => $guestKey ?? '',
            self::COL_LANGUAGE => $language ?? '',
            self::COL_PAGE => (string) max(0, $pageNo),
            'trigger_type' => $finished
                ? self::TRIGGER_FINISHED
                : ($existing === null ? self::TRIGGER_STARTED : self::TRIGGER_UPDATED),
        ];
        // A signed-in participant's row is theirs; a response they started as a guest becomes theirs. A guest's row has no
        // owner. The record writer refuses anything else; the page and section were checked before (rule 7.7).
        $contentRef = self::contentRef($survey, $version->getRevision());
        $recordId = $userId !== null
            ? $this->writer->saveFor(self::PLUGIN_ID, $existing->userId ?? $userId, $userId, $tableName, $data, $contentRef, $existing?->recordId, section: $section, columnLabels: $labels, prompt: $prompt)
            : $this->writer->saveWithoutOwner(self::PLUGIN_ID, $tableName, $data, $contentRef, $existing?->recordId, section: $section, columnLabels: $labels);
        if ($fileColumns !== []) {
            $this->tables->markFileColumns(self::PLUGIN_ID, $tableName, $fileColumns);
        }

        return $this->findByRecordId($survey, $recordId)
            ?? throw new \RuntimeException('The saved response could not be read back.');
    }

    /**
     * Stores an upload as a core form file of the response's row and names it
     * in the row right away ({@see self::COL_UPLOADS}), so even a file the
     * participant never saves in an answer is erased with the response's data.
     * A submitted response is not touched: saving would make it unfinished;
     * its edit names the file when it is submitted again.
     *
     * @return string the file's key
     */
    public function storeUpload(Survey $survey, SurveyResponseRecord $record, UploadedFile $file, string $questionName, ?int $userId): string
    {
        $tableName = self::tableNameFor($survey);
        if ($this->tables->findId(self::PLUGIN_ID, $tableName) === null) {
            throw new \RuntimeException('The survey has no data table yet.');
        }
        if (count($record->uploadedFiles) >= self::MAX_UPLOADS) {
            throw ServiceException::withText('too_many_uploads', sprintf('A response may hold at most %d uploaded files.', self::MAX_UPLOADS), 400);
        }
        $key = $this->files->store(self::PLUGIN_ID, $tableName, $record->recordId, $questionName, $file);
        $this->tables->markFileColumns(self::PLUGIN_ID, $tableName, [self::COL_UPLOADS]);
        if ($record->isFinished()) {
            return $key;
        }

        $uploads = [self::COL_UPLOADS => json_encode([...$record->uploadedFiles, $key], JSON_UNESCAPED_SLASHES) ?: '[]'];
        $userId !== null
            ? $this->writer->saveFor(self::PLUGIN_ID, $record->userId ?? $userId, $userId, $tableName, $uploads, recordId: $record->recordId)
            : $this->writer->saveWithoutOwner(self::PLUGIN_ID, $tableName, $uploads, recordId: $record->recordId);

        return $key;
    }

    public function findByResponseId(Survey $survey, string $responseId): ?SurveyResponseRecord
    {
        return $this->first($survey, [new DataFilter(self::COL_RESPONSE_ID, DataFilter::OP_EQ, $responseId)]);
    }

    public function findByRecordId(Survey $survey, int $recordId): ?SurveyResponseRecord
    {
        return $this->first($survey, [new DataFilter('record_id', DataFilter::OP_EQ, $recordId)]);
    }

    /**
     * RFC 4122 UUID v4, the host's public record id (D313). Kept here so the
     * plugin does not import `App\Service\Core\PublicId` (not PluginApi).
     */
    public static function isPublicId(string $value): bool
    {
        return preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/', $value) === 1;
    }

    /** The host record with this public id, or null. */
    public function findByPublicRecordId(Survey $survey, string $publicId): ?SurveyResponseRecord
    {
        $tableId = $this->tableId($survey);
        if ($tableId === null) {
            return null;
        }
        $row = $this->queries->first(DataQuery::forPublicRecord($tableId, $publicId));

        return $row === null ? null : SurveyResponseRecord::fromRow($row);
    }

    /**
     * The participant's latest unfinished response: by user when signed in,
     * else by guest key.
     */
    public function findUnfinished(Survey $survey, ?int $userId, ?string $guestKey): ?SurveyResponseRecord
    {
        $owner = $this->ownerFilter($userId, $guestKey);
        if ($owner === null) {
            return null;
        }

        return self::unlessUserOwned($userId, $this->first($survey, [
            $owner,
            new DataFilter('triggerType', DataFilter::OP_IN, self::UNFINISHED_TRIGGERS),
        ]));
    }

    /** A guest lookup never returns a row a user owns (rows saved before the key was cleared on takeover). */
    private static function unlessUserOwned(?int $userId, ?SurveyResponseRecord $record): ?SurveyResponseRecord
    {
        return $userId === null && $record?->userId !== null ? null : $record;
    }

    /**
     * The unfinished response whose cell `$column` holds `$value` (the row key
     * of `update_based_on` / `auto_session_key`), whoever owns it: knowing the
     * key is what makes the participant its owner. A finished row is never
     * returned, so a completed response is never reopened.
     */
    public function findUnfinishedByCell(Survey $survey, string $column, string $value): ?SurveyResponseRecord
    {
        return $this->first(
            $survey,
            [
                new DataFilter($column, DataFilter::OP_EQ, $value),
                new DataFilter('triggerType', DataFilter::OP_IN, self::UNFINISHED_TRIGGERS),
            ],
            [$column => 'text'],
        );
    }

    /**
     * The participant's latest finished response, optionally only one last
     * changed inside [$from, $to] (UTC).
     */
    public function findLatestFinished(
        Survey $survey,
        ?int $userId,
        ?string $guestKey,
        ?\DateTimeImmutable $from = null,
        ?\DateTimeImmutable $to = null,
    ): ?SurveyResponseRecord {
        $owner = $this->ownerFilter($userId, $guestKey);
        if ($owner === null) {
            return null;
        }
        $filters = [$owner, new DataFilter('triggerType', DataFilter::OP_EQ, self::TRIGGER_FINISHED)];
        if ($from !== null) {
            $filters[] = new DataFilter('entry_date', DataFilter::OP_GTE, $from->format('Y-m-d H:i:s'));
        }
        if ($to !== null) {
            $filters[] = new DataFilter('entry_date', DataFilter::OP_LTE, $to->format('Y-m-d H:i:s'));
        }

        return self::unlessUserOwned($userId, $this->first($survey, $filters));
    }

    /**
     * Responses newest first.
     *
     * @return array{records: list<SurveyResponseRecord>, total: int}
     */
    public function list(Survey $survey, int $offset, int $limit, bool $finishedOnly = false): array
    {
        $tableId = $this->tableId($survey);
        if ($tableId === null) {
            return ['records' => [], 'total' => 0];
        }
        $filters = $finishedOnly
            ? [new DataFilter('triggerType', DataFilter::OP_EQ, self::TRIGGER_FINISHED)]
            : [];
        $result = $this->queries->run(new DataQuery(
            tableId: $tableId,
            filter: new DataFilterGroup(DataFilterGroup::MODE_AND, $filters),
            sorts: [new DataSort('record_id', DataSort::DESC)],
            limit: max(1, min($limit, 100)),
            offset: max(0, $offset),
            withTotal: true,
            optionalColumns: $this->optionalColumns(),
        ));

        return [
            'records' => array_map(fn (array $row): SurveyResponseRecord => SurveyResponseRecord::fromRow($row), $result->rows),
            'total' => $result->total ?? count($result->rows),
        ];
    }

    /**
     * Every finished response, in batches (dashboard and export).
     *
     * @return \Generator<int, SurveyResponseRecord>
     */
    public function eachFinished(Survey $survey): \Generator
    {
        $offset = 0;
        do {
            $page = $this->list($survey, $offset, 100, true);
            foreach ($page['records'] as $record) {
                yield $record;
            }
            $offset += 100;
        } while (count($page['records']) === 100);
    }

    /** Soft-deletes a response (core keeps it and its history; trigger `deleted`). */
    public function delete(Survey $survey, SurveyResponseRecord $record): void
    {
        if ($this->tableId($survey) === null) {
            return;
        }
        $this->writer->deleteRecord(self::PLUGIN_ID, $this->access->userId() ?? PluginRecordWriterInterface::SYSTEM_ACTOR, self::tableNameFor($survey), $record->recordId);
    }

    /**
     * @param list<DataFilter> $filters
     */
    /**
     * @param array<string, string> $extraColumns columns that may not exist yet, read as empty
     */
    private function first(Survey $survey, array $filters, array $extraColumns = []): ?SurveyResponseRecord
    {
        $tableId = $this->tableId($survey);
        if ($tableId === null) {
            return null;
        }
        $result = $this->queries->run(new DataQuery(
            tableId: $tableId,
            filter: new DataFilterGroup(DataFilterGroup::MODE_AND, $filters),
            sorts: [new DataSort('record_id', DataSort::DESC)],
            limit: 1,
            optionalColumns: [...$this->optionalColumns(), ...$extraColumns],
        ));
        $row = $result->rows[0] ?? null;

        return $row === null ? null : SurveyResponseRecord::fromRow($row);
    }

    private function ownerFilter(?int $userId, ?string $guestKey): ?DataFilter
    {
        if ($userId !== null) {
            return new DataFilter('id_users', DataFilter::OP_EQ, $userId);
        }
        if ($guestKey !== null && $guestKey !== '') {
            return new DataFilter(self::COL_GUEST_KEY, DataFilter::OP_EQ, $guestKey);
        }

        return null;
    }

    /**
     * The reserved columns may not exist yet in a table created before them;
     * they read as empty instead of being refused as unknown.
     *
     * @return array<string, string>
     */
    private function optionalColumns(): array
    {
        return array_fill_keys(self::RESERVED_COLUMNS, 'text');
    }

    public function hasDataTable(Survey $survey): bool
    {
        return $this->tableId($survey) !== null;
    }

    /** Id of the survey's data table, null before the first response. */
    public function dataTableId(Survey $survey): ?int
    {
        return $this->tableId($survey);
    }

    private function tableId(Survey $survey): ?int
    {
        return $this->tables->findId(self::PLUGIN_ID, self::tableNameFor($survey));
    }

    private static function stringify(mixed $value): string
    {
        if ($value === null) {
            return '';
        }
        if (is_bool($value)) {
            return $value ? '1' : '0';
        }
        if (is_scalar($value)) {
            return (string) $value;
        }

        return json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '';
    }
}
