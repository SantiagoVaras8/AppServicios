import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Fonts, Palette, Radius } from '@/constants/theme';

import { AppText } from './text';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: ComponentProps<typeof MaterialCommunityIcons>['name'];
  /** checkbox para selección múltiple, radio para única */
  role?: 'checkbox' | 'radio';
};

export function Chip({ label, selected, onPress, icon, role = 'checkbox' }: Props) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && { opacity: 0.8 }]}>
      <MaterialCommunityIcons
        name={selected ? 'check' : (icon ?? 'plus')}
        size={18}
        color={selected ? '#FFFFFF' : Palette.overol}
      />
      <AppText style={[styles.label, selected && styles.labelSelected]}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 40,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    borderColor: Palette.overol,
    backgroundColor: Palette.surface,
  },
  selected: { backgroundColor: Palette.overol },
  label: { fontFamily: Fonts.medium, fontSize: 15, color: Palette.overol },
  labelSelected: { color: '#FFFFFF' },
});
