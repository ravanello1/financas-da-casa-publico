export const STATEMENT_PAYMENT_OFFSET_DAYS = 7;

/** Days 29–31 close on the last day in shorter months. All arithmetic is UTC. */
export function statementDates(year: number, month: number, closingDay: number) {
  if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) throw new RangeError("Invalid closing day");
  const anchor = new Date(Date.UTC(year, month - 1, 1));
  const lastDay = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0)).getUTCDate();
  const closingOn = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), Math.min(closingDay, lastDay)));
  const dueOn = new Date(closingOn);
  dueOn.setUTCDate(dueOn.getUTCDate() + STATEMENT_PAYMENT_OFFSET_DAYS);
  return { year: anchor.getUTCFullYear(), month: anchor.getUTCMonth() + 1, closingOn, dueOn };
}

export function firstStatement(purchasedOn: string, closingDay: number) {
  const date = new Date(`${purchasedOn}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(purchasedOn) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== purchasedOn) throw new RangeError("Invalid purchase date");
  const current = statementDates(date.getUTCFullYear(), date.getUTCMonth() + 1, closingDay);
  return date > current.closingOn ? statementDates(current.year, current.month + 1, closingDay) : current;
}

export function todayInBrazil() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
