<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use App\Plugin\Users\PluginUserDirectoryInterface;

/** The name the other editors of a survey see (presence), from the host user directory (C34); never the email. */
final class SurveyEditorNames
{
    public function __construct(private readonly PluginUserDirectoryInterface $directory)
    {
    }

    public function displayName(int $userId): string
    {
        $name = trim($this->directory->describe([$userId])[$userId]['name'] ?? '');

        return $name !== '' ? $name : 'User #' . $userId;
    }
}
