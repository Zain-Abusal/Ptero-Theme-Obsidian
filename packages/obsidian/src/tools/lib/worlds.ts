import { http } from '@pterodactyl/sdk';
import type { Entry, ServerApi } from './api';

const NOT_WORLDS = new Set([
    'plugins',
    'mods',
    'config',
    'logs',
    'libraries',
    'cache',
    'versions',
    'crash-reports',
    'bundler',
    'disabled-plugins',
    'defaultconfigs',
    'kubejs',
    'scripts',
    'resourcepacks',
    'shaderpacks',
    'journeymap',
    'backups',
    'debug',
    'local',
]);

export const MAX_PROBES = 12;

export interface World {
    readonly name: string;

    readonly dimensions: string[];
}

export function worldCandidates(root: readonly Entry[], levelName: string): string[] {
    const dirs = root
        .filter((e) => !e.isFile && !e.name.startsWith('.') && !NOT_WORLDS.has(e.name.toLowerCase()))
        .map((e) => e.name);
    const score = (name: string) =>
        name === levelName ? 0 : /^world/i.test(name) ? 1 : /(_nether|_the_end)$/i.test(name) ? 2 : 3;

    return dirs.sort((a, b) => score(a) - score(b) || a.localeCompare(b)).slice(0, MAX_PROBES);
}

export function groupWorlds(withLevel: readonly string[]): World[] {
    const set = new Set(withLevel);
    const worlds: World[] = [];
    for (const name of withLevel) {
        const base = name.replace(/_(nether|the_end)$/i, '');
        if (base !== name && set.has(base)) continue;
        worlds.push({ name, dimensions: ['nether', 'the_end'].filter((d) => set.has(`${name}_${d}`)) });
    }
    return worlds;
}

export async function findWorlds(api: ServerApi, levelName: string): Promise<World[]> {
    const root = await api.listOrEmpty('/');
    const candidates = worldCandidates(root, levelName);
    const hasLevel = await Promise.all(
        candidates.map(async (dir) =>
            (await api.listOrEmpty(`/${dir}`)).some((e) => e.name === 'level.dat') ? dir : null
        )
    );
    return groupWorlds(hasLevel.filter((d): d is string => d !== null));
}

export async function compress(id: string, files: string[]): Promise<string> {
    const { data } = await http.post<{ attributes: { name: string } }>(`/api/client/servers/${id}/files/compress`, {
        root: '/',
        files,
    });
    return data.attributes.name;
}

export async function downloadUrl(id: string, file: string): Promise<string> {
    const { data } = await http.get<{ attributes: { url: string } }>(`/api/client/servers/${id}/files/download`, {
        params: { file },
    });
    return data.attributes.url;
}

export const asideName = (name: string, date = new Date()) =>
    `${name}-old-${date.toISOString().slice(0, 16).replace('T', '-').replace(':', '')}`;

export const DIMENSIONS = ['nether', 'the_end'] as const;

export const asideMoves = (world: World, date = new Date()): { from: string; to: string }[] => {
    const aside = asideName(world.name, date);
    return [
        { from: world.name, to: aside },
        ...world.dimensions.map((d) => ({ from: `${world.name}_${d}`, to: `${aside}_${d}` })),
    ];
};

export async function locateWorld(api: Pick<ServerApi, 'list'>, folder: string, depth = 0): Promise<string | null> {
    const entries = await api.list(`/${folder}`);
    if (entries.some((e) => e.isFile && e.name === 'level.dat')) return folder;
    if (depth >= 3) return null;
    const folders = entries
        .filter((e) => !e.isFile && e.name !== '__MACOSX')
        .sort(
            (a, b) =>
                Number(/_(nether|the_end)$/i.test(a.name)) - Number(/_(nether|the_end)$/i.test(b.name)) ||
                a.name.localeCompare(b.name)
        );
    for (const entry of folders) {
        const found = await locateWorld(api, `${folder}/${entry.name}`, depth + 1);
        if (found) return found;
    }
    return null;
}

export async function importWorld(
    api: ServerApi,
    { url, archive, level, say }: { url: string; archive: string; level: string; say: (line: string) => void }
): Promise<void> {
    const stamp = new Date();
    const temporary = `obsidian-import-${stamp.getTime()}`;
    await api.mkdir('/', temporary);
    try {
        say(`Downloading ${archive}…`);
        await api.pull(url, `/${temporary}`, archive);
        say('Unpacking it…');
        await api.decompress(`/${temporary}`, archive);
        await api.remove(`/${temporary}`, [archive]);
        const found = await locateWorld(api, temporary);
        if (!found) throw new Error('That archive holds no Minecraft world (no level.dat). Nothing was changed.');

        const root = (await api.list('/')).map((e) => e.name);
        const parent = found.split('/').slice(0, -1).join('/');
        const siblings = parent ? (await api.list(`/${parent}`)).map((e) => e.name) : [];
        const original = found.split('/').pop()!;
        const current: World = {
            name: level,
            dimensions: DIMENSIONS.filter((d) => root.includes(`${level}_${d}`)),
        };
        if (root.includes(level)) {
            say(`Keeping your current world as ${asideName(level, stamp)}…`);
            for (const move of asideMoves(current, stamp)) await api.rename('/', move.from, move.to);
        }
        try {
            await api.rename('/', found, level);
        } catch (error) {
            if (root.includes(level))
                for (const move of asideMoves(current, stamp))
                    await api.rename('/', move.to, move.from).catch(() => undefined);
            throw error;
        }
        for (const d of DIMENSIONS)
            if (siblings.includes(`${original}_${d}`))
                await api.rename('/', `${parent}/${original}_${d}`, `${level}_${d}`);
        say('Done.');
    } finally {
        await api.remove('/', [temporary]).catch(() => undefined);
    }
}
