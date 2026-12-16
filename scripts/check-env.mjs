const failures = [];
for (const key of ["DATABASE_URL", "AUTH_SECRET", "AUTH_URL", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"]) {
  const value = process.env[key]?.trim();
  if (!value || /replace-with|placeholder/i.test(value)) failures.push(key);
}
if ((process.env.AUTH_SECRET?.length ?? 0) < 32) failures.push("AUTH_SECRET (mínimo 32 caracteres aleatórios)");
for (const [key, protocols] of [["DATABASE_URL", ["postgres:", "postgresql:"]], ["AUTH_URL", ["http:", "https:"]]]) {
  try {
    const url = new URL(process.env[key]);
    if (!protocols.includes(url.protocol)) failures.push(key);
    if (key === "AUTH_URL" && !["localhost", "127.0.0.1"].includes(url.hostname) && url.protocol !== "https:") failures.push("AUTH_URL (HTTPS obrigatório fora do localhost)");
  } catch { failures.push(key); }
}
if (failures.length) {
  console.error(`Revise as variáveis: ${[...new Set(failures)].join(", ")}. Os valores não foram exibidos.`);
  process.exitCode = 1;
} else console.log("Variáveis presentes e formatos válidos. As conexões externas ainda precisam ser verificadas.");
