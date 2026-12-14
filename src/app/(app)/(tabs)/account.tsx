import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { MenuGroup, MenuRow } from '@/components/ui/menu-row';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { getCategory } from '@/constants/services';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import type { IdentityStatus } from '@/lib/types';
import { useSession } from '@/providers/auth-provider';

const IDENTITY_LABEL: Record<IdentityStatus, { text: string; icon: 'shield-check' | 'shield-sync-outline' | 'shield-alert-outline'; color: string }> = {
  verified: { text: 'Identidad verificada', icon: 'shield-check', color: Palette.ok },
  pending: { text: 'Identidad en revisión', icon: 'shield-sync-outline', color: Palette.muted },
  rejected: { text: 'Hay que repetir la verificación', icon: 'shield-alert-outline', color: Palette.danger },
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export default function AccountScreen() {
  const router = useRouter();
  const { user, signOut, resetDemo } = useSession();
  const working = user.mode === 'provider';
  const { data: application } = useQuery(api.getMyApplication);
  const identity = user.identity ? IDENTITY_LABEL[user.identity.status] : null;

  const approved = user.approvedTrades.length > 0;
  const suspended = user.suspension;
  const earnSubtitle = suspended
    ? suspended.kind === 'permanent'
      ? 'Tu cuenta de prestador fue dada de baja'
      : 'Tu cuenta de prestador está suspendida'
    : working
    ? 'Estás recibiendo pedidos ahora'
    : approved
      ? user.trades.map((t) => getCategory(t).trade).join(', ') || 'Activá tus oficios para trabajar'
      : application?.status === 'pending'
        ? 'Tu solicitud está en revisión'
        : application?.status === 'changes_requested'
          ? 'Tenés que corregir tu solicitud'
          : 'Pedí el alta y empezá a trabajar';
  const earnBadge = suspended
    ? { text: suspended.kind === 'permanent' ? 'Baja' : 'Suspendida', tone: 'accent' as const }
    : working
    ? { text: 'Trabajando', tone: 'ok' as const }
    : !approved && application?.status === 'pending'
      ? { text: 'En revisión', tone: 'muted' as const }
      : !approved && application?.status === 'changes_requested'
        ? { text: 'Revisar', tone: 'accent' as const }
        : null;

  async function reset() {
    const ok = await confirmAction(
      'Borrar datos de la demo',
      'Se borran todas las cuentas, pedidos y chats guardados en este dispositivo. No se puede deshacer.',
      'Borrar todo',
    );
    if (ok) await resetDemo();
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.avatar} accessible={false}>
          <AppText style={styles.avatarText}>{initials(user.name)}</AppText>
        </View>
        <View style={styles.flex}>
          <AppText variant="title">{user.name}</AppText>
          <AppText color={Palette.muted} numberOfLines={1}>
            {user.email}
          </AppText>
          {identity ? (
            <View style={styles.identityRow}>
              <MaterialCommunityIcons name={identity.icon} size={16} color={identity.color} />
              <AppText variant="caption" color={identity.color}>
                {identity.text}
              </AppText>
            </View>
          ) : null}
        </View>
      </View>

      <MenuGroup title="Generar ganancias">
        <MenuRow
          icon="toolbox-outline"
          highlight
          title="Ofrecer servicios"
          subtitle={earnSubtitle}
          badge={earnBadge?.text}
          badgeTone={earnBadge?.tone}
          onPress={() => router.push('/account/provider')}
        />
      </MenuGroup>

      <MenuGroup title="Tu cuenta">
        <MenuRow
          icon="account-outline"
          title="Datos personales"
          subtitle="Nombre, teléfono y ubicación"
          onPress={() => router.push('/account/personal')}
        />
        <MenuRow icon="cash" title="Pagos" subtitle="Por ahora todos los trabajos se pagan en efectivo" disabled />
      </MenuGroup>

      <MenuGroup title="Más">
        <MenuRow icon="cog-outline" title="Configuración" badge="Próximamente" disabled />
        <MenuRow
          icon="scale-balance"
          title="Legal"
          subtitle="Términos, privacidad y borrar tu cuenta"
          onPress={() => router.push('/account/legal')}
        />
      </MenuGroup>

      <View style={styles.actions}>
        <Button label="Cerrar sesión" variant="outline" icon="logout" onPress={signOut} />
        <Button label="Borrar datos de la demo" variant="danger" icon="delete-outline" onPress={reset} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: Radius.pill,
    backgroundColor: Palette.overol,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: Fonts.display, fontSize: 28, color: '#FFFFFF' },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  actions: { gap: Spacing.md },
});
