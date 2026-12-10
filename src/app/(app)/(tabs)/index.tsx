import { ClientHome } from '@/components/home/client-home';
import { ProviderHome } from '@/components/home/provider-home';
import { useSession } from '@/providers/auth-provider';

/** El inicio cambia por completo según el modo elegido con el interruptor. */
export default function HomeScreen() {
  const { user } = useSession();
  return user.mode === 'provider' ? <ProviderHome /> : <ClientHome />;
}
