import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/text';
import { SERVICE_CATEGORIES } from '@/constants/services';
import { Fonts, MaxContentWidth, Palette, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/auth-provider';

export default function WelcomeScreen() {
  const router = useRouter();
  const { signInAsDemoReviewer } = useAuth();
  const [reviewerLoading, setReviewerLoading] = useState(false);

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.board}>
        <View style={styles.boardInner}>
          <AppText style={styles.wordmark} accessibilityRole="header">
            Oficios{'\n'}y Servicios
          </AppText>
          <View style={styles.signs} accessibilityLabel="Rubros disponibles">
            {SERVICE_CATEGORIES.map((c) => (
              <View key={c.id} style={styles.sign}>
                <View style={[styles.signIcon, { backgroundColor: c.color }]}>
                  <MaterialCommunityIcons name={c.icon} size={22} color="#FFFFFF" />
                </View>
                <AppText style={styles.signLabel}>{c.name}</AppText>
              </View>
            ))}
          </View>
        </View>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={styles.bottom}>
        <ScrollView contentContainerStyle={styles.bottomContent} bounces={false}>
          <View style={styles.copy}>
            <AppText variant="title">Pedí un servicio y elegí la mejor oferta</AppText>
            <AppText color={Palette.muted}>
              Contá qué necesitás, los prestadores cercanos te mandan precio y horario, y vos elegís. Se paga en
              efectivo al terminar el trabajo.
            </AppText>
          </View>

          <View style={styles.actions}>
            <Button label="Crear cuenta" onPress={() => router.push('/register')} />
            <Button label="Ya tengo cuenta" variant="outline" onPress={() => router.push('/login')} />
            <View style={styles.google}>
              <Button
                label="Continuar con Google"
                variant="ghost"
                icon="google"
                disabled
                accessibilityHint="Todavía no está disponible"
              />
              <AppText variant="caption" align="center">
                Disponible próximamente
              </AppText>
            </View>
            {/* Solo en desarrollo: en un build de producción este botón no existe y el backend lo rechaza. */}
            {__DEV__ ? (
              <Button
                label="Entrar como revisor (solo demo)"
                variant="ghost"
                compact
                icon="shield-account-outline"
                loading={reviewerLoading}
                onPress={async () => {
                  setReviewerLoading(true);
                  try {
                    await signInAsDemoReviewer();
                  } finally {
                    setReviewerLoading(false);
                  }
                }}
              />
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Palette.paper },
  board: { backgroundColor: Palette.overol },
  boardInner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xxl,
    paddingBottom: Spacing.xl,
    gap: Spacing.xl,
  },
  wordmark: {
    fontFamily: Fonts.display,
    fontSize: 60,
    lineHeight: 58,
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  signs: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  sign: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 12,
    borderRadius: Radius.field,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  signIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  signLabel: { fontFamily: Fonts.medium, fontSize: 15, color: '#FFFFFF' },
  bottom: { flex: 1 },
  bottomContent: {
    flexGrow: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    padding: Spacing.xl,
    gap: Spacing.xl,
    justifyContent: 'space-between',
  },
  copy: { gap: Spacing.sm },
  actions: { gap: Spacing.md },
  google: { gap: 2 },
});
