<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

/**
 * PHPStan stubs for the host classes the plugin uses.
 *
 * The plugin's CI runs PHPStan without the host repository
 * (`humdek-unibe-ch/tpfwb-backend`) on the autoload path, so every
 * host class the plugin imports is mirrored here: the plugin API (the
 * `App\Plugin\...` events and doors, plugins.md section 2a), the read side of
 * `DataQueryEngine`, and the public-section helpers. Only the public surface
 * the plugin calls is mirrored; keep it in sync with the host's
 * `src/Plugin/` and the classes named below.
 *
 * Loaded by `phpstan.neon.dist` (`bootstrapFiles`) and by the dev autoloader
 * for tests, never by a running Symfony kernel. Every stub is guarded, so the
 * real host class wins when it is loaded.
 */

namespace App\Plugin\Event {
    if (!\class_exists(LookupRegistryEvent::class, false)) {
        /**
         * Mirrors `App\Plugin\Event\LookupRegistryEvent::addContribution()`.
         */
        final class LookupRegistryEvent extends \Symfony\Contracts\EventDispatcher\Event
        {
            public function getFilterTypeCode(): ?string
            {
                return null;
            }

            /**
             * @param array<int, array{code: string, value: string, description?: string|null}> $entries
             */
            public function addContribution(
                string $pluginId,
                string $typeCode,
                string $ownership,
                array $entries,
            ): void {
                // stub
            }
        }
    }

    if (!\class_exists(PluginRealtimeTopicRegistryEvent::class, false)) {
        /**
         * Mirrors `App\Plugin\Event\PluginRealtimeTopicRegistryEvent::addTopic()`.
         */
        final class PluginRealtimeTopicRegistryEvent extends \Symfony\Contracts\EventDispatcher\Event
        {
            public function addTopic(
                string $pluginId,
                string $key,
                string $description,
                ?string $requiredPermission = null,
                ?string $payloadSchemaPath = null,
            ): void {
                // stub
            }
        }
    }

    if (!\class_exists(StyleRegistryEvent::class, false)) {
        /**
         * Mirrors `App\Plugin\Event\StyleRegistryEvent::addStyle()`.
         */
        final class StyleRegistryEvent extends \Symfony\Contracts\EventDispatcher\Event
        {
            public function addStyle(
                string $pluginId,
                string $name,
                string $description,
                string $category,
                bool $canHaveChildren,
            ): void {
                // stub
            }
        }
    }
}

namespace App\Plugin\Event {
    if (!\class_exists(DataAccessResourcesEvent::class, false)) {
        /** Mirrors the host event that lists a plugin's items on the role screen (C5). */
        final class DataAccessResourcesEvent extends \Symfony\Contracts\EventDispatcher\Event
        {
            /** @var array<int, array{id: int, name: string, description: string|null}> */
            private array $resources = [];

            public function __construct(public readonly string $resourceTypeCode)
            {
            }

            public function addResource(int $id, string $name, ?string $description = null): void
            {
                $this->resources[$id] = ['id' => $id, 'name' => $name, 'description' => $description];
            }

            /** @return list<array{id: int, name: string, description: string|null}> */
            public function getResources(): array
            {
                $resources = array_values($this->resources);
                usort($resources, static fn (array $a, array $b): int => strcasecmp($a['name'], $b['name']));

                return $resources;
            }
        }
    }
    if (!\class_exists(PluginRealtimePermissionEvent::class, false)) {
        /** Mirrors the host event that grants a user's stream its plugin topics. */
        final class PluginRealtimePermissionEvent extends \Symfony\Contracts\EventDispatcher\Event
        {
            /** @var list<string> */
            private array $allowed = [];

            public function __construct(public readonly \App\Entity\User $user)
            {
            }

            public function allowTopic(string $topicIri): void
            {
                $this->allowed[] = $topicIri;
            }

            public function denyTopic(string $topicIri): void
            {
            }

            /** @return array<int, string> */
            public function getAllowedTopicIris(): array
            {
                return $this->allowed;
            }
        }
    }
}

namespace App\Plugin\Realtime {
    if (!\interface_exists(PluginRealtimePublisherInterface::class, false)) {
        interface PluginRealtimePublisherInterface
        {
            /**
             * @param array<string, mixed> $payload
             * @param array<string, mixed> $options
             */
            public function publish(string $pluginId, string $topicKey, array $payload, array $options = []): void;

            /** @param array<string, string|int> $topicParams */
            public function resolveTopicIri(string $pluginId, string $topicKey, array $topicParams = []): string;
        }
    }
}

namespace App\Plugin\Health {
    if (!\interface_exists(PluginHealthCheckInterface::class, false)) {
        interface PluginHealthCheckInterface
        {
            public function getPluginId(): string;

            /**
             * @return array{
             *   status: 'ok'|'warning'|'failed',
             *   subchecks: list<array{name: string, status: 'ok'|'warning'|'failed', message: string, metadata?: array<string, mixed>}>,
             *   metadata?: array<string, mixed>
             * }
             */
            public function runHealthCheck(): array;
        }
    }
}

namespace App\Plugin\Settings {
    if (!\interface_exists(PluginSettingsInterface::class, false)) {
        /** Mirrors the host plugin settings (C14). */
        interface PluginSettingsInterface
        {
            public function get(string $pluginId, string $key): string|int|float|bool|null;
        }
    }
}

namespace App\Plugin\Access {
    if (!\interface_exists(PluginCallerInterface::class, false)) {
        /** Mirrors the host's "who is calling" door (C33). */
        interface PluginCallerInterface
        {
            public function userId(): ?int;

            public function userPublicId(): ?string;

            public function timezone(): \DateTimeZone;

            public function holds(string $pluginId, string $permission): bool;
        }
    }
}

namespace App\Plugin\Resource {
    if (!\interface_exists(PluginResourceServiceInterface::class, false)) {
        /** Mirrors the host resource hooks (C3, C19). */
        interface PluginResourceServiceInterface
        {
            public function changed(string $type, int $id, bool $published): void;

            public function deleted(string $type, int $id): void;

            public function grantCreator(string $createPermission, string $type, int $id): void;

            /**
             * @param list<int> $ids
             * @return array<int, array{can_view: bool, can_update: bool, can_delete: bool}>
             */
            public function rightsFor(string $type, array $ids, int $userId): array;

            public function pinnedVersion(int $userId, int $dataTableId, string $type, int $id): ?int;
        }
    }
}

namespace App\Plugin\Revision {
    if (!\interface_exists(PluginRevisionJournalInterface::class, false)) {
        /** Plugin-side stub of the host's revision journal (contract C8). */
        interface PluginRevisionJournalInterface
        {
            /** @param array<string, mixed> $snapshot */
            public function recordVersion(string $type, int $id, array $snapshot, ?string $label = null): int;

            public function currentVersion(string $type, int $id): int;

            /** @return array<string, mixed>|null */
            public function stateAt(string $type, int $id, int $version): ?array;

            /** @return array{items: list<array<string, mixed>>, total: int, page: int, page_size: int} */
            public function history(string $type, int $id, int $page = 1, int $pageSize = 20): array;

            public function markDeleted(string $type, int $id): int;

            public function restore(string $type, int $id): int;
        }
    }
}

namespace App\Plugin\Data {
    if (!\interface_exists(PluginDataTableInterface::class, false)) {
        /** Mirrors the host door to a plugin's own data tables (C31). */
        interface PluginDataTableInterface
        {
            public function ensure(string $pluginId, string $tableName, string $displayName, ?string $grantEditorsOfType = null, ?int $grantEditorsOfId = null): int;

            public function findId(string $pluginId, string $tableName): ?int;

            /** @return list<string> */
            public function columnNames(string $pluginId, string $tableName): array;

            /** @param list<string> $fieldKeys */
            public function markFileColumns(string $pluginId, string $tableName, array $fieldKeys): void;

            public function delete(string $pluginId, string $tableName): void;

            public function restore(string $pluginId, int $tableId): void;

            /** @return array{can_view: bool, can_update: bool, can_delete: bool} */
            public function rightsOn(string $pluginId, string $tableName, int $userId): array;

            public function isReservedColumnKey(string $fieldKey): bool;
        }
    }
    if (!\interface_exists(PluginRecordFilesInterface::class, false)) {
        /** Mirrors the host door to the files of a plugin's records (C32). */
        interface PluginRecordFilesInterface
        {
            public function store(string $pluginId, string $tableName, int $recordId, string $fieldKey, \Symfony\Component\HttpFoundation\File\UploadedFile $file): string;

            public function belongsToRecord(string $pluginId, string $tableName, int $recordId, string $key): bool;

            public function isFileKey(string $value): bool;

            /** @return list<string> */
            public function keysIn(?string $value): array;

            public function nameOf(string $key): string;

            public function download(string $pluginId, string $key): ?\Symfony\Component\HttpFoundation\Response;
        }
    }
}

namespace App\Plugin\Users {
    if (!\interface_exists(PluginRecordWriterInterface::class, false)) {
        /** Mirrors the host record writer (C20). */
        interface PluginRecordWriterInterface
        {
            public const SYSTEM_ACTOR = 0;

            /**
             * @param array<string, mixed> $data
             * @param array<string, string> $columnLabels
             */
            public function saveFor(string $pluginId, int $ownerUserId, int $actorUserId, string $tableName, array $data, ?string $contentRef = null, ?int $recordId = null, ?int $expectedVersion = null, ?string $randomSeed = null, ?\App\Service\CMS\Effective\PublicSectionScope $section = null, array $columnLabels = [], ?string $prompt = null): int;

            /**
             * @param array<string, mixed> $data
             * @param array<string, string> $columnLabels
             */
            public function saveWithoutOwner(string $pluginId, string $tableName, array $data, ?string $contentRef = null, ?int $recordId = null, ?int $expectedVersion = null, ?string $randomSeed = null, ?\App\Service\CMS\Effective\PublicSectionScope $section = null, array $columnLabels = []): int;

            public function deleteRecord(string $pluginId, int $actorUserId, string $tableName, int $recordId): void;
        }
    }
    if (!\interface_exists(PluginUserDirectoryInterface::class, false)) {
        /** Mirrors the host user directory (C34): names for every user found, emails only for a caller who may read users. */
        interface PluginUserDirectoryInterface
        {
            public const MAX_IDS = 1000;

            /**
             * @param list<int> $userIds
             * @return array<int, array{id: int, name: string, email: ?string}>
             */
            public function describe(array $userIds): array;
        }
    }
}

namespace App\Entity {
    if (!\class_exists(User::class, false)) {
        class User
        {
            public function getId(): ?int
            {
                return null;
            }
        }
    }
    if (!\class_exists(Page::class, false)) {
        class Page
        {
        }
    }
}

namespace App\Exception {
    if (!\class_exists(ServiceException::class, false)) {
        /**
         * Mirrors the host service exception the doors throw: the message is the answer's `error` code, the code
         * the HTTP status; a visitor text is a catalogue key (`keyed`), an admin text a fixed English text (`withText`).
         */
        class ServiceException extends \Exception
        {
            public const CODE_PATTERN = '/^[a-z][a-z0-9_]{0,63}$/';

            /** @var array<string, mixed>|null */
            private ?array $data;

            /** @var array<string, mixed> */
            private array $messageParams;

            /**
             * @param array<string, mixed>|null $data
             * @param array<string, mixed> $messageParams
             */
            public function __construct(
                string $message,
                int $code = 400,
                ?array $data = null,
                private readonly ?string $messageKey = null,
                array $messageParams = [],
                private readonly ?string $text = null,
            ) {
                self::assertCode($message);
                parent::__construct($message, $code);
                $this->data = $data;
                $this->messageParams = $messageParams;
            }

            /**
             * @param array<string, mixed>|null $data
             * @param array<string, mixed> $messageParams
             */
            public static function keyed(string $error, string $messageKey, int $code = 400, ?array $data = null, array $messageParams = []): self
            {
                return new self($error, $code, $data, $messageKey, $messageParams);
            }

            /** @param array<string, mixed>|null $data */
            public static function withText(string $error, string $text, int $code = 400, ?array $data = null): self
            {
                return new self($error, $code, $data, null, [], $text);
            }

            /** @return array<string, mixed>|null */
            public function getData(): ?array
            {
                return $this->data;
            }

            public function getMessageKey(): ?string
            {
                return $this->messageKey;
            }

            /** @return array<string, mixed> */
            public function getMessageParams(): array
            {
                return $this->messageParams;
            }

            public function getText(): ?string
            {
                return $this->text;
            }

            public function displayText(): string
            {
                return $this->text ?? $this->getMessage();
            }

            public static function assertCode(string $error): void
            {
                if (preg_match(self::CODE_PATTERN, $error) !== 1) {
                    throw new \InvalidArgumentException(sprintf('A ServiceException carries a code, not a sentence: "%s"', $error));
                }
            }
        }
    }
}

namespace App\Service\Core {
    if (!\class_exists(InterpolationService::class, false)) {
        class InterpolationService
        {
            /**
             * @param array<array-key, mixed> $contentArray
             * @param array<array-key, mixed> ...$dataArrays
             * @return array<array-key, mixed>
             */
            public function interpolateArray(array $contentArray, array ...$dataArrays): array
            {
                return $contentArray;
            }
        }
    }
}

namespace App\Service\CMS\DataQuery {
    if (!\class_exists(DataFilter::class, false)) {
        final class DataFilter
        {
            public const OP_EQ = 'eq';
            public const OP_GTE = 'gte';
            public const OP_LTE = 'lte';
            public const OP_IN = 'in';

            public function __construct(
                public string $column,
                public string $operator,
                public mixed $value = null,
                public ?string $valueType = null,
            ) {
            }
        }
    }
    if (!\class_exists(DataFilterGroup::class, false)) {
        final class DataFilterGroup
        {
            public const MODE_AND = 'and';

            /**
             * @param list<DataFilter|DataFilterGroup> $children
             */
            public function __construct(
                public string $mode = self::MODE_AND,
                public array $children = [],
            ) {
            }
        }
    }
    if (!\class_exists(DataSort::class, false)) {
        final class DataSort
        {
            public const ASC = 'asc';
            public const DESC = 'desc';

            public function __construct(
                public string $column,
                public string $direction = self::ASC,
            ) {
            }
        }
    }
    if (!\class_exists(DataQuery::class, false)) {
        /** Mirrors the host data query (named arguments the store passes). */
        final class DataQuery
        {
            /**
             * @param list<DataSort> $sorts
             * @param list<string>|null $columns
             * @param array<string, string> $optionalColumns
             */
            public ?string $publicId = null;

            public function __construct(
                public int $tableId,
                public string $ownerScope = 'any',
                public ?int $userId = null,
                public DataFilterGroup $filter = new DataFilterGroup(),
                public mixed $search = null,
                public array $sorts = [],
                public ?int $limit = 50,
                public int $offset = 0,
                public ?array $columns = null,
                public bool $excludeDeleted = true,
                public int $languageId = 1,
                public bool $allLanguages = false,
                public string $timezone = 'UTC',
                public bool $withTotal = false,
                public array $optionalColumns = [],
            ) {
            }

            public static function forPublicRecord(int $tableId, string $publicId): self
            {
                $query = new self(tableId: $tableId, limit: 1);
                $query->publicId = $publicId;

                return $query;
            }
        }
    }
    if (!\class_exists(DataQueryResult::class, false)) {
        final class DataQueryResult
        {
            /**
             * @param list<array<string, mixed>> $rows
             */
            public function __construct(
                public array $rows,
                public ?int $total,
            ) {
            }
        }
    }
    if (!\class_exists(DataQueryEngine::class, false)) {
        /** Mirrors the host read path for data tables (rule 2.7). */
        class DataQueryEngine
        {
            public function run(DataQuery $query): DataQueryResult
            {
                return new DataQueryResult([], null);
            }

            /** @return array<string, mixed>|null */
            public function first(DataQuery $query): ?array
            {
                return $this->run($query)->rows[0] ?? null;
            }
        }
    }
}

namespace App\Service\CMS\Effective {
    if (!\class_exists(PublicSectionScope::class, false)) {
        /** Mirrors the host scope of a public section (H4). */
        final class PublicSectionScope
        {
            /**
             * @param array<string, array<int, string>> $fields
             */
            public function __construct(
                public readonly \App\Entity\Page $page,
                public readonly object $effective,
                public readonly int $sectionId,
                public readonly array $fields,
            ) {
            }

            public function field(string $name, int $languageId = 1): string
            {
                return '';
            }
        }
    }
    if (!\class_exists(PublicSectionAccessService::class, false)) {
        /** Mirrors the host check "may this caller use section S of page P" (H4, H1). */
        class PublicSectionAccessService
        {
            public function forSection(int $pageId, int $sectionId, string $styleName, bool $preview = false): PublicSectionScope
            {
                throw new \LogicException('stub');
            }

            /**
             * @param array<string, string> $routeParams
             * @return array<array-key, mixed>
             */
            public function variables(PublicSectionScope $scope, int $languageId, array $routeParams = []): array
            {
                return [];
            }
        }
    }
}

namespace App\Service\Core {
    if (!\class_exists(ApiResponseFormatter::class, false)) {
        /** Mirrors the host envelope builder (`status`, `message`, `error`, `logged_in`, `meta`, `data`). */
        class ApiResponseFormatter
        {
            public function formatSuccess(mixed $data = null, ?string $responseSchemaName = null, int $status = 200, bool $isLoggedIn = false, bool $skipNormalization = false): \Symfony\Component\HttpFoundation\JsonResponse
            {
                return new \Symfony\Component\HttpFoundation\JsonResponse(['status' => $status, 'message' => 'OK', 'error' => null, 'logged_in' => $isLoggedIn, 'meta' => [], 'data' => $data], $status);
            }

            /**
             * `$error` is a code (`ServiceException::CODE_PATTERN`); `message` is the catalogue text of
             * `$messageKey`, else `$message` (the stub answers the key itself, as the host does for a missing text).
             *
             * @param list<string>|null $validationErrors
             * @param array<string, mixed> $meta
             * @param array<string, mixed> $messageParams
             */
            public function formatError(string $error, int $status = 400, mixed $data = null, ?array $validationErrors = null, array $meta = [], ?string $message = null, ?string $messageKey = null, array $messageParams = []): \Symfony\Component\HttpFoundation\JsonResponse
            {
                \App\Exception\ServiceException::assertCode($error);

                return new \Symfony\Component\HttpFoundation\JsonResponse(['status' => $status, 'message' => $messageKey ?? $message ?? 'Error', 'error' => $error, 'logged_in' => false, 'meta' => $meta + ['message_key' => $messageKey], 'data' => $data, 'validation' => $validationErrors], $status);
            }
        }
    }
}
