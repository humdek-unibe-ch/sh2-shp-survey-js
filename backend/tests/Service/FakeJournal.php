<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Service;

use App\Plugin\Revision\PluginRevisionJournalInterface;

/** The host's revision journal in memory, with its rules for numbers: an unchanged state gets none, a delete and a restore each get one. */
final class FakeJournal implements PluginRevisionJournalInterface
{
    /** @var array<int, list<array{operation: string, state: array<string, mixed>}>> */
    public array $entries = [];

    public function recordVersion(string $type, int $id, array $snapshot, ?string $label = null): int
    {
        $newest = $this->newest($id);
        if (($newest['operation'] ?? null) === 'mark_deleted') {
            throw new \LogicException('marked deleted');
        }
        if ($newest !== null && $newest['state'] === $snapshot) {
            return $this->currentVersion($type, $id);
        }

        return $this->append($id, $newest === null ? 'create' : 'update', $snapshot);
    }

    public function currentVersion(string $type, int $id): int
    {
        return count($this->entries[$id] ?? []);
    }

    public function stateAt(string $type, int $id, int $version): ?array
    {
        return $this->entries[$id][$version - 1]['state'] ?? null;
    }

    public function history(string $type, int $id, int $page = 1, int $pageSize = 20): array
    {
        $items = [];
        foreach ($this->entries[$id] ?? [] as $index => $entry) {
            $items[] = ['version' => $index + 1, 'operation' => $entry['operation'], 'created_at' => '2026-12-03T10:00:00+00:00', 'actor' => ['id' => 5, 'name' => 'Ada Admin']];
        }
        $items = array_reverse($items);

        return ['items' => array_slice($items, ($page - 1) * $pageSize, $pageSize), 'total' => count($items), 'page' => $page, 'page_size' => $pageSize];
    }

    public function markDeleted(string $type, int $id): int
    {
        $newest = $this->newest($id) ?? throw new \LogicException('no version');

        return $newest['operation'] === 'mark_deleted' ? $this->currentVersion($type, $id) : $this->append($id, 'mark_deleted', $newest['state']);
    }

    public function restore(string $type, int $id): int
    {
        $newest = $this->newest($id) ?? throw new \LogicException('no version');

        return $newest['operation'] !== 'mark_deleted' ? $this->currentVersion($type, $id) : $this->append($id, 'restore', $newest['state']);
    }

    /** @return array{operation: string, state: array<string, mixed>}|null */
    private function newest(int $id): ?array
    {
        $entries = $this->entries[$id] ?? [];

        return $entries === [] ? null : $entries[count($entries) - 1];
    }

    /** @param array<string, mixed> $state */
    private function append(int $id, string $operation, array $state): int
    {
        $this->entries[$id][] = ['operation' => $operation, 'state' => $state];

        return count($this->entries[$id]);
    }
}
