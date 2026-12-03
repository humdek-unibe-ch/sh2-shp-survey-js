<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Exception\SurveySubmissionRejectedException;
use App\Service\CMS\Effective\PublicSectionScope;

/**
 * Progress of a survey not yet submitted, so a participant can leave and come
 * back (on this or another device). Progress is the response's own row in the
 * survey's data table with trigger `started` or `updated`, the page reached
 * and the language; submitting turns the same row `finished`
 * ({@see SurveyResponseService}). There is no separate draft copy and no
 * expiry: an abandoned response stays as an unfinished row the admin sees.
 */
final class SurveyResponseDraftService
{
    public function __construct(
        private readonly SurveyAnswerNormalizer $normalizer,
        private readonly SurveyResponseStore $responses,
        private readonly SurveyResponseService $submissions,
        private readonly SurveyParticipantVersion $participantVersion,
    ) {
    }

    /**
     * Saves the answers so far. A submitted response is never turned back to
     * unfinished: progress sent for it (an edit in progress) is ignored.
     *
     * With a row key (`update_based_on`, `auto_session_key`) the response is
     * the unfinished row holding that key, whoever started it.
     *
     * @param array<string, mixed> $answers
     * @param array{0: string, 1: string}|null $rowKey
     *
     * @throws \DomainException when the response id belongs to someone else
     * @throws SurveySubmissionRejectedException when the row key names someone else's response
     */
    public function save(
        Survey $survey,
        ?string $responseId,
        ?int $userId,
        ?string $guestKey,
        array $answers,
        int $pageNo,
        ?string $language,
        ?array $rowKey = null,
        ?PublicSectionScope $section = null,
        SurveyClaim $claim = new SurveyClaim(),
    ): SurveyResponseRecord {
        // A signed-in participant keeps the version they started on (C19).
        $keyed = $rowKey !== null ? $this->byCode($survey, $rowKey, $userId, $guestKey, $claim) : null;
        $version = $rowKey !== null ? $this->participantVersion->forLinkCode($survey, $userId, $keyed) : $this->participantVersion->for($survey, $userId);
        if ($version === null) {
            throw new \DomainException(sprintf('Survey "%s" has no published version.', $survey->getSurveyId()));
        }

        if ($rowKey !== null) {
            return $this->saveKeyed($survey, $version, $rowKey, $keyed, $responseId, $userId, $guestKey, $answers, $pageNo, $language, $section, $claim);
        }

        $existing = $responseId !== null && $responseId !== ''
            ? $this->responses->findByResponseId($survey, $responseId)
            : null;
        if ($existing !== null) {
            if (!$existing->belongsTo($userId, $guestKey, $claim)) {
                throw new \DomainException('This response belongs to someone else.');
            }
            if ($existing->isFinished()) {
                return $existing;
            }
        }

        return $this->responses->save(
            $survey,
            $version,
            $this->normalizer->normalize($version, $answers),
            $existing->responseId ?? ($responseId !== null && $responseId !== '' ? $responseId : $this->submissions->generateResponseId($survey)),
            SurveyResponseStore::guestKeyToStore($userId, $guestKey),
            $language ?? $existing?->language,
            // A slower autosave must not move the participant back a page.
            max($pageNo, $existing->pageNo ?? 0),
            false,
            $existing,
            $userId,
            section: $section,
        );
    }

    /**
     * The participant's unfinished response: the named one if it is theirs,
     * else their latest. A signed-in participant also gets back what they
     * started as a guest on this browser. With a row key it is the unfinished
     * row holding that key, and only that one.
     *
     * @param array{0: string, 1: string}|null $rowKey
     *
     * @throws SurveySubmissionRejectedException when the row with that key is someone else's
     */
    public function resume(Survey $survey, ?int $userId, ?string $guestKey, ?string $responseId, ?array $rowKey = null, SurveyClaim $claim = new SurveyClaim()): ?SurveyResponseRecord
    {
        if ($rowKey !== null) {
            return $this->byCode($survey, $rowKey, $userId, $guestKey, $claim);
        }
        if ($responseId !== null && $responseId !== '') {
            $record = $this->responses->findByResponseId($survey, $responseId);

            return $record !== null && !$record->isFinished() && $record->belongsTo($userId, $guestKey, $claim) ? $record : null;
        }

        $record = $this->responses->findUnfinished($survey, $userId, $guestKey);
        if ($record === null && $userId !== null) {
            $record = $this->responses->findUnfinished($survey, null, $guestKey);
        }

        return $record !== null && $record->belongsTo($userId, $guestKey, $claim) ? $record : null;
    }

    /**
     * The unfinished row a link code names, when the caller may have it: the
     * code finds the row, the claim token (or the account) opens it.
     *
     * @param array{0: string, 1: string} $rowKey
     */
    private function byCode(Survey $survey, array $rowKey, ?int $userId, ?string $guestKey, SurveyClaim $claim): ?SurveyResponseRecord
    {
        $record = $this->responses->findUnfinishedByCell($survey, $rowKey[0], $rowKey[1]);
        if ($record !== null && !$record->belongsTo($userId, $guestKey, $claim)) {
            throw SurveySubmissionRejectedException::startedElsewhere();
        }

        return $record;
    }

    /**
     * Progress of the row holding the row key.
     *
     * @param array{0: string, 1: string} $rowKey
     * @param array<string, mixed> $answers
     */
    private function saveKeyed(
        Survey $survey,
        SurveyVersion $version,
        array $rowKey,
        ?SurveyResponseRecord $existing,
        ?string $responseId,
        ?int $userId,
        ?string $guestKey,
        array $answers,
        int $pageNo,
        ?string $language,
        ?PublicSectionScope $section,
        SurveyClaim $claim,
    ): SurveyResponseRecord {
        return $this->responses->save(
            $survey,
            $version,
            $this->normalizer->normalize($version, $answers),
            $existing->responseId ?? ($responseId !== null && $responseId !== '' && $this->responses->findByResponseId($survey, $responseId) === null
                ? $responseId
                : $this->submissions->generateResponseId($survey)),
            SurveyResponseStore::guestKeyToStore($userId, $guestKey),
            $language ?? $existing?->language,
            max($pageNo, $existing->pageNo ?? 0),
            false,
            $existing,
            $userId,
            $rowKey,
            $section,
            $claim,
        );
    }

    /** Throws the unfinished response away (core soft delete, trigger `deleted`). */
    public function discard(Survey $survey, SurveyResponseRecord $record): void
    {
        $this->responses->delete($survey, $record);
    }
}
