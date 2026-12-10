export function formatPrice(value: number) {
  const rounded = Math.round(value);
  const digits = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${rounded < 0 ? '-' : ''}$ ${digits}`;
}

const pad = (n: number) => n.toString().padStart(2, '0');

export function formatTime(ms: number) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** "hoy 18:30", "mañana 09:00" o "vie 12/12 10:00" */
export function formatArrival(ms: number, now = Date.now()) {
  const d = new Date(ms);
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const dayDiff = Math.floor((ms - startOfToday) / 86_400_000);
  if (dayDiff === 0) return `hoy ${formatTime(ms)}`;
  if (dayDiff === 1) return `mañana ${formatTime(ms)}`;
  return `${DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1} ${formatTime(ms)}`;
}

export function formatRelative(ms: number, now = Date.now()) {
  const diff = Math.max(0, now - ms);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

export function minutesUntil(ms: number, now = Date.now()) {
  return Math.max(0, Math.round((ms - now) / 60_000));
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** Para datos en vivo: "hace 5 s", "hace 2 min". */
export function formatAgo(ms: number, now = Date.now()) {
  const sec = Math.max(0, Math.round((now - ms) / 1000));
  if (sec < 5) return 'recién';
  if (sec < 60) return `hace ${sec} s`;
  return formatRelative(ms, now);
}

/** "3 min", "1 h 10 min" */
export function formatMinutes(min: number) {
  if (min < 60) return `${Math.max(1, Math.round(min))} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}
