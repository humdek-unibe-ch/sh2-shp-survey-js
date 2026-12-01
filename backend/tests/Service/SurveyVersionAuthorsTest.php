<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use App\Plugin\Users\PluginUserDirectoryInterface;
use Humdek\SurveyJsBundle\Entity\Survey;
use Humdek\SurveyJsBundle\Entity\SurveyVersion;
use Humdek\SurveyJsBundle\Service\SurveyVersionAuthors;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;

/**
 * The Versions tab shows who published each version. A version keeps only the author's id, so the
 * names come from the host user directory in one call; what the host withholds (the email, for a
 * caller who may not read users) stays withheld.
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveyVersionAuthorsTest extends TestCase
{
    public function testEveryAuthorIsResolvedWithOneDirectoryCallAndSystemAndUnknownAuthorsAreNull(): void
    {
        $directory = $this->createMock(PluginUserDirectoryInterface::class);
        $directory->expects(self::once())->method('describe')->with([7, 9, 404])->willReturn([
            7 => ['id' => 7, 'name' => 'Ada Admin', 'email' => 'ada@example.test'],
            9 => ['id' => 9, 'name' => 'Ben Editor', 'email' => null],
        ]);

        $authors = (new SurveyVersionAuthors($directory))->forVersions([
            $this->version(1, 7),
            $this->version(2, 9),
            $this->version(3, 7),
            $this->version(4, null),
            $this->version(5, 404),
        ]);

        self::assertSame(['id' => 7, 'name' => 'Ada Admin', 'email' => 'ada@example.test'], $authors[1]);
        self::assertSame(['id' => 9, 'name' => 'Ben Editor', 'email' => null], $authors[2]);
        self::assertSame($authors[1], $authors[3]);
        self::assertNull($authors[4], 'a version published by the system has no author');
        self::assertNull($authors[5], 'an author the host no longer knows is shown like the system');
    }

    public function testVersionsWithoutAnyAuthorDoNotCallTheDirectory(): void
    {
        $directory = $this->createMock(PluginUserDirectoryInterface::class);
        $directory->expects(self::never())->method('describe');

        self::assertSame([1 => null], (new SurveyVersionAuthors($directory))->forVersions([$this->version(1, null)]));
    }

    public function testMoreAuthorsThanTheDirectoryTakesAreAskedInChunks(): void
    {
        $max = PluginUserDirectoryInterface::MAX_IDS;
        $calls = [];
        $directory = $this->createMock(PluginUserDirectoryInterface::class);
        $directory->method('describe')->willReturnCallback(static function (array $ids) use (&$calls): array {
            $calls[] = count($ids);

            return [];
        });

        $versions = [];
        for ($i = 1; $i <= $max + 1; $i++) {
            $versions[] = $this->version($i, $i);
        }
        (new SurveyVersionAuthors($directory))->forVersions($versions);

        self::assertSame([$max, 1], $calls);
    }

    private function version(int $id, ?int $createdByUserId): SurveyVersion
    {
        $version = new SurveyVersion(new Survey('Test', 'SV_TEST'), $id, [], $createdByUserId);
        (new \ReflectionProperty(SurveyVersion::class, 'id'))->setValue($version, $id);

        return $version;
    }
}
