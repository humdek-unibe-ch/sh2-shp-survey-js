<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Http;

use App\Exception\ServiceException;
use App\Service\Core\ApiResponseFormatter;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

/**
 * Controller-side replies through the host's {@see ApiResponseFormatter}.
 *
 * Infrastructure: services never build responses (rule 7.22). Headers already
 * set on a response object (guest cookie, licence) are kept when an existing
 * {@see JsonResponse} is passed in.
 */
final class SurveyJsReplies
{
    public function __construct(private readonly ApiResponseFormatter $formatter)
    {
    }

    public function success(mixed $data, int $status = Response::HTTP_OK, ?JsonResponse $response = null): JsonResponse
    {
        return $this->into($response, $this->formatter->formatSuccess($data, null, $status, false, true));
    }

    /**
     * An error answer: `$error` is the code clients branch on (`ServiceException::CODE_PATTERN`), `$message` the
     * text a person reads. `$reason` is the `data.reason` the plugin's clients read.
     */
    public function failure(string $error, string $message, int $status, ?string $reason = null, ?JsonResponse $response = null, mixed $data = null): JsonResponse
    {
        $data ??= $reason !== null ? ['reason' => $reason] : null;

        return $this->into($response, $this->formatter->formatError($error, $status, $data, message: $message));
    }

    /** The error answer for a refused service call: its code, and its catalogue text or its fixed text. */
    public function refused(ServiceException $e, int $status, ?string $reason = null, ?JsonResponse $response = null): JsonResponse
    {
        return $this->into($response, $this->formatter->formatError(
            $e->getMessage(),
            $status,
            $reason !== null ? ['reason' => $reason] : null,
            message: $e->getText(),
            messageKey: $e->getMessageKey(),
            messageParams: $e->getMessageParams(),
        ));
    }

    /**
     * The 400 reply for schema validation errors from
     * {@see \Humdek\SurveyJsBundle\Service\SurveyJsApi::validationErrors()},
     * or null when there are none.
     *
     * @param list<string>|null $errors
     */
    public function invalid(?array $errors, ?JsonResponse $response = null): ?JsonResponse
    {
        if ($errors === null) {
            return null;
        }
        if ($errors === ['The request body is not JSON.']) {
            return $this->into($response, $this->formatter->formatError('body_not_json', Response::HTTP_BAD_REQUEST, message: 'The request body is not JSON.'));
        }

        return $this->into($response, $this->formatter->formatError('request_invalid', Response::HTTP_BAD_REQUEST, null, $errors, message: 'Invalid request'));
    }

    private function into(?JsonResponse $response, JsonResponse $envelope): JsonResponse
    {
        if ($response === null) {
            return $envelope;
        }
        $response->setContent((string) $envelope->getContent());
        $response->setStatusCode($envelope->getStatusCode());

        return $response;
    }
}
