export const MAX_INSTALLMENTS = 120;

/** Competency follows the selected budget, independently of its salary dates. */
export function installmentCompetence(year: number, month: number, number: number) {
  const date = new Date(Date.UTC(year, month - 1 + number - 1, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

/** Integer cents avoid rounding errors both in the preview and at persistence. */
export function installmentTotal(amount: string, count: number): string | null {
  if (!/^\d{1,12}\.\d{2}$/.test(amount) || !Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS) return null;
  const [whole, fraction] = amount.split(".");
  const total = (BigInt(whole) * 100n + BigInt(fraction)) * BigInt(count);
  if (total <= 0n || total > 99999999999999n) return null;
  return `${total / 100n}.${(total % 100n).toString().padStart(2, "0")}`;
}
