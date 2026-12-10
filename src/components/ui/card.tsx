import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { Palette, Radius, Spacing } from '@/constants/theme';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: ViewStyle;
  /** Resalta la tarjeta (p. ej. algo nuevo o en curso) con un filo naranja a la izquierda */
  accent?: boolean;
};

export function Card({ children, onPress, accessibilityLabel, style, accent }: Props) {
  const body = <View style={[styles.card, accent && styles.accent, style]}>{children}</View>;
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => pressed && { opacity: 0.85 }}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Palette.line,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  accent: { borderLeftWidth: 5, borderLeftColor: Palette.senal },
});
