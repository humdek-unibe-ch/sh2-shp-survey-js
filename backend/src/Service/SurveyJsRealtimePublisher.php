<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use App\Plugin\Realtime\PluginRealtimePublisherInterface;
use Humdek\SurveyJsBundle\Entity\Survey;

/**
 * Thin wrapper around the host `PluginRealtimePublisher`.
 *
 * Depends directly on the host contract
 * `App\Plugin\Realtime\PluginRealtimePublisherInterface`. Topic keys
 * mirror those declared in `plugin.json` under `realtimeTopics`.
 *
 * Stored-data changes are host `res:` notices (`PluginResourceServiceInterface::changed()`).
 * Presence is the one transient event; the host wraps it as SSE event `plugin`.
 */
class SurveyJsRealtimePublisher
{
    public function __construct(
        private readonly PluginRealtimePublisherInterface $host,
    ) {
    }

    private const PLUGIN_ID = 'tpfwb-pl-survey_js';

    /**
     * Inner `IPluginEvent.event` that `usePluginRealtime` matches when the
     * Designer asks for `event: 'presence'`. The Mercure event name is `plugin`.
     */
    public const EVENT_PRESENCE = 'presence';

    public function surveyEditingPresence(Survey $survey, int $userId, string $userName, string $state): void
    {
        $this->host->publish(
            self::PLUGIN_ID,
            'surveys/{surveyId}/editing',
            [
                'type' => 'presence',
                'id' => $survey->getId(),
                'surveyId' => $survey->getSurveyId(),
                'state' => $state,
                'userId' => $userId,
                'userName' => $userName,
                'at' => (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format(DATE_ATOM),
            ],
            [
                'audience' => 'permission',
                'topicParams' => ['surveyId' => (string) $survey->getId()],
                'event' => self::EVENT_PRESENCE,
            ],
        );
    }
}
