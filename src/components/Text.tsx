import { Text as RNText, type TextProps } from 'react-native';

import { colors, fonts } from '@/theme';

const variants = {
  display: { fontFamily: fonts.title, fontSize: 33, lineHeight: 42, letterSpacing: -0.5 },
  title: { fontFamily: fonts.title, fontSize: 26, lineHeight: 31, letterSpacing: -0.3 },
  section: { fontFamily: fonts.title, fontSize: 20, lineHeight: 27 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
  strong: { fontFamily: fonts.strong, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
} as const;

interface Props extends TextProps {
  variant?: keyof typeof variants;
  color?: string;
}

const HEADINGS = new Set(['display', 'title', 'section']);

export function Text({ variant = 'body', color = colors.light, style, ...rest }: Props) {
  return (
    <RNText
      accessibilityRole={HEADINGS.has(variant) ? 'header' : undefined}
      maxFontSizeMultiplier={HEADINGS.has(variant) ? 1.3 : 1.6}
      {...rest}
      style={[variants[variant], { color }, style]}
    />
  );
}
