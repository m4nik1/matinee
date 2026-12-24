import type { Item } from './types';

export interface Artwork {
  uri: string;
  blurhash?: string;
}

function artwork(server: string, id: string, type: string, tag: string, width: number, hash?: string): Artwork {
  return {
    uri: `${server}/Items/${id}/Images/${type}?tag=${tag}&maxWidth=${width}&quality=90`,
    blurhash: hash,
  };
}

export function poster(server: string, item: Item, width = 400): Artwork | null {
  if (item.Type === 'Episode' && item.SeriesId && item.SeriesPrimaryImageTag) {
    const tag = item.SeriesPrimaryImageTag;
    return artwork(server, item.SeriesId, 'Primary', tag, width, item.ImageBlurHashes?.Primary?.[tag]);
  }
  const tag = item.ImageTags?.Primary;
  return tag ? artwork(server, item.Id, 'Primary', tag, width, item.ImageBlurHashes?.Primary?.[tag]) : null;
}

export function backdrop(server: string, item: Item, width = 1280): Artwork | null {
  const own = item.BackdropImageTags?.[0];
  if (own) return artwork(server, item.Id, 'Backdrop/0', own, width, item.ImageBlurHashes?.Backdrop?.[own]);
  const parent = item.ParentBackdropImageTags?.[0];
  if (parent && item.ParentBackdropItemId) {
    return artwork(server, item.ParentBackdropItemId, 'Backdrop/0', parent, width, item.ImageBlurHashes?.Backdrop?.[parent]);
  }
  return null;
}

/** Landscape frame: an episode's own still, otherwise the backdrop. */
export function still(server: string, item: Item, width = 640): Artwork | null {
  const tag = item.ImageTags?.Primary;
  if (item.Type === 'Episode' && tag) {
    return artwork(server, item.Id, 'Primary', tag, width, item.ImageBlurHashes?.Primary?.[tag]);
  }
  return backdrop(server, item, width) ?? poster(server, item, width);
}

export function portrait(server: string, id: string, tag?: string): Artwork | null {
  return tag ? artwork(server, id, 'Primary', tag, 240) : null;
}
