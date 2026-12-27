import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import {
    ChevronDown,
    ChevronsUpDown,
    LayoutGrid,
    LogOut,
    Menu,
    Moon,
    Paintbrush,
    Play,
    RotateCw,
    Shield,
    Square,
    Sun,
    Users,
    X,
} from 'lucide-react';
import {
    Avatar,
    DropdownMenu,
    NamedIcon,
    PanelLink,
    SpinnerOverlay,
    Tooltip,
    cn,
    toast,
    usePanelLocation,
} from '@pterodactyl/sdk';
import {
    Main,
    Navigation,
    NavigationLink,
    useActiveNavItem,
    Slot,
    View,
    useNavigation,
    usePageTitle,
    type AppArea,
    type AppLayoutModel,
    type NavItem,
    type ServerArea,
    type ViewProps,
} from '@pterodactyl/sdk/theme';
import { groupServerNav } from '../lib/groups';
import { stateLabel, stateTone } from '../lib/format';
import { can, primaryAddress, sendPower, type PowerSignal } from '../lib/servers';
import { brandName, useObsidian } from '../lib/settings';
import { useRecent, useStored } from '../lib/storage';
import BrandMark from '../ui/BrandMark';
import Decor from '../ui/Decor';
import StatusDot from '../ui/StatusDot';
import ServerIcon from '../lib/serverIcon';
import Switcher from './Switcher';
import Collapse from '../ui/Collapse';
import { useActiveIndicator } from '../lib/indicator';
import { SURFACES, useSurface, withTransition } from '../lib/surface';
import { defaultTint, useServerMeta } from '../lib/serverMeta';
import { usePlayerCount } from '../lib/players';
import { useOverview } from '../lib/backend';
import RegionTag from '../ui/RegionTag';

const CustomizeServer = lazy(() => import('./CustomizeServer'));

function Announcement() {
    const settings = useObsidian();
    const [dismissed, setDismissed] = useStored<string>('banner-dismissed', '');
    const message = settings.bannerText.trim();
    let link: string | null = null;
    try {
        const url = new URL(settings.bannerLink);
        if (url.protocol === 'http:' || url.protocol === 'https:') link = url.href;
    } catch {}

    if (!settings.bannerEnabled || !message || (settings.bannerDismissible && dismissed === message)) return null;

    const tone = {
        info: 'border-primary/20 bg-primary/8 text-foreground',
        warning: 'border-warning/30 bg-warning/10 text-warning',
        danger: 'border-destructive/30 bg-destructive/10 text-destructive',
    }[settings.bannerTone];

    return (
        <div role={settings.bannerTone === 'info' ? 'status' : 'alert'} className={cn('border-b text-sm', tone)}>
            <div className='page-width flex items-center justify-between gap-3 py-2.5'>
                <p className='min-w-0 flex-1'>
                    {message}
                    {link && (
                        <a
                            href={link}
                            target='_blank'
                            rel='noopener noreferrer'
                            className='ml-2 font-semibold underline'
                        >
                            Details
                        </a>
                    )}
                </p>
                {settings.bannerDismissible && (
                    <button
                        type='button'
                        aria-label='Dismiss announcement'
                        onClick={() => setDismissed(message)}
                        className='grid size-8 shrink-0 place-items-center rounded-lg hover:bg-background/50'
                    >
                        <X className='size-4' aria-hidden />
                    </button>
                )}
            </div>
        </div>
    );
}

function Brand({ model }: { model: AppLayoutModel }) {
    const settings = useObsidian();
    const name = brandName(model.brand.name, settings);

    return (
        <PanelLink
            destination={{ to: '/' }}
            className='flex h-11 items-center gap-2.5 px-2 font-header text-[0.95rem] font-bold tracking-tight text-foreground no-underline'
        >
            {model.brand.logoUrl ? (
                <img src={model.brand.logoUrl} alt='' className='h-7 w-auto max-w-10 object-contain' />
            ) : (
                <BrandMark />
            )}
            <span className='truncate'>{name}</span>
        </PanelLink>
    );
}

function Group({ name, items, children }: { name: string; items?: readonly NavItem[]; children: ReactNode }) {
    const [state, setState] = useStored<Record<string, boolean>>('nav-groups', {});
    const holdsActive = useActiveNavItem(items ?? []) !== undefined;
    const open = holdsActive || (state[name] ?? true);

    return (
        <div className='flex flex-col'>
            <button
                type='button'
                aria-expanded={open}
                onClick={() => setState({ ...state, [name]: !open })}
                className='obs-eyebrow group mt-5 flex min-h-7 items-center justify-between rounded-md px-3 text-left transition-colors hover:text-foreground'
            >
                {name}
                <ChevronDown
                    className={cn('size-3.5 transition-transform duration-200', !open && '-rotate-90')}
                    aria-hidden
                />
            </button>
            <Collapse open={open}>
                <div className='flex flex-col gap-1 pt-1'>{children}</div>
            </Collapse>
        </div>
    );
}

function NavList({ items }: { items: readonly NavItem[] }) {
    return (
        <Navigation items={items}>
            {(item, { badge }) => (
                <NavigationLink item={item} className='obs-nav-link'>
                    <NamedIcon name={item.icon ?? 'circle-dot'} size={16} aria-hidden />
                    <span className='min-w-0 flex-1 truncate'>{item.label}</span>
                    {badge}
                </NavigationLink>
            )}
        </Navigation>
    );
}

function AreaSlot({ area, at }: { area: Exclude<AppArea, { kind: 'dashboard' }>; at: 'before' | 'after' }) {
    if (area.kind === 'server') return <Slot name={`server.navigation.${at}`} data={area.server} compact />;
    if (area.kind === 'account') return <Slot name={`account.navigation.${at}`} compact />;
    return <Slot name={`panel.navigation.${at}`} compact />;
}

function PowerButton({
    label,
    icon: Glyph,
    onClick,
    disabled,
    className,
}: {
    label: string;
    icon: typeof Play;
    onClick: () => void;
    disabled: boolean;
    className: string;
}) {
    return (
        <Tooltip content={label}>
            <button
                type='button'
                aria-label={label}
                disabled={disabled}
                onClick={onClick}
                className={cn(
                    'flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-35',
                    className
                )}
            >
                <Glyph className='size-3.5' aria-hidden />
            </button>
        </Tooltip>
    );
}

function SidebarServer({ area }: { area: ServerArea }) {
    const [sending, setSending] = useState(false);
    const { server, state } = area;
    const running = state === 'running' || state === 'starting';
    const address = primaryAddress(server);

    const power = (signal: PowerSignal) => {
        setSending(true);
        sendPower(area.identifier, signal)
            .catch(() => toast.error(`Could not ${signal} the server.`))
            .finally(() => setSending(false));
    };

    const players = usePlayerCount(address, state === 'running');
    const overview = useOverview(area.identifier).data;
    const [customizing, setCustomizing] = useState(false);

    return (
        <div className='obs-surface relative mt-2 flex flex-col gap-4 p-4'>
            <div className='flex items-center gap-3'>
                <ServerIcon identifier={area.identifier} uuid={area.uuid} size={40} />
                <div className='min-w-0 flex-1'>
                    <p className='truncate text-sm font-bold tracking-tight'>{area.name}</p>
                    {address && <p className='truncate font-mono text-xs text-muted-foreground'>{address}</p>}
                    <RegionTag region={overview?.region} className='mt-0.5' />
                </div>
                {can(server, 'file.update') && (
                    <Tooltip content='Customize'>
                        <button
                            type='button'
                            aria-label='Customize this server'
                            onClick={() => setCustomizing(true)}
                            className='grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground'
                        >
                            <Paintbrush className='size-4' aria-hidden />
                        </button>
                    </Tooltip>
                )}
            </div>
            <div className='flex flex-wrap items-center justify-between gap-2 text-xs'>
                <span className='flex items-center gap-2 font-semibold text-foreground'>
                    <StatusDot tone={stateTone(state)} className={state === 'running' ? 'obs-live' : undefined} />
                    {state ? stateLabel[state] : 'Connecting'}
                </span>
                {players && (
                    <span className='obs-num flex items-center gap-1 font-medium text-muted-foreground'>
                        <Users className='size-3' aria-hidden />
                        {players.online}/{players.max}
                    </span>
                )}
                <Slot name='server.navigation.before' data={server} compact />
            </div>
            {customizing && (
                <Suspense fallback={null}>
                    <CustomizeServer server={server} onClose={() => setCustomizing(false)} />
                </Suspense>
            )}
            {area.conflict === null && (
                <div className='flex gap-1.5'>
                    <PowerButton
                        label='Start'
                        icon={Play}
                        disabled={sending || running || !can(server, 'control.start')}
                        onClick={() => power('start')}
                        className='bg-success/12 text-success hover:not-disabled:bg-success/20'
                    />
                    <PowerButton
                        label='Restart'
                        icon={RotateCw}
                        disabled={sending || state === 'offline' || !can(server, 'control.restart')}
                        onClick={() => power('restart')}
                        className='bg-warning/12 text-warning hover:not-disabled:bg-warning/20'
                    />
                    <PowerButton
                        label={state === 'stopping' ? 'Kill' : 'Stop'}
                        icon={Square}
                        disabled={sending || state === 'offline' || !can(server, 'control.stop')}
                        onClick={() => power(state === 'stopping' ? 'kill' : 'stop')}
                        className='bg-destructive/12 text-destructive hover:not-disabled:bg-destructive/20'
                    />
                </div>
            )}
        </div>
    );
}

function AccountLinks() {
    const { items } = useNavigation('account');

    return <NavList items={items} />;
}

function Sidebar({ model }: { model: AppLayoutModel }) {
    const settings = useObsidian();
    const { area } = model;
    const { pathname } = usePanelLocation();
    const navs = useActiveIndicator<HTMLDivElement>([pathname, area.kind]);
    const tint = useServerMeta(area.kind === 'server' ? area.identifier : undefined).color;
    const admin = model.links.find((link) => link.id === 'admin');
    const serverItems = area.kind === 'server' && area.adminLink ? [...area.nav.items, area.adminLink] : null;

    return (
        <>
            <Brand model={model} />
            {area.kind === 'server' && settings.sidebarServer && <SidebarServer area={area} />}
            <div
                ref={navs}
                data-obs-indicated
                className='relative'
                style={
                    area.kind === 'server'
                        ? ({ '--obs-server-tint': tint ?? defaultTint(area.uuid) } as React.CSSProperties)
                        : undefined
                }
            >
                <span className='obs-indicator' aria-hidden />
                <nav aria-label='Main' className='mt-4 flex flex-col gap-1'>
                    <Slot name='nav.items.before' compact />
                    <PanelLink destination={{ to: '/' }} exact className='obs-nav-link'>
                        <LayoutGrid aria-hidden />
                        All servers
                    </PanelLink>
                    {admin && (
                        <PanelLink destination={admin.destination} exact={admin.exact} className='obs-nav-link'>
                            <Shield aria-hidden />
                            {admin.label}
                        </PanelLink>
                    )}
                    <Slot name='nav.items.after' compact />
                </nav>
                {area.kind === 'server' ? (
                    <nav aria-label='Server' className='flex flex-col'>
                        {!settings.sidebarServer && <AreaSlot area={area} at='before' />}
                        <AreaSlot area={area} at='after' />
                        {groupServerNav(serverItems ?? area.nav.items).map((group) => (
                            <Group key={group.name} name={group.name} items={group.items}>
                                <NavList items={group.items} />
                            </Group>
                        ))}
                    </nav>
                ) : area.kind === 'admin' ? (
                    <nav aria-label='Administration' className='flex flex-col'>
                        <AreaSlot area={area} at='before' />
                        <Group name='Administration' items={area.nav.items}>
                            <NavList items={area.nav.items} />
                        </Group>
                        <AreaSlot area={area} at='after' />
                    </nav>
                ) : (
                    <nav aria-label='Account' className='flex flex-col'>
                        {area.kind === 'account' && <AreaSlot area={area} at='before' />}
                        <Group name='Account'>
                            <AccountLinks />
                        </Group>
                        {area.kind === 'account' && <AreaSlot area={area} at='after' />}
                    </nav>
                )}
            </div>
        </>
    );
}

function UserMenu({ model }: { model: AppLayoutModel }) {
    const [surface, setSurface] = useSurface();
    const { user, scheme, setScheme } = model;
    const SchemeIcon = scheme === 'dark' ? Sun : Moon;

    return (
        <DropdownMenu
            className='w-full'
            triggerClassName='flex w-full min-w-0 items-center gap-2.5 rounded-xl p-2 text-left transition hover:bg-sidebar-accent'
            triggerContent={
                <>
                    <Avatar name={user.uuid} image={user.avatar} size={32} />
                    <span className='min-w-0 flex-1'>
                        <span className='block truncate text-sm font-semibold text-foreground'>{user.username}</span>
                        <span className='block truncate text-xs text-muted-foreground' title={user.email}>
                            {user.email}
                        </span>
                    </span>
                    <ChevronsUpDown className='size-4 shrink-0 text-muted-foreground' aria-hidden />
                    <span className='sr-only'>Account and appearance</span>
                </>
            }
        >
            {setScheme && (
                <DropdownMenu.Item
                    icon={SchemeIcon}
                    onClick={() => withTransition(() => setScheme(scheme === 'dark' ? 'light' : 'dark'))}
                >
                    {scheme === 'dark' ? 'Light mode' : 'Dark mode'}
                </DropdownMenu.Item>
            )}
            <DropdownMenu.Item icon={LogOut} onClick={model.signOut}>
                Sign out
            </DropdownMenu.Item>
            <DropdownMenu.Item checked={surface === null} onClick={() => setSurface(null)}>
                Panel colours
            </DropdownMenu.Item>
            {SURFACES.map((s) => (
                <DropdownMenu.Item key={s.id} checked={surface === s.id} onClick={() => setSurface(s.id)}>
                    <span className='flex items-center gap-2.5'>
                        <span className='size-3.5 rounded-full border border-border' style={{ background: s.swatch }} />
                        {s.label}
                    </span>
                </DropdownMenu.Item>
            ))}
        </DropdownMenu>
    );
}

function Crumb({ area }: { area: AppArea }) {
    const title = usePageTitle() ?? '';
    const parts = title
        .split('|')
        .map((part) => part.trim())
        .filter(Boolean);
    const page = parts.length > 1 ? parts[parts.length - 1] : area.kind === 'dashboard' ? null : parts[0];

    if (!page || (area.kind === 'server' && page === area.name)) return null;

    return (
        <span className='hidden min-w-0 items-center gap-3 text-sm font-semibold text-muted-foreground sm:flex'>
            <span aria-hidden className='text-border'>
                /
            </span>
            <span className='truncate text-foreground/80'>{page}</span>
        </span>
    );
}

export default function Shell({ model, children }: ViewProps<'layout.app'>) {
    const [open, setOpen] = useState(false);
    const { pathname } = usePanelLocation();
    const { touch } = useRecent();
    const { area } = model;

    useEffect(() => setOpen(false), [pathname]);
    useEffect(() => {
        if (!open) return;
        const onKey = (event: globalThis.KeyboardEvent) => event.key === 'Escape' && setOpen(false);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        document.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = overflow;
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);
    useEffect(() => {
        if (area.kind === 'server') touch(area.identifier);
    }, [area.kind === 'server' ? area.identifier : null]);

    return (
        <div className='obs-shell min-h-dvh lg:flex' data-obsidian-layout>
            <Decor />
            <SpinnerOverlay visible={model.signingOut} fixed />
            {open && (
                <button
                    type='button'
                    aria-label='Close menu'
                    onClick={() => setOpen(false)}
                    className='fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden'
                />
            )}
            <aside
                id='obsidian-sidebar'
                className={cn(
                    'z-50 flex-col border-r border-sidebar-border bg-sidebar',
                    'fixed inset-y-0 left-0 w-[min(18rem,85vw)] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-sidebar lg:shrink-0',
                    open ? 'flex' : 'hidden'
                )}
            >
                <button
                    type='button'
                    aria-label='Close menu'
                    onClick={() => setOpen(false)}
                    className='absolute top-3 right-3 z-10 grid size-11 place-items-center rounded-lg text-muted-foreground hover:bg-muted lg:hidden'
                >
                    <X className='size-5' aria-hidden />
                </button>
                <div className='obs-sidebar-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-4'>
                    <Sidebar model={model} />
                </div>
                <div className='border-t border-sidebar-border p-2'>
                    <UserMenu model={model} />
                </div>
            </aside>
            <div className='relative z-1 flex min-w-0 flex-1 flex-col'>
                <Announcement />
                <header className='obs-topbar sticky top-0 z-30 border-b border-border/60 bg-background/95'>
                    <div className='page-width flex h-16 items-center gap-3'>
                        <button
                            type='button'
                            aria-expanded={open}
                            aria-controls='obsidian-sidebar'
                            aria-label='Open menu'
                            onClick={() => setOpen(true)}
                            className='grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card text-foreground lg:hidden'
                        >
                            <Menu className='size-4' aria-hidden />
                        </button>
                        <Switcher area={area} />
                        <Crumb area={area} />
                        <div className='ml-auto shrink-0'>
                            <View name='app.search' />
                        </div>
                    </div>
                </header>
                <Main className='min-w-0 flex-1'>{children}</Main>
            </div>
        </div>
    );
}
