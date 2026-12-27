import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Crown, ListChecks, LogOut, RefreshCw, ShieldOff, UserMinus, UserPlus, Users } from 'lucide-react';
import {
    Button,
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    Tooltip,
    cn,
    toast,
    useServerPermission,
    useServerResources,
    useServerWebsocketEvent,
    Dialog,
} from '@pterodactyl/sdk';
import { useToolkit } from '../lib/useToolkit';
import Page, { Segmented } from '../ui/Page';

const stateOf = (response: unknown) =>
    (response as { attributes?: { current_state?: string } } | undefined)?.attributes?.current_state;

type Tab = 'online' | 'whitelist' | 'ops' | 'banned' | 'known';

interface Listed {
    readonly name: string;
    readonly note?: string;
}

const plain = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, '').replace(/§./g, '');

const PLAYER = /^[~.*]?[A-Za-z0-9_]{2,17}$/;

export const namesIn = (line: string): string[] =>
    plain(line)
        .replace(/^(?:\[[^\]]*\]:?\s*)+/, '')
        .replace(/^[\w -]{1,32}:\s+/, '')
        .split(/,\s*/)
        .map((name) => name.replace(/\[[^\]]*\]\s*/g, '').trim())
        .filter((name) => PLAYER.test(name));

export function parseList(line: string): { online: number; max: number; names: string[] | null } | null {
    const match = /There are (\d+)(?: of a max of | out of maximum |\/)(\d+) players online[.:]?\s*(.*)$/i.exec(
        plain(line)
    );
    if (!match) return null;
    const count = Number(match[1]);
    const names = match[3].trim() ? namesIn(match[3]) : [];
    return { online: count, max: Number(match[2]), names: names.length > 0 || count === 0 ? names : null };
}

const head = (name: string) => `https://mc-heads.net/avatar/${encodeURIComponent(name)}/40`;

function useJsonList(file: string, map: (entry: Record<string, unknown>) => Listed) {
    const { id, api } = useToolkit();
    return useQuery({
        queryKey: ['obsidian-mc', id, 'json', file],
        queryFn: async () => {
            const raw = await api.readOrNull(file);
            try {
                return raw ? (JSON.parse(raw) as Record<string, unknown>[]).map(map) : [];
            } catch {
                return [];
            }
        },
        staleTime: 15_000,
    });
}

export default function PlayersScreen() {
    const { id, api, server } = useToolkit();
    const client = useQueryClient();
    const canConsole = useServerPermission('control.console');
    const [tab, setTab] = useState<Tab>('online');
    const [online, setOnline] = useState<{ names: string[]; count: number; max: number } | null>(null);
    const [name, setName] = useState('');
    const awaited = useRef({ left: 0, tries: 0 });
    const [confirming, setConfirming] = useState<{ title: string; text: string; run: () => void } | null>(null);
    const running = useServerResources(server.attributes.uuid, stateOf).data === 'running';

    const whitelist = useJsonList('/whitelist.json', (e) => ({ name: String(e.name) }));
    const ops = useJsonList('/ops.json', (e) => ({ name: String(e.name), note: `Level ${String(e.level ?? 4)}` }));
    const banned = useJsonList('/banned-players.json', (e) => ({
        name: String(e.name),
        note: e.reason ? String(e.reason) : undefined,
    }));
    const known = useJsonList('/usercache.json', (e) => ({ name: String(e.name) }));

    useServerWebsocketEvent('console output', (line) => {
        const parsed = parseList(line);
        if (parsed) {
            setOnline({ names: parsed.names ?? [], count: parsed.online, max: parsed.max });
            awaited.current = parsed.names === null ? { left: parsed.online, tries: 6 } : { left: 0, tries: 0 };
            return;
        }
        if (awaited.current.left <= 0 || awaited.current.tries <= 0) return;
        const names = namesIn(line).slice(0, awaited.current.left);
        awaited.current = { left: awaited.current.left - names.length, tries: awaited.current.tries - 1 };
        if (names.length > 0) setOnline((now) => now && { ...now, names: [...new Set([...now.names, ...names])] });
    });

    const refreshOnline = useCallback(() => {
        if (canConsole && running) void api.command('list').catch(() => undefined);
    }, [api, canConsole, running]);

    useEffect(() => {
        if (!running) {
            setOnline(null);
            return;
        }
        refreshOnline();
        const timer = window.setInterval(() => {
            if (!document.hidden) refreshOnline();
        }, 60_000);
        return () => window.clearInterval(timer);
    }, [refreshOnline, running]);

    const run = async (command: string, done: string) => {
        try {
            await api.command(command);
            toast.success(done);

            window.setTimeout(() => {
                void client.invalidateQueries({ queryKey: ['obsidian-mc', id, 'json'] });
                refreshOnline();
            }, 1200);
        } catch {
            toast.error('The server must be running to do that.');
        }
    };

    const lists: Record<Tab, Listed[]> = {
        online: (online?.names ?? []).map((n) => ({ name: n })),
        whitelist: whitelist.data ?? [],
        ops: ops.data ?? [],
        banned: banned.data ?? [],
        known: known.data ?? [],
    };
    const opNames = new Set(lists.ops.map((p) => p.name.toLowerCase()));
    const listed = new Set(lists.whitelist.map((p) => p.name.toLowerCase()));

    const action = (icon: typeof Ban, label: string, onClick: () => void, danger = false) => {
        const Glyph = icon;
        return (
            <Tooltip content={label} key={label}>
                <button
                    type='button'
                    aria-label={label}
                    disabled={!canConsole || !running}
                    onClick={onClick}
                    className={cn(
                        'grid size-10 place-items-center rounded-full text-muted-foreground transition hover:bg-muted disabled:opacity-40',
                        danger ? 'hover:text-destructive' : 'hover:text-foreground'
                    )}
                >
                    <Glyph className='size-4' aria-hidden />
                </button>
            </Tooltip>
        );
    };

    const actionsFor = (p: Listed) => {
        const n = p.name;
        if (tab === 'banned') return [action(ShieldOff, `Pardon ${n}`, () => run(`pardon ${n}`, `Pardoned ${n}.`))];
        const out = [];
        if (tab === 'online')
            out.push(
                action(
                    LogOut,
                    `Kick ${n}`,
                    () =>
                        setConfirming({
                            title: `Kick ${n}?`,
                            text: 'They are disconnected and can join again right away.',
                            run: () => void run(`kick ${n}`, `Kicked ${n}.`),
                        }),
                    true
                )
            );
        out.push(
            opNames.has(n.toLowerCase())
                ? action(Crown, `Remove operator ${n}`, () => run(`deop ${n}`, `${n} is no longer an operator.`))
                : action(Crown, `Make ${n} an operator`, () => run(`op ${n}`, `${n} is now an operator.`))
        );
        out.push(
            listed.has(n.toLowerCase())
                ? action(UserMinus, `Remove ${n} from the whitelist`, () =>
                      run(`whitelist remove ${n}`, `Removed ${n} from the whitelist.`)
                  )
                : action(UserPlus, `Whitelist ${n}`, () => run(`whitelist add ${n}`, `Whitelisted ${n}.`))
        );
        out.push(
            action(
                Ban,
                `Ban ${n}`,
                () =>
                    setConfirming({
                        title: `Ban ${n}?`,
                        text: 'They are disconnected and cannot join until you pardon them.',
                        run: () => void run(`ban ${n}`, `Banned ${n}.`),
                    }),
                true
            )
        );
        return out;
    };

    const people = lists[tab];
    const valid = /^[A-Za-z0-9_]{3,16}$/.test(name);

    return (
        <Page
            title='Players'
            description='Who is online, who can join, and who runs the place.'
            actions={
                <Button color='grey' onClick={refreshOnline} disabled={!canConsole || !running}>
                    <RefreshCw className='size-4' aria-hidden /> Refresh
                </Button>
            }
        >
            <div className='grid grid-cols-2 gap-4 md:grid-cols-4'>
                {[
                    ['Online now', online ? `${online.count}` : '0', online ? ` / ${online.max}` : ''],
                    ['Whitelisted', String(lists.whitelist.length), ''],
                    ['Operators', String(lists.ops.length), ''],
                    ['Banned', String(lists.banned.length), ''],
                ].map(([label, value, suffix]) => (
                    <div key={label} className='rounded-xl border border-border bg-card p-5 sm:px-6'>
                        <p className='text-sm text-muted-foreground'>{label}</p>
                        <p className='mt-1 text-2xl font-bold tabular-nums'>
                            {value}
                            <span className='text-sm font-medium text-muted-foreground'>{suffix}</span>
                        </p>
                    </div>
                ))}
            </div>

            <div className='flex flex-wrap items-center gap-3'>
                <Segmented
                    label='Lists'
                    value={tab}
                    onChange={setTab}
                    options={[
                        { value: 'online', label: 'Online' },
                        { value: 'whitelist', label: 'Whitelist' },
                        { value: 'ops', label: 'Operators' },
                        { value: 'banned', label: 'Banned' },
                        { value: 'known', label: 'Everyone' },
                    ]}
                />
                <form
                    className='ml-auto flex w-full gap-2 sm:w-auto'
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (!valid) return;
                        void run(`whitelist add ${name}`, `Whitelisted ${name}.`);
                        setName('');
                    }}
                >
                    <input
                        value={name}
                        onChange={(e) => setName(e.target.value.trim())}
                        placeholder='Player name'
                        aria-label='Player name'
                        className='h-10 min-w-0 flex-1 rounded-full border border-input-border bg-input px-4 text-sm sm:w-48'
                    />
                    <Button type='submit' disabled={!valid || !canConsole || !running}>
                        <ListChecks className='size-4' aria-hidden /> Whitelist
                    </Button>
                </form>
            </div>

            {people.length === 0 ? (
                <Empty className='rounded-xl border border-border py-10'>
                    <EmptyHeader>
                        <EmptyMedia variant='icon'>
                            <Users />
                        </EmptyMedia>
                        <EmptyTitle>{tab === 'online' ? 'Nobody online' : 'Nobody here yet'}</EmptyTitle>
                        <EmptyDescription>
                            {tab !== 'online'
                                ? 'Players show up here as the server sees them.'
                                : running
                                  ? 'Players show up here when they join.'
                                  : 'Start the server to see who is playing.'}
                        </EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <ul className='grid gap-4 lg:grid-cols-2'>
                    {people.map((p) => (
                        <li
                            key={p.name}
                            className='flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5'
                        >
                            <img
                                src={head(p.name)}
                                alt=''
                                loading='lazy'
                                className='size-9 rounded-md [image-rendering:pixelated]'
                            />
                            <span className='min-w-0 flex-1'>
                                <span className='flex items-center gap-1.5 truncate text-sm font-semibold'>
                                    {p.name}
                                    {opNames.has(p.name.toLowerCase()) && (
                                        <Crown className='size-3 text-warning' aria-label='operator' />
                                    )}
                                </span>
                                {p.note && (
                                    <span className='block truncate text-xs text-muted-foreground'>{p.note}</span>
                                )}
                            </span>
                            <span className='flex'>{actionsFor(p)}</span>
                        </li>
                    ))}
                </ul>
            )}
            <Dialog.Confirm
                open={confirming !== null}
                onClose={() => setConfirming(null)}
                title={confirming?.title ?? ''}
                confirm={confirming?.title.split(' ')[0] ?? 'Confirm'}
                onConfirmed={() => {
                    confirming?.run();
                    setConfirming(null);
                }}
            >
                {confirming?.text}
            </Dialog.Confirm>
        </Page>
    );
}
