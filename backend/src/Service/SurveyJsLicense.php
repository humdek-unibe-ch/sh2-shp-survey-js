<?php

/*
 * SPDX-FileCopyrightText: 2026 Humdek, University of Bern
 * SPDX-License-Identifier: MPL-2.0
 */

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use App\Plugin\Settings\PluginSettingsInterface;

/**
 * The SurveyJS licence key, a host setting of the plugin (`settings` in the
 * manifest, C14): the environment variable `SURVEYJS_LICENSE_KEY` wins, then
 * the value an admin stored on the plugin's page. Read on every call, so a
 * changed setting applies without a restart.
 */
final class SurveyJsLicense
{
    private const PLUGIN_ID = 'sh2-shp-survey-js';
    private const SETTING = 'license_key';

    public function __construct(private readonly PluginSettingsInterface $settings)
    {
    }

    /** The key, or null when none is set (the Creator and the PDF export then run unlicensed). */
    public function key(): ?string
    {
        try {
            $value = $this->settings->get(self::PLUGIN_ID, self::SETTING);
        } catch (\InvalidArgumentException) {
            // The plugin row or its manifest setting is missing (an install in progress).
            return null;
        }

        return is_string($value) && trim($value) !== '' ? trim($value) : null;
    }
}
