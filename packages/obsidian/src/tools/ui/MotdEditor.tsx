import { useRef, useState, type RefObject } from 'react';
import { cn } from '@pterodactyl/sdk';
import { COLORS, parseMotd } from '../lib/properties';

const COLOR_NAMES: Record<string, string> = {
    '0': 'Black',
    '1': 'Dark blue',
    '2': 'Dark green',
    '3': 'Dark aqua',
    '4': 'Dark red',
    '5': 'Dark purple',
    '6': 'Gold',
    '7': 'Grey',
    '8': 'Dark grey',
    '9': 'Blue',
    a: 'Green',
    b: 'Aqua',
    c: 'Red',
    d: 'Pink',
    e: 'Yellow',
    f: 'White',
};

const STYLES = [
    { code: 'l', name: 'Bold', className: 'font-bold' },
    { code: 'o', name: 'Italic', className: 'italic' },
    { code: 'n', name: 'Underline', className: 'underline' },
    { code: 'r', name: 'Reset', className: '' },
];

const PRESETS = [
    { label: 'Welcome', value: '§6✦ §eWelcome to the server! §6✦' },
    { label: 'Community', value: '§bSurvival §8| §fFriendly community' },
    { label: 'Two lines', value: '§6Welcome back!\n§7Have fun and be kind.' },
    { label: 'Adventure', value: '§c⚔ §6Adventure awaits §c⚔' },
];

export const motdLines = (value: string): [string, string] => {
    const [first = '', ...rest] = value.split('\n');
    return [first, rest.join(' ')];
};

export const joinMotd = (first: string, second: string) => (second === '' ? first : `${first}\n${second}`);

function PreviewLine({ line }: { line: string }) {
    return (
        <p className='min-h-5 truncate text-[#aaa]'>
            {parseMotd(line).map((span, i) => (
                <span
                    key={i}
                    style={{
                        color: span.color ?? undefined,
                        fontWeight: span.bold ? 700 : undefined,
                        fontStyle: span.italic ? 'italic' : undefined,
                        textDecoration:
                            [span.underline && 'underline', span.strike && 'line-through'].filter(Boolean).join(' ') ||
                            undefined,
                    }}
                >
                    {span.text}
                </span>
            ))}
        </p>
    );
}

export default function MotdEditor({
    value,
    onChange,
    name,
    slots,
}: {
    value: string;
    onChange: (value: string) => void;
    name: string;
    slots: string;
}) {
    const [first, second] = motdLines(value);
    const firstRef = useRef<HTMLInputElement>(null);
    const secondRef = useRef<HTMLInputElement>(null);
    const [active, setActive] = useState<0 | 1>(0);

    const set = (line: 0 | 1, text: string) => onChange(line === 0 ? joinMotd(text, second) : joinMotd(first, text));

    const insert = (code: string) => {
        const input = (active === 0 ? firstRef : secondRef).current;
        const text = active === 0 ? first : second;
        const start = input?.selectionStart ?? text.length;
        const end = input?.selectionEnd ?? start;
        set(active, `${text.slice(0, start)}§${code}${text.slice(end)}`);
        window.requestAnimationFrame(() => {
            input?.focus();
            input?.setSelectionRange(start + 2, start + 2);
        });
    };

    const line = (index: 0 | 1, text: string, ref: RefObject<HTMLInputElement | null>, placeholder: string) => (
        <input
            ref={ref}
            value={text}
            placeholder={placeholder}
            aria-label={index === 0 ? 'Message, first line' : 'Message, second line'}
            onFocus={() => setActive(index)}
            onChange={(event) => set(index, event.target.value)}
            className='h-10 w-full rounded-lg border border-input-border bg-input px-3 text-sm outline-none focus:ring-2 focus:ring-ring'
        />
    );

    return (
        <section className='grid gap-8 rounded-xl border border-border bg-card p-5 sm:p-6 lg:grid-cols-2'>
            <div className='flex min-w-0 flex-col gap-4'>
                <div>
                    <h2 className='text-sm font-semibold'>Server list message</h2>
                    <p className='mt-0.5 text-sm text-muted-foreground'>What players read before they join.</p>
                </div>
                {line(0, first, firstRef, 'First line')}
                {line(1, second, secondRef, 'Second line (optional)')}
                <div className='flex flex-wrap gap-1.5' role='group' aria-label='Colours'>
                    {Object.entries(COLORS).map(([code, colour]) => (
                        <button
                            key={code}
                            type='button'
                            title={COLOR_NAMES[code]}
                            aria-label={COLOR_NAMES[code]}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => insert(code)}
                            className='size-8 rounded-lg border border-foreground/20'
                            style={{ backgroundColor: colour }}
                        />
                    ))}
                </div>
                <div className='flex flex-wrap gap-1.5' role='group' aria-label='Text style'>
                    {STYLES.map((style) => (
                        <button
                            key={style.code}
                            type='button'
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => insert(style.code)}
                            className={cn(
                                'obs-chip h-8 rounded-lg border border-border px-3 text-xs hover:bg-muted',
                                style.className
                            )}
                        >
                            {style.name}
                        </button>
                    ))}
                </div>
            </div>
            <div className='flex min-w-0 flex-col gap-4'>
                <h3 className='text-sm font-semibold'>Preview</h3>
                <div className='flex gap-3 rounded-lg bg-[#1e1e1e] p-3 text-sm'>
                    <span className='grid size-14 shrink-0 place-items-center rounded-md bg-black/40 text-[#aaa]'>
                        MC
                    </span>
                    <div className='min-w-0 flex-1'>
                        <p className='flex justify-between gap-3 text-white'>
                            <span className='truncate'>{name}</span>
                            <span className='shrink-0 text-[#aaa]'>0/{slots || '20'}</span>
                        </p>
                        <PreviewLine line={first} />
                        <PreviewLine line={second} />
                    </div>
                </div>
                <div className='flex flex-wrap items-center gap-1.5'>
                    <span className='mr-1 text-xs text-muted-foreground'>Start from</span>
                    {PRESETS.map((preset) => (
                        <button
                            key={preset.label}
                            type='button'
                            onClick={() => onChange(preset.value)}
                            className='obs-chip min-h-8 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground'
                        >
                            {preset.label}
                        </button>
                    ))}
                </div>
            </div>
        </section>
    );
}
