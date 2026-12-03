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
 * survey. A migration may not write the journal, so the old versions wait in
 * `legacy_versions` until `SurveyHistory` records them under the same numbers.
 */
final class Version20261203135233 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'sh2-shp-survey-js: live copy and deleted mark on surveys; drop survey_versions, the versions live in the core revision journal.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE surveys
                ADD published_definition JSON DEFAULT NULL,
                ADD published_version INT DEFAULT NULL,
                ADD legacy_versions JSON DEFAULT NULL,
                ADD deleted_at DATETIME DEFAULT NULL COMMENT '(DC2Type:datetime_immutable)',
                ADD deleted_data_table_id INT DEFAULT NULL
        SQL);
        $this->addSql(<<<'SQL'
            UPDATE surveys s
                INNER JOIN survey_versions v ON v.id = s.id_current_survey_versions
                SET s.published_definition = v.definition, s.published_version = v.revision
        SQL);
        $this->addSql(<<<'SQL'
            UPDATE surveys s SET s.legacy_versions = (
                SELECT JSON_ARRAYAGG(JSON_OBJECT(
                    'revision', v.revision,
                    'definition', v.definition,
                    'created_at', DATE_FORMAT(v.created_at, '%Y-%m-%d %H:%i:%s'),
                    'created_by', v.id_created_by_users
                ))
                FROM survey_versions v WHERE v.id_surveys = s.id
            )
        SQL);
        $this->addSql('ALTER TABLE surveys DROP FOREIGN KEY fk_surveys_current_survey_versions');
        $this->addSql('ALTER TABLE surveys DROP COLUMN id_current_survey_versions');
        $this->addSql('DROP TABLE survey_versions');
    }

    /** Brings back the published version of each survey only; the other versions stay in the journal. */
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
        $this->addSql(<<<'SQL'
            INSERT INTO survey_versions (id_surveys, revision, definition, created_at, definition_sha256)
                SELECT id, published_version, published_definition, updated_at, SHA2(published_definition, 256)
                FROM surveys WHERE published_version IS NOT NULL
        SQL);
        $this->addSql('ALTER TABLE surveys ADD id_current_survey_versions INT DEFAULT NULL');
        $this->addSql('UPDATE surveys s INNER JOIN survey_versions v ON v.id_surveys = s.id SET s.id_current_survey_versions = v.id');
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
                DROP COLUMN legacy_versions,
                DROP COLUMN deleted_at,
                DROP COLUMN deleted_data_table_id
        SQL);
    }
}
