<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Http;

use Humdek\SurveyJsBundle\Service\SurveyClaim;
use Humdek\SurveyJsBundle\Service\VisitorIdResolver;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;

/**
 * Plain values from the current HTTP request for SurveyJS services.
 *
 * Infrastructure only (rule 7.22 / 1.4b): services never take {@see Request}.
 * Outside a request every method answers "none".
 */
final class SurveyJsRequestContext
{
    public function __construct(private readonly RequestStack $requests)
    {
    }

    public function hasRequest(): bool
    {
        return $this->request() !== null;
    }

    /** Raw body bytes; empty string when there is no request. */
    public function content(): string
    {
        return $this->request()?->getContent() ?? '';
    }

    /** Guest key header, or null when absent / no request. */
    public function guestKeyHeader(): ?string
    {
        $value = $this->request()?->headers->get(VisitorIdResolver::HEADER_NAME);

        return is_string($value) ? $value : null;
    }

    /** Signed visitor cookie value, or null. */
    public function visitorCookie(): ?string
    {
        $value = $this->request()?->cookies->get(VisitorIdResolver::COOKIE_NAME);

        return is_string($value) && $value !== '' ? $value : null;
    }

    /** Claim token header when it matches the expected shape, else null. */
    public function claimToken(): ?string
    {
        $token = $this->request()?->headers->get(SurveyClaim::HEADER_NAME);

        return is_string($token) && preg_match('/^[a-f0-9]{64}$/', $token) === 1 ? $token : null;
    }

    /**
     * Query, form and JSON body merged the way public survey calls expect
     * (`page_id`, `section_id`, …).
     *
     * @return array<string, mixed>
     */
    public function sectionParams(): array
    {
        $request = $this->request();
        if ($request === null) {
            return [];
        }

        $params = $request->query->all();
        if ($request->request->count() > 0) {
            $params = [...$params, ...$request->request->all()];
        }
        $content = $request->getContent();
        if ($content !== '' && str_starts_with(ltrim($content), '{')) {
            $decoded = json_decode($content, true);
            if (is_array($decoded)) {
                foreach ($decoded as $key => $value) {
                    $params[(string) $key] = $value;
                }
            }
        }

        return $params;
    }

    /**
     * Page URL parameters as survey variables `extra_param_<name>`.
     *
     * @return array<string, scalar>
     */
    public function extraParams(): array
    {
        $request = $this->request();
        if ($request === null) {
            return [];
        }
        $rawParams = $request->query->all('extraParams');
        $out = [];
        foreach ($rawParams as $key => $value) {
            if (is_string($key) && $key !== '' && is_scalar($value)) {
                $out['extra_param_' . $key] = $value;
            }
        }

        return $out;
    }

    private function request(): ?Request
    {
        return $this->requests->getCurrentRequest();
    }
}
