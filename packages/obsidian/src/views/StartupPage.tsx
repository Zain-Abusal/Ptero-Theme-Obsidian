import { ServerContentBlock, useCurrentServerRequired } from '@pterodactyl/sdk';
import { Slot, View, type ViewProps } from '@pterodactyl/sdk/theme';
import { useOverview } from '../lib/backend';
import EggCard from './startup/EggCard';

export default function StartupPage(props: ViewProps<'page.server.startup'>) {
    const { model, Default, className } = props;

    return model.slot ? <Ready {...props} /> : <Default model={model} className={className} />;
}

function Ready({ model, className }: ViewProps<'page.server.startup'>) {
    const id = useCurrentServerRequired().attributes.identifier;
    const { data } = useOverview(id);

    return (
        <ServerContentBlock title='Startup' className={className}>
            <div className='flex flex-col gap-8'>
                <header>
                    <h1 className='font-header text-2xl font-bold tracking-tight sm:text-3xl'>Startup</h1>
                    <p className='mt-2 text-sm text-muted-foreground'>
                        What this server runs and how it starts. Changes apply after a restart.
                    </p>
                </header>
                {model.slot && <Slot name='server.startup.form' data={model.slot} />}
                <View name='server.startup.command' />
                <div className='grid items-stretch gap-6 md:grid-cols-2'>
                    {data?.egg.name && <EggCard id={id} egg={data.egg} />}
                    <View name='server.startup.image' />
                </div>
                <View name='server.startup.variables' />
            </div>
        </ServerContentBlock>
    );
}
