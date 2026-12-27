import { getJson, safeName } from './api';
import { cfDownload, cfLatestFile, cfSearch } from './curseforge';

export type Source = 'modrinth' | 'hangar' | 'spigot' | 'curseforge';
export type Kind = 'plugin' | 'mod' | 'modpack' | 'datapack' | 'resourcepack';

export interface Project {
    readonly source: Source;
    readonly id: string;
    readonly slug: string;
    readonly title: string;
    readonly author: string;
    readonly description: string;
    readonly icon: string | null;
    readonly downloads: number;
    readonly updated: string | null;
    readonly tags: string[];
    readonly page: string;

    readonly external?: boolean;
}

export interface SearchOptions {
    readonly query: string;
    readonly kind: Kind;
    readonly loaders: string[];
    readonly gameVersion: string | null;
    readonly category: string | null;
    readonly offset: number;

    readonly cfKey?: string;
}

export interface Category {
    readonly id: string;
    readonly label: string;
    readonly modrinth: string | null;
    readonly hangar: string | null;
}

export const categories: Category[] = [
    { id: 'all', label: 'Everything', modrinth: null, hangar: null },
    { id: 'admin', label: 'Admin', modrinth: 'management', hangar: 'admin_tools' },
    { id: 'economy', label: 'Economy', modrinth: 'economy', hangar: 'economy' },
    { id: 'social', label: 'Chat & social', modrinth: 'social', hangar: 'chat' },
    { id: 'gameplay', label: 'Gameplay', modrinth: 'game-mechanics', hangar: 'gameplay' },
    { id: 'adventure', label: 'Adventure', modrinth: 'adventure', hangar: 'role_playing' },
    { id: 'minigames', label: 'Minigames', modrinth: 'minigame', hangar: 'games' },
    { id: 'performance', label: 'Performance', modrinth: 'optimization', hangar: null },
    { id: 'worldgen', label: 'World gen', modrinth: 'worldgen', hangar: 'world_management' },
    { id: 'utility', label: 'Utility', modrinth: 'utility', hangar: 'misc' },
    { id: 'library', label: 'Libraries', modrinth: 'library', hangar: 'dev_tools' },
];

const PAGE = 18;

export const pageSize = PAGE;

interface ModrinthHit {
    project_id: string;
    slug: string;
    title: string;
    author: string;
    description: string;
    icon_url: string | null;
    downloads: number;
    date_modified: string;
    display_categories: string[];
}

const MODRINTH_TYPES: Record<Kind, string[]> = {
    plugin: ['project_type:plugin', 'project_type:mod'],
    mod: ['project_type:mod'],
    modpack: ['project_type:modpack'],
    datapack: ['project_type:datapack'],
    resourcepack: ['project_type:resourcepack'],
};

export function modrinthLoaders(kind: Kind, loaders: string[]): string[] {
    if (kind === 'datapack') return ['datapack'];
    if (kind === 'resourcepack') return ['minecraft'];
    if (kind === 'modpack') return [];
    return loaders;
}

async function searchModrinth(o: SearchOptions, signal?: AbortSignal): Promise<{ hits: Project[]; total: number }> {
    const category = categories.find((c) => c.id === o.category)?.modrinth;
    const facets: string[][] = [MODRINTH_TYPES[o.kind]];

    if (o.kind === 'plugin' || o.kind === 'mod') facets.push(o.loaders.map((l) => `categories:${l}`));
    if (o.gameVersion) facets.push([`versions:${o.gameVersion}`]);
    if (category) facets.push([`categories:${category}`]);

    const params = new URLSearchParams({
        query: o.query,
        limit: String(PAGE),
        offset: String(o.offset),
        index: o.query ? 'relevance' : 'downloads',
        facets: JSON.stringify(facets),
    });
    const data = await getJson<{ hits: ModrinthHit[]; total_hits: number }>(
        `https://api.modrinth.com/v2/search?${params}`,
        signal
    );

    return {
        total: data.total_hits,
        hits: data.hits.map((h) => ({
            source: 'modrinth',
            id: h.project_id,
            slug: h.slug,
            title: h.title,
            author: h.author,
            description: h.description,
            icon: h.icon_url || null,
            downloads: h.downloads,
            updated: h.date_modified,
            tags: h.display_categories.slice(0, 3),
            page: `https://modrinth.com/project/${h.slug}`,
        })),
    };
}

interface ModrinthVersion {
    version_number: string;
    loaders: string[];
    game_versions: string[];
    files: { url: string; filename: string; primary: boolean; size: number; hashes: { sha1?: string } }[];
}

export interface Resolved {
    readonly url: string;
    readonly filename: string;

    readonly exact: boolean;
    readonly sha1?: string;
    readonly loaders?: string[];
}

export async function modrinthDownload(
    idOrSlug: string,
    loaders: string[],
    gameVersion: string | null
): Promise<Resolved> {
    const query = (withVersion: boolean) =>
        new URLSearchParams({
            include_changelog: 'false',
            ...(loaders.length ? { loaders: JSON.stringify(loaders) } : {}),
            ...(withVersion && gameVersion ? { game_versions: JSON.stringify([gameVersion]) } : {}),
        });
    const url = (withVersion: boolean) =>
        `https://api.modrinth.com/v2/project/${idOrSlug}/version?${query(withVersion)}`;

    let versions = await getJson<ModrinthVersion[]>(url(true));
    const exact = versions.length > 0;
    if (!exact && gameVersion) versions = await getJson<ModrinthVersion[]>(url(false));
    const file = versions[0]?.files.find((f) => f.primary) ?? versions[0]?.files[0];
    if (!file) throw new Error(`No ${loaders[0] ?? ''} build of ${idOrSlug} was found.`.replace('  ', ' '));

    return {
        url: file.url,
        filename: safeName(file.filename),
        exact,
        sha1: file.hashes.sha1,
        loaders: versions[0].loaders,
    };
}

interface HangarProject {
    name: string;
    namespace: { owner: string; slug: string };
    stats: { downloads: number };
    description: string;
    avatarUrl: string | null;
    lastUpdated: string;
    category: string;
}

const hangarPlatform = (loaders: string[]) => (loaders.includes('velocity') ? 'VELOCITY' : 'PAPER');

async function searchHangar(o: SearchOptions, signal?: AbortSignal): Promise<{ hits: Project[]; total: number }> {
    const category = categories.find((c) => c.id === o.category)?.hangar;
    const params = new URLSearchParams({
        q: o.query,
        limit: String(PAGE),
        offset: String(o.offset),
        sort: o.query ? '-stars' : '-downloads',
        platform: hangarPlatform(o.loaders),
        ...(o.gameVersion ? { version: o.gameVersion } : {}),
        ...(category ? { category } : {}),
    });
    const data = await getJson<{ pagination: { count: number }; result: HangarProject[] }>(
        `https://hangar.papermc.io/api/v1/projects?${params}`,
        signal
    );

    return {
        total: data.pagination.count,
        hits: data.result.map((p) => ({
            source: 'hangar',
            id: p.namespace.slug,
            slug: p.namespace.slug,
            title: p.name,
            author: p.namespace.owner,
            description: p.description,
            icon: p.avatarUrl,
            downloads: p.stats.downloads,
            updated: p.lastUpdated,
            tags: [p.category.replace(/_/g, ' ')],
            page: `https://hangar.papermc.io/${p.namespace.owner}/${p.namespace.slug}`,
        })),
    };
}

interface HangarVersion {
    name: string;
    downloads: Record<
        string,
        { downloadUrl: string | null; externalUrl: string | null; fileInfo: { name: string } | null }
    >;
}

export async function hangarDownload(
    slug: string,
    loaders: string[],
    gameVersion: string | null = null
): Promise<{ url: string; filename: string; exact: boolean }> {
    const platform = hangarPlatform(loaders);
    const load = (matching: string | null) =>
        getJson<{ result: HangarVersion[] }>(
            `https://hangar.papermc.io/api/v1/projects/${encodeURIComponent(slug)}/versions?limit=5&channel=Release&platform=${platform}${
                matching ? `&platformVersion=${encodeURIComponent(matching)}` : ''
            }`
        );
    let data = await load(gameVersion);
    const exact = !gameVersion || data.result.length > 0;
    if (!exact) data = await load(null);
    const version = data.result.find((v) => v.downloads[platform]);
    const file = version?.downloads[platform];
    if (file && !file.downloadUrl && file.externalUrl && !/\.jar(\?|$)/i.test(file.externalUrl))
        throw new Error(`${slug} is hosted outside Hangar. Download it from its project page.`);
    const url = file?.downloadUrl ?? file?.externalUrl;
    if (!version || !file || !url) throw new Error(`Hangar has no ${platform.toLowerCase()} release of ${slug}.`);

    const name = file.fileInfo?.name ?? (version.name === slug ? `${slug}.jar` : `${slug}-${version.name}.jar`);
    return { url, filename: safeName(name), exact };
}

interface SpigetResource {
    id: number;
    name: string;
    tag: string;
    external: boolean;
    premium?: boolean;
    downloads: number;
    updateDate: number;
    icon?: { data?: string };
    author?: { id: number };
}

async function searchSpigot(o: SearchOptions, signal?: AbortSignal): Promise<{ hits: Project[]; total: number }> {
    const params = new URLSearchParams({
        size: String(PAGE),
        page: String(Math.floor(o.offset / PAGE) + 1),
        sort: '-downloads',
        fields: 'id,name,tag,external,premium,downloads,updateDate,icon',
    });
    const url = o.query
        ? `https://api.spiget.org/v2/search/resources/${encodeURIComponent(o.query)}?field=name&${params}`
        : `https://api.spiget.org/v2/resources/free?${params}`;
    const response = await fetch(url, { signal });

    if (response.status === 404) return { hits: [], total: 0 };
    if (!response.ok) throw new Error(`SpigotMC answered ${response.status}.`);
    const data = (await response.json()) as SpigetResource[];
    const total = Number(response.headers.get('X-Page-Count') ?? 1) * PAGE;

    return {
        total,
        hits: data.map((r) => ({
            source: 'spigot',
            id: String(r.id),
            slug: String(r.id),
            title: r.name,
            author: 'SpigotMC',
            description: r.tag,
            icon: r.icon?.data ? `data:image/png;base64,${r.icon.data}` : null,
            downloads: r.downloads,
            updated: r.updateDate ? new Date(r.updateDate * 1000).toISOString() : null,
            tags: [],
            page: `https://www.spigotmc.org/resources/${r.id}/`,
            external: r.external || r.premium === true,
        })),
    };
}

export function search(source: Source, options: SearchOptions, signal?: AbortSignal) {
    if (source === 'curseforge') {
        if (!options.cfKey) return Promise.resolve({ hits: [], total: 0 });
        const kind =
            options.kind === 'plugin' || options.kind === 'mod' || options.kind === 'modpack' ? options.kind : 'mod';
        return cfSearch(options.cfKey, { ...options, kind, pageSize: PAGE }, signal);
    }
    if (source === 'hangar') return searchHangar(options, signal);
    if (source === 'spigot') return searchSpigot(options, signal);
    return searchModrinth(options, signal);
}

export async function downloadFor(
    project: Project,
    loaders: string[],
    gameVersion: string | null,
    kind: Kind = 'plugin',
    cfKey = ''
): Promise<Resolved> {
    if (project.source === 'modrinth') return modrinthDownload(project.id, modrinthLoaders(kind, loaders), gameVersion);
    if (project.source === 'curseforge') {
        if (project.external)
            throw new Error(`The author only allows downloads from CurseForge itself: ${project.page}`);
        const { file, exact } = await cfLatestFile(cfKey, project.id, gameVersion, kind === 'mod' ? loaders : []);
        return { ...cfDownload(file, project.page), exact };
    }
    if (project.source === 'hangar') return hangarDownload(project.slug, loaders, gameVersion);
    if (project.external) throw new Error(`${project.title} is hosted outside SpigotMC; download it from its page.`);

    return {
        url: `https://api.spiget.org/v2/resources/${project.id}/download`,
        filename: safeName(`${project.title}.jar`),
        exact: true,
    };
}

export const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

export const looksInstalled = (names: readonly string[], ...keys: string[]) => {
    const wanted = keys.map(normalise).filter((k) => k.length >= 3);
    return names.some((name) => wanted.some((key) => normalise(name.replace(/\.jar$/i, '')).startsWith(key)));
};

export const compact = (n: number) =>
    n >= 1_000_000
        ? `${(n / 1_000_000).toFixed(1)}M`
        : n >= 1_000
          ? `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`
          : String(n);
