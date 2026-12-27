import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Pencil } from 'lucide-react';
import {
    Alert,
    Button,
    TextArea,
    cn,
    httpErrorToHuman,
    toast,
    useCurrentServerRequired,
    useServerStartup,
} from '@pterodactyl/sdk';
import type { ViewProps } from '@pterodactyl/sdk/theme';
import { useOverview, useServerActions } from '../lib/backend';
import { useCopy } from '../ui/CopyField';
import { Panel } from '../tools/ui/Page';

const BUILT_IN = ['SERVER_MEMORY', 'SERVER_IP', 'SERVER_PORT'];

export const singleLine = (value: string) => value.replace(/\s*[\r\n]+\s*/g, ' ');

export default function StartupCommand({ model, className }: ViewProps<'server.startup.command'>) {
    const id = useCurrentServerRequired().attributes.identifier;
    const { data } = useOverview(id);
    const startup = data?.startup;
    const [editing, setEditing] = useState(false);
    const { copied, copy } = useCopy();
    const Glyph = copied ? Check : Copy;

    return (
        <Panel
            className={className}
            title='Startup command'
            aside={
                !editing && (
                    <div className='flex gap-2'>
                        {model.command && (
                            <Button size='xsmall' color='grey' onClick={() => void copy(model.command ?? '')}>
                                <Glyph className='size-3.5' aria-hidden /> {copied ? 'Copied' : 'Copy'}
                            </Button>
                        )}
                        {startup?.can_edit && startup.command !== null && (
                            <Button size='xsmall' color='grey' onClick={() => setEditing(true)}>
                                <Pencil className='size-3.5' aria-hidden /> Edit
                            </Button>
                        )}
                    </div>
                )
            }
        >
            {editing && startup ? (
                <Editor
                    id={id}
                    command={startup.command ?? ''}
                    initial={startup.default}
                    onClose={() => setEditing(false)}
                />
            ) : (
                <code className='block rounded-lg bg-terminal px-5 py-4 font-mono text-sm leading-6 break-words text-terminal-foreground'>
                    {model.command}
                </code>
            )}
        </Panel>
    );
}

function Editor({
    id,
    command,
    initial,
    onClose,
}: {
    id: string;
    command: string;
    initial: string | null;
    onClose: () => void;
}) {
    const actions = useServerActions(id);
    const { data } = useServerStartup(id);
    const [value, setValue] = useState(command);
    const [seen, setSeen] = useState(command);
    const [busy, setBusy] = useState(false);
    const area = useRef<HTMLTextAreaElement>(null);
    const caret = useRef<number | null>(null);
    const placeholders = [
        ...new Set([...BUILT_IN, ...(data?.data ?? []).map((variable) => variable.attributes.env_variable)]),
    ];
    const changed = value.trim() !== command;

    useEffect(() => {
        if (caret.current === null) return;
        area.current?.focus();
        area.current?.setSelectionRange(caret.current, caret.current);
        caret.current = null;
    }, [value]);

    const insert = (name: string) => {
        const text = `{{${name}}}`;
        const start = area.current?.selectionStart ?? value.length;
        const end = area.current?.selectionEnd ?? start;
        caret.current = start + text.length;
        setValue(value.slice(0, start) + text + value.slice(end));
    };

    const save = async () => {
        setBusy(true);
        try {
            await actions.saveCommand(value.trim(), command);
            toast.success('Startup command saved. Restart the server to use it.');
            onClose();
        } catch (error) {
            toast.error(httpErrorToHuman(error));
            setBusy(false);
        }
    };

    return (
        <form
            className='flex flex-col gap-5'
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            {command !== seen && (
                <Alert type='warning'>
                    <div className='flex min-w-0 flex-col items-start gap-3'>
                        <p>Someone else changed the startup command while you were editing. Saving replaces theirs:</p>
                        <code className='font-mono text-xs break-words [overflow-wrap:anywhere]'>{command}</code>
                        <Button
                            type='button'
                            size='xsmall'
                            color='grey'
                            onClick={() => {
                                setValue(command);
                                setSeen(command);
                            }}
                        >
                            Use theirs
                        </Button>
                    </div>
                </Alert>
            )}
            <TextArea
                ref={area}
                aria-label='Startup command'
                rows={4}
                autoFocus
                spellCheck={false}
                maxLength={4096}
                disabled={busy}
                value={value}
                onChange={(event) => setValue(singleLine(event.target.value))}
                className='font-mono text-sm leading-6'
            />
            <div>
                <p className='text-xs text-muted-foreground'>
                    Placeholders are filled in when the server starts. Click one to insert it.
                </p>
                <div className='mt-3 flex flex-wrap gap-2'>
                    {placeholders.map((name) => (
                        <button
                            key={name}
                            type='button'
                            disabled={busy}
                            onClick={() => insert(name)}
                            className={cn(
                                'min-h-8 rounded-md border border-border px-2.5 font-mono text-xs transition hover:bg-muted',
                                value.includes(`{{${name}}}`) ? 'text-foreground' : 'text-muted-foreground'
                            )}
                        >
                            {name}
                        </button>
                    ))}
                </div>
            </div>
            <div className='flex flex-wrap justify-end gap-2'>
                {initial && initial !== value && (
                    <Button
                        type='button'
                        color='grey'
                        isSecondary
                        className='mr-auto'
                        disabled={busy}
                        onClick={() => setValue(initial)}
                    >
                        Use the egg default
                    </Button>
                )}
                <Button type='button' color='grey' disabled={busy} onClick={onClose}>
                    Cancel
                </Button>
                <Button type='submit' isLoading={busy} disabled={busy || !changed || value.trim() === ''}>
                    Save
                </Button>
            </div>
        </form>
    );
}
