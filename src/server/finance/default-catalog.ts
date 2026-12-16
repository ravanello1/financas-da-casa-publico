import type { Prisma } from "@prisma/client";

export const DEFAULT_CATEGORIES = ["Débito", "Crédito", "VA", "VR"] as const;

export async function ensureDefaultCatalog(db: Prisma.TransactionClient, householdId: string): Promise<void> {
  for (const name of DEFAULT_CATEGORIES) {
    const normalizedName = name.toLocaleLowerCase("pt-BR");
    await db.globalCategory.upsert({
      where: { householdId_normalizedName: { householdId, normalizedName } },
      create: { householdId, name, normalizedName }, update: {},
    });
    await db.paymentMethod.upsert({
      where: { householdId_normalizedName: { householdId, normalizedName } },
      create: { householdId, name, normalizedName }, update: {},
    });
  }
}
