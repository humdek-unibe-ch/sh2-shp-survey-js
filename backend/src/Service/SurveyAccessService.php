<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use App\Plugin\Access\PluginCallerInterface;
use App\Plugin\Data\PluginDataTableInterface;
use App\Plugin\Resource\PluginResourceServiceInterface;
use Humdek\SurveyJsBundle\Entity\Survey;

/**
 * Who may do what with a survey (concept section 6). A survey is a host
 * resource, type `surveyjs_survey` (C3): the route permission
 * (`surveyjs.survey.*`) says what a role may do at all, the grant says on
 * which surveys. The host stores the grants, keeps the superuser above them,
 * keeps them when a survey is marked deleted, and tells the screens about changes;
 * this class only asks.
 *
 * Who may see, export or delete a survey's answers is the grant on its data
 * table, the same as for any form's data.
 */
class SurveyAccessService
{
    public const PLUGIN_ID = 'tpfwb-pl-survey_js';
    public const RESOURCE_TYPE = 'surveyjs_survey';
    public const PERMISSION_READ = 'surveyjs.survey.read';
    public const PERMISSION_CREATE = 'surveyjs.survey.create';
    public const PERMISSION_UPDATE = 'surveyjs.survey.update';
    public const PERMISSION_PUBLISH = 'surveyjs.survey.publish';
    public const PERMISSION_DELETE = 'surveyjs.survey.delete';
    public const READ = 'can_view';
    public const UPDATE = 'can_update';
    public const DELETE = 'can_delete';

    public function __construct(
        private readonly PluginResourceServiceInterface $resources,
        private readonly PluginCallerInterface $caller,
        private readonly PluginDataTableInterface $tables,
    ) {
    }

    /**
     * Whether the caller holds the grant `$right` ({@see READ}, {@see UPDATE},
     * {@see DELETE}) on the survey.
     *
     * @param self::READ|self::UPDATE|self::DELETE $right
     */
    public function can(Survey $survey, string $right): bool
    {
        $userId = $this->caller->userId();

        return $userId !== null && $this->userCan($userId, $survey, $right);
    }

    /**
     * Whether user `$userId` holds the grant `$right` on the survey.
     *
     * @param self::READ|self::UPDATE|self::DELETE $right
     */
    public function userCan(int $userId, Survey $survey, string $right): bool
    {
        $id = $survey->getId();

        return $id !== null && ($this->resources->rightsFor(self::RESOURCE_TYPE, [$id], $userId)[$id][$right] ?? false);
    }

    /**
     * The surveys the caller may see in the admin.
     *
     * @param list<Survey> $surveys
     * @return list<Survey>
     */
    public function readable(array $surveys): array
    {
        $userId = $this->caller->userId();
        if ($userId === null) {
            return [];
        }
        $grants = $this->grants($surveys, $userId);

        return array_values(array_filter($surveys, static fn (Survey $survey): bool => $grants[(int) $survey->getId()][self::READ] ?? false));
    }

    /** Whether the caller holds any of the survey admin permissions (the admin routes need one). */
    public function canOpenAdmin(): bool
    {
        foreach ([self::PERMISSION_READ, self::PERMISSION_CREATE, self::PERMISSION_UPDATE, self::PERMISSION_PUBLISH, self::PERMISSION_DELETE] as $permission) {
            if ($this->caller->holds(self::PLUGIN_ID, $permission)) {
                return true;
            }
        }

        return false;
    }

    /** Whether the caller may create surveys (the route permission; a new survey has no grant yet). */
    public function canCreate(): bool
    {
        return $this->caller->holds(self::PLUGIN_ID, self::PERMISSION_CREATE);
    }

    /**
     * What the caller may do with each survey, so the admin screens show only
     * the actions that will succeed: the route permission and the grant
     * together, as the actions check them. One query for all surveys; the
     * actions themselves still check.
     *
     * @param list<Survey> $surveys
     * @return array<int, array{update: bool, publish: bool, delete: bool}> keyed by survey id
     */
    public function rightsFor(array $surveys): array
    {
        $userId = $this->caller->userId();
        $permissions = array_values(array_filter(
            [self::PERMISSION_UPDATE, self::PERMISSION_PUBLISH, self::PERMISSION_DELETE],
            fn (string $permission): bool => $userId !== null && $this->caller->holds(self::PLUGIN_ID, $permission),
        ));

        return self::rightsFromGrants($surveys, $permissions, $userId === null || $permissions === [] ? [] : $this->grants($surveys, $userId));
    }

    /**
     * The decision behind {@see rightsFor()}: an action needs its route
     * permission and the matching grant (publishing: the update grant).
     *
     * @param list<Survey> $surveys
     * @param list<string> $permissions the caller's survey permission names
     * @param array<int, array{can_view: bool, can_update: bool, can_delete: bool}> $grants by survey id
     * @return array<int, array{update: bool, publish: bool, delete: bool}>
     */
    public static function rightsFromGrants(array $surveys, array $permissions, array $grants): array
    {
        $rights = [];
        foreach ($surveys as $survey) {
            $id = (int) $survey->getId();
            $grant = $grants[$id] ?? [self::READ => false, self::UPDATE => false, self::DELETE => false];
            $rights[$id] = [
                'update' => $grant[self::UPDATE] && in_array(self::PERMISSION_UPDATE, $permissions, true),
                'publish' => $grant[self::UPDATE] && in_array(self::PERMISSION_PUBLISH, $permissions, true),
                'delete' => $grant[self::DELETE] && in_array(self::PERMISSION_DELETE, $permissions, true),
            ];
        }

        return $rights;
    }

    /**
     * A new survey: the creator's roles that hold `surveyjs.survey.create` get
     * full rights on it (the rule of pages, F14, and assets). Call it in the
     * create transaction.
     */
    public function grantCreator(Survey $survey): void
    {
        if ($survey->getId() !== null) {
            $this->resources->grantCreator(self::PERMISSION_CREATE, self::RESOURCE_TYPE, (int) $survey->getId());
        }
    }

    /**
     * After the commit of a change to a survey: the host clears its cache and
     * tells the editors, and with `$published` the visitors of the pages that
     * show it.
     */
    public function changed(Survey $survey, bool $published): void
    {
        if ($survey->getId() !== null) {
            $this->resources->changed(self::RESOURCE_TYPE, (int) $survey->getId(), $published);
        }
    }

    /**
     * Whether the caller holds `$right` on the survey's answers: the grant on
     * its data table (none before the first response).
     *
     * @param self::READ|self::UPDATE|self::DELETE $right
     */
    public function canOnResponses(Survey $survey, string $right): bool
    {
        $userId = $this->caller->userId();

        return $userId !== null && $this->tables->rightsOn(self::PLUGIN_ID, SurveyResponseStore::tableNameFor($survey), $userId)[$right];
    }

    /** The caller, or null for a visitor. */
    public function userId(): ?int
    {
        return $this->caller->userId();
    }

    /** The caller's public id for anything a client sees, or null for a visitor. */
    public function userPublicId(): ?string
    {
        return $this->caller->userPublicId();
    }

    /** Whose answers a browser keeps: `user:<public id>` or `guest`. */
    public function viewerKey(): string
    {
        $id = $this->userPublicId();

        return $id !== null ? 'user:' . $id : 'guest';
    }

    /**
     * @param list<Survey> $surveys
     * @return array<int, array{can_view: bool, can_update: bool, can_delete: bool}>
     */
    private function grants(array $surveys, int $userId): array
    {
        $ids = array_values(array_filter(array_map(static fn (Survey $survey): ?int => $survey->getId(), $surveys), static fn (?int $id): bool => $id !== null));

        return $ids === [] ? [] : $this->resources->rightsFor(self::RESOURCE_TYPE, $ids, $userId);
    }
}
