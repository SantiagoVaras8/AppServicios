import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ServiceIcon } from '@/components/service-icon';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { SERVICE_CATEGORIES, type ServiceCategory } from '@/constants/services';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';

/** Catálogo completo: cada servicio con sus variantes, para pedir directo la que corresponde. */
export default function ServicesScreen() {
  const router = useRouter();

  function open(category: ServiceCategory, subtype?: string) {
    router.push({ pathname: '/request/new', params: subtype ? { category: category.id, subtype } : { category: category.id } });
  }

  return (
    <Screen>
      <AppText color={Palette.muted}>
        Elegí qué necesitás. Los prestadores cercanos te mandan precio y horario, y vos elegís la oferta que más te
        convenga.
      </AppText>

      {SERVICE_CATEGORIES.map((c) => (
        <View key={c.id} style={styles.card}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Pedir ${c.name}. ${c.description}`}
            onPress={() => open(c)}
            style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
            <ServiceIcon category={c.id} size={52} />
            <View style={styles.flex}>
              <AppText style={styles.name}>{c.name}</AppText>
              <AppText variant="caption">{c.description}</AppText>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={24} color={Palette.muted} />
          </Pressable>
          {c.subtypes?.length ? (
            <View style={styles.subtypes}>
              {c.subtypes.map((s) => (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Pedir ${c.name.toLowerCase()} para ${s.label.toLowerCase()}`}
                  onPress={() => open(c, s.id)}
                  style={({ pressed }) => [styles.subtype, pressed && styles.pressed]}>
                  <MaterialCommunityIcons name={s.icon} size={18} color={Palette.overol} />
                  <AppText style={styles.subtypeLabel}>{s.label}</AppText>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Palette.line,
    overflow: 'hidden',
  },
  main: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.lg },
  pressed: { backgroundColor: Palette.paper },
  name: { fontFamily: Fonts.display, fontSize: 24, lineHeight: 28, color: Palette.ink },
  subtypes: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
  },
  subtype: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: Radius.field,
    borderWidth: 1,
    borderColor: Palette.line,
  },
  subtypeLabel: { fontFamily: Fonts.semibold, fontSize: 15, color: Palette.overol },
});
