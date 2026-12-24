import { useMMKVNumber } from 'react-native-mmkv';

import { storage } from './storage';

export const QUALITIES = [
  { label: 'Original', bitrate: 0, width: 0 },
  { label: '1080p, 10 Mbps', bitrate: 10_000_000, width: 1920 },
  { label: '720p, 4 Mbps', bitrate: 4_000_000, width: 1280 },
  { label: '480p, 1.5 Mbps', bitrate: 1_500_000, width: 854 },
] as const;

/** The preferred streaming quality. 0 means the file as it is. */
export function useQuality() {
  const [bitrate = 0, setBitrate] = useMMKVNumber('maxBitrate', storage);
  return { bitrate, setBitrate, label: QUALITIES.find((q) => q.bitrate === bitrate)?.label ?? 'Original' };
}
