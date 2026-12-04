<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Service\SurveyHistory;
use Humdek\SurveyJsBundle\Service\SurveyVersion;
use PHPUnit\Framework\TestCase;

/**
 * Survey versions live in the core revision journal, so every stored
 * `res:surveyjs_survey:<id>@v<n>` names the questions that were asked.
 */
final class SurveyHistoryTest extends TestCase
{
    public function testEachPublishedDefinitionIsAVersionAndAnUnchangedOneKeepsItsNumber(): void
    {
        $history = new SurveyHistory(new FakeJournal());
        $survey = $this->survey();

        self::assertSame(1, $history->record($survey, ['title' => 'a']));
        self::assertSame(2, $history->record($survey, ['title' => 'b']));
        self::assertSame(2, $history->record($survey, ['title' => 'b']));
        self::assertSame(['title' => 'a'], $history->find($survey, 1)?->getDefinition());
        self::assertSame(5, $history->find($survey, 1)->getCreatedByUserId());
        self::assertNull($history->find($survey, 3));
    }

    public function testADeletedAndRestoredSurveyKeepsItsVersions(): void
    {
        $history = new SurveyHistory(new FakeJournal());
        $survey = $this->survey();
        $history->record($survey, ['title' => 'a']);
        $history->record($survey, ['title' => 'b']);

        $history->markDeleted($survey);
        $history->restore($survey);

        self::assertSame([4, 2, 1], array_map(static fn (SurveyVersion $version): int => $version->getRevision(), $history->list($survey)), 'the delete mark is not a version to restore');
        self::assertSame(5, $history->record($survey, ['title' => 'c']));
        self::assertSame(['title' => 'b'], $history->find($survey, 2)?->getDefinition());
    }

    public function testASurveyThatWasNeverPublishedCanBeDeletedAndRestored(): void
    {
        $journal = new FakeJournal();
        $history = new SurveyHistory($journal);

        $history->markDeleted($this->survey());
        $history->restore($this->survey());

        self::assertSame([], $journal->entries);
    }

    /**
     * @param list<SurveyVersion> $versions
     * @return list<array{int, int|null, string}>
     */
    private function headers(array $versions): array
    {
        return array_map(static fn (SurveyVersion $version): array => [$version->getRevision(), $version->getCreatedByUserId(), $version->getCreatedAt()->format('Y-m-d')], $versions);
    }

    private function survey(): Survey
    {
        $survey = new Survey('Mood', 'SV_12');
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, 12);

        return $survey;
    }
}
