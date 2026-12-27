<?php

declare(strict_types=1);

namespace ObsidianTheme\Http;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use ObsidianTheme\Domains\Domains;
use ObsidianTheme\Eggs;
use ObsidianTheme\Features;
use ObsidianTheme\Regions;
use Pterodactyl\Contracts\Servers\UpdatesServerStartup;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;

final class StartupController
{
    public function overview(Request $request, Features $features, Regions $regions, Eggs $eggs, Domains $domains, Server $server): JsonResponse
    {
        $user = $request->user();
        $reads = $user->can('startup.read', $server);

        return new JsonResponse(['data' => [
            'region' => $regions->of($server),
            'startup' => [
                'enabled' => $features->on('startup_editor'),
                'can_edit' => $features->on('startup_editor') && $reads && $user->can('ext.obsidian.startup-command', $server),
                'command' => $reads ? $server->startup : null,
                'default' => $reads ? $server->egg?->startup : null,
            ],
            'egg' => [
                'id' => $server->egg?->uuid,
                'name' => $server->egg?->name,
                'can_change' => $eggs->enabled() && $user->can('ext.obsidian.egg', $server),
                'can_reinstall' => $server->canBeReinstalled() && $user->can('settings.reinstall', $server),
            ],
            'domains' => $domains->available(),
        ]]);
    }

    public function command(Request $request, Features $features, UpdatesServerStartup $startup, Server $server): JsonResponse
    {
        abort_unless($features->on('startup_editor'), Response::HTTP_FORBIDDEN, 'Editing the startup command is turned off on this panel.');
        $this->allow($request, $server, 'ext.obsidian.startup-command', 'startup.read');

        $input = $request->validate([
            'command' => ['required', 'string', 'max:4096', 'not_regex:/[\x00-\x1F\x7F]/'],
            'previous' => ['sometimes', 'nullable', 'string'],
        ], ['command.not_regex' => 'The startup command has to be a single line.']);
        $command = trim($input['command']);

        $server = DB::transaction(function () use ($startup, $server, $command, $input): Server {
            $server = Server::query()->lockForUpdate()->findOrFail($server->id);
            $previous = $server->startup;
            abort_if(isset($input['previous']) && trim($input['previous']) !== trim((string) $previous) && $command !== $previous, Response::HTTP_CONFLICT, 'Someone else changed the startup command while you were editing. Check the new one and save again.');
            if ($command === $previous) {
                return $server;
            }

            $updated = $startup->update($server, ['startup' => $command, 'skip_scripts' => $server->skip_scripts], User::USER_LEVEL_ADMIN);
            Activity::event('server:startup.command')->subject($updated)->property(['old' => $previous, 'new' => $command])->log();

            return $updated;
        });

        return new JsonResponse(['data' => ['command' => $server->startup, 'default' => $server->egg?->startup]]);
    }

    public function eggs(Request $request, Eggs $eggs, Server $server): JsonResponse
    {
        $this->allow($request, $server, 'ext.obsidian.egg');

        return new JsonResponse(['data' => $eggs->choices($server)->map(fn (Egg $egg): array => [
            'id' => $egg->uuid,
            'name' => $egg->name,
            'description' => $egg->description,
            'tags' => $egg->tags->pluck('name')->values()->all(),
            'current' => $egg->id === $server->egg_id,
        ])->values()->all()]);
    }

    public function egg(Request $request, Eggs $eggs, Server $server): JsonResponse
    {
        abort_unless($eggs->enabled(), Response::HTTP_FORBIDDEN, 'Changing the egg is turned off on this panel.');
        $this->allow($request, $server, 'ext.obsidian.egg');
        $input = $request->validate(['egg' => ['required', 'uuid'], 'reinstall' => ['sometimes', 'boolean']]);
        $reinstall = $request->boolean('reinstall');
        if ($reinstall) {
            $this->allow($request, $server, 'settings.reinstall');
        }

        $server = $eggs->change($server, $input['egg'], $reinstall);

        return new JsonResponse(['data' => ['id' => $server->egg?->uuid, 'name' => $server->egg?->name, 'reinstalling' => $reinstall]]);
    }

    private function allow(Request $request, Server $server, string ...$permissions): void
    {
        foreach ($permissions as $permission) {
            abort_unless($request->user()->can($permission, $server), Response::HTTP_FORBIDDEN, 'You do not have permission to do that on this server.');
        }
    }
}
