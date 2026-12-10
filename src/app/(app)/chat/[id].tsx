import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ServiceIcon } from '@/components/service-icon';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { AppText } from '@/components/ui/text';
import { serviceLabel } from '@/constants/services';
import { Fonts, MaxContentWidth, Palette, Radius, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { formatTime } from '@/lib/format';
import type { Message } from '@/lib/types';
import { LIMITS } from '@/lib/validation';
import { useSession } from '@/providers/auth-provider';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { token } = useSession();
  const { data, error } = useQuery((t) => api.getConversation(t, id));
  const send = useAction(api.sendMessage);
  const [text, setText] = useState('');

  const counterpartName = data?.counterpart.name;
  const count = data?.messages.length ?? 0;

  useEffect(() => {
    if (counterpartName) navigation.setOptions({ title: counterpartName });
  }, [navigation, counterpartName]);

  useEffect(() => {
    api.markNotificationsRead(token, { requestId: id });
  }, [token, id, count]);

  if (error || !data) {
    return (
      <SafeAreaView style={styles.root} edges={['bottom']}>
        <EmptyState
          icon="message-off-outline"
          title="Chat no disponible"
          body="El chat se habilita cuando el cliente acepta una oferta, y solo lo ven las dos partes."
        />
      </SafeAreaView>
    );
  }

  const { request, me, messages, canWrite } = data;
  const reversed = [...messages].reverse();

  async function submit() {
    const value = text.trim();
    if (!value) return;
    const sent = await send.run(id, value);
    if (sent) setText('');
  }

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
        <View style={styles.topBar}>
          <ServiceIcon category={request.category} subtype={request.subtype} size={34} />
          <AppText variant="label" style={styles.flex} numberOfLines={1}>
            {serviceLabel(request.category, request.subtype)}
          </AppText>
          {request.status === 'assigned' ? (
            <Button
              label="Ver mapa"
              variant="outline"
              icon="map-outline"
              compact
              onPress={() => router.push(`/map/${request.id}`)}
            />
          ) : null}
        </View>

        <FlatList
          inverted
          data={reversed}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => <Bubble message={item} mine={item.senderId === me} />}
          keyboardShouldPersistTaps="handled"
        />

        {send.error ? (
          <AppText variant="caption" color={Palette.danger} style={styles.sendError}>
            {send.error.message}
          </AppText>
        ) : null}

        {canWrite ? (
          <View style={styles.inputBar}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Escribí un mensaje"
              placeholderTextColor="#8A96A6"
              accessibilityLabel="Mensaje"
              multiline
              maxLength={LIMITS.messageMax}
              style={styles.input}
              onSubmitEditing={submit}
              submitBehavior="submit"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Enviar mensaje"
              disabled={!text.trim() || send.pending}
              onPress={submit}
              style={({ pressed }) => [styles.send, (!text.trim() || pressed) && { opacity: 0.6 }]}>
              <MaterialCommunityIcons name="send" size={22} color={Palette.ink} />
            </Pressable>
          </View>
        ) : (
          <AppText variant="caption" align="center" style={styles.closed}>
            La conversación está cerrada porque el trabajo terminó.
          </AppText>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({ message, mine }: { message: Message; mine: boolean }) {
  if (message.senderId === null) {
    return (
      <View style={styles.system}>
        <AppText variant="caption" align="center">
          {message.text}
        </AppText>
      </View>
    );
  }
  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
      <AppText color={mine ? '#FFFFFF' : Palette.ink}>{message.text}</AppText>
      <AppText style={[styles.time, { color: mine ? '#C9D3DF' : Palette.muted }]}>{formatTime(message.createdAt)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Palette.paper },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.line,
  },
  list: {
    padding: Spacing.lg,
    gap: Spacing.sm,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  bubble: { maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: Palette.overol, borderBottomRightRadius: 4 },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.line,
    borderBottomLeftRadius: 4,
  },
  time: { fontFamily: Fonts.regular, fontSize: 11, alignSelf: 'flex-end' },
  system: {
    alignSelf: 'center',
    backgroundColor: Palette.overolSoft,
    borderRadius: Radius.field,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginVertical: 4,
    maxWidth: '90%',
  },
  sendError: { paddingHorizontal: Spacing.lg },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.line,
    backgroundColor: Palette.surface,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 22,
    backgroundColor: Palette.paper,
    fontFamily: Fonts.regular,
    fontSize: 16,
    color: Palette.ink,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.senal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closed: { padding: Spacing.lg },
});
