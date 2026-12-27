<?php

declare(strict_types=1);

namespace ObsidianTheme\Http;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use ObsidianTheme\Domains\Domain;
use ObsidianTheme\Domains\Domains;
use Pterodactyl\Models\Server;

final class DomainController
{
    public function index(Request $request, Domains $domains, Server $server): JsonResponse
    {
        abort_unless($request->user()->can('allocation.read', $server), Response::HTTP_FORBIDDEN, 'You do not have permission to see the domains of this server.');

        return new JsonResponse([
            'data' => $domains->of($server)->map(fn (Domain $domain): array => $domains->describe($domain, $server))->values()->all(),
            'meta' => [...$domains->options(), 'can_manage' => $request->user()->can('ext.obsidian.domains', $server)],
        ]);
    }

    public function store(Request $request, Domains $domains, Server $server): JsonResponse
    {
        $this->allow($request, $server);
        $input = $request->validate([
            'type' => ['required', 'in:subdomain,custom'],
            'name' => ['required_if:type,subdomain', 'nullable', 'string', 'max:63'],
            'base' => ['required_if:type,subdomain', 'nullable', 'string', 'max:191'],
            'hostname' => ['required_if:type,custom', 'nullable', 'string', 'max:253'],
        ]);

        $domain = $input['type'] === 'subdomain'
            ? $domains->addSubdomain($server, (string) $input['name'], (string) $input['base'])
            : $domains->addCustom($server, (string) $input['hostname']);

        return new JsonResponse(['data' => $domains->describe($domain, $server)], Response::HTTP_CREATED);
    }

    public function check(Request $request, Domains $domains, Server $server, int $domain): JsonResponse
    {
        $this->allow($request, $server);

        return new JsonResponse(['data' => $domains->describe($domains->check($domains->find($server, $domain), $server), $server)]);
    }

    public function destroy(Request $request, Domains $domains, Server $server, int $domain): JsonResponse
    {
        $this->allow($request, $server);
        $domains->remove($domains->find($server, $domain), $server);

        return new JsonResponse(null, Response::HTTP_NO_CONTENT);
    }

    private function allow(Request $request, Server $server): void
    {
        abort_unless($request->user()->can('ext.obsidian.domains', $server), Response::HTTP_FORBIDDEN, 'You do not have permission to change the domains of this server.');
    }
}
