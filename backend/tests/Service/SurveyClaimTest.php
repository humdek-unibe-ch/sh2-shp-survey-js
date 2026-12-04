<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use Humdek\SurveyJsBundle\Service\SurveyClaim;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;

/**
 * The claim token proves a guest owns a response opened by a link code. It is
 * read from its header only: a URL ends up in logs (core, proxies).
 */
final class SurveyClaimTest extends TestCase
{
    private const TOKEN = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

    public function testTheTokenComesFromItsHeader(): void
    {
        $request = new Request();
        $request->headers->set(SurveyClaim::HEADER_NAME, self::TOKEN);

        self::assertTrue(SurveyClaim::fromRequest($request)->matches(hash('sha256', self::TOKEN)));
    }

    public function testATokenInTheUrlIsNeverRead(): void
    {
        $claim = SurveyClaim::fromRequest(new Request(['claim_token' => self::TOKEN]));

        self::assertFalse($claim->matches(hash('sha256', self::TOKEN)));
    }
}
