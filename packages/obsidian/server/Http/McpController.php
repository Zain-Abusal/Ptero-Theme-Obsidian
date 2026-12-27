<?php

declare(strict_types=1);

namespace ObsidianTheme\Http;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use ObsidianTheme\Features;
use ObsidianTheme\Mcp\Protocol;
use ObsidianTheme\Mcp\Tools;
use Pterodactyl\Models\ApiKey;

final class McpController
{
    public function about(Features $features, Tools $tools): JsonResponse
    {
        return new JsonResponse(['data' => [
            'enabled' => $features->on('mcp'),
            'url' => url('/api/client/extensions/'.Features::ID.'/mcp'),
            'tools' => array_map(fn (array $tool): array => [
                'name' => $tool['name'],
                'title' => $tool['title'],
                'read_only' => $tool['annotations']['readOnlyHint'],
            ], $tools->describe(false)),
        ]]);
    }

    public function refuse(): JsonResponse
    {
        return new JsonResponse(null, Response::HTTP_METHOD_NOT_ALLOWED, ['Allow' => 'POST']);
    }

    public function handle(Request $request, Features $features, Protocol $protocol): JsonResponse|Response
    {
        abort_unless($features->on('mcp'), Response::HTTP_NOT_FOUND);
        abort_unless($request->user()->currentAccessToken() instanceof ApiKey, Response::HTTP_FORBIDDEN, 'Connect with an account API key in the Authorization header.');
        $origin = $request->headers->get('Origin');
        abort_if($origin !== null && parse_url($origin, PHP_URL_HOST) !== $request->getHost(), Response::HTTP_FORBIDDEN, 'This origin may not use the MCP server.');

        return $protocol->answer($request);
    }
}
