<?php

declare(strict_types=1);

namespace ObsidianTheme;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Pterodactyl\Contracts\Servers\ChangesServerEgg;
use Pterodactyl\Contracts\Servers\ReadsServerState;
use Pterodactyl\Contracts\Servers\ReinstallsServers;
use Pterodactyl\Exceptions\DisplayException;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Server;

final readonly class Eggs
{
    public function __construct(
        private Features $features,
        private ChangesServerEgg $changes,
        private ReinstallsServers $reinstalls,
        private ReadsServerState $state,
    ) {}

    public function enabled(): bool
    {
        return in_array($this->features->text('egg_mode'), ['tags', 'all'], true);
    }

    /** @return Collection<int, Egg> */
    public function choices(Server $server): Collection
    {
        if (! $this->enabled()) {
            return new Collection;
        }

        $current = $server->egg?->tagSlugs() ?? [];
        $sameTags = $this->features->text('egg_mode') === 'tags';
        $only = $this->features->names('egg_list');

        return Egg::query()->with('tags')->orderBy('name')->get()->toBase()
            ->filter(fn (Egg $egg): bool => $egg->id === $server->egg_id || (
                (! $sameTags || array_intersect($current, $egg->tagSlugs()) !== [])
                && ($only === [] || in_array((string) $egg->id, $only, true) || in_array(mb_strtolower($egg->name), $only, true))
                && $server->node->acceptsEgg($egg)
            ))
            ->values();
    }

    public function change(Server $server, string $uuid, bool $reinstall): Server
    {
        $lock = Cache::lock('obsidian-egg:'.$server->uuid, 60);
        throw_unless($lock->get(), DisplayException::class, 'Someone else is changing the egg of this server right now. Try again in a moment.');

        try {
            return $this->switch($server->refresh(), $uuid, $reinstall);
        } finally {
            $lock->release();
        }
    }

    private function switch(Server $server, string $uuid, bool $reinstall): Server
    {
        $egg = $this->choices($server)->first(fn (Egg $choice): bool => $choice->uuid === $uuid);
        throw_unless($egg instanceof Egg, DisplayException::class, 'This server cannot switch to that egg.');
        throw_if($egg->id === $server->egg_id, DisplayException::class, 'The server already uses that egg.');
        throw_if($reinstall && ! $server->canBeReinstalled(), DisplayException::class, 'This server skips install scripts, so it cannot be reinstalled. Switch without reinstalling.');
        Cache::forget('resources:'.$server->uuid);
        throw_unless(in_array($this->state->read($server)->state, ['offline', 'stopped'], true), DisplayException::class, 'Stop the server before you change its egg.');

        $previous = $server->egg?->name;
        $changed = DB::transaction(function () use ($server, $egg, $previous): Server {
            $changed = $this->changes->change($server, $egg, keepVariables: true);
            Activity::event('server:startup.egg')->subject($changed)->property(['old' => $previous, 'new' => $egg->name])->log();

            return $changed;
        });

        if ($reinstall) {
            $changed = $this->reinstalls->reinstall($changed);
        }

        return $changed;
    }
}
