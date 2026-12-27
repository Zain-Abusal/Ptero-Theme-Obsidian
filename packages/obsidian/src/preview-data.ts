import { vi } from 'vitest';
import { http } from '@pterodactyl/sdk';
import type { AgentInfo, DomainList, EggChoice, ServerOverview } from './lib/backend';

const day = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
const file = (name: string, size = 0, isFile = true) => ({
    attributes: { name, size, is_file: isFile, modified_at: ago(1) },
});
const folder = (name: string) => file(name, 0, false);

const DIRECTORIES: Record<string, ReturnType<typeof file>[]> = {
    '/': [
        folder('config'),
        folder('crash-reports'),
        folder('logs'),
        folder('plugins'),
        folder('world'),
        folder('world_nether'),
        folder('world_the_end'),
        folder('creative-build-world'),
        file('server.properties', 1400),
        file('server.jar', 48_000_000),
        file('spigot.yml', 3200),
    ],
    '/config': [file('paper-global.yml', 5200)],
    '/world': [file('level.dat', 4000), folder('datapacks')],
    '/creative-build-world': [file('level.dat', 4000)],
    '/plugins': [
        file('LuckPerms-Bukkit-5.4.145.jar', 1_430_000),
        file('EssentialsX-2.21.0.jar', 3_100_000),
        file('Chunky-Bukkit-1.4.28.jar', 420_000),
        file('CoreProtect-22.4.jar.disabled', 990_000),
        file('FastAsyncWorldEdit-Paper-2.12.3.jar', 12_800_000),
        file('nuvotifier-2.7.2.jar', 3_900_000),
    ],
    '/crash-reports': [file('crash-2026-12-26_21.04.11-server.txt', 18_000)],
};

const PROPERTIES = `#Minecraft server properties
allow-flight=false
allow-nether=true
broadcast-console-to-ops=true
difficulty=normal
enable-command-block=false
enable-rcon=false
gamemode=survival
hardcore=false
level-name=world
level-seed=8675309
max-players=40
motd=\\u00A76Welcome back!\\n\\u00A77Season four is live
online-mode=true
pvp=true
server-port=25565
simulation-distance=8
spawn-protection=16
view-distance=10
white-list=false
`;

const FILES: Record<string, string> = {
    '/server.properties': PROPERTIES,
    '/version_history.json': JSON.stringify({ currentVersion: '1.21.4-232-ver/1.21.4@12d8fe0 (MC: 1.21.4)' }),
    '/whitelist.json': JSON.stringify([{ name: 'Notch' }, { name: 'jeb_' }]),
    '/ops.json': JSON.stringify([{ name: 'Notch', level: 4 }]),
    '/banned-players.json': JSON.stringify([{ name: 'Griefer123', reason: 'Broke spawn' }]),
    '/usercache.json': JSON.stringify([{ name: 'Notch' }, { name: 'jeb_' }, { name: 'Dinnerbone' }]),
    '/plugins/Votifier/config.yml': 'host: 0.0.0.0\nport: 8192\ntokens:\n  default: k3v9q2m7x1c8b5n4\n',
    '/plugins/Votifier/rsa/public.key': 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAr4nd0mPr3v13wK3yData',
    '/logs/latest.log':
        '[21:04:02] [Server thread/INFO]: Starting minecraft server version 1.21.4\n[21:04:09] [Server thread/ERROR]: Error occurred while enabling ShopGUIPlus v1.98 (Is it up to date?)\njava.lang.NullPointerException: null\n    at net.brcdev.shopgui.ShopGuiPlugin.onEnable(ShopGuiPlugin.java:201)\n[21:04:11] [Server thread/WARN]: **** FAILED TO BIND TO PORT!\n[21:04:11] [Server thread/WARN]: The exception was: java.net.BindException: Address already in use\n',
};

const task = (action: string, payload: string, time_offset: number) => ({
    attributes: { action, payload, time_offset },
});

const variable = (env_variable: string, name: string, server_value: string, description: string) => ({
    object: 'egg_variable',
    attributes: {
        env_variable,
        name,
        description,
        server_value,
        default_value: server_value,
        is_editable: true,
        rules: 'nullable|string',
    },
});

export const STARTUP = {
    object: 'list',
    data: [
        variable('SERVER_JARFILE', 'Server Jar File', 'server.jar', 'The jar the server runs.'),
        variable('MINECRAFT_VERSION', 'Minecraft Version', '1.21.4', 'The version to install.'),
        variable('JVM_FLAGS', 'JVM Flags', '-Xms1G -Xmx1G', 'Additional Java flags.'),
    ],
    meta: {
        startup_command: 'java -Xms1G -Xmx1G -jar server.jar nogui',
        raw_startup_command: 'java {{JVM_FLAGS}} -jar {{SERVER_JARFILE}} nogui',
        docker_images: {
            'Java 17': 'ghcr.io/pterodactyl/yolks:java_17',
            'Java 21': 'ghcr.io/pterodactyl/yolks:java_21',
            'Java 25': 'ghcr.io/pterodactyl/yolks:java_25',
        },
    },
};

export const OVERVIEW: ServerOverview = {
    region: { id: 1, name: 'Frankfurt, Germany', code: 'eu.de' },
    startup: {
        enabled: true,
        can_edit: true,
        command: 'java -Xms128M -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}}',
        default: 'java -Xms128M -XX:MaxRAMPercentage=95.0 -jar {{SERVER_JARFILE}}',
    },
    egg: { id: 'egg-paper', name: 'Paper', can_change: true, can_reinstall: true },
    domains: true,
};

const egg = (name: string, description: string, current = false): EggChoice => ({
    id: `egg-${name.toLowerCase()}`,
    name,
    description,
    tags: ['Minecraft'],
    current,
});

export const EGGS: EggChoice[] = [
    egg('Bungeecord', 'For a long time, Minecraft server owners have had a dream of joining servers together.'),
    egg('Forge', 'Minecraft Forge server with support for mods.'),
    egg('Paper', 'High performance Spigot fork that aims to fix gameplay and mechanics inconsistencies.', true),
    egg('Sponge', 'A community-driven open source Minecraft: Java Edition modding platform.'),
    egg('Vanilla', 'Minecraft as Mojang ships it.'),
];

export const DOMAINS: DomainList = {
    data: [
        {
            id: 1,
            hostname: 'survival.play.example.com',
            type: 'subdomain',
            status: 'active',
            address: 'survival.play.example.com',
            records: [{ type: 'A', name: 'survival.play.example.com', value: '203.0.113.10' }],
        },
        {
            id: 2,
            hostname: 'mc.northwind.gg',
            type: 'custom',
            status: 'pending',
            address: 'mc.northwind.gg',
            records: [
                { type: 'A', name: 'mc.northwind.gg', value: '203.0.113.10' },
                { type: 'SRV', name: '_minecraft._tcp.mc.northwind.gg', value: '0 5 25570 mc.northwind.gg' },
            ],
        },
    ],
    meta: { bases: ['play.example.com', 'example.gg'], custom: true, limit: 3, can_manage: true },
};

const tool = (title: string, read_only = false) => ({ name: title.toLowerCase().replace(/ /g, '_'), title, read_only });

const AGENTS: AgentInfo = {
    enabled: true,
    url: 'https://panel.example.com/api/client/extensions/obsidian/mcp',
    tools: [
        tool('List servers', true),
        tool('Server details', true),
        tool('Start, stop or restart'),
        tool('Run a console command'),
        tool('Read the console', true),
        tool('List files', true),
        tool('Edit a file'),
        tool('Install a plugin or mod'),
        tool('Create a schedule'),
        tool('Change the egg'),
        tool('Add a subdomain'),
    ],
};

function answer(url: string, params: Record<string, string> = {}): unknown {
    if (url.endsWith('/extensions/obsidian/regions')) return { data: { regions: [OVERVIEW.region], servers: {} } };
    if (url.endsWith('/extensions/obsidian/agents')) return { data: AGENTS };
    if (url.endsWith('/extensions/obsidian/eggs')) return { data: EGGS };
    if (url.endsWith('/extensions/obsidian/domains')) return DOMAINS;
    if (url.endsWith('/extensions/obsidian')) return { data: OVERVIEW };
    if (url.endsWith('/startup')) return STARTUP;
    if (url.endsWith('/files/list')) return { data: DIRECTORIES[params.directory] ?? [] };
    if (url.endsWith('/files/contents')) return FILES[params.file];
    if (url.endsWith('/resources'))
        return {
            attributes: {
                current_state: 'offline',
                resources: { cpu_absolute: 0, memory_bytes: 0, disk_bytes: 4_200_000_000, uptime: 0 },
            },
        };
    if (url.endsWith('/logs')) return { attributes: { lines: FILES['/logs/latest.log'].split('\n') } };
    if (url.endsWith('/network/allocations'))
        return {
            data: [
                {
                    attributes: {
                        id: 1,
                        ip: '203.0.113.7',
                        ip_alias: 'play.example.net',
                        port: 25565,
                        is_default: true,
                    },
                },
                { attributes: { id: 2, ip: '203.0.113.7', ip_alias: null, port: 8192, is_default: false } },
            ],
        };
    if (url.endsWith('/schedules'))
        return {
            data: [
                {
                    attributes: {
                        id: 1,
                        name: '[Obsidian] Restart 04:00',
                        cron: { minute: '50', hour: '3', day_of_week: '*', day_of_month: '*', month: '*' },
                        is_active: true,
                        only_when_online: true,
                        next_run_at: ago(-1),
                        last_run_at: ago(0),
                        relationships: {
                            tasks: {
                                data: [
                                    task('command', 'say Restarting in 10 minutes', 0),
                                    task('command', 'say Restarting in 1 minute', 540),
                                    task('power', 'restart', 60),
                                ],
                            },
                        },
                    },
                },
            ],
        };
    return undefined;
}

const hit = (title: string, author: string, description: string, downloads: number, i: number) => ({
    project_id: `p${i}`,
    slug: title.toLowerCase().replace(/ /g, '-'),
    title,
    author,
    description,
    icon_url: null,
    downloads,
    date_modified: ago(i * 3 + 1),
    display_categories: ['management', 'utility'].slice(0, (i % 2) + 1),
});

const HITS = [
    hit('LuckPerms', 'lucko', 'A permissions plugin for Minecraft servers, fast and reliable.', 9_400_000, 1),
    hit(
        'Simple Voice Chat',
        'henkelmax',
        'A working voice chat in Minecraft with proximity audio and groups.',
        41_000_000,
        2
    ),
    hit('BlueMap', 'Blue', 'A live 3D map of your worlds that opens in any browser.', 3_100_000, 3),
    hit('Chunky', 'pop4959', 'Pre-generates chunks, quickly, efficiently, and safely.', 5_800_000, 4),
    hit('GrimAC', 'Grim', 'Free simulation anticheat designed for the newest versions.', 1_200_000, 5),
];

export function mockPanel(): void {
    vi.spyOn(http, 'get').mockImplementation((url, config) => {
        const data = answer(url, (config as { params?: Record<string, string> } | undefined)?.params);
        return data === undefined ? Promise.reject(new Error('Preview request')) : Promise.resolve({ data } as never);
    });
    vi.spyOn(http, 'post').mockResolvedValue({ data: {} } as never);
    vi.stubGlobal(
        'fetch',
        vi.fn(async (input: string | URL | Request) => {
            const url = String(input);
            const body = url.includes('/v2/search')
                ? { hits: HITS, total_hits: HITS.length }
                : url.includes('/v2/projects')
                  ? []
                  : { versions: { '1.21': ['1.21.4', '1.21.3', '1.21.1'], '1.20': ['1.20.6', '1.20.4', '1.20.1'] } };
            return { ok: true, status: 200, headers: new Headers(), json: async () => body };
        })
    );
}
