import { TICKS } from './api';
import type { Item } from './types';

export const seconds = (ticks?: number | null) => (ticks ?? 0) / TICKS;

export function duration(totalSeconds: number) {
  const minutes = Math.max(1, Math.round(totalSeconds / 60));
  const hours = Math.floor(minutes / 60);
  if (!hours) return `${minutes} min`;
  return minutes % 60 ? `${hours} hr ${minutes % 60} min` : `${hours} hr`;
}

export const timeOfDay = (date: Date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Seconds left to watch, counting from the saved position. */
export function remaining(item: Item) {
  return Math.max(0, seconds(item.RunTimeTicks) - seconds(item.UserData?.PlaybackPositionTicks));
}

export function progress(item: Item) {
  const total = seconds(item.RunTimeTicks);
  return total ? Math.min(1, seconds(item.UserData?.PlaybackPositionTicks) / total) : 0;
}

export function episodeCode(item: Item) {
  if (item.IndexNumber == null) return '';
  return item.ParentIndexNumber == null ? `E${item.IndexNumber}` : `S${item.ParentIndexNumber} E${item.IndexNumber}`;
}

/** Second line under a title in lists. */
export function subtitle(item: Item) {
  if (item.Type === 'Episode') return `${episodeCode(item)} ${item.Name}`.trim();
  if (item.Type === 'BoxSet') return 'Collection';
  return item.ProductionYear ? String(item.ProductionYear) : '';
}

export const heading = (item: Item) => (item.Type === 'Episode' ? (item.SeriesName ?? item.Name) : item.Name);

/** How many episodes of a show are left, or nothing when the server doesn't say. */
export function toWatch(item: Item) {
  const left = item.UserData?.UnplayedItemCount;
  return item.Type === 'Series' && left ? `${left} to watch` : '';
}
