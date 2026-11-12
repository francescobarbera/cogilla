/** Calendar-day helpers for the daily cap, which resets at midnight Europe/Rome. */
export const TIME_ZONE = "Europe/Rome";

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const offFmt = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "longOffset" });

/** "YYYY-MM-DD" of the given instant in Europe/Rome. */
export function romeDay(at: Date): string {
  return dayFmt.format(at);
}

/** Europe/Rome UTC offset in minutes at the given instant (60 in winter, 120 in summer). */
function offsetMinutes(at: Date): number {
  const name = offFmt.formatToParts(at).find(p => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/** The instant of the next midnight in Europe/Rome after `at`. */
export function nextRomeMidnight(at: Date): Date {
  const [y, mo, d] = romeDay(at).split("-").map(Number) as [number, number, number];
  const wallMidnight = Date.UTC(y, mo - 1, d + 1, 0, 0, 0);
  let guess = wallMidnight - offsetMinutes(new Date(wallMidnight)) * 60_000;
  guess = wallMidnight - offsetMinutes(new Date(guess)) * 60_000;
  return new Date(guess);
}
