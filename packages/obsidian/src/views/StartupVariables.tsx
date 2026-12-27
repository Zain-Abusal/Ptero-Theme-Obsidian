import { View, type ViewProps } from '@pterodactyl/sdk/theme';
import FlagsScreen from '../tools/screens/FlagsScreen';

export default function StartupVariables({ model, Default, className }: ViewProps<'server.startup.variables'>) {
    return (
        <div className={className}>
            <div className='mb-8 [&_h3]:mt-0 [&_h3]:mb-4 [&_h3]:font-header [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:tracking-tight [&_p.mt-1]:mt-3 [&_p.uppercase]:normal-case'>
                <Default model={model} />
            </div>
            <FlagsScreen embedded />
        </div>
    );
}
