export class FinanceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 400,
  ) {
    super(message);
    this.name = "FinanceError";
  }
}

const MONEY_PATTERN = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;

export function moneyToCents(value: string, allowZero = true): bigint {
  if (typeof value !== "string" || !MONEY_PATTERN.test(value)) {
    throw new FinanceError("INVALID_AMOUNT", "Informe um valor monetário válido com até duas casas decimais.");
  }
  const [whole, fraction = ""] = value.split(".");
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0") || "0");
  if (!allowZero && cents <= 0n) {
    throw new FinanceError("INVALID_AMOUNT", "O valor deve ser maior que zero.");
  }
  return cents;
}

export function centsToMoney(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  return `${negative ? "-" : ""}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, "0")}`;
}

export function canonicalMoney(value: string, allowZero = true): string {
  return centsToMoney(moneyToCents(value, allowZero));
}

export function parseBrazilianMoney(value: string): string {
  const clean = value.trim();
  if (!clean) return "0.00";
  const match = /^(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})*|\d+)),(\d{2})$/.exec(clean);
  if (!match) {
    throw new FinanceError("INVALID_CSV_AMOUNT", `Valor monetário inválido: ${clean.slice(0, 40)}`);
  }
  return canonicalMoney(`${match[1].replaceAll(".", "")}.${match[2]}`);
}

export function percentOf(expenseCents: bigint, incomeCents: bigint): string | null {
  if (incomeCents === 0n) return null;
  const hundredths = (expenseCents * 10000n + incomeCents / 2n) / incomeCents;
  return centsToMoney(hundredths);
}

export function normalizeName(value: string, maxLength = 100): { name: string; normalizedName: string } {
  if (typeof value !== "string") {
    throw new FinanceError("INVALID_NAME", "Informe um nome válido.");
  }
  const name = value.normalize("NFKC").replace(/\s+/gu, " ").trim();
  if (!name || name.length > maxLength || /[\u0000-\u001f\u007f]/u.test(name)) {
    throw new FinanceError("INVALID_NAME", `O nome deve ter entre 1 e ${maxLength} caracteres.`);
  }
  return { name, normalizedName: name.toLocaleLowerCase("pt-BR") };
}

export function parseDate(value: string): Date {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new FinanceError("INVALID_DATE", "Informe uma data no formato AAAA-MM-DD.");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new FinanceError("INVALID_DATE", "Informe uma data válida.");
  }
  return date;
}

export function validateId(value: string): void {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new FinanceError("INVALID_ID", "Identificador inválido.");
  }
}
