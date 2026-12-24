import type { HybridObject } from 'react-native-nitro-modules';

export interface DeviceCodecs extends HybridObject<{ ios: 'swift' }> {
  /** Hardware HEVC (H.265) decoding. */
  readonly hevc: boolean;
  /** Hardware AV1 decoding (iPhone 15 Pro and later). */
  readonly av1: boolean;
  /** The display and OS can present HDR video. */
  readonly hdr: boolean;
}
