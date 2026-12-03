<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Entity;

use DateTimeImmutable;
use Doctrine\ORM\Mapping as ORM;
use Humdek\SurveyJsBundle\Repository\SurveyRepository;
use Humdek\SurveyJsBundle\Service\SurveyVersion;

/**
 * A survey owned by the plugin: its draft and the live copy of its published
 * definition. Every published version is in the core revision journal
 * ({@see \Humdek\SurveyJsBundle\Service\SurveyHistory}). Its responses are
 * rows of the core data table `sh2_surveyjs_<survey id>`. A deleted survey is
 * only marked and can be restored.
 */
#[ORM\Entity(repositoryClass: SurveyRepository::class)]
#[ORM\Table(name: 'surveys')]
#[ORM\Index(columns: ['survey_id'], name: 'idx_surveys_survey_id')]
class Survey
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: 'integer')]
    private ?int $id = null;

    #[ORM\Column(name: 'survey_id', type: 'string', length: 100, unique: true)]
    private string $surveyId;

    #[ORM\Column(type: 'string', length: 255)]
    private string $name;

    #[ORM\Column(name: 'theme_code', type: 'string', length: 64, nullable: true)]
    private ?string $themeCode = null;

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    private bool $archived = false;

    #[ORM\Column(name: 'created_at', type: 'datetime_immutable')]
    private DateTimeImmutable $createdAt;

    #[ORM\Column(name: 'updated_at', type: 'datetime_immutable')]
    private DateTimeImmutable $updatedAt;

    /** @var array<string, mixed>|null */
    #[ORM\Column(name: 'draft_definition', type: 'json', nullable: true)]
    private ?array $draftDefinition = null;

    #[ORM\Column(name: 'draft_definition_sha256', type: 'string', length: 64, nullable: true)]
    private ?string $draftDefinitionSha256 = null;

    #[ORM\Column(name: 'draft_updated_at', type: 'datetime_immutable', nullable: true)]
    private ?DateTimeImmutable $draftUpdatedAt = null;

    #[ORM\Column(name: 'draft_updated_by_user_id', type: 'integer', nullable: true)]
    private ?int $draftUpdatedByUserId = null;

    /** @var array<string, mixed>|null what participants get; a copy, so live reads never read the journal */
    #[ORM\Column(name: 'published_definition', type: 'json', nullable: true)]
    private ?array $publishedDefinition = null;

    #[ORM\Column(name: 'published_version', type: 'integer', nullable: true)]
    private ?int $publishedVersion = null;

    /**
     * Versions published before 0.4.0, see {@see \Humdek\SurveyJsBundle\Service\SurveyHistory}.
     *
     * @var list<array{revision: int, created_at: string, created_by: int|null, definition?: array<string, mixed>}>|null
     */
    #[ORM\Column(name: 'legacy_versions', type: 'json', nullable: true)]
    private ?array $legacyVersions = null;

    #[ORM\Column(name: 'deleted_at', type: 'datetime_immutable', nullable: true)]
    private ?DateTimeImmutable $deletedAt = null;

    /** The answers' data table marked deleted together with the survey; a restore brings exactly that one back. */
    #[ORM\Column(name: 'deleted_data_table_id', type: 'integer', nullable: true)]
    private ?int $deletedDataTableId = null;

    /**
     * @param array<string, mixed> $draftDefinition
     */
    public function __construct(string $name, string $surveyId, array $draftDefinition = [])
    {
        $this->name = $name;
        $this->surveyId = $surveyId;
        $this->createdAt = new DateTimeImmutable('now', new \DateTimeZone('UTC'));
        $this->updatedAt = $this->createdAt;
        $this->setDraftDefinition($draftDefinition, null);
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getSurveyId(): string
    {
        return $this->surveyId;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function setName(string $name): self
    {
        $this->name = $name;
        $this->touch();
        return $this;
    }

    public function getThemeCode(): ?string
    {
        return $this->themeCode;
    }

    public function setThemeCode(?string $themeCode): self
    {
        $this->themeCode = $themeCode;
        $this->touch();
        return $this;
    }

    public function isArchived(): bool
    {
        return $this->archived;
    }

    public function setArchived(bool $archived): self
    {
        $this->archived = $archived;
        $this->touch();
        return $this;
    }

    /** The version participants get, from the live copy; null while unpublished. Its date and author are in the history. */
    public function getCurrentVersion(): ?SurveyVersion
    {
        return $this->publishedVersion === null ? null : new SurveyVersion($this, $this->publishedVersion, $this->publishedDefinition ?? []);
    }

    public function setCurrentVersion(SurveyVersion $version): self
    {
        $this->publishedVersion = $version->getRevision();
        $this->publishedDefinition = $version->getDefinition();
        $this->touch();
        return $this;
    }

    /** @return array<int, array{created_at: string, created_by: int|null, definition: array<string, mixed>|null}> by version, oldest first */
    public function getLegacyVersions(): array
    {
        $versions = [];
        foreach ($this->legacyVersions ?? [] as $entry) {
            $versions[$entry['revision']] = ['created_at' => $entry['created_at'], 'created_by' => $entry['created_by'], 'definition' => $entry['definition'] ?? null];
        }
        ksort($versions);
        return $versions;
    }

    /** Once they are in the journal, only their date and author stay here. */
    public function forgetLegacyDefinitions(): void
    {
        if ($this->legacyVersions !== null) {
            $this->legacyVersions = array_map(
                static fn (array $entry): array => ['revision' => $entry['revision'], 'created_at' => $entry['created_at'], 'created_by' => $entry['created_by']],
                $this->legacyVersions,
            );
        }
    }

    public function isDeleted(): bool
    {
        return $this->deletedAt !== null;
    }

    public function getDeletedAt(): ?DateTimeImmutable
    {
        return $this->deletedAt;
    }

    public function getDeletedDataTableId(): ?int
    {
        return $this->deletedDataTableId;
    }

    public function markDeleted(?int $dataTableId): void
    {
        $this->deletedAt = new DateTimeImmutable('now', new \DateTimeZone('UTC'));
        $this->deletedDataTableId = $dataTableId;
    }

    public function restore(): void
    {
        $this->deletedAt = null;
        $this->deletedDataTableId = null;
        $this->touch();
    }

    /** @return array<string, mixed>|null */
    public function getDraftDefinition(): ?array
    {
        return $this->draftDefinition;
    }

    /**
     * @param array<string, mixed> $definition
     */
    public function setDraftDefinition(array $definition, ?int $userId): self
    {
        $this->draftDefinition = $definition;
        $this->draftDefinitionSha256 = self::hashDefinition($definition);
        $this->draftUpdatedAt = new DateTimeImmutable('now', new \DateTimeZone('UTC'));
        $this->draftUpdatedByUserId = $userId;
        $this->touch();
        return $this;
    }

    public function getDraftDefinitionSha256(): ?string
    {
        return $this->draftDefinitionSha256;
    }

    public function getDraftUpdatedAt(): ?DateTimeImmutable
    {
        return $this->draftUpdatedAt;
    }

    public function getDraftUpdatedByUserId(): ?int
    {
        return $this->draftUpdatedByUserId;
    }

    public function getCreatedAt(): DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getUpdatedAt(): DateTimeImmutable
    {
        return $this->updatedAt;
    }

    private function touch(): void
    {
        $this->updatedAt = new DateTimeImmutable('now', new \DateTimeZone('UTC'));
    }

    /**
     * @param array<string, mixed> $definition
     */
    public static function hashDefinition(array $definition): string
    {
        return hash('sha256', json_encode($definition, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '');
    }
}
