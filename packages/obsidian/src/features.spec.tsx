import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { http, serverStartupQueryOptions } from '@pterodactyl/sdk';
import {
    createExtensionTestHost,
    createTestServer,
    preloadTheme,
    renderWithTheme,
    type ExtensionTestHost,
} from '@pterodactyl/sdk/testing';
import { View } from '@pterodactyl/sdk/theme';
import { OVERVIEW, STARTUP, mockPanel } from './preview-data';
import AgentsScreen, { agentConfig } from './tools/screens/AgentsScreen';
import DomainsScreen, { cleanHostname, cleanName } from './tools/screens/DomainsScreen';
import StartupCommand, { singleLine } from './views/StartupCommand';
import EggDialog from './views/startup/EggDialog';
import { createAgentKey } from './lib/backend';
import theme from './theme';

const out = process.env.PREVIEW;
let host: ExtensionTestHost;
let unmount: (() => void) | undefined;
const server = createTestServer({ eggFeatures: ['eula'], eggTags: ['minecraft'] });
const id = server.attributes.identifier;

beforeAll(() => preloadTheme([theme]));
beforeEach(() => {
    mockPanel();
    host = createExtensionTestHost({ server, path: `/server/${id}/startup` });
    for (const key of [id, server.attributes.uuid])
        host.queryClient.setQueryData(serverStartupQueryOptions(key).queryKey, STARTUP as never);
});
afterEach(() => {
    unmount?.();
    host.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const render = (node: React.ReactNode) => {
    const rendered = renderWithTheme(<host.Wrapper>{node}</host.Wrapper>, { themes: [theme] });
    unmount = () => rendered.unmount();
    return rendered;
};

const save = (name: string) => {
    if (!out) return;
    for (const scheme of ['dark', 'light'])
        writeFileSync(
            join(out, `screen-${name}-${scheme}.html`),
            `<!doctype html>
<html class="${scheme}" data-obs-decor="true" data-obs-surface="graphite">
<head><meta charset="utf-8"><link rel="stylesheet" href="dist/theme.css">
<style>body{margin:0;padding:24px} .obs-pop,.obs-stagger>*{animation:none!important}</style></head>
<body><main>${document.body.innerHTML}</main></body></html>`
        );
};

const command = {
    model: { command: 'java -Xms128M -Xmx4096M -jar server.jar' },
    Default: (() => null) as never,
} as unknown as Parameters<typeof StartupCommand>[0];

test('edits the startup command, inserts placeholders and saves one line', async () => {
    const put = vi.spyOn(http, 'put').mockResolvedValue({ data: {} } as never);
    render(<StartupCommand {...command} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));

    const area = screen.getByRole('textbox', { name: 'Startup command' }) as HTMLTextAreaElement;
    expect(area.value).toContain('{{SERVER_MEMORY}}');
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(area, { target: { value: 'java -jar\nserver.jar --port ' } });
    area.setSelectionRange(area.value.length, area.value.length);
    fireEvent.click(screen.getByRole('button', { name: 'SERVER_PORT' }));
    save('StartupEditor');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(put).toHaveBeenCalled());
    expect(put.mock.calls[0]?.[1]).toEqual({
        command: 'java -jar server.jar --port {{SERVER_PORT}}',
        previous: OVERVIEW.startup.command,
    });
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
});

test('shows what someone else saved while the startup command was being edited', async () => {
    render(<StartupCommand {...command} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const area = screen.getByRole('textbox', { name: 'Startup command' }) as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: 'mine' } });

    act(() => {
        host.queryClient.setQueryData(['obsidian', 'overview', id], {
            ...OVERVIEW,
            startup: { ...OVERVIEW.startup, command: 'theirs' },
        });
    });
    await screen.findByText(/Someone else changed the startup command/);
    expect(area.value).toBe('mine');
    fireEvent.click(screen.getByRole('button', { name: 'Use theirs' }));
    expect(area.value).toBe('theirs');
    expect(screen.queryByText(/Someone else/)).toBeNull();
});

test('an agent key holds the identifier and the secret', async () => {
    vi.spyOn(http, 'post').mockResolvedValue({
        data: { attributes: { identifier: 'ptlc_abc' }, meta: { secret_token: 'xyz' } },
    } as never);
    expect(await createAgentKey('AI agent')).toBe('ptlc_abcxyz');
});

test('changes the egg only after one is picked', async () => {
    const put = vi.spyOn(http, 'put').mockResolvedValue({ data: {} } as never);
    const close = vi.fn();
    render(<EggDialog id={id} canReinstall onClose={close} />);
    const submit = () => screen.getByRole('button', { name: 'Change egg' }) as HTMLButtonElement;
    await screen.findByText('Vanilla');
    expect(submit().disabled).toBe(true);
    expect((screen.getByRole('radio', { name: /Paper/ }) as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Vanilla/ }));
    expect(screen.getByText(/make a backup first/)).not.toBeNull();
    save('EggDialog');
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(submit());

    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(put.mock.calls[0]?.[1]).toEqual({ egg: 'egg-vanilla', reinstall: false });
});

test('adds a subdomain, shows the records of a custom domain and asks before removing', async () => {
    const post = vi
        .spyOn(http, 'post')
        .mockResolvedValue({ data: { data: { type: 'subdomain', hostname: 'x' } } } as never);
    const remove = vi.spyOn(http, 'delete').mockResolvedValue({ data: null } as never);
    render(<DomainsScreen />);
    fireEvent.change(await screen.findByPlaceholderText('survival'), { target: { value: 'My Server!' } });
    expect(screen.getByText(/my-server\.play\.example\.com/)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() =>
        expect(post.mock.calls.at(-1)?.[1]).toEqual({ type: 'subdomain', name: 'my-server', base: 'play.example.com' })
    );

    expect(screen.getByText('_minecraft._tcp.mc.northwind.gg')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove mc.northwind.gg' }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(String(remove.mock.calls[0]?.[0])).toMatch(/domains\/2$/));
});

test('fills a new key into the setup of an assistant', async () => {
    vi.spyOn(http, 'post').mockResolvedValue({
        data: { attributes: { identifier: 'ptlc_abc' }, meta: { secret_token: 'new' } },
    } as never);
    render(<AgentsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create key' }));
    expect(await screen.findByText('ptlc_abcnew')).not.toBeNull();
    expect(screen.getByText(/claude mcp add .*Bearer ptlc_abcnew/)).not.toBeNull();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByText(/read_only=1/)).not.toBeNull();
});

test('renders the whole startup page', async () => {
    render(<View name='page.server.startup' />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    save('Startup');
    expect(document.body.textContent).toContain('Startup');
});

test('cleans what people type', () => {
    expect(cleanHostname(' https://Play.Example.com:25565/x ')).toBe('play.example.com');
    expect(cleanName('My Cool_Server!')).toBe('my-cool-server');
    expect(singleLine('a \n b')).toBe('a b');
    expect(JSON.parse(agentConfig('vscode', 'https://x', 'k')).servers['game-panel'].headers.Authorization).toBe(
        'Bearer k'
    );
});
