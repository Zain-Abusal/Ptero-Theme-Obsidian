import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn, toast } from '@pterodactyl/sdk';

export function useCopy() {
    const [copied, setCopied] = useState(false);
    const timer = useRef<number>(undefined);
    useEffect(() => () => window.clearTimeout(timer.current), []);

    const copy = async (value: string) => {
        try {
            await navigator.clipboard.writeText(value);
        } catch {
            toast.error('Could not copy. Select the text and copy it yourself.');
            return;
        }
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), 1500);
    };

    return { copied, copy };
}

export default function CopyField({ value, label, block }: { value: string; label: string; block?: boolean }) {
    const { copied, copy } = useCopy();
    const Glyph = copied ? Check : Copy;

    return (
        <div
            className={cn(
                'flex min-w-0 gap-2 rounded-lg border border-border bg-background/50 py-1 pr-1 pl-3',
                block ? 'items-start' : 'items-center'
            )}
        >
            <code
                className={cn(
                    'min-w-0 flex-1 py-1.5 font-mono text-xs leading-5',
                    block ? 'overflow-x-auto whitespace-pre' : 'break-all'
                )}
            >
                {value}
            </code>
            <button
                type='button'
                aria-label={copied ? 'Copied' : `Copy ${label}`}
                onClick={() => void copy(value)}
                className='grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground'
            >
                <Glyph className={cn('size-4', copied && 'text-success')} aria-hidden />
            </button>
        </div>
    );
}
