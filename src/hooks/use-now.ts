import { useEffect, useState } from 'react';

/** Hora actual que se actualiza cada `intervalMs` (para textos como "hace 5 s"). */
export function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
