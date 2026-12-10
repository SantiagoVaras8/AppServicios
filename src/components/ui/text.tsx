import { StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, Palette } from '@/constants/theme';

export type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption' | 'price';

type Props = TextProps & {
  variant?: TextVariant;
  color?: string;
  align?: 'left' | 'center' | 'right';
};

export function AppText({ variant = 'body', color, align, style, ...rest }: Props) {
  return (
    <Text
      style={[styles.base, styles[variant], color ? { color } : null, align ? { textAlign: align } : null, style]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  base: { color: Palette.ink },
  display: { fontFamily: Fonts.display, fontSize: 40, lineHeight: 42, letterSpacing: -0.2 },
  title: { fontFamily: Fonts.display, fontSize: 26, lineHeight: 30 },
  heading: { fontFamily: Fonts.semibold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: Fonts.regular, fontSize: 16, lineHeight: 23 },
  label: { fontFamily: Fonts.medium, fontSize: 14, lineHeight: 19 },
  caption: { fontFamily: Fonts.regular, fontSize: 13, lineHeight: 18, color: Palette.muted },
  price: { fontFamily: Fonts.display, fontSize: 30, lineHeight: 32 },
});
