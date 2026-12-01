<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use App\Plugin\Users\PluginUserDirectoryInterface;
use Humdek\SurveyJsBundle\Entity\SurveyVersion;

/**
 * Who published each version, from the host user directory (C34): the name for
 * everyone, the email only when the host lets the caller read users. A version
 * stores the author's id only, so a name needs the host.
 */
final class SurveyVersionAuthors
{
    public function __construct(private readonly PluginUserDirectoryInterface $directory)
    {
    }

    /**
     * One directory call per {@see PluginUserDirectoryInterface::MAX_IDS} authors (in practice one).
     * A version without an author (system) or whose author the host no longer knows maps to null.
     *
     * @param array<SurveyVersion> $versions
     * @return array<int, array{id: int, name: string, email: ?string}|null> keyed by version id
     */
    public function forVersions(array $versions): array
    {
        $userIds = [];
        foreach ($versions as $version) {
            $userId = $version->getCreatedByUserId();
            if ($userId !== null) {
                $userIds[$userId] = $userId;
            }
        }
        $people = [];
        foreach (array_chunk(array_values($userIds), PluginUserDirectoryInterface::MAX_IDS) as $chunk) {
            $people += $this->directory->describe($chunk);
        }

        $authors = [];
        foreach ($versions as $version) {
            $userId = $version->getCreatedByUserId();
            $authors[(int) $version->getId()] = $userId === null ? null : ($people[$userId] ?? null);
        }

        return $authors;
    }
}
