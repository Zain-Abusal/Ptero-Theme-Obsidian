# Obsidian for Pterodactyl

Obsidian is a theme and Minecraft server toolkit for Pterodactyl Panel v2. It uses the panel's native theme and extension APIs.

<p>
  <a href="https://github.com/Zain-Abusal/Ptero-Theme-Obsidian/actions/workflows/ci.yml"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/ci/Zain-Abusal/Ptero-Theme-Obsidian.svg?workflow=ci.yml&amp;branch=main&amp;mode=dark"><img alt="CI status" src="https://shieldcn.dev/github/ci/Zain-Abusal/Ptero-Theme-Obsidian.svg?workflow=ci.yml&amp;branch=main&amp;mode=light"></picture></a>
  <a href="https://github.com/Zain-Abusal/Ptero-Theme-Obsidian/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/release/Zain-Abusal/Ptero-Theme-Obsidian/stable.svg?mode=dark"><img alt="Latest release" src="https://shieldcn.dev/github/release/Zain-Abusal/Ptero-Theme-Obsidian/stable.svg?mode=light"></picture></a>
  <a href="https://github.com/Zain-Abusal/Ptero-Theme-Obsidian/stargazers"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/stars/Zain-Abusal/Ptero-Theme-Obsidian.svg?mode=dark"><img alt="GitHub stars" src="https://shieldcn.dev/github/stars/Zain-Abusal/Ptero-Theme-Obsidian.svg?mode=light"></picture></a>
  <a href="https://github.com/Zain-Abusal/Ptero-Theme-Obsidian/issues"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/open-issues/Zain-Abusal/Ptero-Theme-Obsidian.svg?mode=dark"><img alt="Open issues" src="https://shieldcn.dev/github/open-issues/Zain-Abusal/Ptero-Theme-Obsidian.svg?mode=light"></picture></a>
  <a href="https://github.com/Zain-Abusal/Ptero-Theme-Obsidian/pulls"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/open-prs/Zain-Abusal/Ptero-Theme-Obsidian.svg?mode=dark"><img alt="Open pull requests" src="https://shieldcn.dev/github/open-prs/Zain-Abusal/Ptero-Theme-Obsidian.svg?mode=light"></picture></a>
</p>

## Preview

These previews use sample server data. Select any image to open it at full size.

### Dashboard · desktop · dark mode

<p align="center">
  <a href="docs/images/dashboard-dark.png"><img src="docs/images/dashboard-dark.png" alt="Obsidian dashboard with server status and resource summaries in dark mode" width="100%"></a>
</p>

### Software selector · desktop · light mode

<p align="center">
  <a href="docs/images/versions-light.png"><img src="docs/images/versions-light.png" alt="Minecraft software selector with project logos in light mode" width="100%"></a>
</p>

### Startup · phone · dark mode

<p align="center">
  <a href="docs/images/startup-mobile-dark.png"><img src="docs/images/startup-mobile-dark.png" alt="Startup page with an editable command, egg, Docker image and variables on a phone" width="390"></a>
</p>

## Install

1. Download the `.pteroext` file from [Releases](https://github.com/Zain-Abusal/Ptero-Theme-Obsidian/releases/latest).
2. Upload it under **Admin > Themes**, or run:

   ```sh
   php artisan p:extension:install obsidian-VERSION.pteroext --enable
   php artisan p:theme:activate obsidian
   ```

To preview the theme for your account only, choose **Preview for me** under Admin > Themes. To upgrade, install the new file with `--replace`.

## Features

### Panel

- Sidebar navigation grouped by area, a server switcher, search, and a dashboard with filters and resource summaries.
- Several people can work on one server: saving a config keeps what others changed, and a startup command someone else edited is never overwritten without asking.
- Console search, history, warning and error filters, command suggestions, saved quick commands, and copy or download actions.
- Dark and light schemes with eight surfaces. Users can choose a surface and color scheme.
- Per-server groups, colors, icons, notes, and quick commands.
- Optional announcement or maintenance banner.
- Responsive file editor with adjustable text size and line wrapping.

### Minecraft tools

| Page | Includes |
| --- | --- |
| Players | Online list, whitelist, operators, bans, kicks, and player history |
| Versions | Paper, Purpur, Folia, Vanilla, Fabric, Forge, NeoForge, and Velocity installs |
| Startup | Editable egg variables, Docker image, startup command, and editable JVM flag presets |
| Plugins and mods | Search Modrinth, Hangar, SpigotMC, and CurseForge; install and manage results |
| Packs | Modpacks, datapacks, and resource packs |
| Kits | Install curated plugin bundles and skip plugins already present |
| Properties | `server.properties`, MOTD preview, and Bukkit, Spigot, and Paper YAML editors |
| Worlds | Switch, download, back up, reset, and pre-generate worlds |
| Votifier | Install NuVotifier, select an assigned port, and copy the public key or token |
| Restarts | Schedule daily or weekly restarts with in-game warnings |
| Crash doctor | Analyze the latest crash report or log and show possible fixes |
| Importer | Import worlds, datapacks, jars, and archives from a URL |

### Server features for every game

| Feature | Includes |
| --- | --- |
| Startup command | Users edit the command itself, insert placeholders, and go back to the egg default |
| Eggs | Users switch their server to another egg, with or without running its install script |
| Domains | Free subdomains through Cloudflare, and custom domains with the DNS records to create and a check |
| Region | The location of a server on the dashboard, in the sidebar, and in the switcher |
| AI agents | An MCP server for Claude Code, Cursor, VS Code, and other clients |

The backend for these is part of the theme file. Installing or enabling the theme sets it up, including its database table.

Use Pterodactyl's **Network** page to assign and manage allocations. Obsidian does not add a second allocation manager.
The Votifier page can select one of those allocations for the plugin.

Minecraft pages are shown on Minecraft Java servers. Each action uses the panel API and the signed file upload where supported, so panel permissions still apply.

## Settings

Administrators configure Obsidian under **Admin > Themes > Obsidian**.

| Tab | Options |
| --- | --- |
| Branding | Logo, brand name, sign-in tagline, footer text |
| Colours | Primary color, primary text, online color, default surface |
| Layout | Corner radius, density, content width, background decoration, sidebar server card |
| Dashboard | Greeting, totals, server switcher key |
| Integrations | CurseForge API key, live player counts |
| Banner | Visibility, message, style, link, and whether users can dismiss it |

The CurseForge key is available to signed-in users of the panel. Use a key created for this panel. Live player counts send each running server's public address to mcsrvstat.us. Plugin searches use the configured project APIs. Console logs are sent to mclo.gs only when someone chooses Share or Deep analysis.

### Server features

These are under **Admin > Extensions > Obsidian > Settings**, because they run on the server and can hold a secret.

| Tab | Options |
| --- | --- |
| Startup | Editable startup command, which eggs a server can switch to |
| Regions | Show the region |
| Domains | Cloudflare API token, domains for subdomains, domains per server, reserved names, custom domains |
| AI agents | MCP server on or off |

By default users can edit the startup command and switch to eggs that share a tag with their current one. Set **Eggs a server can switch to** to Nobody, or turn the command editor off, if you sell plans that depend on them. Subusers need the matching Obsidian permission.

Subdomains need a Cloudflare API token with Zone:Read and DNS:Edit. Existing DNS records are never changed: a name that is already in use counts as taken. Records follow the server when its address or port changes, which is checked every hour by the panel's scheduler, and are removed with the server.

### AI agents

Users open **Account > AI agents**, create a key, and paste the setup into their assistant. The address is `https://PANEL/api/client/extensions/obsidian/mcp`. Every tool goes through the panel's own client API, so an agent has exactly the permissions, limits, and activity log of the user who owns the key. Add `?read_only=1` to the address to leave out every tool that changes something. Clients that can only sign in with OAuth cannot connect.

## Project logos

Software marks are bundled from their project sites and shown as supplied. See [logo sources and usage notes](docs/software-logos.md).

## Develop

The panel SDK workspace is required to build the theme:

```sh
git clone --depth 1 --branch v2.0.0-beta.3 https://github.com/pterodactyl/panel.git panel
(cd panel && npm ci && npm run sdk:generate && npm run sdk:testing)
npm ci
npm run release
```

`npm run release` checks formatting, types, and tests, then builds and packs `release/themes/obsidian-VERSION.pteroext`.
With a local panel, run `php artisan p:extension:dev packages/obsidian --enable --watch` to rebuild on changes.

To add a Minecraft page, add its route and permissions to `packages/obsidian/extension.json`, then create a matching `src/tools/screens/<Name>Screen.tsx`. The theme registers screens from the manifest.

The PHP backend is in `packages/obsidian/server`. Its tests in `packages/obsidian/tests` run inside the panel checkout: install the panel's Composer packages, run the panel and theme migrations on a database whose name contains `test`, copy the test into `panel/tests/Integration`, and run it with Pest and `OBSIDIAN_PACKAGE` set to the path of `packages/obsidian`.

## Release

Update the version in `packages/obsidian/extension.json` and `packages/obsidian/package.json`, then push a matching tag such as `vX.Y.Z`. The release workflow builds and uploads the `.pteroext` file.
