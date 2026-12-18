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
use App\Service\CMS\DataQuery\DataQueryEngine;
use App\Service\CMS\DataQuery\DataQueryResult;
use App\Service\CMS\Effective\PublicSectionScope;
use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Service\SurveyVersion;
use Humdek\SurveyJsBundle\Service\SignedFileUrlService;
use Humdek\SurveyJsBundle\Service\SurveyAccessService;
use Humdek\SurveyJsBundle\Service\SurveyClaim;
use Humdek\SurveyJsBundle\Service\SurveyFileAnswers;
use Humdek\SurveyJsBundle\Service\SurveyResponseRecord;
use Humdek\SurveyJsBundle\Service\SurveyResponseStore;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;

/**
 * Answers go into the core data store through the host's record writer
 * (C20): a signed-in participant owns their row, a guest's row has no owner, a
 * guest who signs in takes their row over, and every write names the survey
 * version it was answered on (C19). The plugin's table is created through the
 * host's table door, giving the survey's editors its rights (C31, F15).
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveyResponseStoreWriteTest extends TestCase
{
    /** @var list<array<string, mixed>> what the plugin asked the record writer */
    private array $writes = [];
    /** @var list<array<int, mixed>> what the plugin asked the table door to ensure */
    private array $ensured = [];

    public function testASignedInParticipantOwnsTheirRowAndTheWriteNamesTheVersion(): void
    {
        $this->store()->save($this->survey(), $this->version(3), $this->cells(), 'R_1', null, 'de', 0, false, null, 7);

        self::assertSame('saveFor', $this->writes[0]['door']);
        self::assertSame([7, 7], [$this->writes[0]['owner'], $this->writes[0]['actor']], 'owner and actor are the participant');
        self::assertSame('res:surveyjs_survey:12@v3', $this->writes[0]['contentRef']);
        self::assertNull($this->writes[0]['recordId'], 'a new row');
        self::assertSame('started', $this->writes[0]['data']['trigger_type']);
        self::assertSame(['Your mood'], array_values($this->writes[0]['labels']));
        self::assertSame([['tpfwb-pl-survey_js', 'tpfwb_surveyjs_sv_12', 'Mood', 'surveyjs_survey', 12]], $this->ensured, 'the editors of the survey get its table');
    }

    public function testAGuestsRowHasNoOwner(): void
    {
        $this->store()->save($this->survey(), $this->version(3), $this->cells(), 'R_1', 'GUESTKEY', null, 0, true);

        self::assertSame('saveWithoutOwner', $this->writes[0]['door']);
        self::assertSame('GUESTKEY', $this->writes[0]['data']['guest_key']);
        self::assertSame('finished', $this->writes[0]['data']['trigger_type']);
        self::assertSame('res:surveyjs_survey:12@v3', $this->writes[0]['contentRef']);
    }

    public function testAGuestWhoSignsInTakesTheirRowOver(): void
    {
        $guestRow = SurveyResponseRecord::fromRow(['record_id' => 40, 'id_users' => null, 'triggerType' => 'updated', 'response_id' => 'R_1']);

        $this->store()->save($this->survey(), $this->version(3), $this->cells(), 'R_1', null, null, 1, false, $guestRow, 7);

        self::assertSame('saveFor', $this->writes[0]['door']);
        self::assertSame([7, 7, 40], [$this->writes[0]['owner'], $this->writes[0]['actor'], $this->writes[0]['recordId']]);
    }

    public function testSomeoneEditingAnotherParticipantsRowKeepsThatParticipantAsOwner(): void
    {
        $row = SurveyResponseRecord::fromRow(['record_id' => 41, 'id_users' => 9, 'triggerType' => 'finished', 'response_id' => 'R_2']);

        $this->store()->save($this->survey(), $this->version(2), $this->cells(), 'R_2', null, null, 0, true, $row, 7);

        self::assertSame([9, 7], [$this->writes[0]['owner'], $this->writes[0]['actor']], 'the host checks the actor may manage the owner');
        self::assertSame('res:surveyjs_survey:12@v2', $this->writes[0]['contentRef']);
    }

    public function testAPromptIsPassedToSaveFor(): void
    {
        $prompt = '11111111-2222-4333-8444-555555555555';
        $this->store()->save($this->survey(), $this->version(3), $this->cells(), 'R_1', null, 'de', 0, true, null, 7, prompt: $prompt);

        self::assertSame('saveFor', $this->writes[0]['door']);
        self::assertSame($prompt, $this->writes[0]['prompt']);
    }

    public function testEveryAnswerWriteNamesThePageAndSectionItWasGivenOn(): void
    {
        // Only its identity matters here: the store hands it to the host unchanged.
        $scope = (new \ReflectionClass(PublicSectionScope::class))->newInstanceWithoutConstructor();

        $this->store()->save($this->survey(), $this->version(3), $this->cells(), 'R_1', null, null, 0, false, null, 7, section: $scope);
        $this->store()->save($this->survey(), $this->version(3), $this->cells(), 'R_2', 'GUESTKEY', null, 0, true, section: $scope);

        self::assertSame([$scope, $scope], array_column($this->writes, 'section'), 'the host stores the page version served (C15)');
    }

    public function testAGuestsFirstSaveByLinkCodeMakesATokenAndStoresOnlyItsHash(): void
    {
        $key = ['extra_param_sid', 'abc'];
        $first = new SurveyClaim();
        $this->store()->save($this->survey(), $this->version(3), $this->cells(), 'R_1', 'GUESTKEY', null, 0, false, null, null, $key, claim: $first);
        $token = (string) $first->issued();
        $cell = $this->writes[0]['data']['claim_token'];

        self::assertMatchesRegularExpression('/^[a-f0-9]{64}$/', $token);
        self::assertSame('new:' . hash('sha256', $token), $cell);

        $row = SurveyResponseRecord::fromRow(['record_id' => 40, 'id_users' => null, 'triggerType' => 'started', 'response_id' => 'R_1', 'guest_key' => 'GUESTKEY', 'claim_token' => $cell]);
        $second = new SurveyClaim($token);
        $this->store()->save($this->survey(), $this->version(3), $this->cells(), 'R_1', 'GUESTKEY', null, 0, false, $row, null, $key, claim: $second);
        self::assertNull($second->issued(), 'the token in use stays');
        self::assertSame(hash('sha256', $token), $this->writes[1]['data']['claim_token']);

        $this->store()->save($this->survey(), $this->version(3), $this->cells(), 'R_1', null, null, 0, false, $row, 7, $key, claim: $second);
        self::assertSame('', $this->writes[2]['data']['claim_token'], 'the account owns it now');
    }

    private function store(): SurveyResponseStore
    {
        $writer = $this->createMock(PluginRecordWriterInterface::class);
        $writer->method('saveFor')->willReturnCallback(function (string $pluginId, int $owner, int $actor, string $table, array $data, ?string $contentRef = null, ?int $recordId = null, ?int $expectedVersion = null, ?string $randomSeed = null, ?PublicSectionScope $section = null, array $columnLabels = [], ?string $prompt = null): int {
            $this->writes[] = ['door' => 'saveFor', 'owner' => $owner, 'actor' => $actor, 'data' => $data, 'contentRef' => $contentRef, 'recordId' => $recordId, 'labels' => $columnLabels, 'section' => $section, 'prompt' => $prompt];

            return $recordId ?? 99;
        });
        $writer->method('saveWithoutOwner')->willReturnCallback(function (string $pluginId, string $table, array $data, ?string $contentRef = null, ?int $recordId = null, ?int $expectedVersion = null, ?string $randomSeed = null, ?PublicSectionScope $section = null, array $columnLabels = []): int {
            $this->writes[] = ['door' => 'saveWithoutOwner', 'data' => $data, 'contentRef' => $contentRef, 'recordId' => $recordId, 'labels' => $columnLabels, 'section' => $section];

            return $recordId ?? 99;
        });
        $tables = $this->createMock(PluginDataTableInterface::class);
        $tables->method('ensure')->willReturnCallback(function (mixed ...$args): int {
            $this->ensured[] = [$args[0], $args[1], $args[2], $args[3], (int) $args[4]];

            return 5;
        });
        $tables->method('findId')->willReturn(5);
        $files = $this->createMock(PluginRecordFilesInterface::class);
        $files->method('keysIn')->willReturn([]);
        $queries = $this->createMock(DataQueryEngine::class);
        $queries->method('run')->willReturn(new DataQueryResult([['record_id' => 99, 'triggerType' => 'started', 'response_id' => 'R_1']], null));

        return new SurveyResponseStore(
            $queries,
            $writer,
            $tables,
            $files,
            new SurveyFileAnswers(new SignedFileUrlService(FakeSettings::with(['file_url_secret' => 'secret'])), $files),
            $this->createMock(SurveyAccessService::class),
        );
    }

    /** @return list<array{name: string, type: string, value: mixed, title?: string|null}> */
    private function cells(): array
    {
        return [['name' => 'mood', 'type' => 'text', 'value' => 'good', 'title' => 'Your mood']];
    }

    private function survey(): Survey
    {
        $survey = new Survey('Mood', 'SV_12');
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, 12);

        return $survey;
    }

    private function version(int $revision): SurveyVersion
    {
        $version = (new \ReflectionClass(SurveyVersion::class))->newInstanceWithoutConstructor();
        (new \ReflectionProperty(SurveyVersion::class, 'revision'))->setValue($version, $revision);

        return $version;
    }
}
