<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Reads / writes the signed `_sh_sjs_vid` visitor cookie.
 *
 * Anonymous survey submissions need a stable id so the once-per-user
 * guard can dedupe repeat attempts from the same browser/profile.
 * The cookie carries `<visitorId>.<hmac>` where `hmac` is a SHA-256
 * HMAC of the id keyed by the plugin setting `visitor_secret`. Without that
 * secret no cookie is issued or accepted; the guest key still works.
 *
 * This is intentionally weaker than authenticated session identity —
 * the cookie can be cleared / forged by a sufficiently determined
 * participant. The "Anonymous + once-per-user" risk note documents
 * this trade-off. Surveys that require guaranteed unique participation
 * MUST also require authentication.
 */
final class VisitorIdResolver
{
    public const COOKIE_NAME = '_sh_sjs_vid';
    public const HEADER_NAME = 'X-SurveyJs-Guest-Key';
    public const QUERY_NAME = 'guest_key';
    private const COOKIE_LIFETIME_SECONDS = 365 * 24 * 3600;

    public function __construct(
        private readonly SurveyJsSettings $settings,
    ) {
    }

    /**
     * Returns the verified visitor id from the request, or `null` when
     * the cookie is absent / corrupted. A missing / invalid cookie is
     * NOT a hard error — the caller should mint a fresh id with
     * {@see issueCookie()} and attach it to the response.
     */
    public function resolveFromRequest(Request $request): ?string
    {
        // The web runtime sends its guest key as a header: the BFF drops
        // every cookie the backend sets, so the cookie never reaches a
        // browser behind it. The key is a random 128-bit id the browser
        // keeps; knowing it is what makes a guest the owner of a response.
        // The mobile app sends the header too; only its browser shell (Expo
        // web, the CMS mobile preview) uses the `guest_key` query parameter,
        // because a custom header would fail the CORS preflight there.
        foreach ([$request->headers->get(self::HEADER_NAME), $request->query->get(self::QUERY_NAME)] as $key) {
            if (is_string($key) && preg_match('/^[A-Fa-f0-9]{32}$/', $key) === 1) {
                return strtoupper($key);
            }
        }

        $cookie = $request->cookies->get(self::COOKIE_NAME);
        if (!is_string($cookie) || $cookie === '') {
            return null;
        }
        $parts = explode('.', $cookie, 2);
        if (count($parts) !== 2) {
            return null;
        }
        [$id, $hmac] = $parts;
        $secret = $this->secret();
        if ($secret === null || !hash_equals(self::sign($id, $secret), $hmac)) {
            return null;
        }
        return $id;
    }

    public function mintVisitorId(): string
    {
        return strtoupper(bin2hex(random_bytes(16)));
    }

    /** The signed cookie, or null while the secret is not set. */
    public function issueCookie(string $visitorId): ?Cookie
    {
        $secret = $this->secret();
        if ($secret === null) {
            return null;
        }
        $value = $visitorId . '.' . self::sign($visitorId, $secret);
        return Cookie::create(self::COOKIE_NAME)
            ->withValue($value)
            ->withExpires(time() + self::COOKIE_LIFETIME_SECONDS)
            ->withPath('/')
            ->withSecure(true)
            ->withHttpOnly(true)
            ->withSameSite(Cookie::SAMESITE_LAX);
    }

    public function attachCookie(Response $response, string $visitorId): Response
    {
        $cookie = $this->issueCookie($visitorId);
        if ($cookie !== null) {
            $response->headers->setCookie($cookie);
        }
        return $response;
    }

    /**
     * Resolves the visitor id from the request or, if none exists,
     * mints a fresh one and attaches the cookie to the supplied
     * response. Always returns a non-empty id.
     */
    public function ensureVisitorId(Request $request, ?Response $response = null): string
    {
        $existing = $this->resolveFromRequest($request);
        if ($existing !== null) {
            return $existing;
        }
        $fresh = $this->mintVisitorId();
        if ($response !== null) {
            $this->attachCookie($response, $fresh);
        }
        return $fresh;
    }

    /**
     * The guest key as the responses know it: only its hash is stored and
     * compared, so nobody who reads the answers can act as the guest. The key
     * is a random 128-bit value, so a plain hash is enough.
     */
    public function guestKeyHash(Request $request, Response $response): string
    {
        return self::hashOf($this->ensureVisitorId($request, $response));
    }

    public static function hashOf(string $visitorId): string
    {
        return hash('sha256', $visitorId);
    }

    private function secret(): ?string
    {
        return $this->settings->text(SurveyJsSettings::VISITOR_SECRET);
    }

    private static function sign(string $id, string $secret): string
    {
        return substr(hash_hmac('sha256', $id, $secret), 0, 32);
    }
}
