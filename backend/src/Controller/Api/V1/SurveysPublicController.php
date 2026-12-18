<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Controller\Api\V1;

use Humdek\SurveyJsBundle\Service\SurveyJsLicense;
use App\Exception\ServiceException;
use App\Plugin\Data\PluginRecordFilesInterface;
use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Exception\SurveyFileException;
use Humdek\SurveyJsBundle\Exception\SurveySubmissionRejectedException;
use Humdek\SurveyJsBundle\Service\SignedFileUrlService;
use Humdek\SurveyJsBundle\Service\SurveyAccessService;
use Humdek\SurveyJsBundle\Service\SurveyClaim;
use Humdek\SurveyJsBundle\Service\SurveyParticipantVersion;
use Humdek\SurveyJsBundle\Service\SurveyFileAnswers;
use Humdek\SurveyJsBundle\Service\SurveyResponseDraftService;
use Humdek\SurveyJsBundle\Service\SurveyResponseRecord;
use Humdek\SurveyJsBundle\Service\SurveyResponseService;
use Humdek\SurveyJsBundle\Service\SurveyResponseStore;
use Humdek\SurveyJsBundle\Service\SurveySectionResolver;
use Humdek\SurveyJsBundle\Service\SurveySectionSettings;
use Humdek\SurveyJsBundle\Service\VisitorIdResolver;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Humdek\SurveyJsBundle\Http\SurveyJsReplies;
use Humdek\SurveyJsBundle\Http\SurveyJsRequestContext;
use Humdek\SurveyJsBundle\Service\SurveyJsApi;
use Humdek\SurveyJsBundle\Service\SurveyService;

/**
 * Public Surveys API used by the runtime `surveyjs` style.
 *
 * All routes accept the stable generated `survey_id` shown in the
 * admin UI (e.g. `SV_1A2B...`). The internal numeric id stays limited
 * to admin routes.
 *
 * Three families of endpoints:
 *
 * 1. Definition + submission (`/published/{key}` + `/published/{key}/submit`).
 * 2. Progress for autosave / resume (`/published/{key}/progress`) and
 *    editing a submitted response (`/edit`). Progress and the submitted
 *    response are the same row of the survey's data table.
 *
 * The visitor cookie is the guest key: it finds a guest's response again
 * (a guest's row has no owner).
 * 3. File pipeline for the file / GPX / microphone question types
 *    (`/published/{key}/files`, `/files/{fileId}`).
 *
 * Every call names the page and the section it is made for. The core
 * checks the caller may use that section ({@see SurveySectionResolver}),
 * and every setting (limits, window, labels) is read from the published
 * section, never from the request (rule 7.7, F109). Replies are not cached:
 * they depend on the clock and the participant.
 */
#[AsController]
final class SurveysPublicController
{

    public function __construct(
        private readonly SurveyJsLicense $license,
        private readonly SurveyService $surveys,
        private readonly SurveyJsReplies $replies,
        private readonly SurveyJsApi $api,
        private readonly SurveyJsRequestContext $requestContext,
        private readonly SurveyResponseService $responseService,
        private readonly SurveyResponseDraftService $draftService,
        private readonly SignedFileUrlService $signedUrls,
        private readonly SurveyFileAnswers $fileAnswers,
        private readonly PluginRecordFilesInterface $files,
        private readonly SurveyParticipantVersion $participantVersion,
        private readonly SurveySectionResolver $sections,
        private readonly SurveyAccessService $access,
        private readonly VisitorIdResolver $visitor,
        private readonly SurveyResponseStore $responseStore,
    ) {
    }

    public function published(string $key, Request $request): Response
    {
        $survey = $this->resolveSurvey($key);
        if (!$survey instanceof Survey || $survey->isArchived()) {
            return $this->replies->failure('not_found', 'Not found.', 404);
        }
        if ($survey->getPublishedVersion() === null) {
            return $this->replies->failure('no_published_version', 'No published version.', 404);
        }

        $settings = $this->gate($survey);
        if ($settings instanceof JsonResponse) {
            return $settings;
        }

        $userId = $this->access->userId();
        $response = new JsonResponse();
        $visitorId = $this->visitor->ensureVisitorId($this->requestContext->guestKeyHeader(), $this->requestContext->visitorCookie(), $response);
        $guestKey = VisitorIdResolver::hashOf($visitorId);
        $newGuestKey = $userId === null && $this->visitor->resolve($this->requestContext->guestKeyHeader(), $this->requestContext->visitorCookie()) === null ? $visitorId : null;

        $alreadyLocked = $this->checkLockoutStatus($survey, $userId, $guestKey, $settings);
        $rowKey = $settings->rowKey($this->requestContext->extraParams());
        // A signed-in participant keeps the version they started on (C19). On the first open with `auto_session_key` the
        // link has no code yet: the response it gets is a new one.
        $version = $rowKey !== null || $settings->autoSessionKey
            ? $this->participantVersion->forLinkCode($survey, $userId, $rowKey !== null ? $this->responseStore->findUnfinishedByCell($survey, $rowKey[0], $rowKey[1]) : null)
            : $this->participantVersion->for($survey, $userId);
        if ($version === null) {
            return $this->replies->failure('no_published_version', 'No published version.', 404);
        }
        // With a link code the answers open with the claim token, which the client looks up by `claimKey`: the progress call tells.
        $existingDraft = $rowKey === null ? $this->draftService->resume($survey, $userId, $guestKey, null, null, SurveyClaim::fromToken($this->requestContext->claimToken())) : null;
        $completed = $this->responseStore->findLatestFinished($survey, $userId, $guestKey);

        $payload = [
            'data' => [
                'surveyId' => $survey->getSurveyId(),
                'name' => $survey->getName(),
                'themeCode' => $survey->getThemeCode(),
                'revision' => $version->getRevision(),
                'definition' => $this->sections->interpolate($settings, $version->getDefinition()),
                'extraParams' => $settings->urlParams ? $this->requestContext->extraParams() : [],
                'runtimeConfig' => [
                    'restartOnRefresh' => $settings->restartOnRefresh,
                    'autoSaveIntervalSeconds' => $settings->autoSaveIntervalSeconds,
                    'timeoutMinutes' => $settings->timeoutMinutes,
                    'savePdf' => $settings->savePdf,
                    'closeModalOnSave' => $settings->closeModalOnSave,
                    'redirectAtEnd' => $settings->redirectAtEnd,
                    'urlParams' => $settings->urlParams,
                    'oncePerUser' => $settings->oncePerUser,
                    'oncePerSchedule' => $settings->oncePerSchedule,
                    'autoSessionKey' => $settings->autoSessionKey,
                    'keyedRows' => $settings->autoSessionKey || $settings->updateBasedOn !== null,
                    'labelSurveyDone' => $settings->labelSurveyDone,
                    'labelSurveyNotActive' => $settings->labelSurveyNotActive,
                ],
                'state' => [
                    'isAuthenticated' => $userId !== null,
                    // Owner of the answers the browser keeps: a user's never reach the next person after logout.
                    'viewer' => $this->access->viewerKey(),
                    'notActive' => $settings->isOutsideWindow(),
                    'lockoutReason' => $alreadyLocked,
                    'draft' => $existingDraft !== null ? [
                        'responseId' => $existingDraft->responseId,
                        'pageNo' => $existingDraft->pageNo,
                        'lastSavedAt' => $existingDraft->lastChangedAt?->format(DATE_ATOM),
                    ] : null,
                    'completedResponseId' => $completed?->responseId,
                    'claimKey' => $rowKey !== null ? SurveyClaim::storageKey($survey->getSurveyId(), $rowKey) : null,
                    // An app without a secure random source sends no key: it keeps this one.
                    'guestKey' => $newGuestKey,
                ],
            ],
        ];
        // The participant's PDF download needs the licence; only a section that
        // offers it gets it.
        $licenseKey = $settings->savePdf ? $this->license->key() : null;
        if ($licenseKey !== null) {
            $response->headers->set('X-SurveyJs-License-Key', $licenseKey);
        }
        $this->replies->success($payload['data'], 200, $response);
        $response->setPrivate();
        $response->headers->addCacheControlDirective('no-store');
        return $response;
    }

    public function submit(string $key, Request $request): Response
    {
        $survey = $this->resolveSurvey($key);
        if (!$survey instanceof Survey || $survey->isArchived()) {
            return $this->replies->failure('not_found', 'Not found.', 404);
        }
        $settings = $this->gate($survey);
        if ($settings instanceof JsonResponse) {
            return $settings;
        }
        $invalid = $this->replies->invalid($this->api->validationErrors($request->getContent(), 'requests/public_submit'));
        if ($invalid !== null) {
            return $invalid;
        }
        $body = $this->decode($request);
        $answers = is_array($body['answers'] ?? null) ? $body['answers'] : null;
        if (!is_array($answers)) {
            return $this->replies->failure('answers_required', 'answers required.', 422);
        }
        // From the client only which response this is and where the
        // participant stands; every limit comes from the section.
        $client = is_array($body['enforce'] ?? null) ? $body['enforce'] : [];
        $editMode = (bool) ($client['editMode'] ?? false);
        $progress = is_array($client['progress'] ?? null) ? $client['progress'] : [];
        if (!$editMode && $settings->isOutsideWindow()) {
            return $this->replies->failure(SurveySubmissionRejectedException::REASON_NOT_ACTIVE, 'The survey is not open now.', 409, SurveySubmissionRejectedException::REASON_NOT_ACTIVE);
        }
        $window = $settings->limitWindow();
        $enforce = [
            'oncePerUser' => $settings->oncePerUser,
            'allowAnonymous' => $settings->allowAnonymous,
            'windowStart' => $window !== null ? $window[0]->format(DATE_ATOM) : null,
            'windowEnd' => $window !== null ? $window[1]->format(DATE_ATOM) : null,
            'responseId' => is_string($client['responseId'] ?? null) ? $client['responseId'] : null,
            'editMode' => $editMode,
            'progress' => $progress,
        ];
        $userId = $this->access->userId();
        $response = new JsonResponse();
        $guestKey = $this->visitor->guestKeyHash($this->requestContext->guestKeyHeader(), $this->requestContext->visitorCookie(), $response);
        $claim = SurveyClaim::fromToken($this->requestContext->claimToken());
        $rowKey = $settings->rowKey($this->requestContext->extraParams());
        $language = is_string($progress['locale'] ?? null) && $progress['locale'] !== '' ? $progress['locale'] : null;
        $prompt = is_string($body['prompt'] ?? null) ? $body['prompt'] : null;

        try {
            $record = $this->responseService->submit($survey, $answers, $userId, $guestKey, $enforce, $language, $rowKey, $settings->scope, $claim, $prompt);
        } catch (SurveySubmissionRejectedException $e) {
            $status = match ($e->reason) {
                SurveySubmissionRejectedException::REASON_AUTH_REQUIRED => 401,
                SurveySubmissionRejectedException::REASON_EDIT_FORBIDDEN => 403,
                SurveySubmissionRejectedException::REASON_EDIT_NOT_FOUND => 404,
                default => 409,
            };
            return $this->replies->failure($e->reason, $e->getMessage(), $status, $e->reason, $response);
        }

        return $this->replies->success([
            'recordId' => $record->recordPublicId,
            'responseId' => $record->responseId,
            'submittedAt' => $record->lastChangedAt?->format(DATE_ATOM),
            'claim' => self::claimPayload($survey, $claim, $rowKey),
        ], 201, $response);
    }

    public function progressGet(string $key, Request $request): Response
    {
        $survey = $this->resolveSurvey($key);
        if (!$survey instanceof Survey || $survey->isArchived()) {
            return $this->replies->failure('not_found', 'Not found.', 404);
        }
        $settings = $this->gate($survey);
        if ($settings instanceof JsonResponse) {
            return $settings;
        }
        $userId = $this->access->userId();
        $response = new JsonResponse();
        $guestKey = $this->visitor->guestKeyHash($this->requestContext->guestKeyHeader(), $this->requestContext->visitorCookie(), $response);
        $responseId = $request->query->get('responseId');
        try {
            $draft = $this->draftService->resume(
                $survey,
                $userId,
                $guestKey,
                is_string($responseId) ? $responseId : null,
                $settings->rowKey($this->requestContext->extraParams()),
                SurveyClaim::fromToken($this->requestContext->claimToken()),
            );
        } catch (SurveySubmissionRejectedException $e) {
            return $this->replies->failure($e->reason, $e->getMessage(), 409, $e->reason, $response);
        }
        return $this->replies->success($draft !== null ? $this->draftPayload($draft) : null, 200, $response);
    }

    public function progressPut(string $key, Request $request): Response
    {
        $survey = $this->resolveSurvey($key);
        if (!$survey instanceof Survey || $survey->isArchived()) {
            return $this->replies->failure('not_found', 'Not found.', 404);
        }
        $settings = $this->gate($survey);
        if ($settings instanceof JsonResponse) {
            return $settings;
        }
        $invalid = $this->replies->invalid($this->api->validationErrors($request->getContent(), 'requests/public_progress'));
        if ($invalid !== null) {
            return $invalid;
        }
        $body = $this->decode($request);
        $payload = is_array($body['payload'] ?? null) ? $body['payload'] : null;
        if (!is_array($payload)) {
            return $this->replies->failure('payload_required', 'payload required.', 422);
        }
        $userId = $this->access->userId();
        $response = new JsonResponse();
        $guestKey = $this->visitor->guestKeyHash($this->requestContext->guestKeyHeader(), $this->requestContext->visitorCookie(), $response);
        $responseId = is_string($body['responseId'] ?? null) ? $body['responseId'] : null;
        $pageNo = (int) ($body['pageNo'] ?? 0);
        $answers = is_array($payload['data'] ?? null) ? $payload['data'] : [];
        $claim = SurveyClaim::fromToken($this->requestContext->claimToken());
        $rowKey = $settings->rowKey($this->requestContext->extraParams());
        $language = is_string($payload['locale'] ?? null) && $payload['locale'] !== '' ? $payload['locale'] : null;

        try {
            $draft = $this->draftService->save($survey, $responseId, $userId, $guestKey, $answers, $pageNo, $language, $rowKey, $settings->scope, $claim);
        } catch (SurveySubmissionRejectedException $e) {
            return $this->replies->failure($e->reason, $e->getMessage(), 409, $e->reason, $response);
        } catch (\DomainException $e) {
            return $this->replies->failure('response_forbidden', $e->getMessage(), 403, null, $response);
        }
        return $this->replies->success([...$this->draftPayload($draft), 'claim' => self::claimPayload($survey, $claim, $rowKey)], 200, $response);
    }

    public function progressDelete(string $key, Request $request): Response
    {
        $survey = $this->resolveSurvey($key);
        if (!$survey instanceof Survey || $survey->isArchived()) {
            return $this->replies->failure('not_found', 'Not found.', 404);
        }
        $settings = $this->gate($survey);
        if ($settings instanceof JsonResponse) {
            return $settings;
        }
        $userId = $this->access->userId();
        $response = $this->replies->success(['deleted' => true]);
        $guestKey = $this->visitor->guestKeyHash($this->requestContext->guestKeyHeader(), $this->requestContext->visitorCookie(), $response);
        $responseId = $request->query->get('responseId');
        try {
            $draft = $this->draftService->resume(
                $survey,
                $userId,
                $guestKey,
                is_string($responseId) ? $responseId : null,
                $settings->rowKey($this->requestContext->extraParams()),
                SurveyClaim::fromToken($this->requestContext->claimToken()),
            );
        } catch (SurveySubmissionRejectedException $e) {
            return $this->replies->failure($e->reason, $e->getMessage(), 409, $e->reason, $response);
        }
        if ($draft !== null) {
            $this->draftService->discard($survey, $draft);
        }
        return $response;
    }

    public function editResponse(string $key, Request $request): Response
    {
        $survey = $this->resolveSurvey($key);
        if (!$survey instanceof Survey || $survey->isArchived()) {
            return $this->replies->failure('not_found', 'Not found.', 404);
        }
        $settings = $this->gate($survey);
        if ($settings instanceof JsonResponse) {
            return $settings;
        }
        $userId = $this->access->userId();
        $response = new JsonResponse();
        $guestKey = $this->visitor->guestKeyHash($this->requestContext->guestKeyHeader(), $this->requestContext->visitorCookie(), $response);
        $rawRecordId = $request->query->get('record_id');
        $rawResponseId = $request->query->get('responseId');
        if (is_string($rawRecordId) && $rawRecordId !== '') {
            if (!SurveyResponseStore::isPublicId($rawRecordId)) {
                return $this->replies->failure('not_found', 'Not found.', 404, null, $response);
            }
            $record = $this->responseStore->findByPublicRecordId($survey, $rawRecordId);
        } else {
            if (!is_string($rawResponseId) || $rawResponseId === '') {
                return $this->replies->failure('response_id_required', 'responseId required.', 422, null, $response);
            }
            $record = $this->responseStore->findByResponseId($survey, $rawResponseId);
        }
        if ($record === null || !$record->isFinished() || !$record->belongsTo($userId, $guestKey, SurveyClaim::fromToken($this->requestContext->claimToken()))) {
            return $this->replies->failure('not_found', 'Not found.', 404, null, $response);
        }
        return $this->replies->success([
                'responseId' => $record->responseId,
                'submittedAt' => $record->lastChangedAt?->format(DATE_ATOM),
                'answers' => $this->fileAnswers->answersToClient($record->answers),
            ], 200, $response);
    }

    public function uploadFile(string $key, Request $request): Response
    {
        $survey = $this->resolveSurvey($key);
        if (!$survey instanceof Survey || $survey->isArchived()) {
            return $this->replies->failure('not_found', 'Not found.', 404);
        }
        $settings = $this->gate($survey);
        if ($settings instanceof JsonResponse) {
            return $settings;
        }
        $userId = $this->access->userId();
        $response = new JsonResponse();
        $guestKey = $this->visitor->guestKeyHash($this->requestContext->guestKeyHeader(), $this->requestContext->visitorCookie(), $response);
        $responseId = (string) $request->request->get('responseId', '');
        $questionName = (string) $request->request->get('questionName', '');
        if ($responseId === '' || $questionName === '') {
            return $this->replies->failure('upload_target_required', 'responseId + questionName required.', 422, null, $response);
        }
        $uploaded = $request->files->get('file');
        if ($uploaded === null) {
            return $this->replies->failure('file_required', 'file required.', 422, null, $response);
        }

        // Files belong to a response saved at least once, of the caller (or
        // of anyone, for a role that may edit the survey's answers), so nobody
        // can add files to another participant's response.
        $record = $this->responseStore->findByResponseId($survey, $responseId);
        if ($record === null) {
            return $this->replies->failure(SurveyFileException::REASON_FORBIDDEN, 'Cannot upload before starting the survey. Save the first page before uploading files.', 403, SurveyFileException::REASON_FORBIDDEN, $response);
        }
        if (!$record->belongsTo($userId, $guestKey, SurveyClaim::fromToken($this->requestContext->claimToken())) && !$this->access->canOnResponses($survey, SurveyAccessService::UPDATE)) {
            return $this->replies->failure(SurveyFileException::REASON_FORBIDDEN, 'You do not own this response.', 403, SurveyFileException::REASON_FORBIDDEN, $response);
        }

        try {
            $key = $this->responseStore->storeUpload($survey, $record, $uploaded, $questionName, $userId);
        } catch (ServiceException $e) {
            $status = $e->getCode() >= 400 && $e->getCode() < 500 ? 422 : 500;
            return $this->replies->refused($e, $status, SurveyFileException::REASON_INVALID, $response);
        }

        return $this->replies->success([
            'key' => $key,
            'filename' => (string) ($uploaded->getClientOriginalName() ?: $this->files->nameOf($key)),
            'mimeType' => (string) ($uploaded->getClientMimeType() ?: 'application/octet-stream'),
            'downloadUrl' => $this->signedUrls->url($key),
        ], 201, $response);
    }

    /**
     * A survey upload behind a signed link (handed out only with an answer the
     * caller may read). The file is the core's; it is served sandboxed, like
     * the core's own form file delivery.
     */
    public function downloadFile(Request $request): Response
    {
        $key = $request->query->get(SignedFileUrlService::QUERY_KEY);
        $signature = $request->query->get(SignedFileUrlService::QUERY_SIGNATURE);
        $expires = (int) $request->query->get(SignedFileUrlService::QUERY_EXPIRES);
        if (!is_string($key) || !is_string($signature) || $expires <= 0) {
            return $this->replies->failure('not_found', 'Not found.', 404);
        }
        try {
            $this->signedUrls->verify($key, $expires, $signature);
        } catch (SurveyFileException $e) {
            return $this->replies->failure($e->reason, $e->getMessage(), 403, $e->reason);
        }
        // The core's delivery rules for form files: markup is only downloaded, everything is sandboxed, nothing cached.
        $download = $this->files->download(SurveyAccessService::PLUGIN_ID, $key);
        if ($download === null) {
            return $this->replies->failure(SurveyFileException::REASON_NOT_FOUND, 'File missing on disk.', 410, SurveyFileException::REASON_NOT_FOUND);
        }

        return $download;
    }


    /**
     * Why the participant may not answer again (once per user, or once in
     * today's window in their timezone), or null.
     *
     * @return array{reason: string, responseId: string, submittedAt: string|null}|null
     */
    private function checkLockoutStatus(Survey $survey, ?int $userId, ?string $guestKey, SurveySectionSettings $settings): ?array
    {
        if (!$settings->oncePerUser && !$settings->oncePerSchedule) {
            return null;
        }
        $window = $settings->limitWindow();
        if ($settings->oncePerSchedule && !$settings->oncePerUser && $window === null) {
            return null;
        }
        $from = $window[0] ?? null;
        $to = $window[1] ?? null;
        $existing = $this->responseStore->findLatestFinished($survey, $userId, $guestKey, $from, $to);
        if ($existing === null && $userId !== null) {
            // A response sent as a guest before signing in counts too.
            $existing = $this->responseStore->findLatestFinished($survey, null, $guestKey, $from, $to);
        }
        if ($existing === null) {
            return null;
        }
        return [
            'reason' => $settings->oncePerUser
                ? SurveySubmissionRejectedException::REASON_ONCE_PER_USER
                : SurveySubmissionRejectedException::REASON_WINDOW_EXHAUSTED,
            'responseId' => $existing->responseId,
            'submittedAt' => $existing->lastChangedAt?->format(DATE_ATOM),
        ];
    }

    /**
     * The section this call is made for, after the core access check, or the
     * error reply. A guest is refused when the section needs a login.
     */
    private function gate(Survey $survey): SurveySectionSettings|JsonResponse
    {
        try {
            $settings = $this->sections->resolve($this->requestContext->sectionParams(), $survey);
        } catch (ServiceException $e) {
            $status = $e->getCode() >= 400 && $e->getCode() < 500 ? $e->getCode() : 400;
            return $this->replies->refused($e, $status);
        }
        if (!$settings->allowAnonymous && $this->access->userId() === null) {
            return $this->replies->failure(SurveySubmissionRejectedException::REASON_AUTH_REQUIRED, 'This survey needs a login.', 401, SurveySubmissionRejectedException::REASON_AUTH_REQUIRED);
        }

        return $settings;
    }

    /**
     * @return array<string, mixed>
     */
    private function draftPayload(SurveyResponseRecord $draft): array
    {
        return [
            'responseId' => $draft->responseId,
            'pageNo' => $draft->pageNo,
            'payload' => ['data' => $this->fileAnswers->answersToClient($draft->answers), 'locale' => $draft->language],
            'lastSavedAt' => $draft->lastChangedAt?->format(DATE_ATOM),
        ];
    }

    /**
     * The claim token this request made, with the name to keep it under.
     *
     * @param array{0: string, 1: string}|null $rowKey
     * @return array{key: string, token: string}|null null: nothing new to keep
     */
    private static function claimPayload(Survey $survey, SurveyClaim $claim, ?array $rowKey): ?array
    {
        $token = $claim->issued();

        return $rowKey === null || $token === null ? null : ['key' => SurveyClaim::storageKey($survey->getSurveyId(), $rowKey), 'token' => $token];
    }

    /** The survey a client names: by the id a section stores, or by its public key (sections saved before 0.4.0). */
    private function resolveSurvey(string $key): ?Survey
    {
        return $this->surveys->resolveByKey($key);
    }

    /**
     * @return array<string, mixed>
     */
    private function decode(Request $request): array
    {
        $raw = $request->getContent();
        if ($raw === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }
}
