<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use App\Plugin\Settings\PluginSettingsInterface;

/**
 * The plugin's host settings (`settings` in the manifest, C14): the
 * environment variable of a setting wins, then the value an admin stored on
 * the plugin's page. Read on every call, so a change applies without a restart.
 * A secret has no default and no fallback to a host secret.
 */
class SurveyJsSettings
{
    public const LICENSE_KEY = 'license_key';
    /** Signs the visitor cookie. */
    public const VISITOR_SECRET = 'visitor_secret';
    /** Signs the download links of uploaded files. */
    public const FILE_URL_SECRET = 'file_url_secret';
    private const FILE_URL_TTL = 'file_url_ttl_seconds';
    private const DEFAULT_FILE_URL_TTL = 3600;

    public function __construct(private readonly PluginSettingsInterface $settings)
    {
    }

    /** The setting's text, or null when none is set. */
    public function text(string $key): ?string
    {
        $value = $this->read($key);

        return is_string($value) && trim($value) !== '' ? trim($value) : null;
    }

    /** How long a download link works. */
    public function fileUrlTtlSeconds(): int
    {
        $value = $this->read(self::FILE_URL_TTL);

        return is_numeric($value) && (int) $value > 0 ? (int) $value : self::DEFAULT_FILE_URL_TTL;
    }

    private function read(string $key): string|int|float|bool|null
    {
        try {
            return $this->settings->get(SurveyAccessService::PLUGIN_ID, $key);
        } catch (\InvalidArgumentException) {
            // The plugin row or its manifest setting is missing (an install in progress).
            return null;
        }
    }
}
