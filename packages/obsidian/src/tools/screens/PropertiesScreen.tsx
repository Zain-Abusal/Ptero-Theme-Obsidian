import { Suspense, lazy, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Search } from 'lucide-react';
import { Alert, Spinner, Switch, cn, toast } from '@pterodactyl/sdk';
import {
    FIELDS,
    GROUPS,
    fieldByKey,
    parseProperties,
    pendingEdits,
    serializeProperties,
    type Field,
} from '../lib/properties';
import { useToolkit } from '../lib/useToolkit';
import Page, { Segmented, attempt } from '../ui/Page';
import MotdEditor from '../ui/MotdEditor';
import SaveBar from '../ui/SaveBar';
import Collapse from '../../ui/Collapse';

const FILE = '/server.properties';

const YamlEditor = lazy(() => import('../lib/yaml-editor'));

const CONFIGS = [
    { label: 'Bukkit', file: '/bukkit.yml' },
    { label: 'Spigot', file: '/spigot.yml' },
    { label: 'Paper', file: '/config/paper-global.yml' },
    { label: 'Paper worlds', file: '/config/paper-world-defaults.yml' },
];

const bool = (value: string | undefined) => value === 'true';

function Control({ field, value, onChange }: { field: Field; value: string; onChange: (value: string) => void }) {
    const { kind } = field;
    const input =
        'h-10 w-full rounded-lg border border-input-border bg-input px-3 text-sm outline-none focus:ring-2 focus:ring-ring';

    if (kind.type === 'toggle') {
        return (
            <Switch checked={bool(value)} onChange={() => onChange(String(!bool(value)))} aria-label={field.label} />
        );
    }
    if (kind.type === 'select') {
        const options = Object.entries(kind.options);
        return (
            <div className='flex flex-wrap gap-2'>
                {(options.some(([k]) => k === value) || !value
                    ? options
                    : [...options, [value, value] as [string, string]]
                ).map(([k, label]) => (
                    <button
                        key={k}
                        type='button'
                        aria-pressed={value === k}
                        onClick={() => onChange(k)}
                        className={cn(
                            'obs-chip min-h-8 rounded-full border px-3 text-xs font-semibold',
                            value === k
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border hover:bg-muted'
                        )}
                    >
                        {label}
                    </button>
                ))}
            </div>
        );
    }
    if (kind.type === 'number') {
        return (
            <span className='flex w-full items-center gap-2 md:w-auto'>
                <input
                    type='number'
                    value={value}
                    min={kind.min}
                    max={kind.max}
                    onChange={(e) => onChange(e.target.value)}
                    aria-label={field.label}
                    className={cn(input, 'tabular-nums md:w-28')}
                />
                {kind.unit && <span className='w-14 shrink-0 text-xs text-muted-foreground'>{kind.unit}</span>}
            </span>
        );
    }
    return (
        <input value={value} onChange={(e) => onChange(e.target.value)} aria-label={field.label} className={input} />
    );
}

export default function PropertiesScreen() {
    const { id, api, server } = useToolkit();
    const client = useQueryClient();
    const load = async () => {
        const exists = (await api.list('/')).some((entry) => `/${entry.name}` === FILE);
        return parseProperties(exists ? await api.read(FILE) : '');
    };
    const file = useQuery({ queryKey: ['obsidian-mc', id, 'properties'], queryFn: load });
    const [edits, setEdits] = useState<Record<string, string>>({});
    const [tab, setTab] = useState('server');
    const [term, setTerm] = useState('');
    const [changesOnly, setChangesOnly] = useState(false);
    const [open, setOpen] = useState<string[]>([...GROUPS]);
    const [saving, setSaving] = useState(false);

    const values = useMemo<Record<string, string>>(
        () => (file.data ? { ...file.data.values, ...edits } : {}),
        [file.data, edits]
    );
    const changed = Object.keys(pendingEdits(edits, file.data?.values ?? {}));
    const set = (key: string) => (value: string) => setEdits((current) => ({ ...current, [key]: value }));

    const matches = (f: { key: string; label: string; help: string }) => {
        const needle = term.trim().toLowerCase();
        return (
            (!needle || [f.key, f.label, f.help].some((s) => s.toLowerCase().includes(needle))) &&
            (!changesOnly || changed.includes(f.key))
        );
    };

    const advanced = useMemo(
        () =>
            Object.keys(values)
                .filter((k) => !fieldByKey.has(k))
                .sort()
                .map((key) => ({
                    key,
                    label: key,
                    help: '',
                    group: 'Extras' as const,
                    kind: { type: 'text' as const },
                })),
        [values]
    );

    const save = async () => {
        if (!file.data) return;
        setSaving(true);
        const mine = pendingEdits(edits, file.data.values);
        const saved = await attempt(
            async () => {
                await api.write(FILE, serializeProperties(await load(), mine));
                return true;
            },
            'Saved. Restart the server to apply.',
            toast
        );
        await client.invalidateQueries({ queryKey: ['obsidian-mc', id, 'properties'] });
        if (saved) setEdits((current) => pendingEdits(current, mine));
        setSaving(false);
    };

    const sections = [
        ...GROUPS.map((group) => ({
            name: group,
            fields: FIELDS.filter((f) => f.group === group && f.key !== 'motd' && f.key in values),
        })),
        { name: 'Advanced', fields: advanced },
    ];

    return (
        <Page title='Properties' description='Every server setting in plain words.'>
            <div className='flex flex-wrap items-center gap-3'>
                <Segmented
                    label='Config file'
                    value={tab}
                    onChange={setTab}
                    options={[
                        { value: 'server', label: 'Server' },
                        ...CONFIGS.map((c) => ({ value: c.file, label: c.label })),
                    ]}
                />
                <label className='ml-auto flex h-10 w-full items-center gap-2 rounded-full border border-border bg-card px-4 sm:w-72'>
                    <Search className='size-4 text-muted-foreground' aria-hidden />
                    <input
                        value={term}
                        onChange={(e) => setTerm(e.target.value)}
                        placeholder='Search every setting'
                        aria-label='Search every setting'
                        className='h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm outline-none focus:ring-0'
                    />
                </label>
                <button
                    type='button'
                    aria-pressed={changesOnly}
                    onClick={() => setChangesOnly(!changesOnly)}
                    className={cn(
                        'h-10 rounded-full border px-4 text-xs font-semibold',
                        changesOnly ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'
                    )}
                >
                    Changes only
                </button>
            </div>

            {tab !== 'server' && (
                <Suspense fallback={<Spinner size='large' centered />}>
                    <YamlEditor file={tab} term={term} changesOnly={changesOnly} />
                </Suspense>
            )}

            {tab === 'server' && (
                <>
                    {file.isLoading && <Spinner size='large' centered />}
                    {file.isError && (
                        <Alert type='danger'>Could not read server.properties. Reload to try again.</Alert>
                    )}
                    {file.data && Object.keys(file.data.values).length === 0 && (
                        <Alert type='info'>
                            No server.properties yet. Start the server once and Minecraft writes it.
                        </Alert>
                    )}

                    {file.data && !term && !changesOnly && 'motd' in values && (
                        <MotdEditor
                            value={values.motd ?? ''}
                            onChange={set('motd')}
                            name={server.attributes.name}
                            slots={values['max-players'] ?? ''}
                        />
                    )}

                    <div className='flex flex-col gap-4'>
                        {sections.map(({ name, fields }) => {
                            const shown = fields.filter(matches);
                            if (shown.length === 0) return null;
                            const forced = term !== '' || changesOnly;
                            const expanded = forced || open.includes(name);
                            return (
                                <section key={name} className='rounded-xl border border-border bg-card'>
                                    <button
                                        type='button'
                                        aria-expanded={expanded}
                                        disabled={forced}
                                        onClick={() =>
                                            setOpen(expanded ? open.filter((g) => g !== name) : [...open, name])
                                        }
                                        className='flex w-full items-center gap-3 px-5 py-5 text-left sm:px-6'
                                    >
                                        <span className='font-bold'>{name}</span>
                                        <span className='text-xs text-muted-foreground'>
                                            {shown.length} setting{shown.length === 1 ? '' : 's'}
                                        </span>
                                        <ChevronDown
                                            className={cn(
                                                'ml-auto size-4 text-muted-foreground transition',
                                                expanded && 'rotate-180'
                                            )}
                                            aria-hidden
                                        />
                                    </button>
                                    <Collapse open={expanded}>
                                        <ul className='divide-y divide-border border-t border-border'>
                                            {shown.map((field) => (
                                                <li
                                                    key={field.key}
                                                    className={cn(
                                                        'grid items-center gap-4 px-5 py-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]',
                                                        field.kind.type === 'toggle' && 'grid-cols-[minmax(0,1fr)_auto]'
                                                    )}
                                                >
                                                    <div className='min-w-0'>
                                                        <p className='flex items-center gap-2 text-sm font-semibold'>
                                                            {field.label}
                                                            {changed.includes(field.key) && (
                                                                <span
                                                                    className='size-1.5 rounded-full bg-warning'
                                                                    aria-label='changed'
                                                                />
                                                            )}
                                                        </p>
                                                        {field.help && (
                                                            <p className='mt-1 text-sm text-muted-foreground'>
                                                                {field.help}
                                                            </p>
                                                        )}
                                                        {field.label !== field.key && (
                                                            <code className='font-mono text-xs text-muted-foreground/70'>
                                                                {field.key}
                                                            </code>
                                                        )}
                                                    </div>
                                                    <div className='flex min-w-0 md:justify-end'>
                                                        <Control
                                                            field={field}
                                                            value={values[field.key] ?? ''}
                                                            onChange={set(field.key)}
                                                        />
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    </Collapse>
                                </section>
                            );
                        })}
                    </div>
                    <SaveBar count={changed.length} saving={saving} onUndo={() => setEdits({})} onSave={save} />
                </>
            )}
        </Page>
    );
}
