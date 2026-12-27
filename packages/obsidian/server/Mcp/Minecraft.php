<?php

declare(strict_types=1);

namespace ObsidianTheme\Mcp;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

final class Minecraft
{
    public const array SOFTWARE = ['paper', 'folia', 'velocity', 'purpur', 'vanilla'];

    private const string MODRINTH = 'https://api.modrinth.com/v2';

    private const array PLUGIN_LOADERS = ['paper', 'purpur', 'spigot', 'folia', 'velocity'];

    /** @return list<array<string, mixed>> */
    public function search(string $query, string $loader, ?string $version): array
    {
        $facets = [array_map(fn (string $name): string => 'categories:'.$name, $this->loaders($loader)), ['server_side!=unsupported']];
        if ($version !== null) {
            $facets[] = ['versions:'.$version];
        }

        $answer = $this->get(self::MODRINTH.'/search', ['query' => $query, 'limit' => 10, 'facets' => json_encode($facets, JSON_THROW_ON_ERROR)]);

        return array_map(fn (array $hit): array => array_intersect_key($hit, array_flip(['slug', 'title', 'description', 'downloads', 'project_type'])), $answer['hits'] ?? []);
    }

    /** @return array{url: string, name: string, folder: string, release: string, requires: list<string>} */
    public function release(string $project, string $loader, ?string $version): array
    {
        throw_unless(preg_match('/^[\w!@$()`.+,"\'-]{1,64}$/D', $project) === 1, new ToolFailed('That is not a Modrinth slug.'));
        $query = ['loaders' => json_encode($this->loaders($loader), JSON_THROW_ON_ERROR)];
        if ($version !== null) {
            $query['game_versions'] = json_encode([$version], JSON_THROW_ON_ERROR);
        }

        $releases = $this->get(self::MODRINTH.'/project/'.rawurlencode($project).'/version', $query);
        $release = array_find($releases, fn (array $item): bool => ($item['version_type'] ?? '') === 'release') ?? $releases[0] ?? null;
        $files = $release['files'] ?? [];
        $file = array_find($files, fn (array $item): bool => (bool) ($item['primary'] ?? false)) ?? $files[0] ?? null;
        throw_if($release === null || $file === null, new ToolFailed('Modrinth has no release of this project for that loader and version.'));

        $required = array_filter($release['dependencies'] ?? [], fn (array $item): bool => $item['dependency_type'] === 'required' && isset($item['project_id']));

        return [
            'url' => $file['url'],
            'name' => basename($file['filename']),
            'folder' => in_array($loader, self::PLUGIN_LOADERS, true) ? '/plugins' : '/mods',
            'release' => $release['version_number'],
            'requires' => array_values(array_column($required, 'project_id')),
        ];
    }

    /** @return array{url: string, version: string} */
    public function build(string $software, ?string $version): array
    {
        throw_if($version !== null && preg_match('/^[\w.+-]{1,40}$/D', $version) !== 1, new ToolFailed('That is not a version.'));

        return match ($software) {
            'purpur' => $this->purpur($version),
            'vanilla' => $this->vanilla($version),
            default => $this->paper($software, $version),
        };
    }

    /** @return array{url: string, version: string} */
    private function paper(string $project, ?string $version): array
    {
        $api = 'https://fill.papermc.io/v3/projects/'.$project;
        if ($version === null) {
            $all = array_merge(...array_values($this->get($api)['versions'] ?? []));
            $version = array_find($all, fn (string $item): bool => $project === 'velocity' || preg_match('/pre|rc|snapshot|-/i', $item) !== 1) ?? $all[0] ?? throw new ToolFailed("There is no {$project} version.");
        }

        $file = $this->get("{$api}/versions/{$version}/builds/latest")['downloads']['server:default'] ?? null;

        return ['url' => $file['url'] ?? throw new ToolFailed("There is no {$project} build for {$version}."), 'version' => $version];
    }

    /** @return array{url: string, version: string} */
    private function purpur(?string $version): array
    {
        $versions = $this->get('https://api.purpurmc.org/v2/purpur')['versions'] ?? [];
        $version ??= $versions === [] ? null : end($versions);
        throw_unless(in_array($version, $versions, true), new ToolFailed('There is no Purpur build for that version.'));

        return ['url' => "https://api.purpurmc.org/v2/purpur/{$version}/latest/download", 'version' => $version];
    }

    /** @return array{url: string, version: string} */
    private function vanilla(?string $version): array
    {
        $manifest = $this->get('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
        $version ??= $manifest['latest']['release'] ?? '';
        $entry = array_find($manifest['versions'] ?? [], fn (array $item): bool => $item['id'] === $version) ?? throw new ToolFailed("Mojang has no version {$version}.");
        $url = $this->get($entry['url'])['downloads']['server']['url'] ?? throw new ToolFailed("{$version} has no server download.");

        return ['url' => $url, 'version' => $version];
    }

    /** @return list<string> */
    private function loaders(string $loader): array
    {
        return match ($loader) {
            'purpur' => ['purpur', 'paper', 'spigot', 'bukkit'],
            'paper' => ['paper', 'spigot', 'bukkit'],
            'spigot' => ['spigot', 'bukkit'],
            'quilt' => ['quilt', 'fabric'],
            default => [$loader],
        };
    }

    /**
     * @param  array<string, mixed>  $query
     * @return array<array-key, mixed>
     */
    private function get(string $url, array $query = []): array
    {
        try {
            $response = Http::withUserAgent('obsidian-panel-theme')->acceptJson()->connectTimeout(5)->timeout(15)->get($url, $query ?: null);
        } catch (ConnectionException) {
            throw new ToolFailed(parse_url($url, PHP_URL_HOST).' could not be reached.');
        }

        throw_unless($response->successful(), new ToolFailed($response->status() === 404 ? 'Not found on '.parse_url($url, PHP_URL_HOST).'.' : parse_url($url, PHP_URL_HOST).' answered '.$response->status().'.'));

        return (array) $response->json();
    }
}
