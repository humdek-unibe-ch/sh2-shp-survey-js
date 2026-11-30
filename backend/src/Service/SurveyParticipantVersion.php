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
use Humdek\SurveyJsBundle\Entity\SurveyVersion;
use Humdek\SurveyJsBundle\Repository\SurveyVersionRepository;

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
        private readonly SurveyVersionRepository $versions,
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
        if ($pinned === null || $pinned === $current->getRevision()) {
            return $current;
        }

        // A pinned version that is gone falls back to the current one (F314).
        return $this->versions->findOneBy(['survey' => $survey, 'revision' => $pinned]) ?? $current;
    }
}
