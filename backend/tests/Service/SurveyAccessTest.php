<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use App\Plugin\Access\PluginCallerInterface;
use App\Plugin\Data\PluginDataTableInterface;
use App\Plugin\Event\DataAccessResourcesEvent;
use App\Plugin\Resource\PluginResourceServiceInterface;
use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\EventSubscriber\SurveyJsDataAccessResourcesSubscriber;
use Humdek\SurveyJsBundle\Repository\SurveyRepository;
use Humdek\SurveyJsBundle\Service\SurveyAccessService;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;

/**
 * Who may do what with a survey: the plugin asks the host (C3, C31, C33) and
 * keeps no grant logic of its own. The route permission says what a role may
 * do at all, the grant on which surveys; the answers follow the grant on the
 * survey's data table.
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveyAccessTest extends TestCase
{
    /** @var array<int, array{can_view: bool, can_update: bool, can_delete: bool}> the host's grants of user 7, by survey id */
    private array $grants = [];
    /** @var array{can_view: bool, can_update: bool, can_delete: bool} the host's rights of user 7 on the answers table */
    private array $tableRights = ['can_view' => false, 'can_update' => false, 'can_delete' => false];
    /** @var list<array{string, list<mixed>}> what the plugin told the host */
    private array $told = [];

    public function testASurveyGrantIsAskedOfTheHostUnderThePluginType(): void
    {
        $this->grants[4] = ['can_view' => true, 'can_update' => true, 'can_delete' => false];

        self::assertTrue($this->access()->can($this->survey(4), SurveyAccessService::UPDATE));
        self::assertFalse($this->access()->can($this->survey(4), SurveyAccessService::DELETE));
        self::assertFalse($this->access()->can($this->survey(5), SurveyAccessService::UPDATE), 'a grant is per survey');
        self::assertFalse($this->access()->can(new Survey('New', 'SV_NEW'), SurveyAccessService::READ), 'a survey not yet saved has no grants');
    }

    public function testTheAnswersNeedTheGrantOnTheSurveysDataTable(): void
    {
        $this->grants[4] = ['can_view' => true, 'can_update' => true, 'can_delete' => true];
        self::assertFalse($this->access()->canOnResponses($this->survey(4), SurveyAccessService::READ), 'the survey grant does not open the answers');

        $this->tableRights = ['can_view' => true, 'can_update' => false, 'can_delete' => false];
        self::assertTrue($this->access()->canOnResponses($this->survey(4), SurveyAccessService::READ));
        self::assertFalse($this->access()->canOnResponses($this->survey(4), SurveyAccessService::DELETE));
    }

    public function testAGuestHasNoRightsOnSurveysOrAnswers(): void
    {
        $this->grants[4] = ['can_view' => true, 'can_update' => true, 'can_delete' => true];
        $this->tableRights = ['can_view' => true, 'can_update' => true, 'can_delete' => true];
        $guest = $this->access(signedIn: false);

        self::assertFalse($guest->can($this->survey(4), SurveyAccessService::READ));
        self::assertFalse($guest->canOnResponses($this->survey(4), SurveyAccessService::READ));
        self::assertSame([], $guest->readable([$this->survey(4)]));
        self::assertFalse($guest->canCreate());
    }

    public function testTheListShowsOnlyTheSurveysTheCallerMayView(): void
    {
        $this->grants[4] = ['can_view' => true, 'can_update' => false, 'can_delete' => false];
        $this->grants[5] = ['can_view' => false, 'can_update' => false, 'can_delete' => false];

        $readable = $this->access()->readable([$this->survey(4), $this->survey(5), $this->survey(6)]);

        self::assertSame([4], array_map(static fn (Survey $survey): ?int => $survey->getId(), $readable));
    }

    public function testTheAdminScreenOffersAnActionOnlyWithItsPermissionAndTheMatchingGrant(): void
    {
        $surveys = [$this->survey(4), $this->survey(5), $this->survey(6)];
        $editor = ['surveyjs.survey.update', 'surveyjs.survey.delete'];
        $grants = [
            4 => ['can_view' => true, 'can_update' => true, 'can_delete' => true],
            5 => ['can_view' => true, 'can_update' => false, 'can_delete' => false],
        ];

        $rights = SurveyAccessService::rightsFromGrants($surveys, $editor, $grants);
        self::assertSame(['update' => true, 'publish' => false, 'delete' => true], $rights[4], 'no publish permission, no publish');
        self::assertSame(['update' => false, 'publish' => false, 'delete' => false], $rights[5], 'a view grant only');
        self::assertSame(['update' => false, 'publish' => false, 'delete' => false], $rights[6], 'no grant at all');

        $publisher = SurveyAccessService::rightsFromGrants($surveys, ['surveyjs.survey.publish'], $grants);
        self::assertSame(['update' => false, 'publish' => true, 'delete' => false], $publisher[4], 'publishing needs the update grant');
    }

    public function testTheRightsCombineThePermissionsTheCallerHoldsWithTheHostsGrants(): void
    {
        $this->grants[4] = ['can_view' => true, 'can_update' => true, 'can_delete' => true];

        $rights = $this->access(permissions: ['surveyjs.survey.update'])->rightsFor([$this->survey(4)]);

        self::assertSame(['update' => true, 'publish' => false, 'delete' => false], $rights[4]);
    }

    public function testOnlyARoleWithTheCreatePermissionMayCreateASurvey(): void
    {
        self::assertFalse($this->access(permissions: ['surveyjs.survey.update'])->canCreate());
        self::assertTrue($this->access(permissions: ['surveyjs.survey.create'])->canCreate());
        self::assertTrue($this->access(permissions: ['surveyjs.survey.read'])->canOpenAdmin());
        self::assertFalse($this->access()->canOpenAdmin());
    }

    public function testTheViewerKeyNamesThePersonByPublicId(): void
    {
        self::assertSame('user:3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b07', $this->access()->viewerKey());
        self::assertSame('guest', $this->access(signedIn: false)->viewerKey());
    }

    public function testCreatingAndChangingASurveyIsToldToTheHost(): void
    {
        $access = $this->access();
        $access->grantCreator($this->survey(4));
        $access->changed($this->survey(4), true);

        self::assertSame([
            ['grantCreator', ['surveyjs.survey.create', 'surveyjs_survey', 4]],
            ['changed', ['surveyjs_survey', 4, true]],
        ], $this->told);
    }

    public function testTheRoleScreenListsTheSurveysUnderTheirOwnTypeOnly(): void
    {
        $surveys = $this->createMock(SurveyRepository::class);
        $surveys->method('findAll')->willReturn([$this->survey(4, 'Mood'), $this->survey(5, 'Sleep')]);
        $subscriber = new SurveyJsDataAccessResourcesSubscriber($surveys);

        $mine = new DataAccessResourcesEvent('surveyjs_survey');
        $subscriber->onResources($mine);
        self::assertSame(['Mood', 'Sleep'], array_column($mine->getResources(), 'name'));

        $other = new DataAccessResourcesEvent('pages');
        $subscriber->onResources($other);
        self::assertSame([], $other->getResources());
    }

    /**
     * The access service on the host doors, for user 7 (or a visitor).
     *
     * @param list<string> $permissions the survey permissions user 7 holds
     */
    private function access(bool $signedIn = true, array $permissions = []): SurveyAccessService
    {
        $resources = $this->createMock(PluginResourceServiceInterface::class);
        $resources->method('rightsFor')->willReturnCallback(function (string $type, array $ids, int $userId): array {
            self::assertSame('surveyjs_survey', $type);
            self::assertSame(7, $userId);
            $out = [];
            foreach ($ids as $id) {
                $out[$id] = $this->grants[$id] ?? ['can_view' => false, 'can_update' => false, 'can_delete' => false];
            }

            return $out;
        });
        $resources->method('grantCreator')->willReturnCallback(function (string $permission, string $type, int $id): void {
            $this->told[] = ['grantCreator', [$permission, $type, $id]];
        });
        $resources->method('changed')->willReturnCallback(function (string $type, int $id, bool $published): void {
            $this->told[] = ['changed', [$type, $id, $published]];
        });
        $resources->method('deleted')->willReturnCallback(function (string $type, int $id): void {
            $this->told[] = ['deleted', [$type, $id]];
        });

        $caller = $this->createMock(PluginCallerInterface::class);
        $caller->method('userId')->willReturn($signedIn ? 7 : null);
        $caller->method('userPublicId')->willReturn($signedIn ? '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b07' : null);
        $caller->method('holds')->willReturnCallback(
            static fn (string $pluginId, string $permission): bool => $signedIn && $pluginId === 'tpfwb-pl-survey_js' && in_array($permission, $permissions, true),
        );

        $tables = $this->createMock(PluginDataTableInterface::class);
        $tables->method('rightsOn')->willReturnCallback(function (string $pluginId, string $tableName, int $userId): array {
            self::assertSame('tpfwb_surveyjs_sv_4', $tableName);

            return $this->tableRights;
        });

        return new SurveyAccessService($resources, $caller, $tables);
    }

    private function survey(int $id, string $name = 'Test'): Survey
    {
        $survey = new Survey($name, 'SV_' . $id);
        (new \ReflectionProperty(Survey::class, 'id'))->setValue($survey, $id);

        return $survey;
    }
}
