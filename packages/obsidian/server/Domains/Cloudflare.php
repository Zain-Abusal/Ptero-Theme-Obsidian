<?php

declare(strict_types=1);

namespace ObsidianTheme\Domains;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use ObsidianTheme\Features;
use Pterodactyl\Exceptions\DisplayException;

final class Cloudflare
{
    private const string API = 'https://api.cloudflare.com/client/v4';

    /** @var array<string, string> */
    private array $zones = [];

    public function __construct(private readonly Features $features) {}

    public function configured(): bool
    {
        return $this->features->text('cloudflare_token') !== '';
    }

    public function zone(string $base): string
    {
        if (isset($this->zones[$base])) {
            return $this->zones[$base];
        }

        $labels = explode('.', $base);
        while (count($labels) >= 2) {
            $name = implode('.', $labels);
            foreach ($this->send('get', '/zones', ['name' => $name]) as $zone) {
                if (is_array($zone) && ($zone['name'] ?? null) === $name) {
                    return $this->zones[$base] = (string) $zone['id'];
                }
            }

            array_shift($labels);
        }

        throw new DisplayException("The panel's Cloudflare token has no access to {$base}. Ask an administrator to check it.");
    }

    public function taken(string $zone, string $name): bool
    {
        foreach ($this->send('get', "/zones/{$zone}/dns_records", ['name.exact' => $name]) as $record) {
            if (is_array($record) && mb_strtolower((string) ($record['name'] ?? '')) === $name) {
                return true;
            }
        }

        return false;
    }

    /** @param array{type: string, name: string, value: string, data?: array<string, int|string>} $record */
    public function create(string $zone, array $record, string $comment): string
    {
        $body = ['type' => $record['type'], 'name' => $record['name'], 'ttl' => 60, 'comment' => $comment];
        $result = $this->send('post', "/zones/{$zone}/dns_records", isset($record['data'])
            ? [...$body, 'data' => $record['data']]
            : [...$body, 'content' => $record['value'], 'proxied' => false]);

        return (string) ($result['id'] ?? throw new DisplayException('Cloudflare did not confirm the DNS record.'));
    }

    public function delete(string $zone, string $id): void
    {
        $this->send('delete', "/zones/{$zone}/dns_records/{$id}", [], missingIsFine: true);
    }

    /**
     * @param  'get'|'post'|'delete'  $method
     * @param  array<string, mixed>  $data
     * @return array<array-key, mixed>
     */
    private function send(string $method, string $path, array $data = [], bool $missingIsFine = false): array
    {
        throw_unless($this->configured(), DisplayException::class, 'Subdomains are not set up on this panel yet.');

        try {
            $response = Http::withToken($this->features->text('cloudflare_token'))
                ->acceptJson()->connectTimeout(5)->timeout(15)
                ->{$method}(self::API.$path, $data);
        } catch (ConnectionException) {
            throw new DisplayException('Cloudflare could not be reached. Try again in a moment.');
        }

        if ($missingIsFine && $response->status() === 404) {
            return [];
        }

        if (! $response->successful() || $response->json('success') !== true) {
            $reason = $response->json('errors.0.message');
            throw new DisplayException(match (true) {
                in_array($response->status(), [401, 403], true) => "The panel's Cloudflare token was refused. Ask an administrator to check it.",
                is_string($reason) => 'Cloudflare refused the change: '.$reason,
                default => 'Cloudflare refused the change.',
            });
        }

        return (array) $response->json('result');
    }
}
