import type { OpenFinanceFile } from "../../src/lib/finance/open-finance";

type Row = OpenFinanceFile["transactions"][number];

/** Synthetic bank export: no real people, documents or account numbers. */
export function openFinanceFixture(overrides: Partial<OpenFinanceFile> = {}): OpenFinanceFile {
  const transactions: Row[] = [
    { externalId: "tx-salary", kind: "CASH", date: "2045-11-25", description: "Salário", amount: "3000.00", direction: "INFLOW" },
    { externalId: "tx-pix", kind: "CASH", date: "2045-11-28", description: "Pix - Mercado", amount: "120.50", direction: "OUTFLOW" },
    { externalId: "tx-sweep", kind: "INTERNAL", date: "2045-11-29", description: "Aplicação automática", amount: "500.00", direction: "OUTFLOW" },
    { externalId: "tx-bill", kind: "CARD_PAYMENT", date: "2045-12-01", description: "Pagamento de fatura", amount: "80.00", direction: "OUTFLOW" },
    { externalId: "cc-food", kind: "CARD_PURCHASE", cardExternalId: "card-1", date: "2045-11-30", description: "Restaurante", amount: "42.00", direction: "OUTFLOW" },
    { externalId: "cc-shoes-2", kind: "CARD_PURCHASE", cardExternalId: "card-1", purchaseKey: "shoes", installment: { number: 2, count: 3 }, date: "2045-12-02", description: "Loja de sapatos", amount: "39.93", direction: "OUTFLOW" },
    { externalId: "cc-shoes-3", kind: "CARD_PURCHASE", cardExternalId: "card-1", purchaseKey: "shoes", installment: { number: 3, count: 3 }, date: "2045-12-20", description: "Loja de sapatos", amount: "39.93", direction: "OUTFLOW" },
    { externalId: "cc-refund", kind: "CARD_CREDIT", cardExternalId: "card-1", date: "2045-12-03", description: "Estorno", amount: "10.00", direction: "INFLOW" },
    { externalId: "tx-future", kind: "CASH", date: "2046-03-10", description: "Pix futuro", amount: "15.00", direction: "OUTFLOW" },
  ];
  return {
    format: "financas-da-casa/open-finance", version: 1, source: "belvo", institution: "Banco Exemplo",
    exportedAt: "2045-12-21T12:00:00-03:00",
    cards: [{ externalId: "card-1", bankName: "Banco Exemplo", name: "Visa", limit: "2000.00", closingDay: 20 }],
    transactions, ...overrides,
  };
}

export const asText = (file: unknown) => JSON.stringify(file);
