import type { ServerApi } from './api';
import { STARTER_URL, LOADER_CLEANUP, installerFor, type LoaderBuild, type ModLoader } from '../../mc/loaders';

type Files = Pick<ServerApi, 'install' | 'list' | 'remove' | 'rename'>;

export interface ReplaceOptions {
    readonly maxMb: number;
    readonly backup: boolean;
}

export async function downloadAside(api: Files, url: string, name: string, maxMb: number): Promise<string> {
    const temporary = `obsidian-new-${name}`;
    await api.remove('/', [temporary]).catch(() => undefined);
    await api.install(url, '/', temporary, { maxMb });
    if (!(await api.list('/')).some((entry) => entry.name === temporary))
        throw new Error(`${name} could not be downloaded, so nothing was changed.`);
    return temporary;
}

export async function swapIn(api: Files, temporary: string, name: string, backup: boolean): Promise<void> {
    const saved = `${name}.bak`;
    const root = await api.list('/');
    const exists = root.some((entry) => entry.name === name);
    if (exists) {
        if (root.some((entry) => entry.name === saved)) await api.remove('/', [saved]);
        await api.rename('/', name, saved);
    }
    try {
        await api.rename('/', temporary, name);
    } catch (error) {
        if (exists) await api.rename('/', saved, name).catch(() => undefined);
        throw error;
    }
    if (exists && !backup) await api.remove('/', [saved]).catch(() => undefined);
}

export async function replaceFile(api: Files, url: string, name: string, options: ReplaceOptions): Promise<void> {
    const temporary = await downloadAside(api, url, name, options.maxMb);
    await swapIn(api, temporary, name, options.backup);
}

export async function installModLoader(
    api: Files & Pick<ServerApi, 'setVariable'>,
    loader: ModLoader,
    build: Pick<LoaderBuild, 'minecraft' | 'loader'>,
    options: ReplaceOptions & { readonly jar: string; readonly log: (line: string) => void }
): Promise<void> {
    const { log } = options;
    const installer = installerFor(loader, build);
    log('Downloading the server starter…');
    const starter = await downloadAside(api, STARTER_URL, 'server.jar', options.maxMb);
    log(`Downloading ${installer.filename}…`);
    const fresh = await downloadAside(api, installer.url, installer.filename, options.maxMb);
    const stale = (await api.list('/'))
        .filter(
            (entry) =>
                entry.isFile &&
                entry.name !== fresh &&
                (/-installer\.jar$/i.test(entry.name) || LOADER_CLEANUP.includes(entry.name))
        )
        .map((entry) => entry.name);
    if (stale.length) await api.remove('/', stale);
    await api.rename('/', fresh, installer.filename);
    await swapIn(api, starter, 'server.jar', options.backup);
    if (options.jar !== 'server.jar') await api.setVariable('SERVER_JARFILE', 'server.jar');
}
