<?php

declare(strict_types=1);

namespace ObsidianTheme;

use Illuminate\Console\Scheduling\Schedule;
use ObsidianTheme\Domains\Domains;
use Pterodactyl\Events\Server\OperationCompleted;
use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition as Setting;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;

final class ObsidianProvider extends ExtensionProvider
{
    public function boot(): void
    {
        $this->registerApiRoutes();
        $this->app->make('translator')->getLoader()->addPath($this->extensionPath('resources', 'lang'));
        $this->registerPermissions('Extra server features that come with the Obsidian theme.', [
            'startup-command' => 'Edit the startup command itself, not only its variables.',
            'egg' => 'Change the egg, which decides the game or software the server runs.',
            'domains' => 'Add and remove domains that point at the server.',
        ]);
        $this->registerSettings(new ExtensionSettingsDefinition($this->settings(), $this->definitions()));
        $this->listenToServerOperations(function (OperationCompleted $event): void {
            if (! $event->successful) {
                return;
            }

            if ($event->operation === 'delete') {
                $this->app->make(Domains::class)->forget($event->serverUuid);
            }

            if ($event->operation === 'transfer') {
                $this->app->make(Domains::class)->follow($event->serverUuid);
            }
        });
        $this->registerSchedule(function (Schedule $schedule): void {
            $schedule->call(fn () => $this->app->make(Domains::class)->sweep())
                ->name('obsidian-domains')
                ->hourly()
                ->withoutOverlapping();
        });
    }

    /** @return list<Setting> */
    private function definitions(): array
    {
        return [
            Setting::make('startup_editor', 'startup_editor', Features::DEFAULTS['startup_editor'])
                ->field('toggle')->tab('Startup')->label('Editable startup command')
                ->help('Server owners can edit the command on the Startup page. Subusers need the matching permission.'),
            Setting::make('egg_mode', 'egg_mode', Features::DEFAULTS['egg_mode'])
                ->field('select', [
                    ['value' => 'off', 'label' => 'Nobody'],
                    ['value' => 'tags', 'label' => 'Eggs that share a tag with the current one'],
                    ['value' => 'all', 'label' => 'Every egg'],
                ])->tab('Startup')->label('Eggs a server can switch to')
                ->help('The eggs offered on the Startup page. An egg the node does not accept is never offered.'),
            Setting::make('egg_list', 'egg_list', Features::DEFAULTS['egg_list'])
                ->list(['string', 'max:191'], 200)->tab('Startup')->label('Limit to these eggs')
                ->help('Egg names or IDs. Leave empty to offer every egg the option above allows.'),
            Setting::make('regions', 'regions', Features::DEFAULTS['regions'])
                ->field('toggle')->tab('Regions')->label('Show the region')
                ->help('Shows the description of the location a server runs in, or its short code when it has none.'),
            Setting::make('cloudflare_token', 'cloudflare_token', '')
                ->secret()->tab('Domains')->label('Cloudflare API token')
                ->help('Needs Zone:Read and DNS:Edit for the domains below. Stored encrypted and never sent to browsers.'),
            Setting::make('domain_bases', 'domain_bases', Features::DEFAULTS['domain_bases'])
                ->list(['string', 'max:191'], 50)->tab('Domains')->label('Domains for subdomains')
                ->help('Domains on that Cloudflare account, such as play.example.com. Users pick a name in front of them.'),
            Setting::make('domain_limit', 'domain_limit', Features::DEFAULTS['domain_limit'], ['integer', 'min:0', 'max:50'])
                ->field('number')->tab('Domains')->label('Domains per server')
                ->help('Subdomains and custom domains together. 0 turns the Domains page off.'),
            Setting::make('domain_reserved', 'domain_reserved', Features::DEFAULTS['domain_reserved'])
                ->list(['string', 'max:63'], 200)->tab('Domains')->label('Reserved names')
                ->help('Names nobody can take as a subdomain.'),
            Setting::make('custom_domains', 'custom_domains', Features::DEFAULTS['custom_domains'])
                ->field('toggle')->tab('Domains')->label('Custom domains')
                ->help('Users can connect a domain they own. The page shows the records to create and checks them.'),
            Setting::make('mcp', 'mcp', Features::DEFAULTS['mcp'])
                ->field('toggle')->tab('AI agents')->label('MCP server')
                ->help('AI agents can manage servers with an account API key. They can do what the key owner can do, nothing more.'),
        ];
    }
}
