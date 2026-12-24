import { NitroModules } from 'react-native-nitro-modules';
import type { DiscoveredServer, ServerScanner } from './ServerScanner.nitro';

export type { DiscoveredServer };
export const serverScanner = NitroModules.createHybridObject<ServerScanner>('ServerScanner');
