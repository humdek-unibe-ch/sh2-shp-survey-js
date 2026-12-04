<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use App\Plugin\Data\PluginDataTableInterface;
use Doctrine\ORM\EntityManagerInterface;
use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Repository\SurveyRepository;
use Humdek\SurveyJsBundle\Service\SurveyAccessService;
use Humdek\SurveyJsBundle\Service\SurveyHistory;
use Humdek\SurveyJsBundle\Service\SurveyJsRealtimePublisher;
use Humdek\SurveyJsBundle\Service\SurveyService;
use Humdek\SurveyJsBundle\Service\SurveyVersion;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;

/**
 * Deleting a survey only marks it and its answer table (rule 5.6c); restoring
 * brings both back, and exactly the table that was deleted with the survey.
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveyServiceDeleteTest extends TestCase
{
    public function testADeletedSurveyIsMarkedAndComesBackWithItsAnswersAndVersions(): void
    {
        $survey = new Survey('qa-delete', 'SV_QA0000000000DEL', []);
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, 12);
        $history = new SurveyHistory(new FakeJournal());
        $survey->setCurrentVersion(new SurveyVersion($survey, $history->record($survey, ['title' => 'a']), ['title' => 'a']));
        $tables = $this->createMock(PluginDataTableInterface::class);
        $tables->method('findId')->willReturn(77);
        $tables->expects(self::once())->method('delete')->with('sh2-shp-survey-js', 'sh2_surveyjs_sv_qa0000000000del');
        $tables->expects(self::once())->method('restore')->with('sh2-shp-survey-js', 77);
        $service = $this->service($tables, $history);

        $service->delete($survey);
        self::assertTrue($survey->isDeleted());

        $service->restore($survey);
        self::assertFalse($survey->isDeleted());
        self::assertSame(1, $survey->getCurrentVersion()?->getRevision(), 'participants get the version they had');
        self::assertSame(['title' => 'a'], $history->find($survey, 1)?->getDefinition());
    }

    public function testASurveyDeletedWithoutAnswersRestoresNoTable(): void
    {
        $survey = new Survey('qa-delete', 'SV_QA0000000000DEL', []);
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, 12);
        $tables = $this->createMock(PluginDataTableInterface::class);
        $tables->method('findId')->willReturn(null);
        $tables->expects(self::never())->method('restore');
        $service = $this->service($tables, new SurveyHistory(new FakeJournal()));

        $service->delete($survey);
        $service->restore($survey);

        self::assertFalse($survey->isDeleted());
    }

    private function service(PluginDataTableInterface $tables, SurveyHistory $history): SurveyService
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('wrapInTransaction')->willReturnCallback(static fn (callable $work): mixed => $work());
        $em->expects(self::never())->method('remove');
        $surveys = (new \ReflectionClass(SurveyRepository::class))->newInstanceWithoutConstructor();

        return new SurveyService($em, $surveys, $history, $this->createMock(SurveyJsRealtimePublisher::class), $tables, $this->createMock(SurveyAccessService::class));
    }
}
