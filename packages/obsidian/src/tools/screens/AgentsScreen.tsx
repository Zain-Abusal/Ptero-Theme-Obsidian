import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Alert, Button, PageContentBlock, PanelLink, Spinner, Switch, httpErrorToHuman, toast } from '@pterodactyl/sdk';
import { createAgentKey, useAgentInfo } from '../../lib/backend';
import CopyField from '../../ui/CopyField';
import { Panel, Segmented, Step } from '../ui/Page';

type Client = 'claude' | 'cursor' | 'vscode' | 'other';

const CLIENTS: { value: Client; label: string }[] = [
    { value: 'claude', label: 'Claude Code' },
    { value: 'cursor', label: 'Cursor' },
    { value: 'vscode', label: 'VS Code' },
    { value: 'other', label: 'Other' },
];

const HELP: Record<Client, string> = {
    claude: 'Run this once in a terminal.',
    cursor: 'Add this to ~/.cursor/mcp.json.',
    vscode: 'Add this to .vscode/mcp.json in your project. Do not commit it, it holds your key.',
    other: 'Any client that connects over HTTP and lets you set a header works.',
};

export function agentConfig(client: Client, url: string, key: string): string {
    const headers = { Authorization: `Bearer ${key}` };
    if (client === 'claude')
        return `claude mcp add --transport http game-panel "${url}" --header "Authorization: Bearer ${key}"`;
    if (client === 'cursor') return JSON.stringify({ mcpServers: { 'game-panel': { url, headers } } }, null, 2);
    if (client === 'vscode')
        return JSON.stringify({ servers: { 'game-panel': { type: 'http', url, headers } } }, null, 2);
    return `URL: ${url}\nHeader: Authorization: Bearer ${key}`;
}

const EXAMPLES = [
    'Set up a Paper server on Survival with LuckPerms and EssentialsX.',
    'My server crashed. Read the console and tell me why.',
    'Restart every night at 4 and warn players five minutes before.',
];

export default function AgentsScreen() {
    const info = useAgentInfo();
    const [client, setClient] = useState<Client>('claude');
    const [readOnly, setReadOnly] = useState(false);
    const [key, setKey] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const create = async () => {
        setBusy(true);
        try {
            setKey(await createAgentKey('AI agent'));
            toast.success('Key created. It is filled in below.');
        } catch (error) {
            toast.error(httpErrorToHuman(error));
        }
        setBusy(false);
    };

    const url = info.data ? info.data.url + (readOnly ? '?read_only=1' : '') : '';
    const tools = info.data?.tools.filter((tool) => !readOnly || tool.read_only) ?? [];

    return (
        <PageContentBlock title='AI agents'>
            <div className='flex min-w-0 flex-col gap-8'>
                <header>
                    <h1 className='font-header text-2xl font-bold tracking-tight sm:text-3xl'>AI agents</h1>
                    <p className='mt-2 max-w-2xl text-sm text-muted-foreground'>
                        Connect an assistant such as Claude Code or Cursor and let it set up servers, install plugins,
                        fix configs and plan restarts for you.
                    </p>
                </header>
                {info.isLoading && <Spinner size='large' centered />}
                {info.isError && <Alert type='danger'>{httpErrorToHuman(info.error)}</Alert>}
                {info.data && (
                    <div className='grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]'>
                        <Panel>
                            <div className='flex min-w-0 flex-col gap-10 [&>section]:min-w-0'>
                                <section>
                                    <Step n={1}>Create a key</Step>
                                    {key ? (
                                        <div className='flex flex-col gap-2'>
                                            <CopyField label='key' value={key} />
                                            <p className='text-sm text-muted-foreground'>
                                                Copy it now. It is not shown again once you leave this page.
                                            </p>
                                        </div>
                                    ) : (
                                        <div className='flex flex-wrap items-center gap-3'>
                                            <Button onClick={() => void create()} isLoading={busy} disabled={busy}>
                                                <KeyRound className='size-4' aria-hidden /> Create key
                                            </Button>
                                            <p className='min-w-0 flex-1 basis-56 text-sm text-muted-foreground'>
                                                The agent can do everything you can do on your servers. Delete the key
                                                under{' '}
                                                <PanelLink
                                                    destination={{ to: '/account/api' }}
                                                    className='font-medium text-foreground underline underline-offset-4'
                                                >
                                                    API credentials
                                                </PanelLink>{' '}
                                                to cut it off.
                                            </p>
                                        </div>
                                    )}
                                </section>
                                <section>
                                    <Step n={2}>Connect your assistant</Step>
                                    <div className='flex min-w-0 flex-col gap-4'>
                                        <Segmented
                                            label='Assistant'
                                            value={client}
                                            onChange={setClient}
                                            options={CLIENTS}
                                        />
                                        <p className='text-sm text-muted-foreground'>{HELP[client]}</p>
                                        <CopyField
                                            block
                                            label='setup'
                                            value={agentConfig(client, url, key ?? 'YOUR_KEY')}
                                        />
                                        <label className='mt-1 flex cursor-pointer items-start gap-3'>
                                            <Switch checked={readOnly} onChange={setReadOnly} />
                                            <span className='min-w-0'>
                                                <span className='block text-sm font-semibold'>Only let it look</span>
                                                <span className='mt-0.5 block text-xs text-muted-foreground'>
                                                    Leaves out every tool that changes something. The key itself still
                                                    can.
                                                </span>
                                            </span>
                                        </label>
                                    </div>
                                </section>
                                <section>
                                    <Step n={3}>Ask for something</Step>
                                    <ul className='flex flex-col gap-3'>
                                        {EXAMPLES.map((example) => (
                                            <li key={example}>
                                                <CopyField label='example' value={example} />
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            </div>
                        </Panel>
                        <Panel
                            title='What it can do'
                            aside={<span className='text-xs text-muted-foreground'>{tools.length} tools</span>}
                        >
                            <ul className='flex flex-col gap-3.5 text-sm'>
                                {tools.map((tool) => (
                                    <li key={tool.name} className='flex items-baseline justify-between gap-3'>
                                        <span>{tool.title}</span>
                                        <span className='shrink-0 text-xs text-muted-foreground'>
                                            {tool.read_only ? 'Reads' : 'Changes'}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    </div>
                )}
            </div>
        </PageContentBlock>
    );
}
