import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/text';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';
import { captureDocumentPhoto, type IdPhoto, type IdPhotoSource } from '@/lib/id-photo';
import type { PhotoRequirement } from '@/lib/provider-application';

type Props = {
  requirement: PhotoRequirement;
  value: IdPhoto[];
  onChange: (photos: IdPhoto[]) => void;
  error?: string | null;
};

/** Un grupo de fotos de la solicitud (p. ej. "Tus herramientas"): agregar, ver y quitar. */
export function PhotoSet({ requirement, value, onChange, error }: Props) {
  const { min, max, title, hint, icon } = requirement;
  const [busy, setBusy] = useState<IdPhotoSource | null>(null);
  const [problem, setProblem] = useState<'denied' | 'blocked' | 'error' | null>(null);
  const full = value.length >= max;
  const done = value.length >= min;

  async function add(source: IdPhotoSource) {
    setBusy(source);
    setProblem(null);
    const result = await captureDocumentPhoto(source);
    setBusy(null);
    if (result.kind === 'ok') {
      if (value.some((p) => p.base64 === result.photo.base64)) setProblem('error');
      else onChange([...value, result.photo]);
    } else if (result.kind === 'denied') setProblem(result.canAskAgain ? 'denied' : 'blocked');
    else if (result.kind === 'error') setProblem('error');
  }

  const message =
    error ??
    (problem === 'denied'
      ? 'Necesitamos la cámara para sacar la foto. Tocá de nuevo y elegí Permitir, o elegila de la galería.'
      : problem === 'blocked'
        ? 'La cámara está bloqueada para la app. Activala en la configuración o elegí la foto de la galería.'
        : problem === 'error'
          ? 'No pudimos usar esa foto (o ya la habías cargado). Probá con otra.'
          : null);

  const counter = min > 0 ? `${value.length} de ${min === max ? min : `${min} a ${max}`}` : `${value.length} de ${max}`;

  return (
    <View style={styles.wrap}>
      <View style={styles.titleRow}>
        <MaterialCommunityIcons name={icon} size={22} color={Palette.overol} />
        <AppText variant="heading" style={styles.flex}>
          {title}
        </AppText>
        <View style={[styles.counter, done && min > 0 && styles.counterOk]}>
          {done && min > 0 ? <MaterialCommunityIcons name="check" size={14} color={Palette.ok} /> : null}
          <AppText style={[styles.counterText, done && min > 0 && { color: Palette.ok }]}>{counter}</AppText>
        </View>
      </View>
      <AppText variant="caption">{hint}</AppText>

      {value.length ? (
        <View style={styles.grid}>
          {value.map((photo, i) => (
            <View key={photo.uri + i} style={styles.thumbWrap}>
              <Image source={{ uri: photo.uri }} style={styles.thumb} contentFit="cover" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Quitar foto ${i + 1} de ${title}`}
                hitSlop={8}
                onPress={() => onChange(value.filter((_, j) => j !== i))}
                style={styles.remove}>
                <MaterialCommunityIcons name="close" size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {message ? (
        <AppText variant="caption" color={Palette.danger} accessibilityLiveRegion="polite">
          {message}
        </AppText>
      ) : null}

      {full ? null : (
        <View style={styles.actions}>
          <Button
            label="Sacar foto"
            icon="camera-outline"
            variant="outline"
            compact
            loading={busy === 'camera'}
            disabled={busy !== null}
            onPress={() => add('camera')}
            style={styles.flex}
          />
          <Button
            label="Galería"
            icon="image-outline"
            variant="ghost"
            compact
            loading={busy === 'library'}
            disabled={busy !== null}
            accessibilityHint={`Elegir una foto de la galería para ${title.toLowerCase()}`}
            onPress={() => add('library')}
          />
        </View>
      )}
      {problem === 'blocked' && Platform.OS !== 'web' ? (
        <Button label="Abrir configuración" variant="ghost" compact icon="cog-outline" onPress={() => Linking.openSettings()} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.sm,
    padding: Spacing.lg,
    backgroundColor: Palette.surface,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Palette.line,
  },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  counter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.pill,
    backgroundColor: Palette.paper,
  },
  counterOk: { backgroundColor: Palette.okSoft },
  counterText: { fontFamily: Fonts.semibold, fontSize: 12, color: Palette.muted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  thumbWrap: { width: '31%', aspectRatio: 1, borderRadius: Radius.field, overflow: 'hidden' },
  thumb: { flex: 1, backgroundColor: Palette.paper },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(19,32,47,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', gap: Spacing.sm },
});
