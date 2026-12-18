<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Controller;

use App\Entity\Page;
use App\Plugin\Data\PluginDataTableInterface;
use App\Plugin\Data\PluginRecordFilesInterface;
use App\Plugin\Resource\PluginResourceServiceInterface;
use App\Service\CMS\Effective\PublicSectionScope;
use App\Service\Core\ApiResponseFormatter;
use Doctrine\ORM\EntityManagerInterface;
use Humdek\SurveyJsBundle\Controller\Api\V1\SurveysPublicController;
use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Http\SurveyJsReplies;
use Humdek\SurveyJsBundle\Http\SurveyJsRequestContext;
use Humdek\SurveyJsBundle\Repository\SurveyRepository;
use Humdek\SurveyJsBundle\Service\SignedFileUrlService;
use Humdek\SurveyJsBundle\Service\SurveyAccessService;
use Humdek\SurveyJsBundle\Service\SurveyAnswerNormalizer;
use Humdek\SurveyJsBundle\Service\SurveyFileAnswers;
use Humdek\SurveyJsBundle\Service\SurveyHistory;
use Humdek\SurveyJsBundle\Service\SurveyJsApi;
use Humdek\SurveyJsBundle\Service\SurveyJsHtmlSanitizer;
use Humdek\SurveyJsBundle\Service\SurveyJsLicense;
use Humdek\SurveyJsBundle\Service\SurveyParticipantVersion;
use Humdek\SurveyJsBundle\Service\SurveyResponseDraftService;
use Humdek\SurveyJsBundle\Service\SurveyResponseRecord;
use Humdek\SurveyJsBundle\Service\SurveyResponseService;
use Humdek\SurveyJsBundle\Service\SurveyResponseStore;
use Humdek\SurveyJsBundle\Service\SurveySectionResolver;
use Humdek\SurveyJsBundle\Service\SurveySectionSettings;
use Humdek\SurveyJsBundle\Service\SurveyService;
use Humdek\SurveyJsBundle\Service\VisitorIdResolver;
use Humdek\SurveyJsBundle\Tests\Service\FakeJournal;
use Humdek\SurveyJsBundle\Tests\Service\FakeSettings;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;

/**
 * Public edit by record public id, and submit that forwards `prompt`.
 * The plugin suite stubs the host: the store is mocked, and `prompt_ref`
 * is the host writer's decision (F421).
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveysPublicControllerTest extends TestCase
{
    private const PUBLIC_ID = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
    private const JOB_ID = '11111111-2222-4333-8444-555555555555';

    private RequestStack $stack;

    /** @var list<?string> */
    private array $submittedPrompts = [];

    protected function setUp(): void
    {
        $this->stack = new RequestStack();
        $this->submittedPrompts = [];
    }

    public function testRecordByPublicId(): void
    {
        $record = $this->finishedRecord();
        $store = $this->createMock(SurveyResponseStore::class);
        $store->expects(self::once())->method('findByPublicRecordId')->with(self::isInstanceOf(Survey::class), self::PUBLIC_ID)->willReturn($record);
        $store->expects(self::never())->method('findByResponseId');

        $reply = $this->controller($store)->editResponse('12', $this->get(['record_id' => self::PUBLIC_ID]));

        self::assertSame(200, $reply->getStatusCode());
        $data = json_decode((string) $reply->getContent(), true)['data'];
        self::assertSame('R_DONE', $data['responseId']);
        self::assertSame(['q1' => 'yes'], $data['answers']);
    }

    public function testAnIntegerRecordIdIsRefused(): void
    {
        $store = $this->createMock(SurveyResponseStore::class);
        $store->expects(self::never())->method('findByPublicRecordId');
        $store->expects(self::never())->method('findByResponseId');

        $reply = $this->controller($store)->editResponse('12', $this->get(['record_id' => '12']));

        self::assertSame(404, $reply->getStatusCode());
    }

    public function testSubmitWithPrompt(): void
    {
        $store = $this->createMock(SurveyResponseStore::class);
        $store->method('findByResponseId')->willReturn(null);
        $store->method('findLatestFinished')->willReturn(null);
        $store->method('save')->willReturnCallback(
            function (...$args): SurveyResponseRecord {
                $this->submittedPrompts[] = $args[13] ?? null;

                return $this->finishedRecord();
            },
        );
        $access = $this->createMock(SurveyAccessService::class);
        $access->method('userId')->willReturn(7);
        $access->expects(self::once())->method('changed')->with(self::isInstanceOf(Survey::class), true);

        $reply = $this->controller($store, $access)->submit('12', $this->post([
            'answers' => ['q1' => 'yes'],
            'prompt' => self::JOB_ID,
        ]));

        self::assertSame(201, $reply->getStatusCode());
        self::assertSame([self::JOB_ID], $this->submittedPrompts);
    }

    public function testSubmitAnswersThePublicId(): void
    {
        $publicId = '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b00';
        $store = $this->createMock(SurveyResponseStore::class);
        $store->method('findByResponseId')->willReturn(null);
        $store->method('findLatestFinished')->willReturn(null);
        $store->method('save')->willReturn($this->finishedRecord($publicId));
        $access = $this->createMock(SurveyAccessService::class);
        $access->method('userId')->willReturn(7);
        $access->method('changed');

        $reply = $this->controller($store, $access)->submit('12', $this->post([
            'answers' => ['q1' => 'yes'],
        ]));

        self::assertSame(201, $reply->getStatusCode());
        $data = json_decode((string) $reply->getContent(), true)['data'];
        self::assertSame($publicId, $data['recordId']);
        self::assertMatchesRegularExpression(
            '/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/',
            (string) $data['recordId'],
        );
    }

    public function testASubmitWithABadPromptIsABodyError(): void
    {
        $store = $this->createMock(SurveyResponseStore::class);
        $store->expects(self::never())->method('save');

        $reply = $this->controller($store)->submit('12', $this->post([
            'answers' => ['q1' => 'yes'],
            'prompt' => '12',
        ]));

        self::assertSame(400, $reply->getStatusCode());
        self::assertSame([], $this->submittedPrompts);
    }

    private function controller(SurveyResponseStore $store, ?SurveyAccessService $access = null): SurveysPublicController
    {
        $survey = $this->survey();
        $repository = $this->createMock(SurveyRepository::class);
        $repository->method('findLive')->with(12)->willReturn($survey);

        $surveys = new SurveyService(
            $this->createMock(EntityManagerInterface::class),
            $repository,
            new SurveyHistory(new FakeJournal()),
            $this->createMock(PluginDataTableInterface::class),
            $this->createMock(SurveyAccessService::class),
        );

        $sections = $this->createMock(SurveySectionResolver::class);
        $sections->method('resolve')->willReturn($this->settings());

        if ($access === null) {
            $access = $this->createMock(SurveyAccessService::class);
            $access->method('userId')->willReturn(7);
        }

        $tables = $this->createMock(PluginDataTableInterface::class);
        $tables->method('findId')->willReturn(null);

        $responses = new SurveyResponseService(
            new SurveyAnswerNormalizer(new SurveyJsHtmlSanitizer()),
            $access,
            $store,
            new SurveyParticipantVersion(
                $this->createMock(PluginResourceServiceInterface::class),
                $tables,
                new SurveyHistory(new FakeJournal()),
            ),
        );

        $formatter = $this->createMock(ApiResponseFormatter::class);
        $formatter->method('formatSuccess')->willReturnCallback(
            static fn (mixed $data = null, ?string $schema = null, int $status = 200): JsonResponse => new JsonResponse(['data' => $data], $status),
        );
        $formatter->method('formatError')->willReturnCallback(
            static fn (string $error, int $status = 400): JsonResponse => new JsonResponse(['error' => $error], $status),
        );

        $settings = FakeSettings::with(['license_key' => null, 'visitor_secret' => 'visitor', 'file_url_secret' => 'files']);
        $files = $this->createMock(PluginRecordFilesInterface::class);
        $files->method('isFileKey')->willReturn(false);
        $links = new SignedFileUrlService($settings);

        return new SurveysPublicController(
            new SurveyJsLicense($settings),
            $surveys,
            new SurveyJsReplies($formatter),
            new SurveyJsApi(),
            new SurveyJsRequestContext($this->stack),
            $responses,
            (new \ReflectionClass(SurveyResponseDraftService::class))->newInstanceWithoutConstructor(),
            $links,
            new SurveyFileAnswers($links, $files),
            $files,
            new SurveyParticipantVersion(
                $this->createMock(PluginResourceServiceInterface::class),
                $tables,
                new SurveyHistory(new FakeJournal()),
            ),
            $sections,
            $access,
            new VisitorIdResolver($settings),
            $store,
        );
    }

    /** @param array<string, string> $query */
    private function get(array $query): Request
    {
        $request = Request::create('/edit', 'GET', ['page_id' => '1', 'section_id' => '2', ...$query]);
        $this->stack->push($request);

        return $request;
    }

    /** @param array<string, mixed> $body */
    private function post(array $body): Request
    {
        $request = Request::create(
            '/submit',
            'POST',
            ['page_id' => '1', 'section_id' => '2'],
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            (string) json_encode($body),
        );
        $this->stack->push($request);

        return $request;
    }

    private function settings(): SurveySectionSettings
    {
        return new SurveySectionSettings(
            new PublicSectionScope(new Page(), new \stdClass(), 2, []),
            1,
            [],
            new \DateTimeZone('UTC'),
            false,
            false,
            null,
            null,
            0,
            true,
            true,
            0,
            false,
            false,
            null,
            false,
            null,
            null,
        );
    }

    private function survey(): Survey
    {
        $survey = new Survey('Mood', 'SV_12');
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, 12);
        $survey->setPublishedLiveCopy(1, ['pages' => [['name' => 'p1', 'elements' => [
            ['type' => 'text', 'name' => 'q1', 'title' => 'First'],
        ]]]]);

        return $survey;
    }

    private function finishedRecord(string $recordPublicId = 'a1b2c3d4-e5f6-4789-8abc-def012345678'): SurveyResponseRecord
    {
        return new SurveyResponseRecord(41, 7, null, 'finished', new \DateTimeImmutable('now', new \DateTimeZone('UTC')), 'R_DONE', 1, null, null, 0, ['q1' => 'yes'], recordPublicId: $recordPublicId);
    }
}
