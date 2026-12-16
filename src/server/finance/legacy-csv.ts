import { createHash } from "node:crypto";
import { EntryKind } from "@prisma/client";
import type { CsvCategory, CsvEntry, CsvIssue, CsvPreview } from "./types";
import { FinanceError, centsToMoney, moneyToCents, normalizeName, parseBrazilianMoney, percentOf } from "./money";

const MAX_CSV_CHARS = 2_000_000;
const MAX_CSV_ROWS = 5_000;

/** RFC 4180 parser. The legacy file is positional, so blank cells are retained. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closedQuote = false;
  const source = text.startsWith("\uFEFF") ? text.slice(1) : text;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      if (cell.length > 0 || closedQuote) {
        throw new FinanceError("INVALID_CSV", "Aspas inválidas no arquivo CSV.");
      }
      quoted = true;
      continue;
    }
    if (closedQuote && char !== "," && char !== "\r" && char !== "\n") {
      throw new FinanceError("INVALID_CSV", "Caracteres após o fechamento de aspas no CSV.");
    }
    if (char === ",") {
      row.push(cell);
      cell = "";
      closedQuote = false;
      continue;
    }
    if (char === "\r" || char === "\n") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      if (rows.length > MAX_CSV_ROWS) {
        throw new FinanceError("CSV_TOO_LARGE", "O arquivo CSV excede o limite de linhas.", 413);
      }
      row = [];
      cell = "";
      closedQuote = false;
      continue;
    }
    cell += char;
  }
  if (quoted) throw new FinanceError("INVALID_CSV", "Aspas sem fechamento no arquivo CSV.");
  if (cell !== "" || row.length > 0 || !source.endsWith("\n")) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function cell(row: string[] | undefined, column: number): string {
  return (row?.[column] ?? "").trim();
}

function parsePercent(value: string): string | null {
  if (!value) return null;
  const match = /^(\d{1,3}),(\d{2})%$/.exec(value.trim());
  if (!match) return null;
  return `${match[1]}.${match[2]}`;
}

function readMoney(value: string, sourceRow: number, issues: CsvIssue[]): string | null {
  try {
    return parseBrazilianMoney(value);
  } catch {
    issues.push({ sourceRow, code: "INVALID_AMOUNT", message: `Valor monetário inválido na linha ${sourceRow}.` });
    return null;
  }
}

function controlMoney(value: string, sourceRow: number | null, issues: CsvIssue[]): string | null {
  if (!value) {
    issues.push({ sourceRow, code: "MISSING_CONTROL", message: "Falta um total de controle no CSV." });
    return null;
  }
  return readMoney(value, sourceRow ?? 0, issues);
}

export function previewLegacyCsv(csvText: string): CsvPreview {
  if (typeof csvText !== "string" || csvText.length === 0) {
    throw new FinanceError("EMPTY_CSV", "Selecione um arquivo CSV.");
  }
  if (csvText.length > MAX_CSV_CHARS) {
    throw new FinanceError("CSV_TOO_LARGE", "O arquivo CSV excede 2 MB.", 413);
  }
  const rows = parseCsv(csvText);
  const issues: CsvIssue[] = [];
  const fileHash = createHash("sha256").update(csvText, "utf8").digest("hex");
  const categoryHeader = rows.findIndex((row) => cell(row, 7).toLocaleLowerCase("pt-BR") === "categoria" && cell(row, 8).toLocaleLowerCase("pt-BR") === "método");
  const incomeHeader = rows.findIndex((row) => cell(row, 1).toLocaleLowerCase("pt-BR") === "entradas");
  const expenseHeader = rows.findIndex((row) => cell(row, 1).toLocaleLowerCase("pt-BR") === "saídas");
  if (categoryHeader < 0 || incomeHeader < 0 || expenseHeader < 0 || incomeHeader >= expenseHeader) {
    issues.push({ sourceRow: null, code: "UNKNOWN_TEMPLATE", message: "O CSV não corresponde ao modelo de finanças esperado." });
  }

  const entries: CsvEntry[] = [];
  const categoryByName = new Map<string, CsvCategory>();
  const paymentByName = new Map<string, string>();
  const categorySpendByMethod = new Map<string, bigint>();
  let incomeCents = 0n;
  let expenseCents = 0n;

  if (incomeHeader >= 0) {
    for (let i = incomeHeader + 1; i < (expenseHeader >= 0 ? expenseHeader : rows.length); i += 1) {
      const description = cell(rows[i], 1);
      if (description.toLocaleLowerCase("pt-BR") === "total") break;
      if (!description && !cell(rows[i], 3)) continue;
      if (!description) {
        issues.push({ sourceRow: i + 1, code: "MISSING_DESCRIPTION", message: `Entrada sem descrição na linha ${i + 1}.` });
        continue;
      }
      const amount = readMoney(cell(rows[i], 3), i + 1, issues);
      if (amount === null) continue;
      const cents = moneyToCents(amount);
      if (cents === 0n) continue;
      incomeCents += cents;
      entries.push({ sourceRow: i + 1, sourceColumn: 2, kind: EntryKind.INCOME, description, amount, categoryName: null, paymentMethodName: null });
    }
  }

  if (categoryHeader >= 0) {
    for (let i = categoryHeader + 1; i < rows.length; i += 1) {
      const rawName = cell(rows[i], 7);
      const rawExpected = cell(rows[i], 9);
      const rawSpent = cell(rows[i], 10);
      if (!rawName) {
        if (rawExpected || rawSpent) issues.push({ sourceRow: i + 1, code: "MISSING_CATEGORY", message: `Linha ${i + 1} com valores e sem categoria.` });
        continue;
      }
      let category: { name: string; normalizedName: string };
      try {
        category = normalizeName(rawName);
      } catch {
        issues.push({ sourceRow: i + 1, code: "INVALID_CATEGORY", message: `Categoria inválida na linha ${i + 1}.` });
        continue;
      }
      const expected = readMoney(rawExpected, i + 1, issues);
      const spent = readMoney(rawSpent, i + 1, issues);
      if (expected === null || spent === null) continue;
      const existingCategory = categoryByName.get(category.normalizedName);
      if (!existingCategory) {
        categoryByName.set(category.normalizedName, { sourceRow: i + 1, name: category.name, expectedAmount: expected });
      } else if (expected !== "0.00" && existingCategory.expectedAmount !== "0.00" && existingCategory.expectedAmount !== expected) {
        issues.push({ sourceRow: i + 1, code: "CONFLICTING_BUDGET", message: `Previsões conflitantes para ${category.name}.` });
      } else if (expected !== "0.00" && existingCategory.expectedAmount === "0.00") {
        existingCategory.expectedAmount = expected;
      }
      const spentCents = moneyToCents(spent);
      if (spentCents === 0n) continue;
      const rawMethod = cell(rows[i], 8);
      if (!rawMethod) {
        issues.push({ sourceRow: i + 1, code: "MISSING_METHOD", message: `Gasto sem método na linha ${i + 1}.` });
        continue;
      }
      let method: { name: string; normalizedName: string };
      try {
        method = normalizeName(rawMethod);
      } catch {
        issues.push({ sourceRow: i + 1, code: "INVALID_METHOD", message: `Método inválido na linha ${i + 1}.` });
        continue;
      }
      paymentByName.set(method.normalizedName, method.name);
      categorySpendByMethod.set(method.normalizedName, (categorySpendByMethod.get(method.normalizedName) ?? 0n) + spentCents);
      expenseCents += spentCents;
      entries.push({ sourceRow: i + 1, sourceColumn: 8, kind: EntryKind.EXPENSE, description: category.name, amount: spent, categoryName: category.name, paymentMethodName: method.name });
    }
  }

  const incomeTotalIndex = rows.findIndex((row, i) => i > incomeHeader && i < expenseHeader && cell(row, 1).toLocaleLowerCase("pt-BR") === "total");
  const expenseTotalIndex = rows.findIndex((row, i) => i > expenseHeader && cell(row, 1).toLocaleLowerCase("pt-BR") === "total");
  const balanceCell = rows.flatMap((row) => row).find((value) => /^Saldo:/i.test(value.trim())) ?? "";
  const balanceMatch = /Saldo:\s*(.+)$/i.exec(balanceCell.trim());
  const controlIncome = controlMoney(cell(rows[incomeTotalIndex], 3), incomeTotalIndex >= 0 ? incomeTotalIndex + 1 : null, issues);
  const controlExpense = controlMoney(cell(rows[expenseTotalIndex], 3), expenseTotalIndex >= 0 ? expenseTotalIndex + 1 : null, issues);
  const controlBalance = controlMoney(balanceMatch?.[1] ?? "", null, issues);
  const controlPercent = parsePercent(cell(rows[expenseTotalIndex], 4));
  if (controlPercent === null) issues.push({ sourceRow: expenseTotalIndex >= 0 ? expenseTotalIndex + 1 : null, code: "MISSING_CONTROL", message: "Falta o percentual de controle das saídas." });

  if (expenseHeader >= 0 && expenseTotalIndex >= 0) {
    for (let i = expenseHeader + 1; i < expenseTotalIndex; i += 1) {
      const name = cell(rows[i], 1);
      if (!name) continue;
      let method: { name: string; normalizedName: string };
      try {
        method = normalizeName(name);
      } catch {
        issues.push({ sourceRow: i + 1, code: "INVALID_METHOD", message: `Método inválido na linha ${i + 1}.` });
        continue;
      }
      paymentByName.set(method.normalizedName, method.name);
      const control = readMoney(cell(rows[i], 3), i + 1, issues);
      if (control !== null && moneyToCents(control) !== (categorySpendByMethod.get(method.normalizedName) ?? 0n)) {
        issues.push({ sourceRow: i + 1, code: "METHOD_MISMATCH", message: `O resumo do método ${method.name} diverge dos gastos por categoria.` });
      }
    }
  }

  const totals = {
    income: centsToMoney(incomeCents),
    expense: centsToMoney(expenseCents),
    balance: centsToMoney(incomeCents - expenseCents),
    usagePercent: percentOf(expenseCents, incomeCents),
  };
  if (controlIncome !== null && controlIncome !== totals.income) issues.push({ sourceRow: incomeTotalIndex + 1, code: "INCOME_MISMATCH", message: "Total de entradas não confere com os lançamentos." });
  if (controlExpense !== null && controlExpense !== totals.expense) issues.push({ sourceRow: expenseTotalIndex + 1, code: "EXPENSE_MISMATCH", message: "Total de saídas não confere com os lançamentos." });
  if (controlBalance !== null && controlBalance !== totals.balance) issues.push({ sourceRow: null, code: "BALANCE_MISMATCH", message: "Saldo não confere com os lançamentos." });
  if (controlPercent !== null && controlPercent !== totals.usagePercent) issues.push({ sourceRow: expenseTotalIndex + 1, code: "PERCENT_MISMATCH", message: "Percentual de saídas não confere com os lançamentos." });

  return {
    adapterVersion: 1,
    fileHash,
    valid: issues.length === 0,
    issues,
    categories: [...categoryByName.values()],
    entries,
    paymentMethods: [...paymentByName.values()],
    totals,
    controls: { income: controlIncome, expense: controlExpense, balance: controlBalance, usagePercent: controlPercent },
  };
}
