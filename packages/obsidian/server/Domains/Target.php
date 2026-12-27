<?php

declare(strict_types=1);

namespace ObsidianTheme\Domains;

use ObsidianTheme\Features;
use Pterodactyl\Exceptions\DisplayException;
use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\Server;

final readonly class Target
{
    private const int MINECRAFT_PORT = 25565;

    public function __construct(public string $host, public int $port, public bool $minecraft) {}

    public static function of(Server $server): self
    {
        $allocation = $server->allocation;
        throw_unless($allocation instanceof Allocation, DisplayException::class, 'The server has no primary allocation to point a domain at.');

        $host = trim((string) ($allocation->ip_alias ?: $allocation->ip));
        $isAddress = filter_var($host, FILTER_VALIDATE_IP) !== false;
        $isPublic = filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;

        return new self(
            mb_strtolower($isAddress && ! $isPublic ? $server->node->fqdn : $host),
            $allocation->port,
            Features::isMinecraft($server),
        );
    }

    public function type(): string
    {
        return match (true) {
            filter_var($this->host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) !== false => 'A',
            filter_var($this->host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false => 'AAAA',
            default => 'CNAME',
        };
    }

    public function needsService(): bool
    {
        return $this->minecraft && $this->port !== self::MINECRAFT_PORT;
    }

    public function address(string $hostname): string
    {
        return $this->minecraft ? $hostname : $hostname.':'.$this->port;
    }

    /** @return list<array{type: string, name: string, value: string, data?: array{priority: int, weight: int, port: int, target: string}}> */
    public function records(string $hostname): array
    {
        $records = [['type' => $this->type(), 'name' => $hostname, 'value' => $this->host]];
        if ($this->needsService()) {
            $records[] = [
                'type' => 'SRV',
                'name' => '_minecraft._tcp.'.$hostname,
                'value' => "0 5 {$this->port} {$hostname}",
                'data' => ['priority' => 0, 'weight' => 5, 'port' => $this->port, 'target' => $hostname],
            ];
        }

        return $records;
    }
}
