import { useState, type FormEvent } from 'react';
import { Globe, RefreshCw, Trash2 } from 'lucide-react';
import {
    Alert,
    Badge,
    Button,
    Dialog,
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    Input,
    Select,
    Spinner,
    httpErrorToHuman,
    toast,
    useCurrentServerRequired,
} from '@pterodactyl/sdk';
import { useDomains, useServerActions, type DomainList, type ServerDomain } from '../../lib/backend';
import CopyField from '../../ui/CopyField';
import Page, { Panel, Segmented } from '../ui/Page';

const STATUS = {
    active: { tone: 'success', label: 'Active' },
    pending: { tone: 'warning', label: 'Waiting for DNS' },
    failed: { tone: 'danger', label: 'Failed' },
} as const;

export const cleanHostname = (value: string) =>
    value
        .trim()
        .toLowerCase()
        .replace(/^[a-z]+:\/\//, '')
        .replace(/[/:].*$/, '')
        .replace(/\.$/, '');

export const cleanName = (value: string) =>
    value
        .toLowerCase()
        .replace(/[\s_.]+/g, '-')
        .replace(/[^a-z0-9-]/g, '');

function AddDomain({ id, meta, full }: { id: string; meta: DomainList['meta']; full: boolean }) {
    const actions = useServerActions(id);
    const [type, setType] = useState<'subdomain' | 'custom'>(meta.bases.length > 0 ? 'subdomain' : 'custom');
    const [name, setName] = useState('');
    const [base, setBase] = useState(meta.bases[0] ?? '');
    const [hostname, setHostname] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const both = meta.bases.length > 0 && meta.custom;
    const ready = type === 'subdomain' ? name !== '' && base !== '' : cleanHostname(hostname).includes('.');

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const added = await actions.addDomain(
                type === 'subdomain' ? { type, name, base } : { type, hostname: cleanHostname(hostname) }
            );
            toast.success(
                added.type === 'subdomain' ? `${added.hostname} is ready.` : `Added. Now create its DNS records.`
            );
            setName('');
            setHostname('');
        } catch (problem) {
            setError(httpErrorToHuman(problem));
        }
        setBusy(false);
    };

    if (full)
        return (
            <Alert type='info'>
                This server already has {meta.limit} {meta.limit === 1 ? 'domain' : 'domains'}, the most it can have.
                Remove one to add another.
            </Alert>
        );

    return (
        <Panel title='Add a domain'>
            <form onSubmit={submit} className='flex flex-col gap-4'>
                {both && (
                    <Segmented
                        label='Kind of domain'
                        value={type}
                        onChange={(next) => {
                            setType(next);
                            setError(null);
                        }}
                        options={[
                            { value: 'subdomain', label: 'Free subdomain' },
                            { value: 'custom', label: 'My own domain' },
                        ]}
                    />
                )}
                {type === 'subdomain' ? (
                    <div className='grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]'>
                        <label className='flex flex-col gap-1.5 text-sm font-medium'>
                            Name
                            <Input
                                value={name}
                                maxLength={63}
                                placeholder='survival'
                                autoCapitalize='none'
                                autoComplete='off'
                                spellCheck={false}
                                $hasError={error !== null}
                                onChange={(event) => {
                                    setName(cleanName(event.target.value));
                                    setError(null);
                                }}
                            />
                        </label>
                        <label className='flex flex-col gap-1.5 text-sm font-medium'>
                            Domain
                            <Select
                                value={base}
                                onChange={(next) => setBase(String(next))}
                                options={meta.bases.map((value) => ({ value, label: value }))}
                            />
                        </label>
                        <Button type='submit' isLoading={busy} disabled={!ready || busy}>
                            Add
                        </Button>
                    </div>
                ) : (
                    <div className='grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto]'>
                        <label className='flex flex-col gap-1.5 text-sm font-medium'>
                            Domain you own
                            <Input
                                value={hostname}
                                maxLength={253}
                                placeholder='play.example.com'
                                autoCapitalize='none'
                                autoComplete='off'
                                spellCheck={false}
                                $hasError={error !== null}
                                onChange={(event) => {
                                    setHostname(event.target.value);
                                    setError(null);
                                }}
                            />
                        </label>
                        <Button type='submit' isLoading={busy} disabled={!ready || busy}>
                            Add
                        </Button>
                    </div>
                )}
                {error ? (
                    <p role='alert' className='text-sm text-destructive'>
                        {error}
                    </p>
                ) : (
                    <p className='text-sm text-muted-foreground'>
                        {type === 'custom'
                            ? 'You get the DNS records to create at your domain provider.'
                            : name
                              ? `Players will join with ${name}.${base}.`
                              : 'Works within a few minutes. There is nothing else to set up.'}
                    </p>
                )}
            </form>
        </Panel>
    );
}

function Records({ domain }: { domain: ServerDomain }) {
    return (
        <div className='flex flex-col gap-3 border-t border-border pt-4'>
            <p className='text-sm text-muted-foreground'>
                Create {domain.records.length === 1 ? 'this record' : 'these records'} at your domain provider, then
                press Check. Some providers add your domain to the name themselves; leave that part out there. On
                Cloudflare, set the proxy to DNS only. New records can take up to an hour.
            </p>
            {domain.records.map((record) => (
                <dl
                    key={record.type}
                    className='grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-[4rem_minmax(0,1fr)_minmax(0,1fr)]'
                >
                    <div>
                        <dt className='text-xs text-muted-foreground'>Type</dt>
                        <dd className='mt-1 py-1.5 font-mono text-sm font-semibold'>{record.type}</dd>
                    </div>
                    <div className='min-w-0'>
                        <dt className='mb-1 text-xs text-muted-foreground'>Name</dt>
                        <dd>
                            <CopyField label='name' value={record.name} />
                        </dd>
                    </div>
                    <div className='min-w-0'>
                        <dt className='mb-1 text-xs text-muted-foreground'>
                            {record.type === 'SRV' ? 'Priority, weight, port, target' : 'Value'}
                        </dt>
                        <dd>
                            <CopyField label='value' value={record.value} />
                        </dd>
                    </div>
                </dl>
            ))}
        </div>
    );
}

function DomainRow({ id, domain, canManage }: { id: string; domain: ServerDomain; canManage: boolean }) {
    const actions = useServerActions(id);
    const [checking, setChecking] = useState(false);
    const [removing, setRemoving] = useState(false);
    const [busy, setBusy] = useState(false);
    const status = STATUS[domain.status];

    const check = async () => {
        setChecking(true);
        try {
            const next = await actions.checkDomain(domain.id);
            if (next.status === 'active') toast.success(`${domain.hostname} works.`);
            else toast.error('The records are not visible yet. Check them, or try again later.');
        } catch (error) {
            toast.error(httpErrorToHuman(error));
        }
        setChecking(false);
    };

    const remove = async () => {
        setBusy(true);
        try {
            await actions.removeDomain(domain.id);
            toast.success(`${domain.hostname} removed.`);
        } catch (error) {
            toast.error(httpErrorToHuman(error));
            setBusy(false);
            setRemoving(false);
        }
    };

    return (
        <li className='flex flex-col gap-5 rounded-xl border border-border bg-card p-5 sm:p-6'>
            <div className='flex flex-wrap items-center gap-3'>
                <div className='min-w-0 flex-1 basis-56'>
                    <CopyField label='address' value={domain.address} />
                </div>
                <Badge tone={status.tone} variant='soft'>
                    {domain.type === 'subdomain' && domain.status === 'pending' ? 'Needs an update' : status.label}
                </Badge>
                {canManage && (
                    <div className='ml-auto flex gap-2'>
                        {(domain.type === 'custom' || domain.status !== 'active') && (
                            <Button color='grey' isLoading={checking} disabled={checking} onClick={() => void check()}>
                                <RefreshCw className='size-4' aria-hidden />
                                {domain.type === 'custom' ? 'Check' : 'Update'}
                            </Button>
                        )}
                        <Button color='grey' aria-label={`Remove ${domain.hostname}`} onClick={() => setRemoving(true)}>
                            <Trash2 className='size-4' aria-hidden />
                        </Button>
                    </div>
                )}
            </div>
            {domain.type === 'custom' && domain.status !== 'active' && <Records domain={domain} />}
            <Dialog.Confirm
                open={removing}
                onClose={() => setRemoving(false)}
                title={`Remove ${domain.hostname}?`}
                confirm='Remove'
                pending={busy}
                onConfirmed={() => void remove()}
            >
                Players who use this address can no longer join with it.
            </Dialog.Confirm>
        </li>
    );
}

export default function DomainsScreen() {
    const id = useCurrentServerRequired().attributes.identifier;
    const domains = useDomains(id);
    const list = domains.data?.data ?? [];
    const meta = domains.data?.meta;

    return (
        <Page title='Domains' description='Let players join with a name instead of an IP address and port.'>
            {domains.isLoading && <Spinner size='large' centered />}
            {domains.isError && <Alert type='danger'>{httpErrorToHuman(domains.error)}</Alert>}
            {meta?.can_manage && (meta.bases.length > 0 || meta.custom) && (
                <AddDomain id={id} meta={meta} full={list.length >= meta.limit} />
            )}
            {meta && list.length === 0 && (
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant='icon'>
                            <Globe aria-hidden />
                        </EmptyMedia>
                        <EmptyTitle>No domains yet</EmptyTitle>
                        <EmptyDescription>
                            {meta.can_manage
                                ? 'Add one above and share it with your players.'
                                : 'The owner of this server can add one.'}
                        </EmptyDescription>
                    </EmptyHeader>
                </Empty>
            )}
            {meta && list.length > 0 && (
                <section>
                    <div className='mb-4 flex items-baseline justify-between gap-3'>
                        <h2 className='text-sm font-semibold'>This server's domains</h2>
                        <span className='text-xs text-muted-foreground'>
                            {list.length} of {meta.limit}
                        </span>
                    </div>
                    <ul className='flex flex-col gap-4'>
                        {list.map((domain) => (
                            <DomainRow key={domain.id} id={id} domain={domain} canManage={meta.can_manage} />
                        ))}
                    </ul>
                </section>
            )}
        </Page>
    );
}
