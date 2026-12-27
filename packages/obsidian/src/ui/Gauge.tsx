import { cn } from '@pterodactyl/sdk/theme';

export default function Gauge({
    value,
    label,
    text,
    tone,
    size = 34,
    className,
}: {
    value: number | null;
    label: string;
    text: string;
    tone?: 'warning' | 'danger' | null;
    size?: number;
    className?: string;
}) {
    const stroke = 3.5;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const shown = value === null ? 0.08 : Math.max(0.02, value);
    const colour = tone === 'danger' ? 'var(--destructive)' : tone === 'warning' ? 'var(--warning)' : 'var(--success)';

    return (
        <div className={cn('obs-gauge flex min-w-0 items-center gap-2 sm:gap-2.5', className)}>
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className='-rotate-90 shrink-0' aria-hidden>
                <circle cx={size / 2} cy={size / 2} r={r} fill='none' stroke='var(--border)' strokeWidth={stroke} />
                <circle
                    data-arc
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill='none'
                    stroke={colour}
                    strokeWidth={stroke}
                    strokeLinecap='round'
                    strokeDasharray={c}
                    strokeDashoffset={c * (1 - shown)}
                    opacity={value === null ? 0.5 : 1}
                />
            </svg>
            <div className='min-w-0 leading-tight sm:w-[4.25rem]'>
                <p className='text-xs text-muted-foreground'>{label}</p>
                <p className='obs-num truncate text-sm font-semibold text-foreground'>{text}</p>
            </div>
        </div>
    );
}
