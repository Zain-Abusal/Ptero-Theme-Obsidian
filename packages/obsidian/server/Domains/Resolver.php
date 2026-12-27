<?php

declare(strict_types=1);

namespace ObsidianTheme\Domains;

class Resolver
{
    public function pointsAt(string $hostname, Target $target): bool
    {
        if ($target->type() === 'CNAME') {
            foreach ($this->lookup($hostname, DNS_CNAME) as $record) {
                if (mb_strtolower(rtrim((string) ($record['target'] ?? ''), '.')) === $target->host) {
                    return true;
                }
            }

            return array_intersect($this->addresses($hostname), $this->addresses($target->host)) !== [];
        }

        return in_array(inet_pton($target->host), array_map(inet_pton(...), $this->addresses($hostname)), true);
    }

    public function servesPort(string $hostname, int $port): bool
    {
        foreach ($this->lookup('_minecraft._tcp.'.$hostname, DNS_SRV) as $record) {
            if ((int) ($record['port'] ?? 0) === $port) {
                return true;
            }
        }

        return false;
    }

    /** @return list<array<string, mixed>> */
    protected function lookup(string $name, int $type): array
    {
        return array_values(@dns_get_record($name, $type) ?: []);
    }

    /** @return list<string> */
    private function addresses(string $hostname): array
    {
        return array_values(array_filter([
            ...array_column($this->lookup($hostname, DNS_A), 'ip'),
            ...array_column($this->lookup($hostname, DNS_AAAA), 'ipv6'),
        ]));
    }
}
