<?php

declare(strict_types=1);

namespace ObsidianTheme\Mcp;

use Closure;

final class Tools
{
    private const int READ_LIMIT = 100_000;

    private const array TEXT = ['type' => 'string'];

    private const array FLAG = ['type' => 'boolean'];

    private const array NAMES = ['type' => 'array', 'items' => ['type' => 'string'], 'minItems' => 1];

    /** @var array<string, array{title: string, description: string, properties: array<string, array<string, mixed>>, required: list<string>, kind: 'read'|'write'|'destroy', run: Closure}>|null */
    private ?array $tools = null;

    public function __construct(private readonly Minecraft $minecraft) {}

    /** @return list<array<string, mixed>> */
    public function describe(bool $readOnly): array
    {
        $list = [];
        foreach ($this->all() as $name => $tool) {
            if ($readOnly && $tool['kind'] !== 'read') {
                continue;
            }

            $list[] = [
                'name' => $name,
                'title' => $tool['title'],
                'description' => $tool['description'],
                'inputSchema' => ['type' => 'object', 'properties' => (object) $tool['properties'], 'required' => $tool['required'], 'additionalProperties' => false],
                'annotations' => ['title' => $tool['title'], 'readOnlyHint' => $tool['kind'] === 'read', 'destructiveHint' => $tool['kind'] === 'destroy'],
            ];
        }

        return $list;
    }

    public function has(string $name, bool $readOnly): bool
    {
        $tool = $this->all()[$name] ?? null;

        return $tool !== null && (! $readOnly || $tool['kind'] === 'read');
    }

    /** @param array<string, mixed> $input */
    public function run(string $name, array $input, Panel $panel): mixed
    {
        $tool = $this->all()[$name];
        foreach ($tool['required'] as $key) {
            if (! array_key_exists($key, $input) || $input[$key] === null) {
                throw new ToolFailed("Missing argument: {$key}.");
            }
        }

        foreach ($input as $key => $value) {
            $type = $tool['properties'][$key]['type'] ?? throw new ToolFailed("Unknown argument: {$key}.");
            $fits = $value === null || match ($type) {
                'string' => is_string($value),
                'integer' => is_int($value),
                'boolean' => is_bool($value),
                'array' => is_array($value) && array_is_list($value),
                default => false,
            };
            throw_unless($fits, new ToolFailed("Argument {$key} has to be of type {$type}."));
            $allowed = $tool['properties'][$key]['enum'] ?? null;
            throw_if($allowed !== null && $value !== null && ! in_array($value, $allowed, true), new ToolFailed("Argument {$key} has to be one of: ".implode(', ', $allowed ?? []).'.'));
        }

        if (isset($input['server']) && preg_match('/^[A-Za-z0-9_-]{4,64}$/D', $input['server']) !== 1) {
            throw new ToolFailed('That is not a server id. Call list_servers to get it.');
        }

        return ($tool['run'])($input, $panel);
    }

    /** @return array<string, array{title: string, description: string, properties: array<string, array<string, mixed>>, required: list<string>, kind: 'read'|'write'|'destroy', run: Closure}> */
    private function all(): array
    {
        return $this->tools ??= [
            ...$this->servers(),
            ...$this->files(),
            ...$this->startup(),
            ...$this->minecraft(),
            ...$this->automations(),
            ...$this->domains(),
        ];
    }

    /**
     * @param  'read'|'write'|'destroy'  $kind
     * @param  array<string, array<string, mixed>>  $properties
     * @param  list<string>  $optional
     * @return array{title: string, description: string, properties: array<string, array<string, mixed>>, required: list<string>, kind: 'read'|'write'|'destroy', run: Closure}
     */
    private function tool(string $kind, string $title, string $description, array $properties, Closure $run, array $optional = [], bool $server = true): array
    {
        if ($server) {
            $properties = ['server' => [...self::TEXT, 'description' => 'Server id from list_servers.'], ...$properties];
        }

        return [
            'title' => $title,
            'description' => $description,
            'properties' => $properties,
            'required' => array_values(array_diff(array_keys($properties), $optional)),
            'kind' => $kind,
            'run' => $run,
        ];
    }

    /** @return array<string, mixed> */
    private function servers(): array
    {
        return [
            'list_servers' => $this->tool('read', 'List servers', 'Lists the servers you can reach, 50 per page.', [
                'search' => [...self::TEXT, 'description' => 'Part of a name, id or address.'],
                'page' => ['type' => 'integer', 'minimum' => 1],
            ], function (array $in, Panel $panel): array {
                $answer = $panel->get('', array_filter(['per_page' => 50, 'page' => $in['page'] ?? 1, 'filter' => isset($in['search']) ? ['*' => $in['search']] : null]));

                return [
                    'servers' => array_map(fn (array $item): array => self::summary($item['attributes']), $answer['data'] ?? []),
                    'pages' => $answer['meta']['pagination']['total_pages'] ?? 1,
                ];
            }, ['search', 'page'], server: false),
            'get_server' => $this->tool('read', 'Server details', 'Limits, address, region, egg, power state and current usage of one server.', [], function (array $in, Panel $panel): array {
                $details = self::summary($panel->get("/servers/{$in['server']}")['attributes'] ?? []);
                $extra = $panel->get("/servers/{$in['server']}/extensions/obsidian")['data'] ?? [];
                $usage = $panel->get("/servers/{$in['server']}/resources")['attributes'] ?? [];

                return [...$details, 'region' => $extra['region']['name'] ?? null, 'egg' => $extra['egg']['name'] ?? null, 'state' => $usage['current_state'] ?? null, 'usage' => $usage['resources'] ?? null];
            }),
            'power' => $this->tool('destroy', 'Start, stop or restart', 'Sends a power signal. Use kill only when stop does not work, because unsaved data is lost.', [
                'signal' => [...self::TEXT, 'enum' => ['start', 'stop', 'restart', 'kill']],
            ], fn (array $in, Panel $panel): string => self::done($panel->write('POST', "/servers/{$in['server']}/power", ['signal' => $in['signal']]), "Sent {$in['signal']}.")),
            'run_command' => $this->tool('destroy', 'Run a console command', 'Runs a command in the console of a running server, without a leading slash. Read the result with read_console.', [
                'command' => self::TEXT,
            ], fn (array $in, Panel $panel): string => self::done($panel->write('POST', "/servers/{$in['server']}/command", ['command' => $in['command']]), 'Command sent.')),
            'read_console' => $this->tool('read', 'Read the console', 'The latest console lines, oldest first.', [
                'lines' => ['type' => 'integer', 'minimum' => 1, 'maximum' => 100],
            ], fn (array $in, Panel $panel): string => implode("\n", $panel->get("/servers/{$in['server']}/logs", ['lines' => $in['lines'] ?? 100])['attributes']['lines'] ?? []), ['lines']),
            'list_backups' => $this->tool('read', 'List backups', 'Backups of the server.', [], fn (array $in, Panel $panel): array => array_map(
                fn (array $item): array => array_intersect_key($item['attributes'], array_flip(['uuid', 'name', 'is_successful', 'bytes', 'created_at', 'completed_at'])),
                $panel->get("/servers/{$in['server']}/backups")['data'] ?? [],
            )),
            'create_backup' => $this->tool('write', 'Create a backup', 'Starts a backup. It runs in the background, list_backups shows when it is done.', [
                'name' => self::TEXT,
            ], fn (array $in, Panel $panel): string => 'Backup started: '.($panel->write('POST', "/servers/{$in['server']}/backups", array_filter(['name' => $in['name'] ?? null]))['attributes']['uuid'] ?? ''), ['name']),
        ];
    }

    /** @return array<string, mixed> */
    private function files(): array
    {
        $path = [...self::TEXT, 'description' => 'Path from the server root, such as /plugins/config.yml.'];
        $folder = [...self::TEXT, 'description' => 'Folder from the server root. / is the root.'];

        return [
            'list_files' => $this->tool('read', 'List files', 'Files and folders in one folder.', ['folder' => $folder], fn (array $in, Panel $panel): array => array_map(
                fn (array $item): array => ['name' => $item['attributes']['name'], 'folder' => ! $item['attributes']['is_file'], 'bytes' => $item['attributes']['size'], 'modified' => $item['attributes']['modified_at']],
                $panel->get("/servers/{$in['server']}/files/list", ['directory' => $in['folder'] ?? '/'])['data'] ?? [],
            ), ['folder']),
            'read_file' => $this->tool('read', 'Read a file', 'Reads a text file. Long files are cut; pass offset to continue.', [
                'path' => $path,
                'offset' => ['type' => 'integer', 'minimum' => 0, 'description' => 'Characters to skip.'],
            ], function (array $in, Panel $panel): string {
                $text = $panel->text("/servers/{$in['server']}/files/contents", ['file' => $in['path']]);
                $offset = max(0, $in['offset'] ?? 0);
                $part = mb_substr($text, $offset, self::READ_LIMIT);
                $next = $offset + mb_strlen($part);

                return $next < mb_strlen($text) ? $part."\n\n[Cut here. Continue with offset {$next}.]" : $part;
            }, ['offset']),
            'write_file' => $this->tool('destroy', 'Write a file', 'Creates a text file or replaces it completely. Prefer edit_file for a small change.', [
                'path' => $path,
                'content' => self::TEXT,
            ], fn (array $in, Panel $panel): string => self::done($panel->write('POST', "/servers/{$in['server']}/files/write", $in['content'], ['file' => $in['path']]), "Saved {$in['path']}.")),
            'edit_file' => $this->tool('write', 'Edit a file', 'Replaces one piece of text in a file. The old text has to appear exactly once.', [
                'path' => $path,
                'old' => self::TEXT,
                'new' => self::TEXT,
            ], function (array $in, Panel $panel): string {
                throw_if($in['old'] === '', new ToolFailed('The old text is empty.'));
                $text = $panel->text("/servers/{$in['server']}/files/contents", ['file' => $in['path']]);
                $found = substr_count($text, $in['old']);
                throw_unless($found === 1, new ToolFailed($found === 0 ? 'The old text is not in the file.' : "The old text appears {$found} times. Include more of what surrounds it."));
                $panel->write('POST', "/servers/{$in['server']}/files/write", str_replace($in['old'], $in['new'], $text), ['file' => $in['path']]);

                return "Changed {$in['path']}.";
            }),
            'create_folder' => $this->tool('write', 'Create a folder', 'Creates a folder.', ['folder' => $folder, 'name' => self::TEXT], fn (array $in, Panel $panel): string => self::done($panel->write('POST', "/servers/{$in['server']}/files/create-folder", ['root' => $in['folder'], 'name' => $in['name']]), 'Folder created.')),
            'rename_file' => $this->tool('write', 'Rename or move a file', 'Renames or moves a file or folder. Both paths start at the folder.', ['folder' => $folder, 'from' => self::TEXT, 'to' => self::TEXT], fn (array $in, Panel $panel): string => self::done($panel->write('PUT', "/servers/{$in['server']}/files/rename", ['root' => $in['folder'], 'files' => [['from' => $in['from'], 'to' => $in['to']]]]), 'Renamed.')),
            'delete_files' => $this->tool('destroy', 'Delete files', 'Deletes files and folders for good.', ['folder' => $folder, 'names' => self::NAMES], fn (array $in, Panel $panel): string => self::done($panel->write('POST', "/servers/{$in['server']}/files/delete", ['root' => $in['folder'], 'files' => $in['names']]), 'Deleted.')),
            'download_file' => $this->tool('write', 'Download a file to the server', 'Downloads a public URL straight into a folder on the server.', ['url' => self::TEXT, 'folder' => $folder, 'name' => [...self::TEXT, 'description' => 'File name to save as.']], fn (array $in, Panel $panel): string => self::pull($panel, $in['server'], $in['url'], $in['folder'], $in['name'])),
            'extract_archive' => $this->tool('destroy', 'Extract an archive', 'Extracts a zip or tar archive into the folder it is in. Existing files are replaced.', ['folder' => $folder, 'name' => self::TEXT], fn (array $in, Panel $panel): string => self::done($panel->write('POST', "/servers/{$in['server']}/files/decompress", ['root' => $in['folder'], 'file' => $in['name']]), 'Extracted.')),
        ];
    }

    /** @return array<string, mixed> */
    private function startup(): array
    {
        return [
            'get_startup' => $this->tool('read', 'Startup settings', 'Startup command, variables and Docker images.', [], function (array $in, Panel $panel): array {
                $answer = $panel->get("/servers/{$in['server']}/startup");

                return [
                    'command' => $answer['meta']['raw_startup_command'] ?? null,
                    'images' => $answer['meta']['docker_images'] ?? [],
                    'variables' => array_map(fn (array $item): array => array_intersect_key($item['attributes'], array_flip(['name', 'description', 'env_variable', 'server_value', 'default_value', 'is_editable', 'rules'])), $answer['data'] ?? []),
                ];
            }),
            'set_variable' => $this->tool('write', 'Set a startup variable', 'Changes one editable startup variable.', ['key' => [...self::TEXT, 'description' => 'env_variable from get_startup.'], 'value' => self::TEXT], fn (array $in, Panel $panel): string => self::done($panel->write('PUT', "/servers/{$in['server']}/startup/variable", ['key' => $in['key'], 'value' => $in['value']]), "{$in['key']} saved. It applies after a restart.")),
            'set_startup_command' => $this->tool('destroy', 'Set the startup command', 'Replaces the startup command. Keep placeholders such as {{SERVER_MEMORY}}.', ['command' => self::TEXT], fn (array $in, Panel $panel): string => self::done($panel->write('PUT', "/servers/{$in['server']}/extensions/obsidian/startup", ['command' => $in['command']]), 'Startup command saved. It applies after a restart.')),
            'set_docker_image' => $this->tool('write', 'Set the Docker image', 'Picks one of the images from get_startup, for example another Java version.', ['image' => self::TEXT], fn (array $in, Panel $panel): string => self::done($panel->write('PUT', "/servers/{$in['server']}/settings/docker-image", ['docker_image' => $in['image']]), 'Docker image saved. It applies after a restart.')),
            'list_eggs' => $this->tool('read', 'List eggs', 'The eggs this server can switch to.', [], fn (array $in, Panel $panel): array => $panel->get("/servers/{$in['server']}/extensions/obsidian/eggs")['data'] ?? []),
            'change_egg' => $this->tool('destroy', 'Change the egg', 'Switches the server to another egg. Resets the startup command and Docker image. Files stay. The server has to be stopped. With reinstall the install script of the new egg runs and may replace files.', ['egg' => [...self::TEXT, 'description' => 'Egg id from list_eggs.'], 'reinstall' => self::FLAG], fn (array $in, Panel $panel): array => $panel->write('PUT', "/servers/{$in['server']}/extensions/obsidian/egg", ['egg' => $in['egg'], 'reinstall' => $in['reinstall']])['data'] ?? []),
            'reinstall_server' => $this->tool('destroy', 'Reinstall the server', 'Stops the server and runs the install script of its egg again. Files may be replaced or deleted.', [], fn (array $in, Panel $panel): string => self::done($panel->write('POST', "/servers/{$in['server']}/settings/reinstall"), 'Reinstall started.')),
        ];
    }

    /** @return array<string, mixed> */
    private function minecraft(): array
    {
        $loader = [...self::TEXT, 'enum' => ['paper', 'purpur', 'spigot', 'folia', 'velocity', 'fabric', 'forge', 'neoforge', 'quilt']];

        return [
            'search_minecraft_projects' => $this->tool('read', 'Search plugins and mods', 'Searches Modrinth for Minecraft plugins and mods that run on a server.', [
                'query' => self::TEXT,
                'loader' => $loader,
                'version' => [...self::TEXT, 'description' => 'Minecraft version, such as 1.21.4.'],
            ], fn (array $in): array => $this->minecraft->search($in['query'], $in['loader'], $in['version'] ?? null), ['version'], server: false),
            'install_minecraft_project' => $this->tool('write', 'Install a plugin or mod', 'Installs the newest matching release from Modrinth into /plugins or /mods and names required dependencies that still have to be installed.', [
                'project' => [...self::TEXT, 'description' => 'Slug from search_minecraft_projects.'],
                'loader' => $loader,
                'version' => [...self::TEXT, 'description' => 'Minecraft version. Leave out for velocity.'],
            ], function (array $in, Panel $panel): array {
                $file = $this->minecraft->release($in['project'], $in['loader'], $in['version'] ?? null);
                self::pull($panel, $in['server'], $file['url'], $file['folder'], $file['name']);

                return ['installed' => $file['folder'].'/'.$file['name'], 'release' => $file['release'], 'also_required' => $file['requires'], 'next' => 'Restart the server to load it.'];
            }, ['version']),
            'install_minecraft_server' => $this->tool('destroy', 'Install server software', 'Downloads the newest build of Minecraft server software over the server jar. Stop the server first and make a backup when it has a world.', [
                'software' => [...self::TEXT, 'enum' => Minecraft::SOFTWARE],
                'version' => [...self::TEXT, 'description' => 'Version such as 1.21.4. Leave out for the newest one.'],
                'jar' => [...self::TEXT, 'description' => 'Jar name the startup command uses. Defaults to server.jar.'],
            ], function (array $in, Panel $panel): array {
                $jar = $in['jar'] ?? 'server.jar';
                throw_unless(preg_match('/^[\w.+-]+\.jar$/D', $jar) === 1, new ToolFailed('The jar name has to end in .jar and cannot contain a folder.'));
                $build = $this->minecraft->build($in['software'], $in['version'] ?? null);
                self::pull($panel, $in['server'], $build['url'], '/', $jar);

                return ['installed' => $in['software'].' '.$build['version'], 'jar' => $jar, 'next' => 'Check the Java version in get_startup, then start the server.'];
            }, ['version', 'jar']),
        ];
    }

    /** @return array<string, mixed> */
    private function automations(): array
    {
        $cron = [...self::TEXT, 'description' => 'Cron value. * means every.'];

        return [
            'list_schedules' => $this->tool('read', 'List schedules', 'Automations on the server with their tasks.', [], fn (array $in, Panel $panel): array => array_map(fn (array $item): array => [
                ...array_intersect_key($item['attributes'], array_flip(['id', 'name', 'cron', 'is_active', 'only_when_online', 'last_run_at', 'next_run_at'])),
                'tasks' => array_map(fn (array $task): array => array_intersect_key($task['attributes'], array_flip(['action', 'payload', 'time_offset'])), $item['attributes']['relationships']['tasks']['data'] ?? []),
            ], $panel->get("/servers/{$in['server']}/schedules")['data'] ?? [])),
            'create_schedule' => $this->tool('write', 'Create a schedule', 'Creates an automation with its tasks, such as a daily restart with warnings. Times use the timezone of the panel.', [
                'name' => self::TEXT,
                'minute' => $cron,
                'hour' => $cron,
                'day_of_month' => $cron,
                'month' => $cron,
                'day_of_week' => $cron,
                'only_when_online' => self::FLAG,
                'tasks' => ['type' => 'array', 'minItems' => 1, 'maxItems' => 10, 'items' => [
                    'type' => 'object',
                    'properties' => [
                        'action' => [...self::TEXT, 'enum' => ['command', 'power', 'backup']],
                        'payload' => [...self::TEXT, 'description' => 'The command, the power signal, or files to leave out of the backup.'],
                        'delay' => ['type' => 'integer', 'minimum' => 0, 'maximum' => 900, 'description' => 'Seconds after the previous task.'],
                    ],
                    'required' => ['action'],
                ]],
            ], function (array $in, Panel $panel): array {
                foreach ($in['tasks'] as $task) {
                    throw_unless(is_array($task) && in_array($task['action'] ?? null, ['command', 'power', 'backup'], true), new ToolFailed('Every task needs an action: command, power or backup.'));
                }

                $fields = ['minute', 'hour', 'day_of_month', 'month', 'day_of_week'];
                $times = array_combine($fields, array_map(fn (string $field): string => $in[$field] ?? '*', $fields));
                $id = $panel->write('POST', "/servers/{$in['server']}/schedules", ['name' => $in['name'], ...$times, 'is_active' => true, 'only_when_online' => $in['only_when_online'] ?? false])['attributes']['id'];
                try {
                    foreach ($in['tasks'] as $task) {
                        $panel->write('POST', "/servers/{$in['server']}/schedules/{$id}/tasks", ['action' => $task['action'], 'payload' => $task['payload'] ?? '', 'time_offset' => $task['delay'] ?? 0]);
                    }
                } catch (ToolFailed $failure) {
                    $panel->write('DELETE', "/servers/{$in['server']}/schedules/{$id}");
                    throw new ToolFailed('Nothing was created. '.$failure->getMessage());
                }

                return ['id' => $id, 'created' => true];
            }, ['day_of_month', 'month', 'day_of_week', 'only_when_online']),
            'run_schedule' => $this->tool('destroy', 'Run a schedule now', 'Runs a schedule once, right away.', ['id' => ['type' => 'integer']], fn (array $in, Panel $panel): string => self::done($panel->write('POST', "/servers/{$in['server']}/schedules/{$in['id']}/execute"), 'Schedule started.')),
            'delete_schedule' => $this->tool('destroy', 'Delete a schedule', 'Deletes a schedule and its tasks.', ['id' => ['type' => 'integer']], fn (array $in, Panel $panel): string => self::done($panel->write('DELETE', "/servers/{$in['server']}/schedules/{$in['id']}"), 'Schedule deleted.')),
        ];
    }

    /** @return array<string, mixed> */
    private function domains(): array
    {
        return [
            'list_domains' => $this->tool('read', 'List domains', 'Domains of the server, with the DNS records a custom domain needs, and the domains subdomains can be made on.', [], fn (array $in, Panel $panel): array => $panel->get("/servers/{$in['server']}/extensions/obsidian/domains")),
            'add_subdomain' => $this->tool('write', 'Add a subdomain', 'Creates a subdomain on one of the domains the panel offers.', ['name' => self::TEXT, 'base' => [...self::TEXT, 'description' => 'One of meta.bases from list_domains.']], fn (array $in, Panel $panel): array => $panel->write('POST', "/servers/{$in['server']}/extensions/obsidian/domains", ['type' => 'subdomain', 'name' => $in['name'], 'base' => $in['base']])['data'] ?? []),
            'add_custom_domain' => $this->tool('write', 'Add a custom domain', 'Adds a domain the user owns and returns the DNS records they have to create.', ['hostname' => self::TEXT], fn (array $in, Panel $panel): array => $panel->write('POST', "/servers/{$in['server']}/extensions/obsidian/domains", ['type' => 'custom', 'hostname' => $in['hostname']])['data'] ?? []),
            'check_domain' => $this->tool('write', 'Check a domain', 'Checks the DNS records of a domain again.', ['id' => ['type' => 'integer']], fn (array $in, Panel $panel): array => $panel->write('POST', "/servers/{$in['server']}/extensions/obsidian/domains/{$in['id']}/check")['data'] ?? []),
            'remove_domain' => $this->tool('destroy', 'Remove a domain', 'Removes a domain from the server. Players who use it can no longer connect.', ['id' => ['type' => 'integer']], fn (array $in, Panel $panel): string => self::done($panel->write('DELETE', "/servers/{$in['server']}/extensions/obsidian/domains/{$in['id']}"), 'Domain removed.')),
        ];
    }

    /**
     * @param  array<string, mixed>  $server
     * @return array<string, mixed>
     */
    private static function summary(array $server): array
    {
        $allocations = array_column($server['relationships']['allocations']['data'] ?? [], 'attributes');
        $primary = array_find($allocations, fn (array $allocation): bool => (bool) $allocation['is_default']);

        return [
            'id' => $server['identifier'] ?? null,
            'name' => $server['name'] ?? null,
            'description' => $server['description'] ?? null,
            'address' => $primary === null ? null : ($primary['ip_alias'] ?? $primary['ip']).':'.$primary['port'],
            'limits' => $server['limits'] ?? null,
            'status' => $server['status'] ?? null,
        ];
    }

    private static function pull(Panel $panel, string $server, string $url, string $folder, string $name): string
    {
        $panel->write('POST', "/servers/{$server}/files/pull", ['url' => $url, 'directory' => $folder, 'filename' => $name, 'use_header' => false, 'foreground' => true]);

        return "Saved {$name} in {$folder}.";
    }

    /** @param array<array-key, mixed> $answer */
    private static function done(array $answer, string $message): string
    {
        return $message;
    }
}
