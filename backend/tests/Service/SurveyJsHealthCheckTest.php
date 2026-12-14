<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use Humdek\SurveyJsBundle\Service\SurveyJsLicense;
use App\Plugin\Health\PluginHealthCheckInterface;
use Doctrine\ORM\EntityManagerInterface;
use Humdek\SurveyJsBundle\Service\SurveyJsHealthCheck;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;

/**
 * The host's plugin health report runs only checks that implement its
 * interface (found by tag) and expects its format: an overall status and
 * `subchecks` of name, status and message. Before, the check had its own
 * format and no tag, so the report never listed SurveyJS. The database is
 * unreachable here: the check must report that, not throw.
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveyJsHealthCheckTest extends TestCase
{
    public function testTheHostReportGetsSubchecksInItsFormatAndAnUnreadableTableFails(): void
    {
        $check = new SurveyJsHealthCheck($this->unreachableDatabase(), $this->license(null), FakeSettings::with([]));

        self::assertInstanceOf(PluginHealthCheckInterface::class, $check);
        self::assertSame('tpfwb-pl-survey_js', $check->getPluginId());

        $report = $check->runHealthCheck();
        self::assertSame('failed', $report['status']);
        self::assertSame(['database', 'license-key', 'file-url-secret', 'visitor-secret'], array_column($report['subchecks'], 'name'));
        self::assertSame(['failed', 'warning', 'warning', 'warning'], array_column($report['subchecks'], 'status'));
        foreach ($report['subchecks'] as $subcheck) {
            self::assertNotSame('', $subcheck['message']);
        }
    }

    public function testConfiguredKeysAreOk(): void
    {
        $report = (new SurveyJsHealthCheck($this->unreachableDatabase(), $this->license('qa-license-key'), FakeSettings::with(['file_url_secret' => 'a', 'visitor_secret' => 'b'])))->runHealthCheck();

        self::assertSame(['failed', 'ok', 'ok', 'ok'], array_column($report['subchecks'], 'status'));
    }

    public function testAStoredSettingIsReadAndAMissingOneIsUnlicensed(): void
    {
        self::assertSame('qa-license-key', $this->license(' qa-license-key ')->key());
        self::assertNull($this->license('')->key());
        self::assertNull($this->license(null, missing: true)->key(), 'a plugin without the setting yet is unlicensed, not an error');
    }

    /** The host settings with the licence key the manifest declares (C14). */
    private function license(?string $value, bool $missing = false): SurveyJsLicense
    {
        return new SurveyJsLicense(FakeSettings::with($missing ? [] : ['license_key' => $value]));
    }

    private function unreachableDatabase(): EntityManagerInterface
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('getRepository')->willThrowException(new \RuntimeException('Connection refused'));

        return $em;
    }
}
