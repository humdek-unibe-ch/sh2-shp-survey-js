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
 * SurveyJS plugin — install migration: the plugin's own tables only.
 *
 * Plugin-owned tables:
 *   - `surveys`                   survey aggregate root + draft columns.
 *   - `survey_versions`           immutable definition snapshots.
 *   - `survey_runs`               submission metadata, FK into core `data_rows`,
 *                                 carries `visitor_id` for anonymous once-per-user.
 *   - `survey_answer_links`       per-question link into core `data_cells`.
 *   - `survey_response_drafts`    cross-device per-page autosave drafts.
 *   - `survey_files`              private file uploads (GPX / mic / image).
 *
 * Nothing is written to core catalogue tables here (rule 7.8): the style
 * group, field types, fields, styles and their field links, permissions,
 * lookups and API routes are declared in `plugin.json` and written by the
 * host (`PluginCatalogueSynchronizer`, `PluginApiRouteSynchronizer`).
 *
 * All names follow host AGENTS.md DB rules: plural lowercase_snake_case
 * tables, `id_<plural_target_table>` foreign keys,
 * `pk_/fk_/idx_/uq_<table>_<column>` constraint names.
 *
 * `down()` drops only the plugin-owned tables. Existing core data is
 * untouched.
 */
final class Version20260522063620 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'tpfwb-pl-survey_js install — plugin-owned tables (surveys, survey_versions, survey_runs, survey_answer_links, survey_response_drafts, survey_files).';
    }

    public function up(Schema $schema): void
    {
        $this->createPluginTables();
    }

    public function down(Schema $schema): void
    {
        // Only the plugin's own tables: the catalogue rows are core rows,
        // which the host removes by `id_plugins` on uninstall and purge.
        $this->addSql('DROP TABLE IF EXISTS survey_files');
        $this->addSql('DROP TABLE IF EXISTS survey_response_drafts');
        $this->addSql('ALTER TABLE surveys DROP FOREIGN KEY fk_surveys_current_survey_versions');
        $this->addSql('DROP TABLE IF EXISTS survey_answer_links');
        $this->addSql('DROP TABLE IF EXISTS survey_runs');
        $this->addSql('DROP TABLE IF EXISTS survey_versions');
        $this->addSql('DROP TABLE IF EXISTS surveys');
    }

    private function createPluginTables(): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE surveys (
                id INT AUTO_INCREMENT NOT NULL,
                survey_id VARCHAR(100) NOT NULL,
                name VARCHAR(255) NOT NULL,
                theme_code VARCHAR(64) DEFAULT NULL,
                archived TINYINT(1) NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                updated_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                draft_definition JSON DEFAULT NULL,
                draft_definition_sha256 VARCHAR(64) DEFAULT NULL,
                draft_updated_at DATETIME DEFAULT NULL COMMENT '(DC2Type:datetime_immutable)',
                draft_updated_by_user_id INT DEFAULT NULL,
                id_current_survey_versions INT DEFAULT NULL,
                UNIQUE INDEX uq_surveys_survey_id (survey_id),
                INDEX idx_surveys_survey_id (survey_id),
                INDEX idx_surveys_draft_updated_at (draft_updated_at),
                CONSTRAINT pk_surveys PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 ENGINE = InnoDB
        SQL);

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
            ALTER TABLE surveys
                ADD CONSTRAINT fk_surveys_current_survey_versions
                    FOREIGN KEY (id_current_survey_versions)
                    REFERENCES survey_versions (id) ON DELETE SET NULL
        SQL);

        $this->addSql(<<<'SQL'
            CREATE TABLE survey_runs (
                id INT AUTO_INCREMENT NOT NULL,
                response_id VARCHAR(100) NOT NULL,
                id_surveys INT NOT NULL,
                id_survey_versions INT NOT NULL,
                id_users INT DEFAULT NULL,
                visitor_id VARCHAR(64) DEFAULT NULL,
                id_data_rows INT DEFAULT NULL,
                status VARCHAR(32) NOT NULL,
                started_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                completed_at DATETIME DEFAULT NULL COMMENT '(DC2Type:datetime_immutable)',
                progress JSON DEFAULT NULL,
                UNIQUE INDEX uq_survey_runs_response_id (response_id),
                INDEX idx_survey_runs_response_id (response_id),
                INDEX idx_survey_runs_surveys (id_surveys),
                INDEX idx_survey_runs_survey_versions (id_survey_versions),
                INDEX idx_survey_runs_data_rows (id_data_rows),
                INDEX idx_survey_runs_users (id_users),
                INDEX idx_survey_runs_surveys_visitor (id_surveys, visitor_id),
                CONSTRAINT pk_survey_runs PRIMARY KEY (id),
                CONSTRAINT fk_survey_runs_surveys
                    FOREIGN KEY (id_surveys) REFERENCES surveys (id) ON DELETE CASCADE,
                CONSTRAINT fk_survey_runs_survey_versions
                    FOREIGN KEY (id_survey_versions) REFERENCES survey_versions (id) ON DELETE CASCADE
            ) DEFAULT CHARACTER SET utf8mb4 ENGINE = InnoDB
        SQL);

        $this->addSql(<<<'SQL'
            CREATE TABLE survey_answer_links (
                id INT AUTO_INCREMENT NOT NULL,
                id_survey_runs INT NOT NULL,
                question_name VARCHAR(191) NOT NULL,
                question_type VARCHAR(64) NOT NULL,
                answer_value LONGTEXT NOT NULL,
                sanitized_html TINYINT(1) NOT NULL DEFAULT 0,
                INDEX idx_survey_answer_links_survey_runs (id_survey_runs),
                UNIQUE INDEX uq_survey_answer_links_survey_runs_question_name (id_survey_runs, question_name),
                CONSTRAINT pk_survey_answer_links PRIMARY KEY (id),
                CONSTRAINT fk_survey_answer_links_survey_runs
                    FOREIGN KEY (id_survey_runs) REFERENCES survey_runs (id) ON DELETE CASCADE
            ) DEFAULT CHARACTER SET utf8mb4 ENGINE = InnoDB
        SQL);

        $this->addSql(<<<'SQL'
            CREATE TABLE survey_response_drafts (
                id INT AUTO_INCREMENT NOT NULL,
                response_id VARCHAR(100) NOT NULL,
                id_surveys INT NOT NULL,
                id_survey_versions INT NOT NULL,
                id_users INT DEFAULT NULL,
                visitor_id VARCHAR(64) DEFAULT NULL,
                payload JSON NOT NULL,
                page_no INT NOT NULL DEFAULT 0,
                last_saved_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                created_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                expires_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                UNIQUE INDEX uq_survey_drafts_response_id (response_id),
                INDEX idx_survey_drafts_surveys (id_surveys),
                INDEX idx_survey_drafts_surveys_users (id_surveys, id_users),
                INDEX idx_survey_drafts_surveys_visitor (id_surveys, visitor_id),
                INDEX idx_survey_drafts_expires_at (expires_at),
                CONSTRAINT pk_survey_response_drafts PRIMARY KEY (id),
                CONSTRAINT fk_survey_drafts_surveys
                    FOREIGN KEY (id_surveys) REFERENCES surveys (id) ON DELETE CASCADE,
                CONSTRAINT fk_survey_drafts_survey_versions
                    FOREIGN KEY (id_survey_versions) REFERENCES survey_versions (id) ON DELETE CASCADE
            ) DEFAULT CHARACTER SET utf8mb4 ENGINE = InnoDB
        SQL);

        $this->addSql(<<<'SQL'
            CREATE TABLE survey_files (
                id INT AUTO_INCREMENT NOT NULL,
                id_surveys INT NOT NULL,
                id_survey_runs INT DEFAULT NULL,
                id_survey_response_drafts INT DEFAULT NULL,
                response_id VARCHAR(100) NOT NULL,
                question_name VARCHAR(191) NOT NULL,
                original_filename VARCHAR(255) NOT NULL,
                mime_type VARCHAR(128) NOT NULL,
                size_bytes INT NOT NULL,
                storage_path VARCHAR(512) NOT NULL,
                sha256 VARCHAR(64) NOT NULL,
                uploaded_at DATETIME NOT NULL COMMENT '(DC2Type:datetime_immutable)',
                uploaded_by_user_id INT DEFAULT NULL,
                uploaded_by_visitor_id VARCHAR(64) DEFAULT NULL,
                INDEX idx_survey_files_response_id (response_id),
                INDEX idx_survey_files_survey_runs (id_survey_runs),
                INDEX idx_survey_files_survey_drafts (id_survey_response_drafts),
                INDEX idx_survey_files_sha256 (sha256),
                CONSTRAINT pk_survey_files PRIMARY KEY (id),
                CONSTRAINT fk_survey_files_surveys
                    FOREIGN KEY (id_surveys) REFERENCES surveys (id) ON DELETE CASCADE,
                CONSTRAINT fk_survey_files_survey_runs
                    FOREIGN KEY (id_survey_runs) REFERENCES survey_runs (id) ON DELETE SET NULL,
                CONSTRAINT fk_survey_files_survey_response_drafts
                    FOREIGN KEY (id_survey_response_drafts) REFERENCES survey_response_drafts (id) ON DELETE SET NULL
            ) DEFAULT CHARACTER SET utf8mb4 ENGINE = InnoDB
        SQL);
    }
}
