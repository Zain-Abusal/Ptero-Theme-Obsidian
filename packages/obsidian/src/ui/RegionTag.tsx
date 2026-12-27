import { MapPin } from 'lucide-react';
import { cn } from '@pterodactyl/sdk';
import type { Region } from '../lib/backend';

export default function RegionTag({ region, className }: { region: Region | null | undefined; className?: string }) {
    if (!region) return null;

    return (
        <span
            title={`Region: ${region.name}`}
            className={cn('flex min-w-0 items-center gap-1 text-xs text-muted-foreground', className)}
        >
            <MapPin className='size-3 shrink-0' aria-hidden />
            <span className='sr-only'>Region</span>
            <span className='truncate'>{region.name}</span>
        </span>
    );
}
