import { RotateCcw, Save } from 'lucide-react';
import { Button } from '@pterodactyl/sdk';

export default function SaveBar({
    count,
    saving,
    onUndo,
    onSave,
}: {
    count: number;
    saving: boolean;
    onUndo: () => void;
    onSave: () => void;
}) {
    if (count === 0) return null;

    return (
        <div
            role='region'
            aria-label='Unsaved changes'
            className='obs-pop-up sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-popover p-3 pl-5 shadow-xl'
        >
            <p className='min-w-0 flex-1 text-sm font-semibold' aria-live='polite'>
                {count} unsaved change{count === 1 ? '' : 's'}
            </p>
            <Button color='grey' disabled={saving} onClick={onUndo}>
                <RotateCcw className='size-4' aria-hidden /> Undo
            </Button>
            <Button isLoading={saving} disabled={saving} onClick={onSave}>
                <Save className='size-4' aria-hidden /> Save
            </Button>
        </div>
    );
}
