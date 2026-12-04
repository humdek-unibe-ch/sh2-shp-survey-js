<?php

/*
 * SPDX-FileCopyrightText: 2026 Humdek, University of Bern
 * SPDX-License-Identifier: MPL-2.0
 */

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use App\Plugin\Data\PluginDataTableInterface;
use App\Plugin\Resource\PluginResourceServiceInterface;
use Humdek\SurveyJsBundle\Entity\Survey;

/**
 * The survey version a participant answers (C19): a signed-in participant who
 * started on a version keeps it while newer ones are published; everybody
 * else gets the current version. The host reads the pin from the content
 * reference of the participant's unfinished response; the plugin keeps no pin
 * of its own.
 */
final class SurveyParticipantVersion
{
    public function __construct(
        private readonly PluginResourceServiceInterface $resources,
        private readonly PluginDataTableInterface $tables,
        private readonly SurveyHistory $history,
    ) {
    }

    public function for(Survey $survey, ?int $userId): ?SurveyVersion
    {
        $current = $survey->getCurrentVersion();
        $surveyId = $survey->getId();
        if ($userId === null || $current === null || $surveyId === null) {
            return $current;
        }
        $tableId = $this->tables->findId(SurveyAccessService::PLUGIN_ID, SurveyResponseStore::tableNameFor($survey));
        if ($tableId === null) {
            return $current;
        }

        $pinned = $this->resources->pinnedVersion($userId, $tableId, SurveyAccessService::RESOURCE_TYPE, $surveyId);

        return $this->versionOr($current, $survey, $pinned);
    }

    /**
     * The same for a response opened by a link code: its own row says which
     * version it was started on, a new one starts on the current version. The
     * host's pin is the participant's newest unfinished response, which may be
     * another one than the link names.
     */
    public function forLinkCode(Survey $survey, ?int $userId, ?SurveyResponseRecord $row): ?SurveyVersion
    {
        $current = $survey->getCurrentVersion();

        return $userId === null || $current === null ? $current : $this->versionOr($current, $survey, $row?->revision);
    }

    /** The version a response was started on; one that is gone falls back to the current one (F314). */
    private function versionOr(SurveyVersion $current, Survey $survey, ?int $revision): SurveyVersion
    {
        if ($revision === null || $revision === $current->getRevision()) {
            return $current;
        }
        $definition = $this->history->definitionAt($survey, $revision);

        return $definition === null ? $current : new SurveyVersion($survey, $revision, $definition);
    }
}
