import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Palette, Spacing } from '@/constants/theme';
import { isLegalDocId, LEGAL_DOCS, LEGAL_VERSION } from '@/lib/legal';

/**
 * Términos, Política de privacidad y derechos del titular.
 * Fuera de los grupos protegidos: se tienen que poder leer antes de crear la cuenta.
 */
export default function LegalDocumentScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const content = isLegalDocId(doc) ? LEGAL_DOCS[doc] : null;

  if (!content) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Legal' }} />
        <EmptyState icon="file-question-outline" title="No encontramos ese documento" body="Volvé atrás e intentá de nuevo." />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: content.title }} />
      <AppText variant="caption">Versión {LEGAL_VERSION}</AppText>
      {LEGAL_VERSION.includes('borrador') ? (
        <Card accent>
          <AppText variant="label">
            Borrador pendiente de revisión legal. Los datos marcados [A COMPLETAR] se completan antes de publicar la app.
          </AppText>
        </Card>
      ) : null}
      {content.sections.map((section) => (
        <View key={section.title} style={styles.section}>
          <AppText variant="heading" accessibilityRole="header">
            {section.title}
          </AppText>
          {section.body.map((paragraph) => (
            <AppText key={paragraph.slice(0, 40)} color={Palette.ink} style={styles.paragraph}>
              {paragraph}
            </AppText>
          ))}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.sm },
  paragraph: { lineHeight: 22 },
});
