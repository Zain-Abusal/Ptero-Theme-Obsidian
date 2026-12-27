import { useState } from 'react';
import { Search } from 'lucide-react';
import {
    Alert,
    Badge,
    Button,
    Dialog,
    Spinner,
    Switch,
    cn,
    httpErrorToHuman,
    toast,
    useCurrentServerRequired,
} from '@pterodactyl/sdk';
import { useEggs, useServerActions, type EggChoice } from '../../lib/backend';
import { can, sendPower, useLive } from '../../lib/servers';

export default function EggDialog({
    id,
    canReinstall,
    onClose,
}: {
    id: string;
    canReinstall: boolean;
    onClose: () => void;
}) {
    const server = useCurrentServerRequired();
    const live = useLive(server.attributes.uuid);
    const eggs = useEggs(id, true);
    const actions = useServerActions(id);
    const [term, setTerm] = useState('');
    const [picked, setPicked] = useState<EggChoice | null>(null);
    const [reinstall, setReinstall] = useState(canReinstall);
    const [busy, setBusy] = useState(false);

    const needle = term.trim().toLowerCase();
    const all = eggs.data ?? [];
    const list = all.filter(
        (egg) => !needle || [egg.name, egg.description ?? '', ...egg.tags].join(' ').toLowerCase().includes(needle)
    );
    const stopped = !live?.state || live.state === 'offline';

    const change = async () => {
        if (!picked) return;
        setBusy(true);
        try {
            await actions.changeEgg(picked.id, reinstall);
            toast.success(
                reinstall ? `Switched to ${picked.name}. The install is running.` : `Switched to ${picked.name}.`
            );
            onClose();
        } catch (error) {
            toast.error(httpErrorToHuman(error));
            setBusy(false);
        }
    };

    return (
        <Dialog
            open
            onClose={onClose}
            preventExternalClose={busy}
            title='Change egg'
            description='Pick what this server should run. Values both eggs know are kept.'
        >
            <div className='flex flex-col gap-4'>
                {eggs.isLoading && <Spinner centered />}
                {eggs.isError && <Alert type='danger'>{httpErrorToHuman(eggs.error)}</Alert>}
                {eggs.data && all.length < 2 && (
                    <p className='py-4 text-sm text-muted-foreground'>
                        There is no other egg this server can switch to.
                    </p>
                )}
                {all.length > 6 && (
                    <label className='flex items-center gap-2 rounded-lg border border-border px-3'>
                        <Search className='size-4 text-muted-foreground' aria-hidden />
                        <input
                            value={term}
                            onChange={(event) => setTerm(event.target.value)}
                            placeholder='Search eggs'
                            aria-label='Search eggs'
                            className='h-10 min-w-0 flex-1 border-0 bg-transparent p-0 text-sm outline-none focus:ring-0'
                        />
                    </label>
                )}
                {all.length > 1 && (
                    <div role='radiogroup' aria-label='Eggs' className='-mx-1 max-h-72 overflow-y-auto px-1'>
                        {list.length === 0 && (
                            <p className='py-6 text-center text-sm text-muted-foreground'>No egg matches.</p>
                        )}
                        <div className='flex flex-col gap-2 py-1'>
                            {list.map((egg) => (
                                <label
                                    key={egg.id}
                                    className={cn(
                                        'flex items-start gap-3 rounded-lg border border-border p-4 transition',
                                        egg.current ? 'opacity-60' : 'cursor-pointer hover:bg-muted',
                                        picked?.id === egg.id && 'border-foreground/60 bg-muted'
                                    )}
                                >
                                    <input
                                        type='radio'
                                        name='egg'
                                        disabled={egg.current || busy}
                                        checked={picked?.id === egg.id}
                                        onChange={() => setPicked(egg)}
                                        className='mt-0.5'
                                    />
                                    <span className='min-w-0 flex-1'>
                                        <span className='block text-sm font-semibold'>{egg.name}</span>
                                        {egg.description && (
                                            <span className='mt-0.5 line-clamp-2 text-xs text-muted-foreground'>
                                                {egg.description}
                                            </span>
                                        )}
                                    </span>
                                    {egg.current && (
                                        <Badge size='sm' variant='soft'>
                                            Current
                                        </Badge>
                                    )}
                                </label>
                            ))}
                        </div>
                    </div>
                )}
                {picked && (
                    <>
                        {canReinstall && (
                            <label className='flex cursor-pointer items-start gap-3'>
                                <Switch checked={reinstall} onChange={setReinstall} />
                                <span className='min-w-0'>
                                    <span className='block text-sm font-semibold'>Install {picked.name} now</span>
                                    <span className='mt-0.5 block text-xs text-muted-foreground'>
                                        Runs its install script. Turn this off if the files are already in place.
                                    </span>
                                </span>
                            </label>
                        )}
                        <Alert type='warning'>
                            The startup command and Docker image are reset to the defaults of {picked.name}.
                            {reinstall
                                ? ' The install may replace or delete files, so make a backup first.'
                                : ' Your files stay as they are.'}
                        </Alert>
                    </>
                )}
                {picked && !stopped && (
                    <div className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4'>
                        <p className='text-sm'>
                            {live?.state === 'stopping'
                                ? 'The server is stopping.'
                                : 'The server has to be stopped first.'}
                        </p>
                        {live?.state !== 'stopping' && can(server, 'control.stop') && (
                            <Button
                                size='small'
                                color='grey'
                                onClick={() =>
                                    void sendPower(id, 'stop').catch(() => toast.error('Could not stop the server.'))
                                }
                            >
                                Stop server
                            </Button>
                        )}
                    </div>
                )}
            </div>
            <Dialog.Footer>
                <Button color='grey' isSecondary disabled={busy} onClick={onClose}>
                    Cancel
                </Button>
                <Button disabled={!picked || !stopped || busy} isLoading={busy} onClick={() => void change()}>
                    Change egg
                </Button>
            </Dialog.Footer>
        </Dialog>
    );
}
