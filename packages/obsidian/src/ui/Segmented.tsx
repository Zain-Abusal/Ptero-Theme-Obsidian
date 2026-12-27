import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { cn } from '@pterodactyl/sdk/theme';

export interface SegmentedOption<T extends string> {
    readonly value: T;
    readonly label: ReactNode;
}

export default function Segmented<T extends string>({
    value,
    options,
    onChange,
    label,
    size = 'md',
    className,
}: {
    value: T;
    options: readonly SegmentedOption<T>[];
    onChange: (value: T) => void;
    label: string;
    size?: 'sm' | 'md';
    className?: string;
}) {
    const ref = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        const root = ref.current;
        if (!root) return;
        const place = () => {
            const active = root.querySelector<HTMLElement>('[aria-selected="true"]');
            if (!active || active.offsetWidth === 0) {
                delete root.dataset.measured;
                return;
            }
            root.style.setProperty('--seg-x', `${active.offsetLeft}px`);
            root.style.setProperty('--seg-w', `${active.offsetWidth}px`);
            root.dataset.measured = '';
            if (
                active.offsetLeft < root.scrollLeft ||
                active.offsetLeft + active.offsetWidth > root.scrollLeft + root.clientWidth
            )
                root.scrollLeft = active.offsetLeft - 16;
        };
        place();
        const observer = new ResizeObserver(place);
        observer.observe(root);
        void document.fonts?.ready.then(place);
        return () => observer.disconnect();
    }, [value, options.length]);

    return (
        <div
            ref={ref}
            role='tablist'
            aria-label={label}
            onKeyDown={(event) => {
                const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                if (by === 0) return;
                event.preventDefault();
                const at = options.findIndex((option) => option.value === value);
                const next = options[(at + by + options.length) % options.length];
                if (!next) return;
                onChange(next.value);
                ref.current?.querySelectorAll<HTMLElement>('[role="tab"]')[options.indexOf(next)]?.focus();
            }}
            className={cn(
                'obs-segmented relative inline-flex w-fit max-w-full overflow-x-auto rounded-full border border-border bg-card p-1',
                className
            )}
        >
            <span aria-hidden className='obs-segmented-thumb' />
            {options.map((option) => (
                <button
                    key={option.value}
                    type='button'
                    role='tab'
                    aria-selected={value === option.value}
                    tabIndex={value === option.value ? 0 : -1}
                    onClick={() => onChange(option.value)}
                    className={cn(
                        'relative z-1 inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full font-semibold whitespace-nowrap transition-colors duration-200',
                        size === 'sm' ? 'px-3 py-1 text-xs' : 'px-3.5 py-1.5 text-xs',
                        value === option.value
                            ? 'text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                    )}
                >
                    {option.label}
                </button>
            ))}
        </div>
    );
}
