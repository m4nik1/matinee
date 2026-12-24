/** Jellyfin's colours: its navy, blue and purple, with two tints of the navy for text. */
export const colors = {
  navy: '#000B25',
  dusk: '#16224A',
  /** Dusk raised until a shape filled with it stands clear of the navy. */
  twilight: '#1F2E63',
  light: '#F1F3FB',
  haze: '#A9B4D6',
  blue: '#00A4DC',
  purple: '#AA5CC3',
  /** Purple lightened until it is readable as text on navy. */
  lilac: '#D49BE6',
} as const;

export const fonts = {
  title: 'NotoSans-Bold',
  body: 'NotoSans-Regular',
  strong: 'NotoSans-SemiBold',
} as const;

export const GUTTER = 20;
