<?php

/*
 * SPDX-FileCopyrightText: 2026 Humdek, University of Bern
 * SPDX-License-Identifier: MPL-2.0
 */

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

/**
 * The SurveyJS licence key: the setting `license_key`, which the environment
 * variable `SURVEYJS_LICENSE_KEY` overrides ({@see SurveyJsSettings}).
 */
final class SurveyJsLicense
{
    public function __construct(private readonly SurveyJsSettings $settings)
    {
    }

    /** The key, or null when none is set (the Creator and the PDF export then run unlicensed). */
    public function key(): ?string
    {
        return $this->settings->text(SurveyJsSettings::LICENSE_KEY);
    }
}
