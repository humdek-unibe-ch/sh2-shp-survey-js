<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use App\Plugin\Settings\PluginSettingsInterface;
use Humdek\SurveyJsBundle\Service\SurveyJsSettings;

/** The host's settings store in memory; a key that is not given is one the manifest does not declare. */
final class FakeSettings implements PluginSettingsInterface
{
    /** @param array<string, string|int|float|bool|null> $values */
    private function __construct(private readonly array $values)
    {
    }

    /** @param array<string, string|int|float|bool|null> $values */
    public static function with(array $values): SurveyJsSettings
    {
        return new SurveyJsSettings(new self($values));
    }

    public function get(string $pluginId, string $key): string|int|float|bool|null
    {
        if ($pluginId !== 'tpfwb-pl-survey_js' || !array_key_exists($key, $this->values)) {
            throw new \InvalidArgumentException('no such setting');
        }

        return $this->values[$key];
    }
}
