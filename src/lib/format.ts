// pt-BR formatting for the numbers the hub shows. Times are shown in Brasília, whatever offset the
// source carries; a date without a time (YYYY-MM-DD) is shown as that calendar day, and a timestamp without an
// offset ("2026-12-08T00:00:00", ANVISA's loaded_at, written in Brasília) as written: `new Date` would read it in
// the build machine's zone, and on a UTC runner midnight became the day before.

const TZ = "America/Sao_Paulo";
const int = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const day = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
const dayTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TZ,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const time = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

export const fmtInt = (n: number): string => int.format(n);

/** centavos → "R$ 30,73"; null → "–". */
export function fmtMoney(centavos: number | null): string {
  if (centavos === null) return "–";
  const reais = Math.trunc(centavos / 100);
  const cents = Math.abs(centavos % 100);
  return `R$ ${int.format(reais)},${String(cents).padStart(2, "0")}`;
}

/** 10 → "+10,0 %", -3.25 → "−3,3 %". */
export function fmtPct(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(1).replace(".", ",")} %`;
}

/** A day, or a timestamp with no offset, read from its text: [yyyy, mm, dd, HH, MM] (no time: HH and MM undefined). */
const SEM_FUSO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/;

/** "2026-10-08", a timestamp without offset (as written) or with one (in Brasília) → "08/10/2026". */
export function fmtDate(iso: string): string {
  const m = SEM_FUSO.exec(iso);
  if (m) return `${m[3]!}/${m[2]!}/${m[1]!}`;
  return day.format(new Date(iso));
}

/** Timestamp → "08/10/2026, 13:11": in Brasília when it has an offset, as written when it has none. */
export function fmtDateTime(iso: string): string {
  const m = SEM_FUSO.exec(iso);
  if (m?.[4]) return `${m[3]!}/${m[2]!}/${m[1]!}, ${m[4]}:${m[5]!}`;
  return dayTime.format(new Date(iso));
}

/** Timestamp → "13:11": in Brasília when it has an offset, as written when it has none. */
export function fmtTime(iso: string): string {
  const m = SEM_FUSO.exec(iso);
  if (m?.[4]) return `${m[4]}:${m[5]!}`;
  return time.format(new Date(iso));
}
