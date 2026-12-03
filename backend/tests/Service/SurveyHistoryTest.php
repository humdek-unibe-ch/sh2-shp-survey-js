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
 * Survey versions live in the core revision journal. Those published before
 * 0.4.0 keep their numbers when they move there, so every stored
 * `res:surveyjs_survey:<id>@v<n>` still names the questions that were asked.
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

    public function testOldVersionsAreReadableAtOnceAndKeepTheirNumbersDatesAndAuthorsInTheJournal(): void
    {
        $journal = new FakeJournal();
        $history = new SurveyHistory($journal);
        // As the migration leaves them: in no particular order, two of them equal.
        $survey = $this->survey([
            ['revision' => 3, 'definition' => ['title' => 'b'], 'created_at' => '2026-11-03 10:00:00', 'created_by' => 9],
            ['revision' => 1, 'definition' => ['title' => 'a'], 'created_at' => '2026-11-01 10:00:00', 'created_by' => 7],
            ['revision' => 2, 'definition' => ['title' => 'b'], 'created_at' => '2026-11-02 10:00:00', 'created_by' => null],
        ]);
        $expected = [[3, 9, '2026-11-03'], [2, null, '2026-11-02'], [1, 7, '2026-11-01']];

        self::assertSame($expected, $this->headers($history->list($survey)));
        self::assertSame(['title' => 'a'], $history->find($survey, 1)?->getDefinition());
        self::assertSame([], $journal->entries, 'reading writes nothing');

        self::assertSame(4, $history->record($survey, ['title' => 'c']));

        self::assertSame(['title' => 'a'], $history->find($survey, 1)?->getDefinition());
        self::assertSame(['title' => 'b'], $history->find($survey, 2)?->getDefinition());
        self::assertSame(['title' => 'b'], $history->find($survey, 3)?->getDefinition());
        self::assertSame($expected, array_slice($this->headers($history->list($survey)), 1));
        self::assertSame([null, null, null], array_column($survey->getLegacyVersions(), 'definition'), 'the definitions are in the journal only');
        self::assertSame(5, $history->record($survey, ['title' => 'd']), 'they are recorded once');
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

    /** @param list<array<string, mixed>>|null $legacy */
    private function survey(?array $legacy = null): Survey
    {
        $survey = new Survey('Mood', 'SV_12');
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, 12);
        (new \ReflectionProperty(Survey::class, 'legacyVersions'))->setValue($survey, $legacy);

        return $survey;
    }
}
