import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { Fonts, Palette, Radius } from '@/constants/theme';

import { AppText } from './text';

type Props = TextInputProps & {
  label: string;
  error?: string | null;
  hint?: string;
  /** Muestra un botón para ver/ocultar la contraseña */
  secure?: boolean;
  prefix?: string;
  ref?: Ref<TextInputInstance>;
};

export function TextField({
  label,
  error,
  hint,
  secure,
  prefix,
  style,
  multiline,
  ref,
  onFocus,
  onBlur,
  ...rest
}: Props) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);

  return (
    <View style={styles.wrapper}>
      <AppText variant="label">{label}</AppText>
      <View
        style={[
          styles.field,
          multiline && styles.multiline,
          focused && styles.focused,
          !!error && styles.errored,
        ]}>
        {prefix ? <AppText style={styles.prefix}>{prefix}</AppText> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor="#8A96A6"
          secureTextEntry={secure && hidden}
          multiline={multiline}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, multiline && styles.inputMultiline, style]}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Mostrar contraseña' : 'Ocultar contraseña'}
            hitSlop={10}
            onPress={() => setHidden((h) => !h)}>
            <MaterialCommunityIcons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={22} color={Palette.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" color={Palette.danger} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption">{hint}</AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 6 },
  field: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.surface,
    borderWidth: 1.5,
    borderColor: Palette.line,
    borderRadius: Radius.field,
    paddingHorizontal: 14,
  },
  multiline: { alignItems: 'flex-start', paddingVertical: 10 },
  focused: { borderColor: Palette.overol },
  errored: { borderColor: Palette.danger },
  prefix: { fontFamily: Fonts.semibold, color: Palette.muted },
  input: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 16,
    color: Palette.ink,
    paddingVertical: 12,
    outlineStyle: 'none',
  } as object,
  inputMultiline: { minHeight: 96, textAlignVertical: 'top', paddingVertical: 2 },
});
