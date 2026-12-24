import { useMMKVString } from 'react-native-mmkv';

import { storage } from './storage';

export const VIEWS = [
  { id: 'posters', label: 'Posters', icon: 'square.grid.2x2' },
  { id: 'wide', label: 'Wide artwork', icon: 'rectangle.grid.1x2' },
  { id: 'list', label: 'List with details', icon: 'list.bullet' },
] as const;

export type View = (typeof VIEWS)[number]['id'];

/** How show libraries are laid out. Remembered between launches. */
export function useShowsView() {
  const [saved, setView] = useMMKVString('showsView', storage);
  const view = VIEWS.find(({ id }) => id === saved) ?? VIEWS[0];
  return { view, setView: (id: View) => setView(id) };
}
