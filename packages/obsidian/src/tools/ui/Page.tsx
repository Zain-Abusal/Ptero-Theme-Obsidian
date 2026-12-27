import type { ReactNode } from 'react';
import { ServerContentBlock, cn, httpErrorToHuman } from '@pterodactyl/sdk';

export default function Page({
    title,
    description,
    actions,
    children,
    className,
}: {
    title: string;
    description: string;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <ServerContentBlock title={title}>
            <div className={cn('flex flex-col gap-8', className)}>
                <header className='flex flex-col gap-4 sm:flex-row sm:items-center'>
                    <div className='min-w-0 flex-1'>
                        <h1 className='font-header text-2xl font-bold tracking-tight sm:text-3xl'>{title}</h1>
                        <p className='mt-2 text-sm text-muted-foreground'>{description}</p>
                    </div>
                    {actions && <div className='flex shrink-0 flex-wrap gap-2'>{actions}</div>}
                </header>
                {children}
            </div>
        </ServerContentBlock>
    );
}

export function Panel({
    title,
    aside,
    children,
    className,
}: {
    title?: ReactNode;
    aside?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <section className={cn('min-w-0 rounded-xl border border-border bg-card', className)}>
            {title && (
                <div className='flex min-h-12 items-center gap-3 border-b border-border px-5 py-4 sm:px-6'>
                    <h2 className='flex-1 text-sm font-semibold'>{title}</h2>
                    {aside}
                </div>
            )}
            <div className='p-5 sm:p-6'>{children}</div>
        </section>
    );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <p
            className={cn(
                'text-[0.6875rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase',
                className
            )}
        >
            {children}
        </p>
    );
}

export { default as Segmented } from '../../ui/Segmented';

export function Step({ n, children }: { n: number; children: ReactNode }) {
    return (
        <div className='mb-4 flex items-center gap-3'>
            <span className='grid size-6 place-items-center rounded-full bg-secondary text-xs font-bold text-foreground'>
                {n}
            </span>
            <h2 className='text-sm font-semibold'>{children}</h2>
        </div>
    );
}

export async function attempt<T>(
    work: () => Promise<T>,
    done: string,
    toast: { success: (m: string) => void; error: (m: string) => void }
) {
    try {
        const result = await work();
        toast.success(done);
        return result;
    } catch (error) {
        toast.error(httpErrorToHuman(error));
        return undefined;
    }
}
