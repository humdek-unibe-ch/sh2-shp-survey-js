<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use Humdek\SurveyJsBundle\Entity\Survey;

/**
 * One published version of a survey, as `res:surveyjs_survey:<id>@v<revision>`
 * names it. The live one is a copy on the survey; every version is kept in the
 * core revision journal ({@see SurveyHistory}).
 */
final class SurveyVersion
{
    private readonly \DateTimeImmutable $createdAt;

    /** @param array<string, mixed> $definition the SurveyJS JSON; empty in the list of versions */
    public function __construct(
        private readonly Survey $survey,
        private readonly int $revision,
        private readonly array $definition,
        private readonly ?int $createdByUserId = null,
        ?\DateTimeImmutable $createdAt = null,
    ) {
        $this->createdAt = $createdAt ?? new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
    }

    /** The live published version from the survey's copy, or null while unpublished. */
    public static function of(Survey $survey): ?self
    {
        $revision = $survey->getPublishedVersion();

        return $revision === null ? null : new self($survey, $revision, $survey->getPublishedDefinition() ?? []);
    }

    public function getSurvey(): Survey
    {
        return $this->survey;
    }

    public function getRevision(): int
    {
        return $this->revision;
    }

    /** @return array<string, mixed> */
    public function getDefinition(): array
    {
        return $this->definition;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getCreatedByUserId(): ?int
    {
        return $this->createdByUserId;
    }
}
