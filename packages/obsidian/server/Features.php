<?php

declare(strict_types=1);

namespace ObsidianTheme;

use Pterodactyl\Facades\Extensions;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Extensions\ExtensionSettings;

final class Features
{
    public const string ID = 'obsidian';

    public const array DEFAULTS = [
        'startup_editor' => true,
        'egg_mode' => 'tags',
        'egg_list' => [],
        'regions' => true,
        'domain_bases' => [],
        'domain_limit' => 3,
        'domain_reserved' => ['www', 'mail', 'smtp', 'imap', 'ftp', 'api', 'admin', 'panel', 'node', 'billing', 'status', 'ns1', 'ns2'],
        'custom_domains' => true,
        'mcp' => true,
    ];

    private ?ExtensionSettings $settings = null;

    public function on(string $key): bool
    {
        return (bool) $this->value($key);
    }

    public function number(string $key): int
    {
        return max(0, (int) $this->value($key));
    }

    public function text(string $key): string
    {
        $value = $this->value($key);

        return is_scalar($value) ? trim((string) $value) : '';
    }

    /** @return list<string> */
    public function names(string $key): array
    {
        $clean = array_map(fn (mixed $item): string => is_scalar($item) ? mb_strtolower(trim((string) $item, " \t\n\r.")) : '', (array) $this->value($key));

        return array_values(array_unique(array_filter($clean, fn (string $item): bool => $item !== '')));
    }

    public static function isMinecraft(Server $server): bool
    {
        $egg = $server->egg;
        $tags = array_map(mb_strtolower(...), $egg?->tagSlugs() ?? []);
        $features = array_map(mb_strtolower(...), $egg?->inherit_features ?? []);

        return in_array('minecraft', $tags, true)
            || array_intersect(['eula', 'java_version'], $features) !== []
            || preg_match('/\.jar\b/', $server->startup) === 1
            || preg_match('/java|minecraft/i', $server->image) === 1;
    }

    private function value(string $key): mixed
    {
        $this->settings ??= Extensions::settings(self::ID);

        return $this->settings->get($key, self::DEFAULTS[$key] ?? null);
    }
}
