<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use Humdek\SurveyJsBundle\Service\SurveyClaim;
use PHPUnit\Framework\TestCase;

/**
 * The claim token proves a guest owns a response opened by a link code. It is
 * read from its header only: a URL ends up in logs (core, proxies).
 */
final class SurveyClaimTest extends TestCase
{
    private const TOKEN = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

    public function testTheTokenComesFromItsHeaderValue(): void
    {
        self::assertTrue(SurveyClaim::fromToken(self::TOKEN)->matches(hash('sha256', self::TOKEN)));
    }

    public function testAMissingOrMalformedTokenMatchesNothing(): void
    {
        self::assertFalse(SurveyClaim::fromToken(null)->matches(hash('sha256', self::TOKEN)));
        self::assertFalse(SurveyClaim::fromToken('not-a-token')->matches(hash('sha256', self::TOKEN)));
    }
}
