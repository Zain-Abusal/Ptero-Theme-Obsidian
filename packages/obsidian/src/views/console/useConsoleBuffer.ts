import { useEffect, useRef, useState } from 'react';
import { http, useServerWebsocketEvent } from '@pterodactyl/sdk';
import { capLines, plainLine } from '../../tools/lib/ops-logs';

export const BUFFER = 2000;

export function appendOutput(now: readonly string[], batch: readonly string[]): string[] {
    for (let size = Math.min(now.length, batch.length); size >= 5; size--) {
        const start = now.length - size;
        let same = true;
        for (let i = 0; i < size && same; i++) same = now[start + i] === batch[i];
        if (same) return [...now, ...batch.slice(size)];
    }
    return [...now, ...batch];
}

export function prependHistory(history: readonly string[], now: readonly string[]): string[] {
    const at = now.length === 0 ? -1 : history.indexOf(now[0]);
    return [...(at === -1 ? history : history.slice(0, at)), ...now];
}

export function useConsoleBuffer(id: string): string[] {
    const enabled = id !== '';
    const [lines, setLines] = useState<string[]>([]);
    const pending = useRef<string[]>([]);
    const timer = useRef<number | null>(null);

    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        pending.current = [];
        setLines([]);
        http.get<{ attributes: { lines: string[] } }>(`/api/client/servers/${id}/logs`, { params: { lines: 100 } })
            .then(({ data }) => {
                if (!cancelled)
                    setLines((now) => capLines(prependHistory(data.attributes.lines.map(plainLine), now), BUFFER));
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [id, enabled]);

    useServerWebsocketEvent('console output', (data) => {
        if (!enabled) return;
        pending.current.push(
            ...data
                .split('\n')
                .map(plainLine)
                .filter((l) => l.trim() !== '')
        );
        if (timer.current !== null) return;
        timer.current = window.setTimeout(() => {
            timer.current = null;
            const batch = pending.current;
            pending.current = [];
            setLines((now) => capLines(appendOutput(now, batch), BUFFER));
        }, 50);
    });

    useEffect(
        () => () => {
            if (timer.current !== null) window.clearTimeout(timer.current);
        },
        []
    );

    return lines;
}
