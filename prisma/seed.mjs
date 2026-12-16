import { createHash } from "node:crypto";
import { PrismaClient, HouseholdRole } from "@prisma/client";

const prisma = new PrismaClient();

function requireEnvironment(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function main() {
  const name = requireEnvironment("BOOTSTRAP_HOUSEHOLD_NAME");
  const emailNormalized = requireEnvironment("BOOTSTRAP_OWNER_EMAIL").toLowerCase();
  const token = requireEnvironment("BOOTSTRAP_INVITE_TOKEN");
  const ttl = Number(process.env.BOOTSTRAP_INVITE_TTL_HOURS ?? "24");
  if (name.length > 120 || /[\u0000-\u001f\u007f]/u.test(name)) throw new Error("Invalid household name");
  if (emailNormalized.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalized)) throw new Error("Invalid owner email");
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new Error("BOOTSTRAP_INVITE_TOKEN must contain 32-256 URL-safe characters");
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > 168) throw new Error("BOOTSTRAP_INVITE_TTL_HOURS must be between 1 and 168");
  const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
  const expiresAt = new Date(Date.now() + ttl * 60 * 60 * 1000);

  await prisma.$transaction(async (db) => {
    if (await db.household.count() !== 0) {
      throw new Error("Bootstrap requires an empty database; issue later invitations from an authenticated owner account");
    }
    const household = await db.household.create({ data: { name } });
    await db.householdInvite.create({
      data: { householdId: household.id, emailNormalized, role: HouseholdRole.OWNER, tokenHash, expiresAt },
    });
    for (const methodName of ["Débito", "Crédito", "Nubank", "Inter", "Boleto"]) {
      await db.paymentMethod.create({
        data: { householdId: household.id, name: methodName, normalizedName: methodName.toLocaleLowerCase("pt-BR") },
      });
    }
  });
  // The raw invitation token is supplied by the operator and is never printed or stored.
  process.stdout.write("Initial household and expiring owner invitation created.\n");
}

try {
  await main();
} catch (error) {
  const safeMessage = error instanceof Error && /^BOOTSTRAP_|^Invalid |^Bootstrap requires /.test(error.message)
    ? error.message
    : "check the database connection and migration state";
  process.stderr.write(`Bootstrap failed: ${safeMessage}\n`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
