import { NitroModules } from 'react-native-nitro-modules';
import type { DeviceCodecs } from './DeviceCodecs.nitro';

export type { DeviceCodecs };
export const deviceCodecs = NitroModules.createHybridObject<DeviceCodecs>('DeviceCodecs');
