<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;



/**
 * One survey response as {@see SurveyResponseStore} reads it from the data
 * store: the row's system values, the reserved columns, and the answers keyed
 * by question name (JSON answers decoded).
 */
final class SurveyResponseRecord
{
    /** Row fields of the data query engine that are not answers. */
    private const SYSTEM_KEYS = ['record_id', 'entry_date', 'id_users', 'user_name', 'user_code', 'triggerType', 'id_action_trigger_types', 'record_version', 'deleted', 'public_id', 'owner_public_id'];

    /**
     * @param array<string, mixed> $answers question name => answer
     */
    public function __construct(
        public readonly int $recordId,
        public readonly ?int $userId,
        public readonly ?string $userName,
        public readonly string $trigger,
        public readonly ?\DateTimeImmutable $lastChangedAt,
        public readonly string $responseId,
        public readonly ?int $revision,
        public readonly ?string $guestKey,
        public readonly ?string $language,
        public readonly int $pageNo,
        public readonly array $answers,
        /** @var list<string> files uploaded to the response, see {@see SurveyResponseStore::COL_UPLOADS} */
        public readonly array $uploadedFiles = [],
        /** Hash of the claim token of a guest's row opened by a link code ({@see SurveyClaim}). */
        public readonly ?string $claim = null,
        /** The record's public id from the host row (`public_id`). */
        public readonly string $recordPublicId = '',
    ) {
    }

    /**
     * @param array<string, mixed> $row a row of {@see \App\Service\CMS\DataQuery\DataQueryResult::$rows}
     */
    public static function fromRow(array $row): self
    {
        $answers = [];
        foreach ($row as $key => $value) {
            // A row lists every column of the table; null means this response
            // has no cell there (a question it never saw, an older column).
            if ($value === null || in_array($key, self::SYSTEM_KEYS, true) || in_array($key, SurveyResponseStore::RESERVED_COLUMNS, true)) {
                continue;
            }
            $answers[$key] = self::decode($value);
        }

        $text = static fn (string $key): string => is_scalar($row[$key] ?? null) ? (string) $row[$key] : '';
        $entryDate = $text('entry_date');

        return new self(
            recordId: (int) $text('record_id'),
            userId: is_numeric($row['id_users'] ?? null) ? (int) $row['id_users'] : null,
            userName: $text('user_name') !== '' ? $text('user_name') : null,
            trigger: $text('triggerType'),
            lastChangedAt: $entryDate !== '' ? new \DateTimeImmutable($entryDate, new \DateTimeZone('UTC')) : null,
            responseId: $text(SurveyResponseStore::COL_RESPONSE_ID),
            revision: is_numeric($row[SurveyResponseStore::COL_REVISION] ?? null) ? (int) $row[SurveyResponseStore::COL_REVISION] : null,
            guestKey: $text(SurveyResponseStore::COL_GUEST_KEY) !== '' ? $text(SurveyResponseStore::COL_GUEST_KEY) : null,
            language: $text(SurveyResponseStore::COL_LANGUAGE) !== '' ? $text(SurveyResponseStore::COL_LANGUAGE) : null,
            pageNo: (int) $text(SurveyResponseStore::COL_PAGE),
            answers: $answers,
            uploadedFiles: self::uploads($row[SurveyResponseStore::COL_UPLOADS] ?? null),
            claim: $text(SurveyResponseStore::COL_CLAIM) !== '' ? $text(SurveyResponseStore::COL_CLAIM) : null,
            recordPublicId: $text('public_id'),
        );
    }

    public function isFinished(): bool
    {
        return $this->trigger === SurveyResponseStore::TRIGGER_FINISHED;
    }

    /**
     * The file keys of the uploads column: the plugin writes it as a JSON list.
     *
     * @return list<string>
     */
    private static function uploads(mixed $value): array
    {
        $keys = is_string($value) && $value !== '' ? json_decode($value, true) : null;

        return is_array($keys) ? array_values(array_filter($keys, 'is_string')) : [];
    }

    /**
     * The meta columns the dashboard table and the exports show before the
     * answers, in that order.
     *
     * @return array<string, scalar|null>
     */
    public function metaColumns(): array
    {
        return [
            'record_id' => $this->recordId,
            'response_id' => $this->responseId,
            'date' => $this->lastChangedAt?->format('Y-m-d H:i:s'),
            'id_users' => $this->userId,
            'user_name' => $this->userName,
            'guest_key' => $this->guestKey,
            'language' => $this->language,
            'page_no' => $this->pageNo,
            'trigger_type' => $this->trigger,
            'revision' => $this->revision,
        ];
    }

    /**
     * Whether the participant owns this response: the signed-in user, or the
     * guest by guest key; a row with a claim token needs that token
     * ({@see SurveyClaim}).
     */
    public function belongsTo(?int $userId, ?string $guestKey, ?SurveyClaim $claim = null): bool
    {
        if ($userId !== null && $this->userId === $userId) {
            return true;
        }

        // A guest key never opens a row a user owns: the next person on the
        // same browser sends the same key.
        if ($this->userId !== null) {
            return false;
        }
        $sameGuest = $guestKey !== null && $guestKey !== '' && $this->guestKey === $guestKey;
        if ($this->claim === null) {
            return $sameGuest;
        }

        return $claim?->matches($this->claim) === true || ($sameGuest && SurveyClaim::isUnused($this->claim));
    }

    private static function decode(mixed $value): mixed
    {
        if (!is_string($value) || $value === '' || !in_array($value[0], ['[', '{'], true)) {
            return $value;
        }
        try {
            return json_decode($value, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return $value;
        }
    }
}
