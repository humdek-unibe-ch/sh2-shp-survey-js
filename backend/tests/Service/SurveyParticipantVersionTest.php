<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use App\Plugin\Data\PluginDataTableInterface;
use App\Plugin\Resource\PluginResourceServiceInterface;
use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Service\SurveyHistory;
use Humdek\SurveyJsBundle\Service\SurveyParticipantVersion;
use Humdek\SurveyJsBundle\Service\SurveyResponseRecord;
use Humdek\SurveyJsBundle\Service\SurveyVersion;
use PHPUnit\Framework\TestCase;

/**
 * A participant keeps the version they started on. The host knows one version
 * per participant (their newest unfinished response); a link code can name
 * another response, which must keep its own.
 */
final class SurveyParticipantVersionTest extends TestCase
{
    public function testAResponseOpenedByItsLinkKeepsItsOwnVersionNotTheOneOfAnotherUnfinishedResponse(): void
    {
        [$versions, $survey] = $this->surveyWithThreeVersionsAndAPinOn(1);

        self::assertSame(1, $versions->for($survey, 7)?->getRevision(), 'without a link code the host pin counts');
        self::assertSame(2, $versions->forLinkCode($survey, 7, $this->row(2))?->getRevision());
        self::assertSame(['title' => 'v2'], $versions->forLinkCode($survey, 7, $this->row(2))?->getDefinition());
    }

    public function testANewResponseOpenedByALinkStartsOnTheCurrentVersion(): void
    {
        [$versions, $survey] = $this->surveyWithThreeVersionsAndAPinOn(1);

        self::assertSame(3, $versions->forLinkCode($survey, 7, null)?->getRevision());
        self::assertSame(3, $versions->forLinkCode($survey, 7, $this->row(99))?->getRevision(), 'a version that is gone falls back to the current one');
    }

    public function testAGuestAlwaysGetsTheCurrentVersion(): void
    {
        [$versions, $survey] = $this->surveyWithThreeVersionsAndAPinOn(1);

        self::assertSame(3, $versions->forLinkCode($survey, null, $this->row(2))?->getRevision());
    }

    /** @return array{SurveyParticipantVersion, Survey} */
    private function surveyWithThreeVersionsAndAPinOn(int $pinned): array
    {
        $survey = new Survey('Mood', 'SV_12');
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, 12);
        $history = new SurveyHistory(new FakeJournal());
        foreach (['v1', 'v2', 'v3'] as $title) {
            $survey->setCurrentVersion(new SurveyVersion($survey, $history->record($survey, ['title' => $title]), ['title' => $title]));
        }
        $resources = $this->createStub(PluginResourceServiceInterface::class);
        $resources->method('pinnedVersion')->willReturn($pinned);
        $tables = $this->createStub(PluginDataTableInterface::class);
        $tables->method('findId')->willReturn(5);

        return [new SurveyParticipantVersion($resources, $tables, $history), $survey];
    }

    private function row(int $revision): SurveyResponseRecord
    {
        return new SurveyResponseRecord(1, 7, null, 'updated', null, 'R_1', $revision, null, null, 0, []);
    }
}
