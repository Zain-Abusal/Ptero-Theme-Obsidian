<?php

declare(strict_types=1);

namespace ObsidianTheme\Mcp;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final readonly class Protocol
{
    private const string CURRENT = '2026-07-28';

    private const array HANDSHAKE = ['2025-11-25', '2025-06-18', '2025-03-26'];

    private const string META = 'io.modelcontextprotocol/';

    private const string INSTRUCTIONS = 'Manages game servers on a Pterodactyl panel. Call list_servers first and use the short id it returns. '
        .'Read before you write: check get_server, list_files and read_file before changing anything. '
        .'Ask the user before you delete files, reinstall, change the egg or stop a server with players on it, and make a backup first when you can. '
        .'Most settings only apply after a restart. The panel allows five downloads per server every ten minutes.';

    public function __construct(private Tools $tools) {}

    public function answer(Request $request): JsonResponse|Response
    {
        $message = json_decode($request->getContent(), true);
        if (json_last_error() !== JSON_ERROR_NONE) {
            return $this->error(null, -32700, 'The body is not valid JSON.', 400);
        }

        if (! is_array($message) || array_is_list($message) || ($message['jsonrpc'] ?? null) !== '2.0' || ! is_string($message['method'] ?? null)) {
            return $this->error(null, -32600, 'Send one JSON-RPC 2.0 request per call.', 400);
        }

        if (! array_key_exists('id', $message)) {
            return new Response(status: Response::HTTP_ACCEPTED);
        }

        $id = $message['id'];
        $method = $message['method'];
        $params = is_array($message['params'] ?? null) ? $message['params'] : [];
        $version = $params['_meta'][self::META.'protocolVersion'] ?? null;
        $modern = $version !== null;
        if ($modern && ($problem = $this->mismatch($request, $id, $method, $params, $version)) instanceof JsonResponse) {
            return $problem;
        }

        $readOnly = $request->query('read_only') === '1';

        return match ($method) {
            'initialize' => $this->result($id, [
                'protocolVersion' => in_array($params['protocolVersion'] ?? null, self::HANDSHAKE, true) ? $params['protocolVersion'] : self::HANDSHAKE[0],
                'capabilities' => ['tools' => (object) []],
                'serverInfo' => $this->info(),
                'instructions' => self::INSTRUCTIONS,
            ], $modern),
            'server/discover' => $this->result($id, [
                'supportedVersions' => [self::CURRENT, ...self::HANDSHAKE],
                'capabilities' => ['tools' => (object) []],
                'instructions' => self::INSTRUCTIONS,
                'ttlMs' => 300_000,
                'cacheScope' => 'private',
            ], true),
            'ping' => $this->result($id, [], $modern),
            'tools/list' => $this->result($id, [
                'tools' => $this->tools->describe($readOnly),
                ...($modern ? ['ttlMs' => 300_000, 'cacheScope' => 'private'] : []),
            ], $modern),
            'tools/call' => $this->call($request, $id, $params, $modern, $readOnly),
            default => $this->error($id, -32601, "Unknown method {$method}.", $modern ? 404 : 200),
        };
    }

    /** @param array<string, mixed> $params */
    private function call(Request $request, mixed $id, array $params, bool $modern, bool $readOnly): JsonResponse
    {
        $name = $params['name'] ?? null;
        if (! is_string($name) || ! $this->tools->has($name, $readOnly)) {
            return $this->error($id, -32602, 'Unknown tool.');
        }

        $arguments = is_array($params['arguments'] ?? null) ? $params['arguments'] : [];
        try {
            $output = $this->tools->run($name, $arguments, new Panel($request));
            $failed = false;
        } catch (ToolFailed $failure) {
            $output = $failure->getMessage();
            $failed = true;
        }

        return $this->result($id, [
            'content' => [['type' => 'text', 'text' => is_string($output) ? $output : json_encode($output, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR)]],
            'isError' => $failed,
        ], $modern);
    }

    /** @param array<string, mixed> $params */
    private function mismatch(Request $request, mixed $id, string $method, array $params, mixed $version): ?JsonResponse
    {
        if ($version !== self::CURRENT) {
            return $this->error($id, -32022, 'Unsupported protocol version', 400, ['supported' => [self::CURRENT, ...self::HANDSHAKE], 'requested' => $version]);
        }

        $expected = ['MCP-Protocol-Version' => $version, 'Mcp-Method' => $method];
        if ($method === 'tools/call') {
            $expected['Mcp-Name'] = $params['name'] ?? null;
        }

        foreach ($expected as $header => $value) {
            if ($this->decoded($request->headers->get($header)) !== $value) {
                return $this->error($id, -32020, "Header mismatch: {$header} does not match the body.", 400);
            }
        }

        return null;
    }

    private function decoded(?string $header): ?string
    {
        if ($header !== null && preg_match('/^=\?base64\?(.*)\?=$/D', $header, $match) === 1) {
            return base64_decode($match[1], true) ?: null;
        }

        return $header;
    }

    /** @return array{name: string, title: string, version: string} */
    private function info(): array
    {
        return ['name' => 'obsidian-panel', 'title' => config('app.name').' servers', 'version' => '1.0.0'];
    }

    /** @param array<string, mixed> $result */
    private function result(mixed $id, array $result, bool $modern): JsonResponse
    {
        if ($modern) {
            $result = ['resultType' => 'complete', ...$result, '_meta' => [self::META.'serverInfo' => $this->info()]];
        }

        return new JsonResponse(['jsonrpc' => '2.0', 'id' => $id, 'result' => $result === [] ? (object) [] : $result]);
    }

    /** @param array<string, mixed>|null $data */
    private function error(mixed $id, int $code, string $message, int $status = 200, ?array $data = null): JsonResponse
    {
        $error = ['code' => $code, 'message' => $message, ...($data === null ? [] : ['data' => $data])];

        return new JsonResponse(['jsonrpc' => '2.0', 'id' => $id, 'error' => $error], $status);
    }
}
