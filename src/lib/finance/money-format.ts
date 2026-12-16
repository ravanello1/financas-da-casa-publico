const MONEY = /^(-?)(\d+)\.(\d{2})$/;

export function cents(value: string): bigint {
  const match = MONEY.exec(value);
  if (!match) throw new Error("Formato monetário inválido no resultado do servidor.");
  return (BigInt(match[2]) * 100n + BigInt(match[3])) * (match[1] ? -1n : 1n);
}

export function formatBrl(value: string): string {
  const match = MONEY.exec(value);
  if (!match) throw new Error("Formato monetário inválido no resultado do servidor.");
  const grouped = match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${match[1] ? "−" : ""}R$ ${grouped},${match[3]}`;
}
