import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Palette, Spacing } from '@/constants/theme';

import { AppText } from './text';

type Props = {
  checked: boolean;
  onPress: () => void;
  label: string;
  error?: string;
  /** Contenido extra debajo de la casilla (p. ej. enlaces a los textos legales) */
  children?: ReactNode;
};

/** Casilla grande para aceptar algo de forma expresa (consentimientos, declaraciones). */
export function CheckRow({ checked, onPress, label, error, children }: Props) {
  return (
    <View style={styles.block}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [styles.check, !!error && styles.checkError, pressed && styles.pressed]}>
        <MaterialCommunityIcons
          name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'}
          size={26}
          color={error ? Palette.danger : Palette.overol}
        />
        <AppText variant="label" style={styles.flex}>
          {label}
        </AppText>
      </Pressable>
      {children}
      {error ? (
        <AppText variant="caption" color={Palette.danger}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: Spacing.sm },
  check: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Palette.surface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: Palette.line,
  },
  checkError: { borderColor: Palette.danger },
  pressed: { opacity: 0.85 },
});
