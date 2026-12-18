<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use App\Service\Core\ApiResponseFormatter;
use Humdek\SurveyJsBundle\Http\SurveyJsReplies;
use Humdek\SurveyJsBundle\Service\SurveyJsApi;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\JsonResponse;

/**
 * Schema validation stays on SurveyJsApi; controllers answer through
 * SurveyJsReplies + ApiResponseFormatter (rule 1.4 / 7.22).
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveyJsApiTest extends TestCase
{
    /** @var list<array{error: string, status: int, data: mixed, validation: list<string>|null, message: string|null}> */
    private array $errors = [];

    public function testARefusalCarriesItsReasonAsData(): void
    {
        $reply = $this->replies()->failure('already_submitted_once', 'Already answered.', 409, 'already_submitted_once');

        self::assertSame(409, $reply->getStatusCode());
        self::assertSame(['reason' => 'already_submitted_once'], $this->errors[0]['data']);
    }

    public function testTheEnvelopeIsWrittenIntoTheResponseTheControllerHolds(): void
    {
        $response = new JsonResponse();
        $response->headers->set('X-SurveyJs-License-Key', 'kept');

        $reply = $this->replies()->success(['responseId' => 'R_1'], 201, $response);

        self::assertSame($response, $reply, 'headers set on it (the guest cookie, the licence) stay');
        self::assertSame(201, $reply->getStatusCode());
        self::assertSame('kept', $reply->headers->get('X-SurveyJs-License-Key'));
        self::assertSame(['responseId' => 'R_1'], json_decode((string) $reply->getContent(), true)['data']);
    }

    public function testAValidSubmitPassesItsSchema(): void
    {
        $body = (string) json_encode([
            'answers' => (object) [],
            'enforce' => [
                'responseId' => 'R_1',
                'editMode' => false,
                'progress' => ['pageNo' => 2, 'locale' => 'de', 'meta' => ['ua' => 'x']],
            ],
        ]);
        self::assertNull($this->api()->validationErrors($body, 'requests/public_submit'));
    }

    public function testASubmitMayNameTheHostPrompt(): void
    {
        $body = (string) json_encode([
            'answers' => (object) [],
            'prompt' => '11111111-2222-4333-8444-555555555555',
        ]);
        self::assertNull($this->api()->validationErrors($body, 'requests/public_submit'));
    }

    public function testAPromptThatIsNotAPublicIdIsRefused(): void
    {
        $errors = $this->api()->validationErrors(
            (string) json_encode(['answers' => (object) [], 'prompt' => '12']),
            'requests/public_submit',
        );
        self::assertNotNull($errors);
        $reply = $this->replies()->invalid($errors);
        self::assertSame(400, $reply?->getStatusCode());
    }

    public function testASubmitWithoutAnswersOrWithUnknownFieldsIsRefused(): void
    {
        foreach ([[], ['answers' => 'yes'], ['answers' => (object) [], 'oncePerUser' => false]] as $body) {
            $errors = $this->api()->validationErrors(
                (string) json_encode($body === [] ? (object) [] : $body),
                'requests/public_submit',
            );
            self::assertNotNull($errors, (string) json_encode($body));
            $reply = $this->replies()->invalid($errors);
            self::assertSame(400, $reply?->getStatusCode());
        }
        self::assertNotEmpty($this->errors[0]['validation']);
    }

    public function testABodyThatIsNotJsonIsRefused(): void
    {
        $errors = $this->api()->validationErrors('{not json', 'requests/public_progress');
        $reply = $this->replies()->invalid($errors);

        self::assertSame(400, $reply?->getStatusCode());
        self::assertSame('body_not_json', $this->errors[0]['error']);
        self::assertSame('The request body is not JSON.', $this->errors[0]['message']);
    }

    public function testEveryShippedSchemaIsValidJson(): void
    {
        $files = glob(__DIR__ . '/../../src/Resources/schemas/requests/*.json') ?: [];
        self::assertNotEmpty($files);
        foreach ($files as $file) {
            self::assertIsObject(json_decode((string) file_get_contents($file)), basename($file));
        }
    }

    private function api(): SurveyJsApi
    {
        return new SurveyJsApi();
    }

    private function replies(): SurveyJsReplies
    {
        $formatter = $this->createMock(ApiResponseFormatter::class);
        $formatter->method('formatSuccess')->willReturnCallback(
            static fn (mixed $data = null, ?string $schema = null, int $status = 200): JsonResponse => new JsonResponse(['data' => $data], $status),
        );
        $formatter->method('formatError')->willReturnCallback(
            function (string $error, int $status = 400, mixed $data = null, ?array $validation = null, array $meta = [], ?string $message = null): JsonResponse {
                $this->errors[] = ['error' => $error, 'status' => $status, 'data' => $data, 'validation' => $validation, 'message' => $message];
                return new JsonResponse(['error' => $error, 'data' => $data], $status);
            },
        );

        return new SurveyJsReplies($formatter);
    }
}
