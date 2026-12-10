import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { Fonts, Palette, Radius } from '@/constants/theme';

import { AppText } from './text';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: ComponentProps<typeof MaterialCommunityIcons>['name'];
  loading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
};

const VARIANTS: Record<Variant, { bg: string; fg: string; border: string }> = {
  // Naranja señal con texto oscuro: contraste AA y la acción principal se ve de lejos.
  primary: { bg: Palette.senal, fg: Palette.ink, border: Palette.senal },
  secondary: { bg: Palette.overol, fg: '#FFFFFF', border: Palette.overol },
  outline: { bg: 'transparent', fg: Palette.overol, border: Palette.overol },
  ghost: { bg: 'transparent', fg: Palette.overol, border: 'transparent' },
  danger: { bg: 'transparent', fg: Palette.danger, border: Palette.danger },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  compact,
  style,
  accessibilityHint,
}: Props) {
  const v = VARIANTS[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        { backgroundColor: v.bg, borderColor: v.border },
        pressed && styles.pressed,
        inactive && styles.disabled,
        style,
      ]}>
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator color={v.fg} />
        ) : icon ? (
          <MaterialCommunityIcons name={icon} size={compact ? 18 : 20} color={v.fg} />
        ) : null}
        <AppText style={[styles.label, compact && styles.labelCompact, { color: v.fg }]}>{label}</AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: Radius.field,
    borderWidth: 1.5,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  compact: { minHeight: 40, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  label: { fontFamily: Fonts.semibold, fontSize: 16 },
  labelCompact: { fontSize: 15 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.45 },
});
