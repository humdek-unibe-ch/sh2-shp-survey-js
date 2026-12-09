<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use Humdek\SurveyJsBundle\Service\VisitorIdResolver;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/**
 * Visitor cookie integrity tests.
 *
 * The cookie is the only thing standing between an authenticated
 * "once per user" guard and the legacy plugin's broken behaviour
 * where anonymous users could submit unlimited times, so the
 * round-trip behaviour of issue + verify is worth pinning down with
 * dedicated tests.
 */
final class VisitorIdResolverTest extends TestCase
{
    public function testEnsureVisitorIdReusesValidCookie(): void
    {
        $resolver = new VisitorIdResolver(FakeSettings::with(['visitor_secret' => 'test-secret']));
        $minted = $resolver->mintVisitorId();
        $cookie = $resolver->issueCookie($minted);

        $resolved = $resolver->resolve(null, $cookie?->getValue());
        self::assertSame($minted, $resolved);
    }

    public function testEnsureVisitorIdRejectsTamperedCookie(): void
    {
        $resolver = new VisitorIdResolver(FakeSettings::with(['visitor_secret' => 'test-secret']));
        $minted = $resolver->mintVisitorId();
        $cookie = $resolver->issueCookie($minted);

        self::assertNull($resolver->resolve(null, ($cookie?->getValue() ?? '') . 'tamper'));
    }

    public function testEnsureVisitorIdMintsAndAttachesCookieWhenMissing(): void
    {
        $resolver = new VisitorIdResolver(FakeSettings::with(['visitor_secret' => 'test-secret']));
        $response = new Response();

        $id = $resolver->ensureVisitorId(null, null, $response);
        self::assertNotEmpty($id);

        $sent = $response->headers->getCookies()[0] ?? null;
        self::assertInstanceOf(Cookie::class, $sent);
        self::assertSame(VisitorIdResolver::COOKIE_NAME, $sent->getName());
    }

    public function testTheGuestKeyHeaderOfTheWebRuntimeIsTheVisitorId(): void
    {
        // Behind the BFF no backend cookie reaches the browser, so the web
        // runtime sends the key it keeps itself; the same browser stays the
        // same guest across requests.
        $resolver = new VisitorIdResolver(FakeSettings::with(['visitor_secret' => 'test-secret']));
        $response = new Response();

        self::assertSame('0123456789ABCDEF0123456789ABCDEF', $resolver->ensureVisitorId('0123456789abcdef0123456789abcdef', null, $response));
        self::assertSame([], $response->headers->getCookies(), 'no cookie is minted when the header names the guest');
    }

    /** A URL ends up in logs: a guest key in the query names nobody (controller never passes it). */
    public function testAGuestKeyOnlyInTheQueryIsNeverPassedAsHeader(): void
    {
        $resolver = new VisitorIdResolver(FakeSettings::with(['visitor_secret' => 'test-secret']));

        self::assertNull($resolver->resolve(null, null));
    }

    public function testAMalformedGuestKeyHeaderIsIgnored(): void
    {
        $resolver = new VisitorIdResolver(FakeSettings::with(['visitor_secret' => 'test-secret']));
        foreach (['short', str_repeat('z', 32), '0123456789abcdef0123456789abcdef00'] as $value) {
            self::assertNull($resolver->resolve($value, null), $value);
        }
    }

    public function testDifferentSecretsRejectEachOthersCookies(): void
    {
        $signer = new VisitorIdResolver(FakeSettings::with(['visitor_secret' => 'secret-a']));
        $verifier = new VisitorIdResolver(FakeSettings::with(['visitor_secret' => 'secret-b']));
        $minted = $signer->mintVisitorId();
        $cookie = $signer->issueCookie($minted);

        self::assertNull($verifier->resolve(null, $cookie?->getValue()));
    }

    public function testWithoutTheSecretNoCookieIsIssuedOrAccepted(): void
    {
        $resolver = new VisitorIdResolver(FakeSettings::with(['visitor_secret' => null]));
        $response = new Response();
        self::assertNotSame('', $resolver->ensureVisitorId(null, null, $response));
        self::assertSame([], $response->headers->getCookies());

        self::assertNull(
            $resolver->resolve(null, 'ID.' . substr(hash_hmac('sha256', 'ID', ''), 0, 32)),
            'a cookie signed with an empty secret is forged',
        );
    }
}
