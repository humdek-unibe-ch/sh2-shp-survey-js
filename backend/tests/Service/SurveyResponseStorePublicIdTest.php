<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use App\Plugin\Data\PluginDataTableInterface;
use App\Plugin\Data\PluginRecordFilesInterface;
use App\Plugin\Users\PluginRecordWriterInterface;
use App\Service\CMS\DataQuery\DataQuery;
use App\Service\CMS\DataQuery\DataQueryEngine;
use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Service\SignedFileUrlService;
use Humdek\SurveyJsBundle\Service\SurveyAccessService;
use Humdek\SurveyJsBundle\Service\SurveyFileAnswers;
use Humdek\SurveyJsBundle\Service\SurveyResponseStore;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;

/**
 * A public edit looks up the host record by its public id through
 * DataQuery::forPublicRecord and DataQueryEngine::first.
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveyResponseStorePublicIdTest extends TestCase
{
    public function testAPublicIdReadsTheHostRecord(): void
    {
        $publicId = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
        $queries = $this->createMock(DataQueryEngine::class);
        $queries->expects(self::once())->method('first')->willReturnCallback(
            function (DataQuery $query) use ($publicId): array {
                self::assertSame(5, $query->tableId);
                self::assertSame($publicId, $query->publicId);

                return [
                    'record_id' => 41,
                    'id_users' => 7,
                    'triggerType' => 'finished',
                    'response_id' => 'R_PUB',
                ];
            },
        );

        $record = $this->store($queries)->findByPublicRecordId($this->survey(), $publicId);

        self::assertNotNull($record);
        self::assertSame('R_PUB', $record->responseId);
        self::assertSame(41, $record->recordId);
    }

    public function testAnIntegerIsNotAPublicId(): void
    {
        self::assertFalse(SurveyResponseStore::isPublicId('12'));
        self::assertTrue(SurveyResponseStore::isPublicId('a1b2c3d4-e5f6-4789-8abc-def012345678'));
    }

    private function store(DataQueryEngine $queries): SurveyResponseStore
    {
        $tables = $this->createMock(PluginDataTableInterface::class);
        $tables->method('findId')->willReturn(5);
        $files = $this->createMock(PluginRecordFilesInterface::class);
        $files->method('keysIn')->willReturn([]);

        return new SurveyResponseStore(
            $queries,
            $this->createMock(PluginRecordWriterInterface::class),
            $tables,
            $files,
            new SurveyFileAnswers(new SignedFileUrlService(FakeSettings::with(['file_url_secret' => 'secret'])), $files),
            $this->createMock(SurveyAccessService::class),
        );
    }

    private function survey(): Survey
    {
        $survey = new Survey('Mood', 'SV_12');
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, 12);

        return $survey;
    }
}
