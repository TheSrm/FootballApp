const TZ = "Europe/Madrid";

const dayFmt = new Intl.DateTimeFormat("es-ES", {
  timeZone: TZ,
  weekday: "short",
  day: "numeric",
  month: "short",
});

const timeFmt = new Intl.DateTimeFormat("es-ES", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "Hoy · 18:45", "Mañana · 21:00" o "sáb 24 oct · 18:45" (hora peninsular). */
export function formatKickoff(iso: string): string {
  const date = new Date(iso);
  const time = timeFmt.format(date);
  const day = dayFmt.format(date);
  const today = dayFmt.format(new Date());
  const tomorrow = dayFmt.format(new Date(Date.now() + 24 * 60 * 60 * 1000));

  if (day === today) return `Hoy · ${time}`;
  if (day === tomorrow) return `Mañana · ${time}`;
  return `${day.replace(/,/g, "")} · ${time}`;
}

/** "actualizado hace 4 min". */
export function formatRelative(iso: string | null): string {
  if (!iso) return "sin actualizar";
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "actualizado ahora";
  if (minutes < 60) return `actualizado hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `actualizado hace ${hours} h`;
  return `actualizado hace ${Math.round(hours / 24)} d`;
}

/** "2026/27" */
export function seasonLabel(now = new Date()): string {
  const start = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}
