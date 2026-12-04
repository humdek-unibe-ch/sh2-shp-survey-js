<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use App\Plugin\Revision\PluginRevisionJournalInterface;
use Humdek\SurveyJsBundle\Entity\Survey;

/**
 * The versions of a survey in the core revision journal (C8, rule 6b): the
 * plugin keeps no version table. Participants get the live copy on the survey;
 * the journal serves the Versions tab and a participant who started on an
 * older version.
 *
 * The recording methods belong in the transaction of the survey's own change.
 */
class SurveyHistory
{
    private const PAGE_SIZE = 100;
    private const OPERATION_MARK_DELETED = 'mark_deleted';

    public function __construct(private readonly PluginRevisionJournalInterface $journal)
    {
    }

    /**
     * Records a published definition; one equal to the newest keeps its version.
     *
     * @param array<string, mixed> $definition
     * @return int the version
     */
    public function record(Survey $survey, array $definition): int
    {
        return $this->journal->recordVersion(SurveyAccessService::RESOURCE_TYPE, (int) $survey->getId(), ['definition' => $definition]);
    }

    /** One version with its definition, or null when there is none. */
    public function find(Survey $survey, int $revision): ?SurveyVersion
    {
        $definition = $this->definitionAt($survey, $revision);
        if ($definition === null) {
            return null;
        }
        foreach ($this->list($survey) as $version) {
            if ($version->getRevision() === $revision) {
                return new SurveyVersion($survey, $revision, $definition, $version->getCreatedByUserId(), $version->getCreatedAt());
            }
        }

        return null;
    }

    /** @return array<string, mixed>|null */
    public function definitionAt(Survey $survey, int $revision): ?array
    {
        $state = $this->journal->stateAt(SurveyAccessService::RESOURCE_TYPE, (int) $survey->getId(), $revision);
        $definition = $state['definition'] ?? null;

        return is_array($definition) ? $definition : null;
    }

    /**
     * Every version that can be live, newest first, without the definitions.
     *
     * @return list<SurveyVersion>
     */
    public function list(Survey $survey): array
    {
        $versions = [];
        $page = 0;
        do {
            $page++;
            $history = $this->journal->history(SurveyAccessService::RESOURCE_TYPE, (int) $survey->getId(), $page, self::PAGE_SIZE);
            foreach ($history['items'] as $item) {
                $revision = $item['version'] ?? null;
                if (!is_int($revision) || ($item['operation'] ?? null) === self::OPERATION_MARK_DELETED) {
                    continue;
                }
                $actor = $item['actor'] ?? null;
                $versions[$revision] = new SurveyVersion(
                    $survey,
                    $revision,
                    [],
                    is_array($actor) && is_int($actor['id'] ?? null) ? $actor['id'] : null,
                    self::utc($item['created_at'] ?? null),
                );
            }
        } while ($page * self::PAGE_SIZE < $history['total']);
        krsort($versions);

        return array_values($versions);
    }

    /** A survey that was never published has no history to mark. */
    public function markDeleted(Survey $survey): void
    {
        if ($this->hasVersions($survey)) {
            $this->journal->markDeleted(SurveyAccessService::RESOURCE_TYPE, (int) $survey->getId());
        }
    }

    public function restore(Survey $survey): void
    {
        if ($this->hasVersions($survey)) {
            $this->journal->restore(SurveyAccessService::RESOURCE_TYPE, (int) $survey->getId());
        }
    }

    private function hasVersions(Survey $survey): bool
    {
        return $this->journal->currentVersion(SurveyAccessService::RESOURCE_TYPE, (int) $survey->getId()) > 0;
    }

    private static function utc(mixed $value): \DateTimeImmutable
    {
        return new \DateTimeImmutable(is_string($value) && $value !== '' ? $value : '@0', new \DateTimeZone('UTC'));
    }
}
