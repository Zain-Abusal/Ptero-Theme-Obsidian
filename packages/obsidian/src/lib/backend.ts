import { useQuery, useQueryClient } from '@tanstack/react-query';
import { http, invalidateServerData } from '@pterodactyl/sdk';

export interface Region {
    readonly id: number;
    readonly name: string;
    readonly code: string;
}

export interface ServerOverview {
    readonly region: Region | null;
    readonly startup: {
        readonly enabled: boolean;
        readonly can_edit: boolean;
        readonly command: string | null;
        readonly default: string | null;
    };
    readonly egg: {
        readonly id: string | null;
        readonly name: string | null;
        readonly can_change: boolean;
        readonly can_reinstall: boolean;
    };
    readonly domains: boolean;
}

export interface EggChoice {
    readonly id: string;
    readonly name: string;
    readonly description: string | null;
    readonly tags: readonly string[];
    readonly current: boolean;
}

export interface DnsRecord {
    readonly type: string;
    readonly name: string;
    readonly value: string;
}

export interface ServerDomain {
    readonly id: number;
    readonly hostname: string;
    readonly type: 'subdomain' | 'custom';
    readonly status: 'active' | 'pending' | 'failed';
    readonly address: string;
    readonly records: readonly DnsRecord[];
}

export interface DomainList {
    readonly data: readonly ServerDomain[];
    readonly meta: {
        readonly bases: readonly string[];
        readonly custom: boolean;
        readonly limit: number;
        readonly can_manage: boolean;
    };
}

export interface AgentInfo {
    readonly enabled: boolean;
    readonly url: string;
    readonly tools: readonly { readonly name: string; readonly title: string; readonly read_only: boolean }[];
}

const server = (id: string, path = '') => `/api/client/servers/${id}/extensions/obsidian${path}`;
const account = '/api/client/extensions/obsidian';
const keys = {
    overview: (id: string) => ['obsidian', 'overview', id] as const,
    eggs: (id: string) => ['obsidian', 'eggs', id] as const,
    domains: (id: string) => ['obsidian', 'domains', id] as const,
};

export function useOverview(id: string | undefined) {
    return useQuery({
        queryKey: keys.overview(id ?? ''),
        queryFn: async () => (await http.get<{ data: ServerOverview }>(server(id!))).data.data,
        enabled: !!id,
        staleTime: 60_000,
        retry: false,
    });
}

export function useRegions(): (uuid: string) => Region | undefined {
    const { data } = useQuery({
        queryKey: ['obsidian', 'regions'],
        queryFn: async () =>
            (await http.get<{ data: { regions: Region[]; servers: Record<string, number> } }>(`${account}/regions`))
                .data.data,
        staleTime: 10 * 60_000,
        retry: false,
    });

    return (uuid) => data?.regions?.find((region) => region.id === data.servers[uuid]);
}

export function useEggs(id: string, enabled: boolean) {
    return useQuery({
        queryKey: keys.eggs(id),
        queryFn: async () => (await http.get<{ data: EggChoice[] }>(server(id, '/eggs'))).data.data,
        enabled,
        staleTime: 60_000,
    });
}

export function useDomains(id: string) {
    return useQuery({
        queryKey: keys.domains(id),
        queryFn: async () => (await http.get<DomainList>(server(id, '/domains'))).data,
        staleTime: 15_000,
    });
}

export function useAgentInfo() {
    return useQuery({
        queryKey: ['obsidian', 'agents'],
        queryFn: async () => (await http.get<{ data: AgentInfo }>(`${account}/agents`)).data.data,
        staleTime: 5 * 60_000,
        retry: false,
    });
}

export async function createAgentKey(description: string): Promise<string> {
    const { data } = await http.post<{
        attributes: { identifier: string };
        meta: { secret_token: string };
    }>('/api/client/account/api-keys', { description, allowed_ips: [] });
    return data.attributes.identifier + data.meta.secret_token;
}

export function useServerActions(id: string) {
    const client = useQueryClient();
    const refreshStartup = () => {
        void invalidateServerData(id, ['server', 'startup']);
        for (const queryKey of [keys.overview(id), keys.eggs(id), ['obsidian-mc', id]])
            void client.invalidateQueries({ queryKey });
    };
    const refreshDomains = () => void client.invalidateQueries({ queryKey: keys.domains(id) });

    return {
        async saveCommand(command: string, previous: string) {
            await http.put(server(id, '/startup'), { command, previous }).finally(refreshStartup);
        },
        async changeEgg(egg: string, reinstall: boolean) {
            await http.put(server(id, '/egg'), { egg, reinstall });
            refreshStartup();
        },
        async addDomain(
            input: { type: 'subdomain'; name: string; base: string } | { type: 'custom'; hostname: string }
        ) {
            const { data } = await http.post<{ data: ServerDomain }>(server(id, '/domains'), input);
            refreshDomains();
            return data.data;
        },
        async checkDomain(domain: number) {
            const { data } = await http.post<{ data: ServerDomain }>(server(id, `/domains/${domain}/check`));
            refreshDomains();
            return data.data;
        },
        async removeDomain(domain: number) {
            await http.delete(server(id, `/domains/${domain}`));
            refreshDomains();
        },
    };
}
