import { lazy, Suspense, useState } from 'react';
import { Egg } from 'lucide-react';
import { Button } from '@pterodactyl/sdk';
import type { ServerOverview } from '../../lib/backend';
import { Panel } from '../../tools/ui/Page';

const EggDialog = lazy(() => import('./EggDialog'));

export default function EggCard({ id, egg }: { id: string; egg: ServerOverview['egg'] }) {
    const [open, setOpen] = useState(false);

    return (
        <Panel title='Egg'>
            <div className='flex flex-wrap items-center gap-4'>
                <span className='grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-muted text-muted-foreground'>
                    <Egg className='size-4' aria-hidden />
                </span>
                <div className='min-w-0 flex-1 basis-32'>
                    <p className='truncate text-sm font-semibold'>{egg.name}</p>
                    <p className='mt-0.5 text-xs text-muted-foreground'>The game or software this server runs.</p>
                </div>
                {egg.can_change && (
                    <Button color='grey' onClick={() => setOpen(true)}>
                        Change egg
                    </Button>
                )}
            </div>
            {open && (
                <Suspense fallback={null}>
                    <EggDialog id={id} canReinstall={egg.can_reinstall} onClose={() => setOpen(false)} />
                </Suspense>
            )}
        </Panel>
    );
}
