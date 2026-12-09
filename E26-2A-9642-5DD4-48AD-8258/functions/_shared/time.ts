const DEFAULT_ZONE = "America/Sao_Paulo";
const OPEN_MINUTE = 9 * 60;
const CLOSE_MINUTE = 19 * 60;
const SLOT_INTERVAL_MINUTES = 30;
const MAX_DAYS_AHEAD = 60;

export function timeZone(env: { APP_TIME_ZONE?: string }): string {
  return env.APP_TIME_ZONE || DEFAULT_ZONE;
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function isOpenDay(day: string): boolean {
  const [year, month, date] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
  return weekday >= 2 && weekday <= 6;
}

function dateParts(date: Date, zone: string): Record<string, number> {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
}

/** Convert a wall-clock time in the salon zone to Unix seconds. */
export function localToEpoch(day: string, clock: string, zone: string): number {
  const [year, month, date] = day.split("-").map(Number);
  const [hour, minute] = clock.split(":").map(Number);
  const wallAsUtc = Date.UTC(year, month - 1, date, hour, minute, 0);
  let guess = wallAsUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const shown = dateParts(new Date(guess), zone);
    const shownAsUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute, shown.second);
    guess += wallAsUtc - shownAsUtc;
  }
  const finalParts = dateParts(new Date(guess), zone);
  if (finalParts.year !== year || finalParts.month !== month || finalParts.day !== date || finalParts.hour !== hour || finalParts.minute !== minute) {
    throw new Error("Esse horário não existe no fuso configurado.");
  }
  return Math.floor(guess / 1000);
}

export function formatLocal(epochSeconds: number, zone: string): { date: string; time: string } {
  const parts = dateParts(new Date(epochSeconds * 1000), zone);
  return {
    date: `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`,
    time: `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`,
  };
}

export function dayBounds(day: string, zone: string): { start: number; end: number } {
  const next = new Date(`${day}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const nextDay = next.toISOString().slice(0, 10);
  return { start: localToEpoch(day, "00:00", zone), end: localToEpoch(nextDay, "00:00", zone) };
}

export function makeSlots(day: string, zone: string, durationMinutes: number, busy: Array<{ starts_at: number; ends_at: number }>, now = Math.floor(Date.now() / 1000)): string[] {
  if (!isOpenDay(day)) return [];
  const slots: string[] = [];
  for (let minute = OPEN_MINUTE; minute + durationMinutes <= CLOSE_MINUTE; minute += SLOT_INTERVAL_MINUTES) {
    const clock = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
    const startsAt = localToEpoch(day, clock, zone);
    const endsAt = startsAt + durationMinutes * 60;
    if (startsAt <= now) continue;
    if (busy.some((booking) => booking.starts_at < endsAt && booking.ends_at > startsAt)) continue;
    slots.push(clock);
  }
  return slots;
}

export function validateBookingTime(day: string, clock: string, zone: string, durationMinutes: number): { start: number; end: number } | null {
  if (!isOpenDay(day)) return null;
  if (!/^\d{2}:\d{2}$/.test(clock)) return null;
  const [hour, minute] = clock.split(":").map(Number);
  const minuteOfDay = hour * 60 + minute;
  if (minuteOfDay < OPEN_MINUTE || minute % SLOT_INTERVAL_MINUTES !== 0 || minuteOfDay + durationMinutes > CLOSE_MINUTE) return null;
  try {
    const start = localToEpoch(day, clock, zone);
    return { start, end: start + durationMinutes * 60 };
  } catch {
    return null;
  }
}

export function dateInBookingWindow(day: string, zone: string): boolean {
  const today = formatLocal(Math.floor(Date.now() / 1000), zone).date;
  const [year, month, date] = today.split("-").map(Number);
  const [targetYear, targetMonth, targetDate] = day.split("-").map(Number);
  const todayUtc = Date.UTC(year, month - 1, date);
  const targetUtc = Date.UTC(targetYear, targetMonth - 1, targetDate);
  const daysAhead = Math.floor((targetUtc - todayUtc) / 86_400_000);
  return daysAhead >= 0 && daysAhead <= MAX_DAYS_AHEAD;
}
