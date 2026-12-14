import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/text';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';
import { captureIdPhoto, type IdPhoto, type IdPhotoSource } from '@/lib/id-photo';

type Props = {
  side: 'front' | 'back';
  value: IdPhoto | null;
  onChange: (photo: IdPhoto | null) => void;
  /** Error que devolvió el backend para esta foto */
  error?: string | null;
};

const COPY = {
  front: { title: 'Frente del DNI', hint: 'El lado con tu foto y tus datos.', icon: 'card-account-details-outline' },
  back: { title: 'Dorso del DNI', hint: 'El lado con el código de barras.', icon: 'barcode' },
} as const;

/** Una foto de un lado del DNI: tomarla, verla y repetirla. */
export function IdPhotoCapture({ side, value, onChange, error }: Props) {
  const [busy, setBusy] = useState<IdPhotoSource | null>(null);
  const [problem, setProblem] = useState<'denied' | 'blocked' | 'error' | null>(null);
  const copy = COPY[side];

  async function take(source: IdPhotoSource) {
    setBusy(source);
    setProblem(null);
    const result = await captureIdPhoto(source);
    setBusy(null);
    if (result.kind === 'ok') onChange(result.photo);
    else if (result.kind === 'denied') setProblem(result.canAskAgain ? 'denied' : 'blocked');
    else if (result.kind === 'error') setProblem('error');
  }

  const message =
    error ??
    (problem === 'denied'
      ? 'Necesitamos la cámara para sacar la foto. Tocá de nuevo y elegí Permitir, o elegila de la galería.'
      : problem === 'blocked'
        ? 'La cámara está bloqueada para la app. Activala en la configuración o elegí la foto de la galería.'
        : problem === 'error'
          ? 'No pudimos usar esa foto. Probá de nuevo.'
          : null);

  return (
    <View style={styles.wrap}>
      <View style={styles.titleRow}>
        <AppText variant="heading" style={styles.flex}>
          {copy.title}
        </AppText>
        {value ? (
          <View style={styles.okPill}>
            <MaterialCommunityIcons name="check" size={16} color={Palette.ok} />
            <AppText style={styles.okText}>Lista</AppText>
          </View>
        ) : null}
      </View>

      <View
        style={[styles.frame, value ? styles.frameFilled : styles.frameEmpty, message ? styles.frameError : null]}
        accessible
        accessibilityLabel={value ? `${copy.title}: foto cargada` : `${copy.title}: falta la foto`}>
        {value ? (
          <Image source={{ uri: value.uri }} style={styles.preview} contentFit="cover" />
        ) : (
          <View style={styles.placeholder}>
            <MaterialCommunityIcons name={copy.icon} size={44} color={Palette.overol} />
            <AppText variant="caption" align="center">
              {copy.hint}
            </AppText>
          </View>
        )}
      </View>

      {message ? (
        <AppText variant="caption" color={Palette.danger} accessibilityLiveRegion="polite">
          {message}
        </AppText>
      ) : null}

      <View style={styles.actions}>
        <Button
          label={value ? 'Sacar de nuevo' : 'Sacar foto'}
          icon="camera-outline"
          variant={value ? 'outline' : 'secondary'}
          compact
          loading={busy === 'camera'}
          disabled={busy !== null}
          onPress={() => take('camera')}
          style={styles.flex}
        />
        <Button
          label="Galería"
          icon="image-outline"
          variant="ghost"
          compact
          loading={busy === 'library'}
          disabled={busy !== null}
          accessibilityHint={`Elegir la foto del ${side === 'front' ? 'frente' : 'dorso'} desde la galería`}
          onPress={() => take('library')}
        />
      </View>
      {problem === 'blocked' && Platform.OS !== 'web' ? (
        <Button label="Abrir configuración" variant="ghost" compact icon="cog-outline" onPress={() => Linking.openSettings()} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  okPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    backgroundColor: Palette.okSoft,
  },
  okText: { fontFamily: Fonts.semibold, fontSize: 13, color: Palette.ok },
  // Proporción de una tarjeta tipo DNI (ISO ID-1).
  frame: { aspectRatio: 1.586, borderRadius: Radius.card, overflow: 'hidden', borderWidth: 1.5 },
  frameEmpty: { borderStyle: 'dashed', borderColor: Palette.overol, backgroundColor: Palette.overolSoft },
  frameFilled: { borderColor: Palette.ok, backgroundColor: Palette.surface },
  frameError: { borderColor: Palette.danger },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, padding: Spacing.lg },
  preview: { flex: 1 },
  actions: { flexDirection: 'row', gap: Spacing.sm },
});
