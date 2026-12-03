<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use App\Plugin\Users\PluginUserDirectoryInterface;
use Humdek\SurveyJsBundle\Service\SurveyEditorNames;
use PHPUnit\Framework\TestCase;

/** Presence goes to everyone who edits the survey, so it carries the name only, never the email. */
final class SurveyEditorNamesTest extends TestCase
{
    public function testThePresenceNameIsTheDirectoryNameAndNeverTheEmail(): void
    {
        $directory = $this->createStub(PluginUserDirectoryInterface::class);
        $directory->method('describe')->willReturnOnConsecutiveCalls(
            [7 => ['id' => 7, 'name' => 'Ada Admin', 'email' => 'ada@example.test']],
            [8 => ['id' => 8, 'name' => '', 'email' => 'ben@example.test']],
            [],
        );
        $names = new SurveyEditorNames($directory);

        self::assertSame('Ada Admin', $names->displayName(7));
        self::assertSame('User #8', $names->displayName(8));
        self::assertSame('User #9', $names->displayName(9));
    }
}
