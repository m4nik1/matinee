import type { HybridObject } from 'react-native-nitro-modules';

export interface DiscoveredServer {
  id: string;
  name: string;
  version: string;
  url: string;
}

export interface ServerScanner extends HybridObject<{ ios: 'swift' }> {
  /** Looks for Jellyfin on the local network. Calls `onFound` once per server and resolves when done. */
  scan(onFound: (server: DiscoveredServer) => void): Promise<void>;
}
