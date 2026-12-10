import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View, type TextInputInstance } from 'react-native';

import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Fonts, Palette } from '@/constants/theme';
import { errorMessage } from '@/lib/backend';
import { useAuth } from '@/providers/auth-provider';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);

  async function submit() {
    if (!email.trim() || !password) {
      setError('Completá email y contraseña.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(errorMessage(e));
      setPassword('');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <AppText color={Palette.muted}>Entrá con el email y la contraseña con los que te registraste.</AppText>

      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="nombre@correo.com"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <TextField
        ref={passwordRef}
        label="Contraseña"
        value={password}
        onChangeText={setPassword}
        secure
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />

      {error ? (
        <View style={styles.error} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{error}</AppText>
        </View>
      ) : null}

      <Button label="Iniciar sesión" onPress={submit} loading={loading} />

      <View style={styles.footer}>
        <AppText color={Palette.muted}>¿No tenés cuenta?</AppText>
        <Link href="/register" replace>
          <AppText style={styles.link}>Crear cuenta</AppText>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
  footer: { flexDirection: 'row', gap: 6, justifyContent: 'center', alignItems: 'center' },
  link: { fontFamily: Fonts.semibold, color: Palette.overol, textDecorationLine: 'underline' },
});
