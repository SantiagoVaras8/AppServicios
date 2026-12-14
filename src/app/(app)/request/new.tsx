import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LocationCard } from '@/components/location-card';
import { ServiceIcon } from '@/components/service-icon';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { getCategory, isCategoryId, SERVICE_CATEGORIES, type ServiceCategoryId } from '@/constants/services';
import { Palette, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-api';
import { useDeviceLocation } from '@/hooks/use-device-location';
import { api } from '@/lib/backend';
import { DEFAULT_LOCATION } from '@/lib/geo';
import { LIMITS } from '@/lib/validation';

const PLACEHOLDERS: Record<ServiceCategoryId, string> = {
  cerrajeria: 'Ej: me quedé afuera, la llave quedó adentro. Puerta con cerradura doble paleta.',
  electricista: 'Ej: salta la térmica cuando prendo el aire.',
  gasista: 'Ej: siento olor a gas cerca del calefón. Ya cerré la llave de paso.',
  plomero: 'Ej: pierde agua la canilla de la cocina.',
  grua: 'Ej: el auto no arranca, hay que llevarlo a un taller a 5 km.',
  cloacal: 'Ej: se tapó la cloaca del patio y rebalsa la cámara.',
};

export default function NewRequestScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string; subtype?: string }>();
  const [category, setCategory] = useState<ServiceCategoryId>(
    isCategoryId(params.category) ? params.category : 'cerrajeria',
  );
  // La variante puede venir elegida desde Servicios; solo se acepta si existe para ese servicio.
  const [subtype, setSubtype] = useState<string | null>(() => {
    if (!isCategoryId(params.category)) return null;
    return getCategory(params.category).subtypes?.some((s) => s.id === params.subtype) ? (params.subtype ?? null) : null;
  });
  const [description, setDescription] = useState('');
  const [addressNote, setAddressNote] = useState('');
  const [useDemoLocation, setUseDemoLocation] = useState(false);
  const { location, status } = useDeviceLocation();
  const create = useAction(api.createRequest);

  const info = getCategory(category);
  const point = location ?? (useDemoLocation ? DEFAULT_LOCATION : null);
  const fields = create.error?.fields;

  async function submit() {
    if (!point) return;
    const request = await create.run({ category, subtype, description, addressNote, location: point });
    if (request) router.replace(`/request/${request.id}`);
  }

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <AppText variant="caption" align="center">
            Los prestadores de {info.name.toLowerCase()} cercanos te van a mandar precio y horario. Se paga en
            efectivo al terminar.
          </AppText>
          <Button label="Publicar pedido" onPress={submit} loading={create.pending} disabled={!point} />
        </View>
      }>
      <View style={styles.headerRow}>
        <ServiceIcon category={category} subtype={subtype} size={52} />
        <View style={styles.flex}>
          <AppText variant="title">{info.name}</AppText>
          <AppText variant="caption">{info.description}</AppText>
        </View>
      </View>

      <View style={styles.block}>
        <AppText variant="label">Servicio</AppText>
        <View style={styles.chips}>
          {SERVICE_CATEGORIES.map((c) => (
            <Chip
              key={c.id}
              role="radio"
              label={c.name}
              icon={c.icon}
              selected={c.id === category}
              onPress={() => {
                setCategory(c.id);
                setSubtype(null);
              }}
            />
          ))}
        </View>
      </View>

      {info.subtypes ? (
        <View style={styles.block}>
          <AppText variant="label">¿Para qué es?</AppText>
          <View style={styles.chips}>
            {info.subtypes.map((s) => (
              <Chip
                key={s.id}
                role="radio"
                label={s.label}
                icon={s.icon}
                selected={subtype === s.id}
                onPress={() => setSubtype(s.id)}
              />
            ))}
          </View>
          {fields?.subtype ? (
            <AppText variant="caption" color={Palette.danger}>
              {fields.subtype}
            </AppText>
          ) : null}
        </View>
      ) : null}

      <TextField
        label="Contá qué pasó"
        value={description}
        onChangeText={setDescription}
        placeholder={PLACEHOLDERS[category]}
        multiline
        maxLength={LIMITS.descriptionMax}
        error={fields?.description}
        hint={`${description.trim().length}/${LIMITS.descriptionMax}`}
      />

      <TextField
        label="Referencia para encontrarte (opcional)"
        value={addressNote}
        onChangeText={setAddressNote}
        placeholder="Piso, timbre, entre calles"
        maxLength={LIMITS.addressNoteMax}
        error={fields?.addressNote}
        hint="Solo la ve el prestador que elijas."
      />

      <View style={styles.block}>
        <AppText variant="label">Ubicación</AppText>
        <LocationCard reason="Los prestadores ven solo tu zona aproximada. La ubicación exacta se comparte con quien elijas." />
        {!location && status !== 'checking' ? (
          useDemoLocation ? (
            <AppText variant="caption">Usando una ubicación de ejemplo en el centro de CABA.</AppText>
          ) : (
            <Button
              label="Usar ubicación de ejemplo (demo)"
              variant="ghost"
              compact
              onPress={() => setUseDemoLocation(true)}
            />
          )
        ) : null}
        {fields?.location ? (
          <AppText variant="caption" color={Palette.danger}>
            {fields.location}
          </AppText>
        ) : null}
      </View>

      {create.error && !fields ? (
        <View style={styles.error} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{create.error.message}</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  flex: { flex: 1 },
  block: { gap: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  footer: { gap: Spacing.sm },
  error: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
});
