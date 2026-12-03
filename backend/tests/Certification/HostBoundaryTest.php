<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Certification;

use PHPUnit\Framework\TestCase;

/**
 * Host internals the plugin's code must never use again: who is calling comes
 * from `PluginCallerInterface` (C33), never from the host's JWT request
 * attribute, and the plugin signs with its own secrets, never with the host's.
 */
final class HostBoundaryTest extends TestCase
{
    public function testThePluginReadsNoHostInternals(): void
    {
        $found = [];
        $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(\dirname(__DIR__, 2) . '/src', \FilesystemIterator::SKIP_DOTS));
        foreach ($files as $file) {
            if (!$file instanceof \SplFileInfo || $file->getExtension() !== 'php') {
                continue;
            }
            $code = (string) file_get_contents($file->getPathname());
            foreach (['_jwt_payload', 'kernel.secret', 'APP_SECRET'] as $internal) {
                if (str_contains($code, $internal)) {
                    $found[] = $file->getFilename() . ': ' . $internal;
                }
            }
        }

        self::assertSame([], $found);
    }
}
