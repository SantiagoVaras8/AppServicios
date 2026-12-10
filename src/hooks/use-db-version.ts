import { useSyncExternalStore } from 'react';

import { db } from '@/lib/backend/db';

/** Número que cambia con cada escritura en la base: hace re-renderizar a quien lo use. */
export function useDbVersion() {
  return useSyncExternalStore(db.subscribe, db.getVersion, db.getVersion);
}
