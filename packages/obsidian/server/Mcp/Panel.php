<?php

declare(strict_types=1);

namespace ObsidianTheme\Mcp;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Facade;
use Illuminate\Support\Facades\Route;

final readonly class Panel
{
    public function __construct(private Request $request) {}

    /**
     * @param  array<string, mixed>  $query
     * @return array<array-key, mixed>
     */
    public function get(string $path, array $query = []): array
    {
        return $this->json($this->send('GET', $path, $query));
    }

    /** @param array<string, mixed> $query */
    public function text(string $path, array $query = []): string
    {
        return $this->send('GET', $path, $query);
    }

    /**
     * @param  array<string, mixed>|string  $body
     * @param  array<string, mixed>  $query
     * @return array<array-key, mixed>
     */
    public function write(string $method, string $path, array|string $body = [], array $query = []): array
    {
        return $this->json($this->send($method, $path, $query, $body));
    }

    /**
     * @param  array<string, mixed>  $query
     * @param  array<string, mixed>|string  $body
     */
    private function send(string $method, string $path, array $query, array|string $body = []): string
    {
        $raw = is_string($body);
        $server = array_filter($this->request->server->all(), fn (string $key): bool => ! in_array($key, ['CONTENT_LENGTH', 'HTTP_CONTENT_LENGTH', 'HTTP_ORIGIN', 'HTTP_REFERER', 'HTTP_COOKIE', 'QUERY_STRING', 'PHP_SELF', 'SCRIPT_NAME', 'SCRIPT_FILENAME', 'REQUEST_URI'], true), ARRAY_FILTER_USE_KEY);
        $request = Request::create(
            '/api/client'.$path.($query === [] ? '' : '?'.http_build_query($query)),
            $method,
            server: [...$server, 'HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => $raw ? 'text/plain' : 'application/json'],
            content: $method === 'GET' ? null : ($raw ? $body : json_encode((object) $body, JSON_THROW_ON_ERROR)),
        );

        $this->bind($request);
        try {
            $response = Route::dispatch($request);
        } finally {
            $this->bind($this->request);
        }

        $content = (string) $response->getContent();
        if ($response->getStatusCode() >= 400) {
            throw new ToolFailed($this->reason($content, $response->getStatusCode()));
        }

        return $content;
    }

    private function bind(Request $request): void
    {
        app()->instance('request', $request);
        Facade::clearResolvedInstance('request');
    }

    /** @return array<array-key, mixed> */
    private function json(string $content): array
    {
        return $content === '' ? [] : (array) json_decode($content, true);
    }

    private function reason(string $content, int $status): string
    {
        $errors = $this->json($content)['errors'] ?? [];
        $details = array_unique(array_filter(array_map(fn (mixed $error): string => is_array($error) ? (string) ($error['detail'] ?? '') : '', is_array($errors) ? $errors : [])));
        $hint = match ($status) {
            403 => 'The key owner has no permission for this on that server.',
            404 => 'Not found. Check the server id and the path.',
            429 => 'The panel limits how often this can be done. Wait a few minutes.',
            default => 'The panel answered with status '.$status.'.',
        };

        return $details === [] || $status === 429 ? $hint : implode(' ', $details);
    }
}
