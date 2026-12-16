const FORMULA_PREFIX = /^[\s\uFEFF]*[=+\-@]/u;

export function csvCell(value: string): string {
  const normalized = value.replace(/[\u0000-\u001f\u007f]/gu, " ");
  const safe = FORMULA_PREFIX.test(normalized) ? `'${normalized}` : normalized;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function csvLine(values: string[]): string {
  return values.map(csvCell).join(",");
}
