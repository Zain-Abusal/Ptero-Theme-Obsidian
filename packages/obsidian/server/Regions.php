<?php

declare(strict_types=1);

namespace ObsidianTheme;

use Pterodactyl\Models\Location;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;

final readonly class Regions
{
    public function __construct(private Features $features) {}

    /** @return array{id: int, name: string, code: string}|null */
    public function of(Server $server): ?array
    {
        $location = $this->features->on('regions') ? $server->node->location : null;

        return $location instanceof Location ? $this->describe($location) : null;
    }

    /** @return array{regions: list<array{id: int, name: string, code: string}>, servers: array<string, int>} */
    public function forUser(User $user): array
    {
        if (! $this->features->on('regions')) {
            return ['regions' => [], 'servers' => []];
        }

        $query = $user->root_admin ? Server::query() : $user->accessibleServers();
        $servers = $query->join('nodes', 'nodes.id', '=', 'servers.node_id')
            ->toBase()
            ->select(['servers.uuid', 'nodes.location_id'])
            ->get()
            ->mapWithKeys(fn (object $row): array => [$row->uuid => (int) $row->location_id])
            ->all();

        return [
            'regions' => array_values(Location::query()->whereIn('id', array_unique($servers))->orderBy('id')->get()
                ->map(fn (Location $location): array => $this->describe($location))->all()),
            'servers' => $servers,
        ];
    }

    /** @return array{id: int, name: string, code: string} */
    private function describe(Location $location): array
    {
        $long = trim((string) $location->long);

        return [
            'id' => $location->id,
            'name' => $long !== '' && mb_strlen($long) <= 40 ? $long : $location->short,
            'code' => $location->short,
        ];
    }
}
