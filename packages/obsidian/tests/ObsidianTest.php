<?php

declare(strict_types=1);

namespace ObsidianTheme\Tests;

use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\Client\Request as Outgoing;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use ObsidianTheme\Domains\Domain;
use ObsidianTheme\Domains\Domains;
use ObsidianTheme\Domains\Resolver;
use Pterodactyl\Events\Server\OperationCompleted;
use Pterodactyl\Models\ApiKey;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Extension;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Extensions\ExtensionProviderLoader;
use Pterodactyl\Services\Extensions\ExtensionRepository;
use Pterodactyl\Tests\Integration\IntegrationTestCase;

uses(IntegrationTestCase::class, DatabaseTransactions::class);

beforeEach(function (): void {
    $this->directory = sys_get_temp_dir().'/obsidian-'.uniqid();
    $package = getenv('OBSIDIAN_PACKAGE') ?: dirname(__DIR__);
    foreach (['server', 'routes', 'database', 'resources'] as $folder) {
        File::copyDirectory("{$package}/{$folder}", "{$this->directory}/obsidian/{$folder}");
    }

    $manifest = json_decode(File::get($package.'/extension.json'), true);
    unset($manifest['$schema'], $manifest['ui'], $manifest['theme']['stylesheet']);
    File::put($this->directory.'/obsidian/extension.json', json_encode($manifest));

    config([
        'extensions.enabled' => true,
        'extensions.directory' => $this->directory,
        'extensions.assets_directory' => $this->directory.'/assets',
    ]);
    $this->app->forgetInstance(ExtensionRepository::class);
    $this->app->forgetInstance(ExtensionProviderLoader::class);
    Extension::query()->create(['identifier' => 'obsidian', 'version' => '1.5.0', 'enabled' => true]);
    $this->app->make(ExtensionProviderLoader::class)->registerProviders($this->app->make(ExtensionRepository::class)->enabled());
    expect(Extension::query()->where('identifier', 'obsidian')->value('error'))->toBeNull();

    $this->state = 'offline';
    $this->dns = [];
    $this->refuse = null;
    $this->files = ['/server.properties' => "motd=Hello\nmax-players=20\n"];
    Http::preventStrayRequests();
    Http::fake(function (Outgoing $request) {
        $url = parse_url($request->url());
        $path = $url['path'] ?? '';
        parse_str($url['query'] ?? '', $query);

        if (($url['host'] ?? '') === 'api.cloudflare.com') {
            expect($request->header('Authorization'))->toBe(['Bearer secret-token']);

            return cloudflare($this, $request, $path);
        }

        if (str_ends_with($path, '/files/contents')) {
            return Http::response($this->files[$query['file']] ?? '', isset($this->files[$query['file']]) ? 200 : 404);
        }

        if (str_ends_with($path, '/files/list-directory')) {
            return Http::response([]);
        }

        if (str_ends_with($path, '/files/write')) {
            $this->files[$query['file']] = $request->body();

            return Http::response('', 204);
        }

        if ($request->method() === 'GET') {
            return Http::response(['state' => $this->state, 'is_suspended' => false, 'utilization' => []]);
        }

        return Http::response('', 204);
    });
});

afterEach(fn () => File::deleteDirectory($this->directory));

function cloudflare(object $test, Outgoing $request, string $path): mixed
{
    if ($test->refuse !== null && $request->method() === $test->refuse) {
        return Http::response(['success' => false, 'errors' => [['message' => 'nope']]], 400);
    }

    if (str_ends_with($path, '/zones')) {
        return Http::response(['success' => true, 'result' => $request['name'] === 'example.com' ? [['id' => 'zone1', 'name' => 'example.com']] : []]);
    }

    if ($request->method() === 'GET') {
        parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $query);

        return Http::response(['success' => true, 'result' => array_values(array_filter($test->dns, fn (array $record): bool => $record['name'] === $query['name_exact']))]);
    }

    if ($request->method() === 'POST') {
        $id = 'rec'.uniqid();
        $test->dns[$id] = $request->data();

        return Http::response(['success' => true, 'result' => ['id' => $id]]);
    }

    unset($test->dns[basename($path)]);

    return Http::response(['success' => true, 'result' => ['id' => basename($path)]]);
}

function settings(array $values): void
{
    $settings = app(ExtensionRepository::class)->settings('obsidian');
    if (isset($values['cloudflare_token'])) {
        $settings->setManySecrets($values, ['cloudflare_token']);

        return;
    }

    $settings->setMany($values);
}

function link(Server $server, string $path = ''): string
{
    return "/api/client/servers/{$server->uuid}/extensions/obsidian{$path}";
}

function minecraft(Server $server, int $port = 25570, string $ip = '9.9.9.9'): Server
{
    $server->forceFill(['egg_id' => Egg::query()->where('name', 'Paper')->firstOrFail()->id, 'startup' => 'java -jar server.jar'])->save();
    $server->allocation->forceFill(['ip' => $ip, 'ip_alias' => null, 'port' => $port])->save();

    return $server->fresh();
}

function mcp(object $test, User $user, string $method, array $params = [], array $headers = [], string $query = ''): mixed
{
    $key = ApiKey::factory()->create(['user_id' => $user->id, 'key_type' => ApiKey::TYPE_ACCOUNT]);

    return $test->postJson('/api/client/extensions/obsidian/mcp'.$query, ['jsonrpc' => '2.0', 'id' => 1, 'method' => $method, 'params' => (object) $params], [
        'Authorization' => 'Bearer '.$key->identifier.decrypt($key->token),
        ...$headers,
    ]);
}

function tool(object $test, User $user, string $name, array $arguments = [], string $query = ''): array
{
    return mcp($test, $user, 'tools/call', ['name' => $name, 'arguments' => (object) $arguments], [], $query)->assertOk()->json('result') ?? [];
}

test('admins get a settings form and the token never leaves the server', function (): void {
    settings(['cloudflare_token' => 'secret-token']);
    $response = $this->actingAs(User::factory()->create(['root_admin' => true]))->getJson('/api/admin/extensions/obsidian/settings')->assertOk();
    expect($response->json('data.registered'))->toBeTrue()
        ->and($response->getContent())->not->toContain('secret-token');
});

test('the owner edits and resets the startup command', function (): void {
    [$user, $server] = $this->generateTestAccount();
    $server->forceFill(['skip_scripts' => true])->save();

    $this->actingAs($user)->putJson(link($server, '/startup'), ['command' => ' java -jar other.jar '])->assertOk()->assertJsonPath('data.command', 'java -jar other.jar');
    expect($server->fresh()->startup)->toBe('java -jar other.jar')->and((bool) $server->fresh()->skip_scripts)->toBeTrue();
    $this->assertActivityFor('server:startup.command', $user, $server);

    $this->actingAs($user)->putJson(link($server, '/startup'), ['command' => "java\nrm"])->assertUnprocessable();
    $this->actingAs($user)->putJson(link($server, '/startup'), ['command' => ''])->assertUnprocessable();

    settings(['startup_editor' => false]);
    $this->actingAs($user)->putJson(link($server, '/startup'), ['command' => 'x'])->assertForbidden();
    $this->actingAs($user)->getJson(link($server))->assertJsonPath('data.startup.can_edit', false);
});

test('two people editing the startup command do not undo each other', function (): void {
    [$user, $server] = $this->generateTestAccount();
    $server = minecraft($server);

    $this->actingAs($user)->putJson(link($server, '/startup'), ['command' => 'java -jar first.jar', 'previous' => 'java -jar server.jar'])->assertOk();
    $this->actingAs($user)->putJson(link($server, '/startup'), ['command' => 'java -jar second.jar', 'previous' => 'java -jar server.jar'])->assertConflict();
    expect($server->fresh()->startup)->toBe('java -jar first.jar');
    $this->actingAs($user)->putJson(link($server, '/startup'), ['command' => 'java -jar second.jar', 'previous' => 'java -jar first.jar'])->assertOk();
});

test('an egg change waits for the one already running', function (): void {
    [$user, $server] = $this->generateTestAccount();
    $server = minecraft($server);
    $lock = Cache::lock('obsidian-egg:'.$server->uuid, 60);
    $lock->get();
    $vanilla = Egg::query()->where('name', 'Vanilla Minecraft')->firstOrFail();

    $this->actingAs($user)->putJson(link($server, '/egg'), ['egg' => $vanilla->uuid])->assertStatus(400)->assertSee('Someone else');
    expect($server->fresh()->egg_id)->toBe($server->egg_id);
    $lock->release();
    $this->actingAs($user)->putJson(link($server, '/egg'), ['egg' => $vanilla->uuid])->assertOk();
});

test('the activity log describes the events of the theme', function (): void {
    $this->getJson('/locales/locale.json?locale=en&namespace=activity')->assertOk()
        ->assertJsonPath('en.activity.server.startup.egg', 'Changed the egg from {{old}} to {{new}}')
        ->assertJsonPath('en.activity.server.domain.create', 'Added the domain {{hostname}}')
        ->assertJsonPath('en.activity.server.startup.image', 'Updated the Docker Image for the server from {{old}} to {{new}}');
});

test('subusers need the right permission and strangers see nothing', function (): void {
    [$user, $server] = $this->generateTestAccount(['startup.read', 'startup.update']);
    $this->actingAs($user)->putJson(link($server, '/startup'), ['command' => 'x'])->assertForbidden();
    $this->actingAs($user)->getJson(link($server, '/eggs'))->assertForbidden();
    $this->actingAs($user)->putJson(link($server, '/egg'), ['egg' => $server->egg->uuid])->assertForbidden();
    $this->actingAs($user)->getJson(link($server, '/domains'))->assertForbidden();
    $this->actingAs($user)->postJson(link($server, '/domains'), ['type' => 'custom', 'hostname' => 'play.site.com'])->assertForbidden();

    [$allowed, $other] = $this->generateTestAccount(['startup.read', 'ext.obsidian.startup-command']);
    $this->actingAs($allowed)->putJson(link($other, '/startup'), ['command' => 'x'])->assertOk();
    $this->actingAs($allowed)->getJson(link($server))->assertNotFound();
});

test('the owner switches to an allowed egg while the server is stopped', function (): void {
    [$user, $server] = $this->generateTestAccount();
    $server = minecraft($server);
    $vanilla = Egg::query()->where('name', 'Vanilla Minecraft')->firstOrFail();
    $rust = Egg::query()->where('name', 'Rust')->firstOrFail();

    $names = array_column($this->actingAs($user)->getJson(link($server, '/eggs'))->assertOk()->json('data'), 'name');
    expect($names)->toContain('Paper', 'Vanilla Minecraft')->not->toContain('Rust');

    $this->actingAs($user)->putJson(link($server, '/egg'), ['egg' => $rust->uuid])->assertStatus(400);

    $this->state = 'running';
    $this->actingAs($user)->putJson(link($server, '/egg'), ['egg' => $vanilla->uuid])->assertStatus(400)->assertJsonPath('errors.0.detail', 'Stop the server before you change its egg.');

    $this->state = 'offline';
    $this->actingAs($user)->putJson(link($server, '/egg'), ['egg' => $vanilla->uuid, 'reinstall' => false])->assertOk()->assertJsonPath('data.name', 'Vanilla Minecraft');
    expect($server->fresh()->egg_id)->toBe($vanilla->id)->and($server->fresh()->startup)->toBe($vanilla->startup)->and($server->fresh()->status)->toBeNull();
    $this->assertActivityFor('server:startup.egg', $user, $server);

    settings(['egg_mode' => 'all', 'egg_list' => ['rust']]);
    $names = array_column($this->actingAs($user)->getJson(link($server, '/eggs'))->json('data'), 'name');
    expect($names)->toBe(['Rust', 'Vanilla Minecraft']);
    $this->actingAs($user)->putJson(link($server, '/egg'), ['egg' => $rust->uuid, 'reinstall' => true])->assertOk();
    expect($server->fresh()->status)->toBe(Server::STATUS_INSTALLING);

    settings(['egg_mode' => 'off']);
    $server->fresh()->forceFill(['status' => null])->save();
    $this->actingAs($user)->putJson(link($server, '/egg'), ['egg' => $vanilla->uuid])->assertForbidden();
});

test('a subuser who may change the egg but not reinstall cannot reinstall this way', function (): void {
    [$user, $server] = $this->generateTestAccount(['ext.obsidian.egg']);
    $server = minecraft($server);
    $vanilla = Egg::query()->where('name', 'Vanilla Minecraft')->firstOrFail();
    $this->actingAs($user)->putJson(link($server, '/egg'), ['egg' => $vanilla->uuid, 'reinstall' => true])->assertForbidden();
    expect($server->fresh()->egg_id)->not->toBe($vanilla->id);
});

test('a subdomain gets its records, follows the server and is cleaned up', function (): void {
    settings(['cloudflare_token' => 'secret-token', 'domain_bases' => ['Play.Example.com'], 'domain_limit' => 2]);
    [$user, $server] = $this->generateTestAccount();
    $server = minecraft($server);
    $this->actingAs($user);

    $id = $this->postJson(link($server, '/domains'), ['type' => 'subdomain', 'name' => 'Sky', 'base' => 'play.example.com'])
        ->assertCreated()->assertJsonPath('data.address', 'sky.play.example.com')->assertJsonPath('data.status', 'active')->json('data.id');
    $records = array_column($this->dns, null, 'type');
    expect($records['A'])->toMatchArray(['name' => 'sky.play.example.com', 'content' => '9.9.9.9', 'proxied' => false])
        ->and($records['SRV'])->toMatchArray(['name' => '_minecraft._tcp.sky.play.example.com', 'data' => ['priority' => 0, 'weight' => 5, 'port' => 25570, 'target' => 'sky.play.example.com']]);

    foreach (['sky', 'www', '-bad', 'a b', 'a.b'] as $name) {
        $this->postJson(link($server, '/domains'), ['type' => 'subdomain', 'name' => $name, 'base' => 'play.example.com'])->assertStatus(400);
    }

    $this->dns['foreign'] = ['type' => 'A', 'name' => 'shop.play.example.com', 'content' => '1.1.1.1'];
    $this->postJson(link($server, '/domains'), ['type' => 'subdomain', 'name' => 'shop', 'base' => 'play.example.com'])->assertStatus(400);
    expect($this->dns['foreign']['content'])->toBe('1.1.1.1');
    unset($this->dns['foreign']);

    $server->allocation->forceFill(['port' => 25565, 'ip' => '8.8.8.8'])->save();
    $this->getJson(link($server, '/domains'))->assertJsonPath('data.0.status', 'pending');
    app(Domains::class)->sweep();
    expect(array_column($this->dns, 'content', 'type'))->toBe(['A' => '8.8.8.8']);
    $this->getJson(link($server, '/domains'))->assertJsonPath('data.0.status', 'active');

    $this->deleteJson(link($server, "/domains/{$id}"))->assertNoContent();
    expect($this->dns)->toBe([])->and(Domain::query()->count())->toBe(0);

    $this->travel(2)->minutes();
    $this->postJson(link($server, '/domains'), ['type' => 'subdomain', 'name' => 'gone', 'base' => 'play.example.com'])->assertCreated();
    event(new OperationCompleted($server->uuid, 'delete', true, $server->uuid));
    expect($this->dns)->toBe([])->and(Domain::query()->count())->toBe(0);
});

test('a failed subdomain leaves nothing behind', function (): void {
    settings(['cloudflare_token' => 'secret-token', 'domain_bases' => ['example.com']]);
    [$user, $server] = $this->generateTestAccount();
    $this->refuse = 'POST';
    $this->actingAs($user)->postJson(link($server, '/domains'), ['type' => 'subdomain', 'name' => 'sky', 'base' => 'example.com'])->assertStatus(400)->assertJsonPath('errors.0.detail', 'Cloudflare refused the change: nope');
    expect(Domain::query()->count())->toBe(0);
});

test('a custom domain shows its records and turns active once they exist', function (): void {
    settings(['domain_limit' => 1, 'domain_bases' => ['example.com']]);
    [$user, $server] = $this->generateTestAccount();
    $server = minecraft($server);
    [, $foreign] = $this->generateTestAccount();
    $resolver = new class extends Resolver
    {
        public array $answers = [];

        protected function lookup(string $name, int $type): array
        {
            return $this->answers[$name][$type] ?? [];
        }
    };
    $this->app->instance(Resolver::class, $resolver);
    $this->actingAs($user);

    $this->postJson(link($server, '/domains'), ['type' => 'custom', 'hostname' => 'evil.example.com'])->assertStatus(400);
    $this->postJson(link($server, '/domains'), ['type' => 'custom', 'hostname' => 'https://site.com'])->assertStatus(400);
    $created = $this->postJson(link($server, '/domains'), ['type' => 'custom', 'hostname' => 'Play.Site.com.'])->assertCreated()->json('data');
    expect($created['status'])->toBe('pending')->and(array_column($created['records'], 'type'))->toBe(['A', 'SRV']);
    $this->postJson(link($server, '/domains'), ['type' => 'custom', 'hostname' => 'two.site.com'])->assertStatus(400);

    $check = link($server, "/domains/{$created['id']}/check");
    $resolver->answers['play.site.com'][DNS_A] = [['ip' => '9.9.9.9']];
    $this->postJson($check)->assertJsonPath('data.status', 'pending');
    $resolver->answers['_minecraft._tcp.play.site.com'][DNS_SRV] = [['port' => 25570]];
    $this->postJson($check)->assertJsonPath('data.status', 'active');

    $this->actingAs($foreign->user)->deleteJson(link($foreign, "/domains/{$created['id']}"))->assertNotFound();
    expect(Domain::query()->count())->toBe(1);
});

test('regions only cover servers the user can reach', function (): void {
    [$user, $server] = $this->generateTestAccount();
    [, $hidden] = $this->generateTestAccount();
    $server->node->location->update(['long' => 'Frankfurt, Germany', 'short' => 'eu.de']);

    $this->actingAs($user)->getJson(link($server))->assertJsonPath('data.region.name', 'Frankfurt, Germany');
    $data = $this->getJson('/api/client/extensions/obsidian/regions')->assertOk()->json('data');
    expect($data['servers'])->toHaveKey($server->uuid)->not->toHaveKey($hidden->uuid);

    settings(['regions' => false]);
    $this->getJson('/api/client/extensions/obsidian/regions')->assertJsonPath('data.regions', []);
});

test('mcp answers clients with and without the handshake', function (): void {
    $user = User::factory()->create();
    mcp($this, $user, 'initialize', ['protocolVersion' => '2025-06-18'])->assertOk()->assertJsonPath('result.protocolVersion', '2025-06-18');
    $tools = mcp($this, $user, 'tools/list')->assertOk()->json('result.tools');
    expect(count($tools))->toBeGreaterThan(30);
    foreach ($tools as $tool) {
        expect($tool['name'])->toMatch('/^[a-z_]{1,64}$/')->and(array_diff($tool['inputSchema']['required'], array_keys($tool['inputSchema']['properties'])))->toBe([]);
    }

    $meta = ['_meta' => ['io.modelcontextprotocol/protocolVersion' => '2026-07-28', 'io.modelcontextprotocol/clientCapabilities' => (object) []]];
    mcp($this, $user, 'server/discover', $meta, ['MCP-Protocol-Version' => '2026-07-28', 'Mcp-Method' => 'server/discover'])->assertOk()->assertJsonPath('result.resultType', 'complete');
    mcp($this, $user, 'tools/list', $meta, ['MCP-Protocol-Version' => '2026-07-28', 'Mcp-Method' => 'ping'])->assertStatus(400)->assertJsonPath('error.code', -32020);
    mcp($this, $user, 'nope', $meta, ['MCP-Protocol-Version' => '2026-07-28', 'Mcp-Method' => 'nope'])->assertNotFound()->assertJsonPath('error.code', -32601);
    mcp($this, $user, 'ping')->assertOk();
    $this->actingAs($user)->get('/api/client/extensions/obsidian/mcp')->assertStatus(405);

    settings(['mcp' => false]);
    mcp($this, $user, 'ping')->assertNotFound();
});

test('mcp needs an api key and refuses foreign origins', function (): void {
    $user = User::factory()->create();
    $this->postJson('/api/client/extensions/obsidian/mcp', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'ping'])->assertUnauthorized();
    mcp($this, $user, 'ping', [], ['Origin' => 'https://evil.test'])->assertForbidden();
});

test('mcp tools act with the permissions of the key owner', function (): void {
    [$user, $server] = $this->generateTestAccount();
    [, $hidden] = $this->generateTestAccount();
    $server = minecraft($server);

    expect(tool($this, $user, 'list_servers')['content'][0]['text'])->toContain($server->name)->not->toContain($hidden->uuidShort)
        ->and(tool($this, $user, 'get_server', ['server' => $server->uuidShort])['content'][0]['text'])->toContain('"egg":"Paper"')
        ->and(tool($this, $user, 'get_server', ['server' => $hidden->uuidShort])['isError'])->toBeTrue()
        ->and(tool($this, $user, 'read_file', ['server' => $server->uuidShort, 'path' => '/server.properties'])['content'][0]['text'])->toContain('motd=Hello');

    $edit = tool($this, $user, 'edit_file', ['server' => $server->uuidShort, 'path' => '/server.properties', 'old' => 'motd=Hello', 'new' => 'motd=Hi']);
    expect($edit['isError'])->toBeFalse()->and($this->files['/server.properties'])->toBe("motd=Hi\nmax-players=20\n");

    expect(tool($this, $user, 'set_startup_command', ['server' => $server->uuidShort, 'command' => 'java -jar x.jar'])['isError'])->toBeFalse()
        ->and($server->fresh()->startup)->toBe('java -jar x.jar')
        ->and(tool($this, $user, 'power', ['server' => $server->uuidShort, 'signal' => 'start'])['isError'])->toBeFalse()
        ->and(tool($this, $user, 'power', ['server' => $server->uuidShort, 'signal' => 'explode'])['isError'])->toBeTrue()
        ->and(tool($this, $user, 'read_file', ['server' => '../../account', 'path' => '/x'])['isError'])->toBeTrue();

    $schedule = tool($this, $user, 'create_schedule', ['server' => $server->uuidShort, 'name' => 'Nightly', 'minute' => '0', 'hour' => '4', 'tasks' => [['action' => 'command', 'payload' => 'say hi'], ['action' => 'power', 'payload' => 'restart', 'delay' => 60]]]);
    expect($schedule['isError'])->toBeFalse()->and($server->schedules()->first()->tasks()->count())->toBe(2);

    [$guest, $shared] = $this->generateTestAccount(['file.read']);
    expect(tool($this, $guest, 'power', ['server' => $shared->uuidShort, 'signal' => 'start'])['isError'])->toBeTrue()
        ->and(tool($this, $guest, 'set_startup_command', ['server' => $shared->uuidShort, 'command' => 'x'])['isError'])->toBeTrue();
});

test('mcp in read only mode offers no tool that changes something', function (): void {
    [$user, $server] = $this->generateTestAccount();
    $names = array_column(mcp($this, $user, 'tools/list', [], [], '?read_only=1')->json('result.tools'), 'name');
    expect($names)->toContain('read_file')->not->toContain('write_file', 'power');
    mcp($this, $user, 'tools/call', ['name' => 'power', 'arguments' => ['server' => $server->uuidShort, 'signal' => 'start']], [], '?read_only=1')->assertJsonPath('error.code', -32602);
});
