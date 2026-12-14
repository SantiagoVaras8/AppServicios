import { useRouter } from 'expo-router';

import { MenuGroup, MenuRow } from '@/components/ui/menu-row';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { LEGAL_DOCS, LEGAL_VERSION, type LegalDocId } from '@/lib/legal';
import { useSession } from '@/providers/auth-provider';

const DOCS: { id: LegalDocId; icon: 'file-document-outline' | 'shield-account-outline' | 'account-key-outline' }[] = [
  { id: 'terms', icon: 'file-document-outline' },
  { id: 'privacy', icon: 'shield-account-outline' },
  { id: 'rights', icon: 'account-key-outline' },
];

/** Cuenta > Legal: textos legales, consentimiento dado y borrado de la cuenta. */
export default function LegalScreen() {
  const router = useRouter();
  const { user } = useSession();
  const consent = user.consent;

  return (
    <Screen>
      <MenuGroup title="Documentos">
        {DOCS.map((d) => (
          <MenuRow
            key={d.id}
            icon={d.icon}
            title={LEGAL_DOCS[d.id].title}
            subtitle={LEGAL_DOCS[d.id].summary}
            onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: d.id } })}
          />
        ))}
      </MenuGroup>

      <AppText variant="caption">
        {consent
          ? `Aceptaste la versión ${consent.version} el ${new Date(consent.termsAt).toLocaleDateString('es-AR')}, con consentimiento expreso para el uso de tu DNI.`
          : `Versión vigente: ${LEGAL_VERSION}.`}
      </AppText>

      <MenuGroup title="Tus datos">
        <MenuRow
          icon="delete-outline"
          title="Borrar mi cuenta"
          subtitle="Se borran tus datos y se cierra tu sesión"
          onPress={() => router.push('/account/delete')}
        />
      </MenuGroup>
    </Screen>
  );
}
