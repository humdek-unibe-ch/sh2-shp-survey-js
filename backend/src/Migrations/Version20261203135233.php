<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Migrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Survey versions move to the core revision journal (C8) and a deleted survey
 * is only marked. The live copy of the published definition goes onto the
 * survey. Before 1.0 no data is migrated (rule 8.4): `survey_versions` is
 * dropped as it is, and a survey is published again to get its live copy.
 */
final class Version20261203135233 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'tpfwb-pl-survey_js: live copy and deleted mark on surveys; drop survey_versions, the versions live in the core revision journal.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE surveys
                ADD published_definition JSON DEFAULT NULL,
                ADD published_version INT DEFAULT NULL,
                ADD deleted_at DATETIME DEFAULT NULL COMMENT '(DC2Type:datetime_immutable)',
                ADD deleted_data_table_id INT DEFAULT NULL
        SQL);
        $this->addSql('ALTER TABLE surveys DROP FOREIGN KEY fk_surveys_current_survey_versions');
        $this->addSql('ALTER TABLE surveys DROP COLUMN id_current_survey_versions');
        $this->addSql('DROP TABLE survey_versions');
    }

    /** Brings back the empty `survey_versions` table; the versions stay in the journal. */
    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE survey_versions (
                id INT AUTO_INCREMENT NOT NULL,
                id_surveys INT NOT NULL,
                revision INT NOT NULL,
                definition JSON NOT NULL,
                created_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                id_created_by_users INT DEFAULT NULL,
                definition_sha256 VARCHAR(64) NOT NULL,
                INDEX idx_survey_versions_surveys (id_surveys),
                UNIQUE INDEX uq_survey_versions_surveys_revision (id_surveys, revision),
                CONSTRAINT pk_survey_versions PRIMARY KEY (id),
                CONSTRAINT fk_survey_versions_surveys
                    FOREIGN KEY (id_surveys) REFERENCES surveys (id) ON DELETE CASCADE
            ) DEFAULT CHARACTER SET utf8mb4 ENGINE = InnoDB
        SQL);
        $this->addSql('ALTER TABLE surveys ADD id_current_survey_versions INT DEFAULT NULL');
        $this->addSql(<<<'SQL'
            ALTER TABLE surveys
                ADD CONSTRAINT fk_surveys_current_survey_versions
                    FOREIGN KEY (id_current_survey_versions)
                    REFERENCES survey_versions (id) ON DELETE SET NULL
        SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE surveys
                DROP COLUMN published_definition,
                DROP COLUMN published_version,
                DROP COLUMN deleted_at,
                DROP COLUMN deleted_data_table_id
        SQL);
    }
}
