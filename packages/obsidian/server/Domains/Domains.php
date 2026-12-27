<?php

declare(strict_types=1);

namespace ObsidianTheme\Domains;

use Closure;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use ObsidianTheme\Features;
use Pterodactyl\Exceptions\DisplayException;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Throwable;

final readonly class Domains
{
    private const string LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';

    public function __construct(private Features $features, private Cloudflare $cloudflare, private Resolver $resolver) {}

    public function available(): bool
    {
        $options = $this->options();

        return $options['limit'] > 0 && ($options['bases'] !== [] || $options['custom']);
    }

    /** @return array{bases: list<string>, custom: bool, limit: int} */
    public function options(): array
    {
        return [
            'bases' => $this->cloudflare->configured() ? $this->features->names('domain_bases') : [],
            'custom' => $this->features->on('custom_domains'),
            'limit' => $this->features->number('domain_limit'),
        ];
    }

    /** @return Collection<int, Domain> */
    public function of(Server $server): Collection
    {
        return Domain::query()->where('server_uuid', $server->uuid)->orderBy('id')->get()->toBase();
    }

    public function find(Server $server, int $id): Domain
    {
        return Domain::query()->where('server_uuid', $server->uuid)->find($id)
            ?? throw new NotFoundHttpException('That domain was not found on this server.');
    }

    /** @return array<string, mixed> */
    public function describe(Domain $domain, Server $server): array
    {
        $target = Target::of($server);

        return [
            'id' => $domain->id,
            'hostname' => $domain->hostname,
            'type' => $domain->managed ? 'subdomain' : 'custom',
            'status' => $this->moved($domain, $target) ? Domain::PENDING : $domain->status,
            'address' => $target->address($domain->hostname),
            'records' => array_map(fn (array $record): array => ['type' => $record['type'], 'name' => $record['name'], 'value' => $record['value']], $target->records($domain->hostname)),
            'created_at' => $domain->created_at?->toAtomString(),
        ];
    }

    public function addSubdomain(Server $server, string $name, string $base): Domain
    {
        $name = mb_strtolower(trim($name));
        $base = mb_strtolower(trim($base));
        throw_unless(in_array($base, $this->options()['bases'], true), DisplayException::class, 'Pick one of the domains this panel offers.');
        throw_unless(preg_match('/^'.self::LABEL.'$/D', $name) === 1, DisplayException::class, 'Use letters, numbers and dashes only. A name cannot start or end with a dash.');
        throw_if(in_array($name, $this->features->names('domain_reserved'), true), DisplayException::class, 'That name is reserved. Pick another one.');
        $hostname = $name.'.'.$base;

        return $this->locked('host:'.$hostname, fn (): Domain => $this->locked('server:'.$server->uuid, function () use ($server, $hostname, $base): Domain {
            $this->checkLimit($server);
            throw_if(Domain::query()->where('hostname', $hostname)->exists(), DisplayException::class, 'That name is already taken. Pick another one.');

            $zone = $this->cloudflare->zone($base);
            throw_if($this->cloudflare->taken($zone, $hostname) || $this->cloudflare->taken($zone, '_minecraft._tcp.'.$hostname), DisplayException::class, 'That name is already taken. Pick another one.');

            $domain = Domain::query()->create([
                'server_uuid' => $server->uuid,
                'hostname' => $hostname,
                'managed' => true,
                'status' => Domain::PENDING,
                'records' => [],
            ]);

            try {
                $this->publish($domain, Target::of($server));
            } catch (Throwable $throwable) {
                if ($this->unpublish($domain)) {
                    $domain->delete();
                }

                throw $throwable;
            }

            $this->log($server, 'server:domain.create', $domain);

            return $domain;
        }));
    }

    public function addCustom(Server $server, string $hostname): Domain
    {
        $hostname = rtrim(mb_strtolower(trim($hostname)), '.');
        throw_unless($this->features->on('custom_domains'), DisplayException::class, 'Custom domains are turned off on this panel.');
        throw_unless(strlen($hostname) <= 191 && preg_match('/^(?:'.self::LABEL.'\.)+[a-z][a-z0-9-]*[a-z0-9]$/D', $hostname) === 1, DisplayException::class, 'Enter a domain such as play.example.com, without http:// or a port.');
        foreach ($this->features->names('domain_bases') as $base) {
            throw_if($hostname === $base || str_ends_with($hostname, '.'.$base), DisplayException::class, "Names under {$base} are handed out as subdomains. Add it there instead.");
        }

        return $this->locked('server:'.$server->uuid, function () use ($server, $hostname): Domain {
            $this->checkLimit($server);
            throw_if(Domain::query()->where(['hostname' => $hostname, 'server_uuid' => $server->uuid])->exists(), DisplayException::class, 'That domain is already on this server.');

            $domain = Domain::query()->create([
                'server_uuid' => $server->uuid,
                'hostname' => $hostname,
                'managed' => false,
                'status' => Domain::PENDING,
                'records' => [],
            ]);
            $this->log($server, 'server:domain.create', $domain);

            return $domain;
        });
    }

    public function check(Domain $domain, Server $server): Domain
    {
        $target = Target::of($server);
        if ($domain->managed) {
            if ($domain->status !== Domain::ACTIVE || $this->moved($domain, $target)) {
                $this->locked('host:'.$domain->hostname, fn () => $this->republish($domain->refresh(), $target));
            }

            return $domain;
        }

        $works = $this->resolver->pointsAt($domain->hostname, $target)
            && (! $target->needsService() || $this->resolver->servesPort($domain->hostname, $target->port));
        $domain->fill([
            'status' => $works ? Domain::ACTIVE : Domain::PENDING,
            'target' => $target->host,
            'port' => $target->port,
        ])->save();

        return $domain;
    }

    public function remove(Domain $domain, ?Server $server = null): void
    {
        throw_unless($this->unpublish($domain), DisplayException::class, 'The DNS records could not be removed from Cloudflare. Try again in a moment.');
        $domain->delete();
        if ($server instanceof Server) {
            $this->log($server, 'server:domain.delete', $domain);
        }
    }

    public function forget(string $serverUuid): void
    {
        foreach (Domain::query()->where('server_uuid', $serverUuid)->get() as $domain) {
            $this->quietly(fn () => $this->remove($domain), $domain);
        }
    }

    public function follow(string $serverUuid): void
    {
        $server = Server::query()->where('uuid', $serverUuid)->first();
        if (! $server instanceof Server) {
            return;
        }

        foreach (Domain::query()->where(['server_uuid' => $serverUuid, 'managed' => true])->get() as $domain) {
            $this->quietly(fn () => $this->check($domain, $server), $domain);
        }
    }

    public function sweep(): void
    {
        Domain::query()->chunkById(100, function (Collection $domains): void {
            $servers = Server::query()->whereIn('uuid', $domains->pluck('server_uuid')->unique())
                ->with(['allocation', 'node', 'egg.tags'])->get()->keyBy('uuid');
            foreach ($domains as $domain) {
                $server = $servers->get($domain->server_uuid);
                $this->quietly(match (true) {
                    ! $server instanceof Server => fn () => $this->remove($domain),
                    $domain->managed => fn () => $this->check($domain, $server),
                    default => fn () => null,
                }, $domain);
            }
        });
    }

    private function moved(Domain $domain, Target $target): bool
    {
        return $domain->target !== null && ($domain->target !== $target->host || $domain->port !== $target->port);
    }

    private function checkLimit(Server $server): void
    {
        $limit = $this->features->number('domain_limit');
        throw_if(Domain::query()->where('server_uuid', $server->uuid)->count() >= $limit, DisplayException::class, $limit === 0 ? 'Domains are turned off on this panel.' : "This server already has its {$limit} domains. Remove one first.");
    }

    private function republish(Domain $domain, Target $target): void
    {
        $domain->update(['status' => Domain::PENDING]);
        throw_unless($this->unpublish($domain), DisplayException::class, 'The old DNS records could not be removed from Cloudflare. Try again in a moment.');

        try {
            $this->publish($domain, $target);
        } catch (Throwable $throwable) {
            $domain->update(['status' => Domain::FAILED]);
            throw $throwable;
        }
    }

    private function publish(Domain $domain, Target $target): void
    {
        $base = explode('.', $domain->hostname, 2)[1];
        $zone = $this->cloudflare->zone($base);
        foreach ($target->records($domain->hostname) as $record) {
            $id = $this->cloudflare->create($zone, $record, 'Obsidian server '.substr($domain->server_uuid, 0, 8));
            $domain->update(['records' => [...$domain->records, ['zone' => $zone, 'id' => $id]]]);
        }

        $domain->update(['status' => Domain::ACTIVE, 'target' => $target->host, 'port' => $target->port]);
    }

    private function unpublish(Domain $domain): bool
    {
        $left = [];
        foreach ($domain->records as $record) {
            try {
                $this->cloudflare->delete($record['zone'], $record['id']);
            } catch (DisplayException) {
                $left[] = $record;
            }
        }

        $domain->update(['records' => $left]);

        return $left === [];
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $work
     * @return T
     */
    private function locked(string $key, Closure $work): mixed
    {
        try {
            return Cache::lock('obsidian-domains:'.$key, 60)->block(5, $work);
        } catch (LockTimeoutException) {
            throw new DisplayException('Another change to these domains is still running. Try again in a moment.');
        }
    }

    private function quietly(Closure $work, Domain $domain): void
    {
        try {
            $work();
        } catch (Throwable $throwable) {
            Log::warning("[obsidian] {$domain->hostname} could not be updated: {$throwable->getMessage()}");
        }
    }

    private function log(Server $server, string $event, Domain $domain): void
    {
        Activity::event($event)->subject($server)->property('hostname', $domain->hostname)->log();
    }
}
