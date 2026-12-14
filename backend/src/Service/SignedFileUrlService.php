<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use Humdek\SurveyJsBundle\Exception\SurveyFileException;

/**
 * Short-lived signed links to a survey upload (a core form file key), so an
 * image, audio or GPX answer can be shown with a plain URL (no header for the
 * guest key). A link is only handed to whoever was allowed to read the answer
 * that names the file; the signature binds the key and the expiry. Without the
 * secret (setting `file_url_secret`) there are no links and none is accepted.
 */
final class SignedFileUrlService
{
    public const QUERY_KEY = 'k';
    public const QUERY_SIGNATURE = 's';
    public const QUERY_EXPIRES = 'e';

    /** Browser path through the host BFF, which forwards to `/cms-api/v1/...`. */
    private const DOWNLOAD_PATH = '/api/plugins/tpfwb-pl-survey_js/files';

    public function __construct(
        private readonly SurveyJsSettings $settings,
    ) {
    }

    /** The link, or an empty string while the secret is not set. */
    public function url(string $key, ?int $ttlSeconds = null): string
    {
        $secret = $this->settings->text(SurveyJsSettings::FILE_URL_SECRET);
        if ($secret === null) {
            return '';
        }
        $expires = time() + ($ttlSeconds ?? $this->settings->fileUrlTtlSeconds());

        return self::DOWNLOAD_PATH . '?' . http_build_query([
            self::QUERY_KEY => $key,
            self::QUERY_EXPIRES => $expires,
            self::QUERY_SIGNATURE => self::compute($key, $expires, $secret),
        ]);
    }

    public function verify(string $key, int $expires, string $signature): void
    {
        if ($expires < time()) {
            throw new SurveyFileException(SurveyFileException::REASON_SIGNATURE_EXPIRED, 'Signed URL has expired.');
        }
        $secret = $this->settings->text(SurveyJsSettings::FILE_URL_SECRET);
        if ($secret === null || !hash_equals(self::compute($key, $expires, $secret), $signature)) {
            throw new SurveyFileException(SurveyFileException::REASON_SIGNATURE_INVALID, 'Signed URL signature mismatch.');
        }
    }

    private static function compute(string $key, int $expires, string $secret): string
    {
        return rtrim(strtr(base64_encode(hash_hmac('sha256', $key . '|' . $expires, $secret, true)), '+/', '-_'), '=');
    }
}
