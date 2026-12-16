const BRL_INPUT = /^(?:(?:\d{1,3}(?:\.\d{3})+)|\d{1,12})(?:,(\d{1,2}))?$/;

export function parseBrlInput(raw: string): string | null {
  const value = raw.trim();
  const match = BRL_INPUT.exec(value);
  if (!match) return null;

  const whole = value.split(",")[0].replaceAll(".", "");
  if (whole.length > 12) return null;

  const normalizedWhole = BigInt(whole).toString();
  return `${normalizedWhole}.${(match[1] ?? "").padEnd(2, "0")}`;
}
