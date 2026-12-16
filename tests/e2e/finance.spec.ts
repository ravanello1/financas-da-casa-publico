import { test, expect, type BrowserContext, type Locator } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import { randomUUID } from "node:crypto";

const prisma = new PrismaClient();
const secret = "local-build-placeholder-not-for-production-0123456789";

// Only the test process issues a local session. The application has no test login or auth bypass.
async function localSession(context: BrowserContext, subject: string, email: string) {
  const cookie = "authjs.session-token";
  const token = await encode({ secret, salt: cookie, token: { sub: subject, googleSubject: subject, verifiedEmail: email, email, name: "Morador teste" }, maxAge: 3600 });
  await context.addCookies([{ name: cookie, value: token, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax", secure: false }]);
}

async function ownerFixture(context: BrowserContext) {
  const subject = randomUUID();
  const email = `${subject}@example.test`;
  const user = await prisma.user.create({ data: { googleSubject: subject, email, emailNormalized: email } });
  const home = await prisma.household.create({ data: { name: "Casa de teste", members: { create: { userId: user.id, role: "OWNER" } } } });
  await localSession(context, subject, email);
  return home;
}

test.afterAll(async () => { await prisma.$disconnect(); });

test("internal navigation preserves the document and repeated clicks do not navigate", async ({ page, context }) => {
  await ownerFixture(context);
  await page.goto("/");
  await page.getByRole("button", { name: "Criar mês" }).click();
  await expect(page.getByRole("heading", { name: "Visão do mês" })).toBeVisible();
  const marker = randomUUID();
  await page.evaluate((value) => Reflect.set(window, "__navigationMarker", value), marker);
  const navigations: string[] = [];
  page.on("request", (request) => {
    const headers = request.headers();
    if (request.isNavigationRequest() || (headers.rsc === "1" && !headers["next-router-prefetch"])) navigations.push(request.url());
  });
  const expectSameDocument = async () => {
    expect(await page.evaluate(() => Reflect.get(window, "__navigationMarker"))).toBe(marker);
  };
  const expectNoNavigation = async (link: Locator) => {
    await page.waitForLoadState("networkidle");
    navigations.length = 0;
    await link.click();
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const destination = new URL((await link.getAttribute("href"))!, page.url());
    expect(navigations.filter((url) => {
      const requested = new URL(url);
      return requested.pathname === destination.pathname && requested.searchParams.get("visao") === destination.searchParams.get("visao");
    })).toEqual([]);
    await expectSameDocument();
  };
  await expectNoNavigation(page.getByRole("link", { name: "Visão do mês", exact: true }));
  await page.getByRole("link", { name: "Resumo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resumo", exact: true })).toBeVisible();
  await expectSameDocument();
  await expectNoNavigation(page.getByRole("link", { name: "Resumo", exact: true }));
  const dropdown = page.locator(".month-switcher");
  const trigger = dropdown.locator("summary");
  await trigger.click();
  await expect(dropdown).toHaveJSProperty("open", true);
  await dropdown.getByRole("navigation", { name: "Histórico mensal" }).click({ position: { x: 3, y: 3 } });
  await expect(dropdown).toHaveJSProperty("open", true);
  await page.getByRole("heading", { name: "Resumo", exact: true }).click();
  await expect(dropdown).toHaveJSProperty("open", false);
  await trigger.click();
  await trigger.press("Tab");
  await page.keyboard.press("Escape");
  await expect(dropdown).toHaveJSProperty("open", false);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expectNoNavigation(page.locator(".month-switcher__options a.is-current"));
  await expect(dropdown).toHaveJSProperty("open", false);
  await page.getByRole("link", { name: "Novo lançamento", exact: true }).click();
  await expect(page.getByRole("form", { name: "Novo lançamento" })).toBeVisible();
  await expectSameDocument();
  await page.getByRole("link", { name: "Voltar ao mês" }).click();
  await expect(page.getByRole("heading", { name: "Visão do mês" })).toBeVisible();
  await expectSameDocument();
  const typography = await page.evaluate(async () => {
    await document.fonts.ready;
    const family = getComputedStyle(document.body).fontFamily;
    const items = Array.from(document.querySelectorAll(".finance-sidebar__group > nav a, .finance-admin-menu > summary")).map((item) => {
      const style = getComputedStyle(item);
      const icon = item.querySelector("svg")!.getBoundingClientRect();
      return { font: style.fontFamily, size: style.fontSize, weight: style.fontWeight, iconWidth: icon.width, iconHeight: icon.height };
    });
    return { family, items };
  });
  expect(typography.family.toLowerCase()).toContain("montserrat");
  expect(typography.family.toLowerCase()).toContain("roboto");
  expect(typography.items).toHaveLength(4);
  expect(typography.items.every((item) => JSON.stringify(item) === JSON.stringify(typography.items[0]))).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await trigger.click();
  await expect(dropdown).toHaveJSProperty("open", true);
  expect(await dropdown.locator(".month-switcher__options").evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.getByRole("heading", { name: "Visão do mês", exact: true }).click();
  await expect(dropdown).toHaveJSProperty("open", false);
});

test("private access, security headers, and removed CSV import", async ({ page, request }) => {
  const response = await page.goto("/");
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
  expect(response?.headers()["content-security-policy"]).toContain("'nonce-");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  const id = randomUUID();
  const endpoint = "/api/familias/" + id + "/meses/" + id;
  expect((await request.get(endpoint + "/exportar")).status()).toBe(401);
  expect((await request.post(endpoint + "/importar/preview")).status()).toBe(404);
  expect((await request.post(endpoint + "/importar/commit")).status()).toBe(404);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("default categories, edit/delete, Admin, invitations and closed months", async ({ page, context }) => {
  const home = await ownerFixture(context);
  await page.goto("/");
  await page.getByLabel("Mês", { exact: true }).selectOption("10");
  await page.getByLabel("Ano", { exact: true }).fill("2026");
  await page.getByRole("button", { name: "Criar mês" }).click();
  await expect(page.getByRole("heading", { name: "Visão do mês" })).toBeVisible();
  const monthUrl = page.url().split("?")[0];
  await expect(page.getByRole("form", { name: "Novo lançamento" })).toHaveCount(0);
  await page.getByRole("link", { name: "Novo lançamento", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Novo lançamento", exact: true })).toBeVisible();
  const form = page.getByRole("form", { name: "Novo lançamento" });
  expect(await form.getByLabel("Categoria", { exact: true }).locator("option:not([disabled])").allTextContents()).toEqual(["Débito", "Crédito", "VA", "VR"]);
  await expect(page.getByText("Importar CSV", { exact: true })).toHaveCount(0);
  await form.getByLabel("Descrição").fill("Compra teste");
  await form.getByLabel("Valor (R$)").fill("150,50");
  await form.getByLabel("Data da operação").fill("2026-10-02");
  await form.getByLabel("Categoria", { exact: true }).selectOption({ label: "Débito" });
  await form.getByRole("button", { name: "Adicionar lançamento" }).click();
  await page.getByRole("link", { name: "Editar Compra teste", exact: true }).click();
  await page.getByLabel("Valor (R$)").fill("170,75");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.locator(".entry-timeline")).toContainText("−R$ 170,75");
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  await page.getByText("Fechar mês", { exact: true }).click();
  await page.getByRole("button", { name: "Confirmar fechamento" }).click();
  await expect(page.getByRole("button", { name: "Reabrir mês" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Novo lançamento" })).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Ajustar período financeiro" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Novo lançamento", exact: true })).toHaveCount(0);
  await page.goto(monthUrl + "/lancamentos/novo");
  await expect(page.getByRole("form", { name: "Novo lançamento" })).toHaveCount(0);
  await page.getByRole("link", { name: "Voltar ao mês" }).click();
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  await page.getByRole("button", { name: "Reabrir mês" }).click();
  await page.getByRole("link", { name: "Atividade", exact: true }).click();
  await page.getByLabel("Opções para excluir Compra teste").click();
  await page.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(page.getByRole("link", { name: "Editar Compra teste", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  const admin = page.getByRole("navigation", { name: "Administração" });
  await expect(admin.getByRole("button", { name: "Sair" })).toBeVisible();
  await expect(admin.getByRole("link", { name: "Exportar mês" })).toBeVisible();
  const monthId = monthUrl.split("/").pop();
  const exported = await context.request.get("/api/familias/" + home.id + "/meses/" + monthId + "/exportar");
  expect(exported.status()).toBe(200);
  expect(exported.headers()["cache-control"]).toContain("no-store");
  expect(await exported.text()).toContain('"saldo_origem"');
  await admin.getByRole("link", { name: "Convidar pessoa", exact: true }).click();
  const inviteEmail = "invited-" + randomUUID() + "@example.test";
  await page.getByLabel("E-mail da conta Google").fill(inviteEmail);
  await page.getByRole("button", { name: "Criar convite" }).click();
  await expect(page.getByRole("heading", { name: "Convite criado" })).toBeVisible();
  const inviteToken = await page.getByLabel("Código do convite").inputValue();
  await context.clearCookies();
  await localSession(context, randomUUID(), inviteEmail);
  await page.goto("/convite");
  await page.getByLabel("Código do convite").fill(inviteToken);
  await page.getByRole("button", { name: "Aceitar convite" }).click();
  await expect(page).toHaveURL(monthUrl);
  expect(await prisma.householdMember.count({ where: { householdId: home.id } })).toBe(2);
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  await expect(page.getByRole("link", { name: "Convidar pessoa", exact: true })).toHaveCount(0);
  await expect(page.getByText("Fechar mês", { exact: true })).toHaveCount(0);
});

test("September payday funds October, VA/VR and investments stay separate, month arrows work", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await ownerFixture(context);
  await page.goto("/");
  await page.getByLabel("Mês", { exact: true }).selectOption("10");
  await page.getByLabel("Ano", { exact: true }).fill("2026");
  await page.getByLabel("Início do mês financeiro").fill("2026-09-25");
  await expect(page.getByLabel("Término do mês financeiro")).toHaveValue("2026-10-24");
  await page.getByRole("button", { name: "Criar mês" }).click();
  await expect(page.locator(".month-switcher")).toContainText("25/09/2026 a 24/10/2026");
  const monthUrl = page.url().split("?")[0];
  const monthId = monthUrl.split("/").pop();
  const form = page.getByRole("form", { name: "Novo lançamento" });
  for (const [source, amount] of [["CASH", "3000,00"], ["VA", "500,00"], ["VR", "300,00"]]) {
    await page.goto(monthUrl);
    await page.getByRole("link", { name: "Novo lançamento", exact: true }).click();
    await form.getByLabel("Entrada", { exact: true }).check();
    await form.getByLabel("Descrição").fill("Entrada outubro " + source);
    await form.getByLabel("Valor (R$)").fill(amount);
    await form.getByLabel("Data do recebimento").fill("2026-09-24");
    await form.getByLabel("Destino da entrada").selectOption(source);
    if (source === "CASH") await form.getByLabel("Usar este recebimento como início do mês financeiro").check();
    await form.getByRole("button", { name: "Adicionar lançamento" }).click();
    await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  }
  await expect(page.locator(".month-switcher")).toContainText("24/09/2026 a 24/10/2026");
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
    const periodForm = page.getByRole("form", { name: "Ajustar período financeiro" });
  await periodForm.getByLabel("Término do mês financeiro").fill("2026-10-23");
  await periodForm.getByRole("button", { name: "Salvar período" }).click();
  await expect(page.getByText("Período financeiro atualizado.")).toBeVisible();
  for (const [category, amount] of [["Débito", "100,00"], ["VA", "50,00"], ["VR", "25,00"]]) {
    await page.goto(monthUrl);
    await page.getByRole("link", { name: "Novo lançamento", exact: true }).click();
    await form.getByLabel("Descrição").fill("Conta de outubro " + category);
    await form.getByLabel("Valor (R$)").fill(amount);
    await form.getByLabel("Data da operação").fill("2026-09-25");
    await expect(form.locator("#entry-date-warning")).toHaveCount(0);
    await form.getByLabel("Categoria", { exact: true }).selectOption({ label: category });
    await form.getByRole("button", { name: "Adicionar lançamento" }).click();
    await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  }
  await page.goto(monthUrl);
  await page.getByRole("link", { name: "Novo lançamento", exact: true }).click();
  await form.getByLabel("Investimento", { exact: true }).check();
  await form.getByLabel("Descrição").fill("Reserva de outubro");
  await form.getByLabel("Valor (R$)").fill("200,00");
  await form.getByLabel("Data da operação").fill("2026-09-25");
  await form.getByRole("button", { name: "Adicionar lançamento" }).click();
  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  const entries = await prisma.entry.findMany({ where: { monthId } });
  expect(entries).toHaveLength(7);
  expect(entries.every((entry) => entry.occurredOn?.toISOString().slice(0, 7) === "2026-09")).toBe(true);
  await page.getByRole("link", { name: "Visão do mês", exact: true }).click();
  await expect(page.locator(".finance-topbar")).toHaveCount(0);
  await expect(page.locator(".monthly-overview h2")).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Novo lançamento" })).toHaveCount(0);
  await expect(page.getByRole("article", { name: "Saldo de salário e entradas" })).toContainText("R$ 2.700,00");
  await expect(page.getByRole("article", { name: "Saldo de VA e VR" })).toContainText("R$ 725,00");
  await expect(page.getByRole("article", { name: "KPI de investimento" })).toContainText("R$ 200,00");
  await page.screenshot({ path: "test-results/financial-period-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/financial-period-mobile.png", fullPage: true });
  await page.getByRole("navigation", { name: "Navegação do aplicativo" }).getByRole("link", { name: "Ajustes", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator(".month-switcher > summary").click();
  await page.getByRole("link", { name: "Novo mês", exact: true }).click();
  await page.getByLabel("Mês", { exact: true }).selectOption("11");
  await page.getByLabel("Ano", { exact: true }).fill("2026");
  await page.getByLabel("Início do mês financeiro").fill("2026-10-24");
  await page.getByRole("button", { name: "Criar mês" }).click();
  await expect(page.getByRole("heading", { name: "Visão do mês" })).toBeVisible();
  await page.getByRole("link", { name: "Visão do mês", exact: true }).click();
  await expect(page.getByRole("article", { name: "Saldo de salário e entradas" })).toContainText("R$ 0,00");
  await page.getByRole("link", { name: "Mês anterior: Outubro de 2026" }).click();
  await expect(page).toHaveURL(monthUrl);
  await expect(page.getByRole("article", { name: "Saldo de VA e VR" })).toContainText("R$ 725,00");
  await page.getByRole("link", { name: "Próximo mês: Novembro de 2026" }).click();
  await expect(page.locator(".month-switcher > summary")).toContainText("Novembro de 2026");
  expect(errors).toEqual([]);
});

async function historyFixture(context: BrowserContext) {
  const home = await ownerFixture(context);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)!.value;
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const methods = [];
  for (const name of ["Débito", "Crédito", "VA", "VR"]) methods.push(await prisma.paymentMethod.create({ data: { householdId: home.id, name, normalizedName: name.toLowerCase() } }));
  let selectedId = "";
  for (let month = 4; month <= 10; month++) {
    const current = month === 10;
    const budget = await prisma.month.create({ data: {
      householdId: home.id, year: 2026, month, status: current ? "OPEN" : "CLOSED", closedAt: current ? null : new Date(),
      periodStart: current ? new Date(today) : new Date(Date.UTC(2026, month - 1, 1)),
      periodEnd: current ? new Date(Date.now() + 30 * 86400000) : new Date(Date.UTC(2026, month, 0)),
    } });
    if (current) selectedId = budget.id;
    const categories = [];
    for (const [position, name] of ["Débito", "Crédito", "VA", "VR"].entries()) {
      categories.push(await prisma.monthCategory.create({ data: { householdId: home.id, monthId: budget.id, name, normalizedName: name.toLowerCase(), position } }));
    }
    const day = new Date(Date.UTC(2026, month - 1, 5));
    const entry = { householdId: home.id, monthId: budget.id, occurredOn: day };
    await prisma.entry.createMany({ data: [
      { ...entry, kind: "INCOME", description: "Salário", amount: "4200.00", moneySource: "CASH" },
      { ...entry, kind: "INCOME", description: "Vale alimentação", amount: "500.00", moneySource: "VA" },
      { ...entry, kind: "INCOME", description: "Vale refeição", amount: "300.00", moneySource: "VR" },
      { ...entry, kind: "EXPENSE", description: "Contas da casa", amount: current ? "1200.00" : "1800.00", monthCategoryId: categories[0].id, paymentMethodId: methods[0].id },
      { ...entry, kind: "EXPENSE", description: "Compras no crédito", amount: "900.00", monthCategoryId: categories[1].id, paymentMethodId: methods[1].id },
      { ...entry, kind: "EXPENSE", description: "Mercado", amount: "200.00", monthCategoryId: categories[2].id, paymentMethodId: methods[2].id, moneySource: "VA" },
      { ...entry, kind: "EXPENSE", description: "Almoço", amount: "100.00", monthCategoryId: categories[3].id, paymentMethodId: methods[3].id, moneySource: "VR" },
      { ...entry, occurredOn: new Date(Date.UTC(2026, month - 1, 10)), kind: "INVESTMENT", description: "Reserva da família", amount: current ? "500.00" : "250.00" },
    ] });
  }
  const future = await prisma.month.create({ data: { householdId: home.id, year: 2026, month: 11, periodStart: new Date(Date.now() + 31 * 86400000), periodEnd: new Date(Date.now() + 61 * 86400000) } });
  await prisma.entry.create({ data: { householdId: home.id, monthId: future.id, kind: "INVESTMENT", description: "Aporte futuro", amount: "999.00" } });
  return `/familias/${home.id}/meses/${selectedId}`;
}

test("summary calculates real history, percentages and category shares and supports chart inspection", async ({ page, context }) => {
  const monthUrl = await historyFixture(context);
  await page.goto(monthUrl + "?visao=resumo");
  await expect(page.getByRole("heading", { name: "Resumo", exact: true })).toBeVisible();
  await expect(page.getByRole("article", { name: "Comparação dos gastos" })).toContainText("20% a menos");
  await expect(page.getByRole("article", { name: "Total investido", exact: true })).toContainText("R$ 2.000,00");
  await expect(page.getByRole("article", { name: "Percentual das entradas comprometido" })).toContainText("58%");
  const distribution = page.getByRole("article", { name: "Distribuição dos gastos por categoria" });
  await expect(distribution.locator(".category-share-list li").first()).toContainText("Débito");
  await expect(distribution.locator(".category-share-list li").first()).toContainText("50%");
  const cashflow = page.getByRole("article", { name: "Entradas versus saídas" });
  await expect(cashflow.locator(".chart-periods button")).toHaveCount(6);
  await cashflow.getByRole("button", { name: "Ver valores de Setembro de 2026" }).click();
  await expect(cashflow.locator(".chart-readout")).toContainText("R$ 3.000,00");
  await expect(cashflow.getByRole("button", { name: "Ver valores de Setembro de 2026" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Mês anterior: Setembro de 2026" }).click();
  await expect(page).toHaveURL(/visao=resumo$/);
  await expect(page.getByRole("article", { name: "Total investido", exact: true })).toContainText("R$ 1.500,00");
  await page.screenshot({ path: "test-results/summary-desktop.png", fullPage: true });
});

test("visual preference preserves the classic interface and the new layout across screen sizes", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "pt-BR" });
  try {
    const monthUrl = await historyFixture(context);
    await context.addCookies([{ name: "financas_visual", value: "new", domain: "localhost", path: "/", sameSite: "Lax" }]);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const width of [320, 390, 768, 1440, 1920]) {
      await page.setViewportSize({ width, height: width < 1000 ? 844 : 1000 });
      await page.goto(`${monthUrl}?visao=resumo`);
      await expect(page.getByRole("heading", { name: "Resumo", exact: true })).toBeVisible();
      await expect(page.getByRole("article", { name: "Saldo de salário e entradas" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/new-summary-${width}.png`, fullPage: true, animations: "disabled" });
      await page.goto(monthUrl);
      await expect(page.getByRole("heading", { name: "Visão do mês", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/new-month-${width}.png`, fullPage: true, animations: "disabled" });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(monthUrl);
    await page.locator(".month-switcher > summary").click();
    await page.locator(".month-switcher__options a").filter({ hasText: "Setembro de 2026" }).click();
    await expect(page.getByText("Este mês está fechado.")).toBeVisible();
    await page.screenshot({ path: "test-results/new-closed-month-390.png", fullPage: true, animations: "disabled" });
    await page.goto(`${monthUrl}?visao=atividade`);
    await expect(page.getByRole("heading", { name: "Atividade", exact: true })).toBeVisible();
    await page.getByRole("searchbox", { name: "Buscar lançamento" }).fill("Reserva");
    await expect(page.locator(".entry-timeline li")).toHaveCount(1);
    await page.getByRole("searchbox", { name: "Buscar lançamento" }).fill("");
    await page.getByRole("button", { name: "Investimentos", exact: true }).click();
    await expect(page.locator(".entry-timeline li")).toHaveCount(1);
    await page.getByRole("button", { name: "Todas", exact: true }).click();
    await page.screenshot({ path: "test-results/new-activity-390.png", fullPage: true, animations: "disabled" });
    await page.goto(`${monthUrl}?visao=cartoes`);
    await expect(page.getByRole("heading", { name: "Cartões", exact: true })).toBeVisible();
    await page.screenshot({ path: "test-results/new-cards-390.png", fullPage: true, animations: "disabled" });
    await page.goto(`${monthUrl}?visao=ajustes`);
    await page.screenshot({ path: "test-results/new-settings-390.png", fullPage: true, animations: "disabled" });
    const options = page.getByRole("navigation", { name: "Opções de ajustes" });
    await options.getByRole("link", { name: /Categorias/ }).click();
    await expect(page.getByRole("region", { name: "Categorias" })).toBeVisible();
    await page.getByRole("link", { name: "Voltar aos ajustes" }).click();
    await options.getByRole("link", { name: /Período financeiro/ }).click();
    await expect(page.getByRole("region", { name: "Período financeiro" })).toBeVisible();
    await page.screenshot({ path: "test-results/new-period-390.png", fullPage: true, animations: "disabled" });
    await page.getByRole("link", { name: "Voltar aos ajustes" }).click();
    await options.getByRole("link", { name: /Métodos de pagamento/ }).click();
    await expect(page.getByRole("region", { name: "Métodos de pagamento" })).toBeVisible();
    await page.screenshot({ path: "test-results/new-methods-390.png", fullPage: true, animations: "disabled" });
    await page.getByRole("link", { name: "Voltar aos ajustes" }).click();
    await options.getByRole("link", { name: /Nossa casa/ }).click();
    await expect(page.getByRole("region", { name: "Sua casa" })).toBeVisible();
    await page.screenshot({ path: "test-results/new-house-390.png", fullPage: true, animations: "disabled" });
    await page.getByRole("link", { name: "Voltar aos ajustes" }).click();
    const preference = page.getByRole("switch", { name: "Usar novo visual" });
    await expect(preference).toBeChecked();
    await page.evaluate(() => Reflect.set(window, "__visualMarker", "same-document"));
    await page.locator(".visual-preference__control").click();
    await expect(page.locator("html")).toHaveAttribute("data-visual", "classic");
    await expect(page.getByRole("heading", { name: "Ajustes", exact: true })).toBeVisible();
    await expect(page.getByRole("switch", { name: "Usar novo visual" })).not.toBeChecked();
    expect(await page.evaluate(() => Reflect.get(window, "__visualMarker"))).toBe("same-document");
    await context.addCookies([{ name: "financas_visual", value: "new", domain: "localhost", path: "/", sameSite: "Lax" }]);
    await page.goto(`${monthUrl}/lancamentos/novo`);
    await expect(page.getByRole("form", { name: "Novo lançamento" })).toBeVisible();
    await page.screenshot({ path: "test-results/new-entry-390.png", fullPage: true, animations: "disabled" });
    await page.setViewportSize({ width: 320, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const description = await page.getByLabel("Descrição").boundingBox();
    const date = await page.getByLabel("Data da operação").boundingBox();
    expect(description!.y + description!.height).toBeLessThan(date!.y);
    await page.screenshot({ path: "test-results/new-entry-320.png", fullPage: true, animations: "disabled" });
    expect(errors.filter((message) => !message.includes("due to access control checks."))).toEqual([]);
  } finally { await context.close(); }
});

test("new access and error screens stay usable without a session", async ({ page, context }) => {
  await context.addCookies([{ name: "financas_visual", value: "new", domain: "localhost", path: "/", sameSite: "Lax" }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/entrar");
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
  await page.screenshot({ path: "test-results/new-signin-390.png", fullPage: true, animations: "disabled" });
  await page.goto("/pagina-que-nao-existe");
  await expect(page.getByRole("heading", { name: "Página indisponível" })).toBeVisible();
  await page.screenshot({ path: "test-results/new-not-found-390.png", fullPage: true, animations: "disabled" });
});

test("new layout records a credit purchase and counts only its paid invoice as cash outflow", async ({ page, context }) => {
  await ownerFixture(context);
  await context.addCookies([{ name: "financas_visual", value: "new", domain: "localhost", path: "/", sameSite: "Lax" }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByLabel("Mês", { exact: true }).selectOption("10");
  await page.getByLabel("Ano", { exact: true }).fill("2026");
  await page.getByLabel("Início do mês financeiro").fill("2026-09-25");
  await page.getByRole("button", { name: "Criar mês" }).click();
  await expect(page.getByRole("heading", { name: "Visão do mês", exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/new-empty-month-390.png", fullPage: true, animations: "disabled" });
  const monthUrl = new URL(page.url()).pathname;
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  await page.getByRole("navigation", { name: "Opções de ajustes" }).getByRole("link", { name: /Cartões de crédito/ }).click();
  const addCard = page.getByRole("form", { name: "Novo cartão de crédito" });
  await addCard.getByLabel("Banco", { exact: true }).fill("Nubank");
  await addCard.getByLabel("Limite do cartão (R$)").fill("1000,00");
  await addCard.getByLabel("Dia de fechamento da fatura").fill("26");
  await addCard.getByRole("button", { name: "Adicionar cartão", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nubank", exact: true })).toBeVisible();
  await page.goto(`${monthUrl}/lancamentos/novo`);
  const form = page.getByRole("form", { name: "Novo lançamento" });
  await form.getByLabel("Descrição").fill("Geladeira");
  await form.getByLabel("Valor (R$)", { exact: true }).fill("120,15");
  await form.getByLabel("Data da operação").fill("2026-09-25");
  await form.getByLabel("Categoria", { exact: true }).selectOption({ label: "Crédito" });
  await form.getByLabel("Método", { exact: true }).selectOption({ label: "Crédito" });
  await form.getByLabel("Cartão de crédito", { exact: true }).selectOption({ label: "Nubank" });
  await form.getByLabel("Quantidade de parcelas").selectOption("3");
  await form.getByRole("button", { name: "Adicionar lançamento", exact: true }).click();
  await expect(page.getByText("Lançamento salvo.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Visão do mês atual" }).click();
  await expect(page.getByRole("article", { name: "KPI de saídas por categoria" })).toContainText("R$ 0,00");
  await page.getByRole("region", { name: "Compras no crédito deste mês" }).getByRole("link", { name: "Cartão de Crédito" }).click();
  await expect(page.getByRole("tab", { name: "Faturas", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("link", { name: "Resumo", exact: true }).click();
  const used = page.getByRole("button", { name: "Ver detalhes do limite gasto" });
  await expect(used).toContainText("R$ 360,45");
  await page.getByRole("tab", { name: "Faturas", exact: true }).click();
  const invoices = page.getByRole("region", { name: "Faturas dos cartões" });
  await invoices.getByLabel("Data do pagamento", { exact: true }).fill("2026-10-03");
  await invoices.getByRole("checkbox", { name: "Fatura paga", exact: true }).check();
  await expect(invoices).toContainText("Saída registrada em");
  await page.getByRole("link", { name: "Visão do mês atual" }).click();
  await expect(page.getByRole("article", { name: "KPI de saídas por categoria" })).toContainText("R$ 120,15");
  await page.getByRole("link", { name: "Resumo", exact: true }).click();
  await expect(used).toContainText("R$ 240,30");
});

for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
  test(`app navigation, charts, timeline and settings on ${viewport.width}x${viewport.height}`, async ({ browser, browserName }) => {
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
    try {
      const monthUrl = await historyFixture(context);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(monthUrl);
      const nav = page.getByRole("navigation", { name: "Navegação do aplicativo" });
      await expect(nav).toBeVisible();
      const dropdown = page.locator(".month-switcher");
      await dropdown.locator("summary").tap();
      await expect(dropdown).toHaveJSProperty("open", true);
      await dropdown.locator("a.is-current").tap();
      await expect(dropdown).toHaveJSProperty("open", false);
      await expect(page).toHaveURL(monthUrl);
      await dropdown.locator("summary").tap();
      await expect(dropdown).toHaveJSProperty("open", true);
      await page.getByRole("heading", { name: "Visão do mês", exact: true }).tap();
      await expect(dropdown).toHaveJSProperty("open", false);
      expect(await nav.locator("a").evaluateAll((items) => items.map((item) => item.getAttribute("aria-label") || item.textContent))).toEqual(["Resumo", "Visão do mês atual", "Adicionar lançamento", "Atividade", "Ajustes"]);
      const marker = randomUUID();
      await page.evaluate((value) => Reflect.set(window, "__appMarker", value), marker);
      const [cash, benefits, investment, income, expense] = await page.locator(".monthly-overview article").evaluateAll((articles) =>
        ["Saldo de salário e entradas", "Saldo de VA e VR", "KPI de investimento", "KPI de entradas", "KPI de saídas por categoria"].map((name) => {
          const article = articles.find((item) => item.getAttribute("aria-label") === name);
          if (!article) throw new Error(`Missing KPI: ${name}`);
          const { x, y, width, height } = article.getBoundingClientRect();
          return { x, y, width, height };
        })
      );
      if (viewport.width <= 720) {
        expect(cash!.y).toBe(benefits!.y);
        expect(cash!.x).toBeLessThan(benefits!.x);
        expect(investment!.x).toBe(cash!.x);
        expect(income!.x).toBe(benefits!.x);
        expect(expense!.x).toBe(income!.x);
        expect(investment!.y).toBe(income!.y);
        expect(expense!.y).toBeGreaterThan(income!.y);
        expect(investment!.y + investment!.height).toBe(expense!.y + expense!.height);
      }
      await page.screenshot({ path: `test-results/month-app-${viewport.width}.png`, fullPage: true });
      await nav.getByRole("link", { name: "Resumo", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Resumo", exact: true })).toBeVisible();
      await expect(page.getByRole("article", { name: "Percentual das entradas comprometido" })).toContainText("58%");
      const chart = page.getByRole("article", { name: "Entradas versus saídas" });
      await chart.getByRole("button", { name: "Ver valores de Setembro de 2026" }).tap();
      await expect(chart.locator(".chart-readout")).toContainText("R$ 3.000,00");
      const scroller = page.locator(".finance-app-scroll");
      const expectPinnedNavigation = async (height: number) => {
        const box = await nav.boundingBox();
        expect(Math.abs(box!.y + box!.height - height)).toBeLessThan(1);
      };
      await expectPinnedNavigation(viewport.height);
      await page.mouse.move(viewport.width / 2, viewport.height / 2);
      const scrollContent = async (delta: number) => {
        // Playwright does not support wheel input in mobile WebKit.
        if (browserName === "webkit") {
          await scroller.evaluate((element, top) => element.scrollBy({ top, behavior: "instant" }), delta);
        } else {
          await page.mouse.wheel(0, delta);
        }
      };
      await scrollContent(600);
      await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      await expectPinnedNavigation(viewport.height);
      await scrollContent(-10000);
      await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBe(0);
      await expectPinnedNavigation(viewport.height);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      if (viewport.width === 390) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height - 100 });
        await expectPinnedNavigation(viewport.height - 100);
        await page.setViewportSize(viewport);
        await expectPinnedNavigation(viewport.height);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/summary-app-${viewport.width}.png`, fullPage: true });
      await nav.getByRole("link", { name: "Atividade", exact: true }).tap();
      await expect(page.locator(".entry-timeline li")).toHaveCount(8);
      await expect(page.locator(".entry-timeline li").first()).toContainText("Reserva da família");
      await expect(page.getByRole("link", { name: "Editar Contas da casa", exact: true })).toBeVisible();
      await page.screenshot({ path: `test-results/activity-app-${viewport.width}.png`, fullPage: true });
      await nav.getByRole("link", { name: "Ajustes", exact: true }).tap();
      await expect(page.getByRole("form", { name: "Ajustar período financeiro" })).toBeVisible();
      await expect(page.getByText("Adicionar categoria", { exact: true })).toBeVisible();
      await page.getByText("Adicionar categoria", { exact: true }).tap();
      await expect(page.getByRole("button", { name: "Criar categoria", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await nav.getByRole("link", { name: "Adicionar lançamento", exact: true }).tap();
      const entryForm = page.getByRole("form", { name: "Novo lançamento" });
      await expect(entryForm).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const types = entryForm.getByRole("group", { name: "Tipo de lançamento" });
      const labelsFit = await types.locator("label").evaluateAll((labels) => labels.every((label) => {
        const text = Array.from(label.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
        if (!text) return false;
        const range = document.createRange();
        range.selectNodeContents(text);
        const textBounds = range.getBoundingClientRect();
        const bounds = label.getBoundingClientRect();
        return bounds.height >= 44 && textBounds.left >= bounds.left - 1 && textBounds.right <= bounds.right + 1 && textBounds.top >= bounds.top - 1 && textBounds.bottom <= bounds.bottom + 1;
      }));
      expect(labelsFit).toBe(true);
      for (const name of ["Saída", "Entrada", "Investimento"]) {
        await types.getByText(name, { exact: true }).tap();
        await expect(types.getByRole("radio", { name, exact: true })).toBeChecked();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/new-entry-app-${viewport.width}.png`, fullPage: true, animations: "disabled" });
      expect(await page.evaluate(() => Reflect.get(window, "__appMarker"))).toBe(marker);
      await page.getByRole("link", { name: "Voltar ao mês" }).tap();
      await nav.getByRole("link", { name: "Resumo", exact: true }).tap();
      await page.getByRole("link", { name: "Mês anterior: Setembro de 2026" }).tap();
      await expect(page.locator(".month-switcher > summary")).toContainText("Setembro de 2026");
      await nav.getByRole("link", { name: "Visão do mês atual", exact: true }).tap();
      await expect(page).toHaveURL(monthUrl);
      expect(await page.evaluate(() => Reflect.get(window, "__appMarker"))).toBe(marker);
      await page.waitForLoadState("networkidle");
      const requests: string[] = [];
      page.on("request", (request) => {
        if (request.isNavigationRequest() || (request.headers().rsc === "1" && !request.headers()["next-router-prefetch"])) requests.push(request.url());
      });
      await nav.getByRole("link", { name: "Visão do mês atual", exact: true }).tap();
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      expect(requests).toEqual([]);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}


test("prefetched menu changes views without a server roundtrip and mutations refresh cached totals", async ({ page, context }) => {
  const monthUrl = await historyFixture(context);
  const isCurrentSummary = (url: string) => {
    const requested = new URL(url);
    return requested.pathname === monthUrl && requested.searchParams.get("visao") === "resumo";
  };
  const warmSummary = page.waitForResponse((response) => response.request().headers().rsc === "1" && isCurrentSummary(response.url()));
  await page.goto(monthUrl);
  const warmed = await warmSummary;
  expect(warmed.ok()).toBe(true);
  await page.waitForLoadState("networkidle");
  const requests: string[] = [];
  page.on("request", (request) => {
    // The summary also prefetches neighboring months once it opens.
    if (request.isNavigationRequest() || (request.headers().rsc === "1" && isCurrentSummary(request.url()))) requests.push(request.url());
  });
  const start = performance.now();
  await page.getByRole("link", { name: "Resumo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resumo", exact: true })).toBeVisible();
  const elapsed = Math.round(performance.now() - start);
  console.log(`Prefetched summary navigation: ${elapsed} ms; navigation requests: ${requests.length}`);
  expect(requests).toEqual([]);
  await test.info().attach("summary-navigation.json", { body: Buffer.from(JSON.stringify({ localMilliseconds: elapsed, navigationRequests: requests.length })), contentType: "application/json" });
  await expect(page.getByRole("article", { name: "Total investido", exact: true })).toContainText("R$ 2.000,00");
  await page.getByRole("link", { name: "Novo lançamento", exact: true }).click();
  const form = page.getByRole("form", { name: "Novo lançamento" });
  await form.getByLabel("Investimento", { exact: true }).check();
  await form.getByLabel("Descrição").fill("Aporte após prefetch");
  await form.getByLabel("Valor (R$)").fill("100,00");
  await form.getByLabel("Data da operação").fill("2026-10-11");
  await form.getByRole("button", { name: "Adicionar lançamento" }).click();
  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  await page.getByRole("link", { name: "Resumo", exact: true }).click();
  await expect(page.getByRole("article", { name: "Total investido", exact: true })).toContainText("R$ 2.100,00");
});

for (const width of [320, 390, 768]) {
  test(`credit cards, inline categories and deferred installments on ${width}px`, async ({ page, context }) => {
    await ownerFixture(context);
    await page.goto("/");
    await page.getByLabel("Mês", { exact: true }).selectOption("10");
    await page.getByLabel("Ano", { exact: true }).fill("2026");
    await page.getByLabel("Início do mês financeiro").fill("2026-09-25");
    await page.getByRole("button", { name: "Criar mês" }).click();
    await expect(page.getByRole("heading", { name: "Visão do mês", exact: true })).toBeVisible();
    const octoberUrl = page.url();
    await page.getByRole("link", { name: "Ajustes", exact: true }).click();
    const settings = page.getByRole("article", { name: "Configurar Cartão de Crédito" });
    const addCard = page.getByRole("form", { name: "Novo cartão de crédito" });
    await addCard.getByLabel("Banco", { exact: true }).fill("Nubank");
    await addCard.getByLabel("Nome do cartão (opcional)").fill("Principal");
    await addCard.getByLabel("Limite do cartão (R$)").fill("1000,00");
    await addCard.getByLabel("Dia de fechamento da fatura").fill("26");
    await addCard.getByLabel("Cor da barra").fill("#123456");
    await addCard.getByRole("button", { name: "Adicionar cartão", exact: true }).click();
    await expect(settings.getByRole("heading", { name: "Nubank · Principal", exact: true })).toBeVisible();
    await settings.getByText("Adicionar cartão de crédito", { exact: true }).click();
    await addCard.getByLabel("Banco", { exact: true }).fill("Itaú");
    await addCard.getByLabel("Limite do cartão (R$)").fill("500,00");
    await addCard.getByLabel("Dia de fechamento da fatura").fill("18");
    await expect(addCard.getByLabel("Cor da barra")).toHaveValue("#ec7000");
    await addCard.getByRole("button", { name: "Adicionar cartão", exact: true }).click();
    await expect(settings.getByRole("heading", { name: "Itaú", exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Resumo", exact: true }).click();
    const availableKpi = page.getByRole("button", { name: "Ver detalhes do limite disponível", exact: true });
    const usedKpi = page.getByRole("button", { name: "Ver detalhes do limite gasto", exact: true });
    await expect(availableKpi).toContainText("R$ 1.500,00");
    await availableKpi.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("article", { name: "Detalhes de Nubank · Principal" })).toContainText("R$ 1.000,00");
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(availableKpi).toBeFocused();

    await page.setViewportSize({ width, height: 900 });
    const mobileNav = page.getByRole("navigation", { name: "Navegação do aplicativo" });
    await mobileNav.getByRole("link", { name: "Adicionar lançamento", exact: true }).click();
    const form = page.getByRole("form", { name: "Novo lançamento" });
    await form.getByLabel("Descrição").fill("Geladeira");
    await form.getByLabel("Valor (R$)", { exact: true }).fill("120,15");
    await form.getByLabel("Data da operação").fill("2026-09-25");
    await form.getByRole("button", { name: "Nova categoria", exact: true }).click();
    await form.getByLabel("Nome da nova categoria").fill("Casa");
    await form.getByRole("button", { name: "Criar categoria", exact: true }).click();
    await expect(form.getByLabel("Categoria", { exact: true }).locator("option:checked")).toHaveText("Casa");
    await expect(form.getByLabel("Descrição")).toHaveValue("Geladeira");
    await expect(form.getByLabel("Valor (R$)", { exact: true })).toHaveValue("120,15");
    await form.getByLabel("Método", { exact: true }).selectOption({ label: "Crédito" });
    await form.getByLabel("Cartão de crédito", { exact: true }).selectOption({ label: "Nubank · Principal" });
    await form.getByLabel("Quantidade de parcelas").selectOption("3");
    await expect(form.getByRole("group", { name: "Parcelamento no crédito" })).toContainText("R$ 360,45");
    await expect(form.getByRole("group", { name: "Parcelamento no crédito" })).toContainText("R$ 639,55");
    await expect(form.getByRole("group", { name: "Parcelamento no crédito" })).toContainText("03/10/2026");
    await expect(form.getByLabel("Primeira parcela já paga")).toHaveCount(0);
    const controls = await form.locator(".form-row").evaluateAll((rows) => rows.map((row) => Array.from(row.querySelectorAll(".field input:not([type=hidden]), .field select")).map((field) => { const box = field.getBoundingClientRect(); return { y: box.y, height: box.height }; })));
    for (const row of controls) {
      expect(row.every((box) => box.height === 44)).toBe(true);
      if (width > 720 && row.length === 2) expect(row[0].y).toBe(row[1].y);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/credit-entry-${width}.png`, fullPage: true, animations: "disabled" });
    await form.getByRole("button", { name: "Adicionar lançamento", exact: true }).click();
    await expect(page.getByText("Lançamento salvo.", { exact: true })).toBeVisible();
    const tracking = page.getByLabel("Parcelamento de Geladeira", { exact: true });
    await expect(tracking).toContainText("Parcela 1 de 3");
    await expect(tracking).toContainText("Já pago até este mêsR$ 0,00");
    await expect(tracking).toContainText("R$ 360,45");
    await expect(page.locator(".month-switcher__options a:not(.month-switcher__new)")).toHaveCount(1);
    await mobileNav.getByRole("link", { name: "Resumo", exact: true }).click();
    await expect(usedKpi).toContainText("R$ 360,45");
    await expect(availableKpi).toContainText("R$ 1.139,55");
    await usedKpi.click();
    await expect(dialog).toBeVisible();
    const bank = dialog.getByRole("article", { name: "Detalhes de Nubank · Principal" });
    await expect(bank).toContainText("Casa (100%)");
    expect(await bank.locator(".card-consumption").evaluate((element) => getComputedStyle(element).getPropertyValue("--card-color").trim())).toBe("#123456");
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: `test-results/credit-dialog-${width}.png`, animations: "disabled" });
    await page.mouse.click(5, 5);
    await expect(dialog).not.toBeVisible();

    const invoices = page.getByRole("region", { name: "Faturas dos cartões", exact: true });
    const payInvoice = async (date: string, used: string) => {
      await page.getByRole("tab", { name: "Faturas", exact: true }).click();
      await expect(invoices.getByRole("article", { name: "Fatura de Nubank · Principal", exact: true })).toContainText("R$ 120,15");
      await invoices.getByLabel("Data do pagamento", { exact: true }).fill(date);
      await invoices.getByRole("checkbox", { name: "Fatura paga", exact: true }).check();
      await expect(invoices.getByRole("checkbox", { name: "Fatura paga", exact: true })).toBeChecked();
      await expect(invoices.getByRole("checkbox", { name: "Fatura paga", exact: true })).toBeEnabled();
      await expect(invoices).toContainText("Saída registrada em");
      await page.getByRole("tab", { name: "Limites", exact: true }).click();
      await expect(usedKpi).toContainText(used);
    };
    await page.getByRole("tab", { name: "Faturas", exact: true }).click();
    await expect(invoices).toContainText("26/09/2026");
    await expect(invoices).toContainText("03/10/2026");
    await invoices.locator(".credit-statement__purchases > summary").click();
    await expect(invoices.getByRole("list", { name: "Compras desta fatura", exact: true })).toBeVisible();
    await expect(invoices).toContainText("Casa · parcela 1 de 3");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/credit-invoice-${width}.png`, fullPage: true, animations: "disabled" });
    await payInvoice("2026-10-03", "R$ 240,30");
    await expect(availableKpi).toContainText("R$ 1.259,70");
    // Undo and re-check must restore credit and keep exactly one cash payment.
    await page.getByRole("tab", { name: "Faturas", exact: true }).click();
    await invoices.getByRole("checkbox", { name: "Fatura paga", exact: true }).uncheck();
    await expect(invoices.getByLabel("Data do pagamento", { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Limites", exact: true }).click();
    await expect(usedKpi).toContainText("R$ 360,45");
    await payInvoice("2026-10-03", "R$ 240,30");
    await mobileNav.getByRole("link", { name: "Visão do mês atual", exact: true }).click();
    await expect(page.getByRole("article", { name: "KPI de saídas por categoria" })).toContainText("R$ 120,15");

    for (const [month, number, used, paid] of [["11", 2, "R$ 120,15", "R$ 240,30"], ["12", 3, "R$ 0,00", "R$ 360,45"]] as const) {
      await page.locator(".month-switcher > summary").click();
      await page.getByRole("link", { name: "Novo mês", exact: true }).click();
      await page.getByLabel("Mês", { exact: true }).selectOption(month);
      await page.getByLabel("Ano", { exact: true }).fill("2026");
      await page.getByRole("button", { name: "Criar mês", exact: true }).click();
      const purchases = page.getByRole("region", { name: "Compras no crédito deste mês" });
      await expect(purchases).toContainText(`Parcela ${number} de 3`);
      await expect(purchases.getByLabel("Parcelamento de Geladeira", { exact: true })).toContainText("Prevista");
      await expect(page.getByRole("article", { name: "KPI de saídas por categoria" })).toContainText("R$ 0,00");
      await mobileNav.getByRole("link", { name: "Resumo", exact: true }).click();
      await expect(page).toHaveURL(/\?visao=resumo$/);
      await payInvoice(month === "11" ? "2026-11-02" : "2026-12-03", used);
      await page.goto(new URL(page.url()).pathname);
      await expect(purchases).toContainText(`Já pago até este mês${paid}`);
      await expect(page.getByRole("article", { name: "KPI de saídas por categoria" })).toContainText("R$ 120,15");
    }
    await page.goto(octoberUrl);
    await expect(page.getByLabel("Parcelamento de Geladeira", { exact: true })).toContainText("Já pago até este mêsR$ 120,15");
    await expect(page.getByRole("article", { name: "KPI de saídas por categoria" })).toContainText("R$ 120,15");
    if (width === 390) {
      await mobileNav.getByRole("link", { name: "Ajustes", exact: true }).click();
      await settings.getByRole("tab", { name: "Faturas", exact: true }).click();
      await expect(invoices.getByRole("checkbox", { name: "Fatura paga", exact: true })).toBeChecked();
      await expect(invoices).toContainText("Saída registrada em Outubro de 2026");
      await settings.getByRole("tab", { name: "Cartões", exact: true }).click();
      const cardSettings = settings.locator(".credit-card-settings__item").filter({ has: page.getByRole("heading", { name: "Nubank · Principal", exact: true }) });
      await cardSettings.locator(".settings-add > summary").click();
      await expect(cardSettings.getByLabel("Dia de fechamento da fatura", { exact: true })).toHaveValue("26");
      await page.goto(octoberUrl);
    }
    const headerImage = page.locator(".mobile-app-header__art");
    await expect(headerImage).toBeVisible();
    expect(await headerImage.evaluate((element) => (element as HTMLImageElement).naturalWidth > 0)).toBe(true);
    await page.screenshot({ path: `test-results/credit-month-${width}.png`, animations: "disabled" });
  });
}

test("imports an Open Finance export after a preview, without duplicating on a second import", async ({ page, context }) => {
  const home = await ownerFixture(context);
  await page.goto("/");
  await page.getByRole("button", { name: "Criar mês" }).click();
  await expect(page.getByRole("heading", { name: "Visão do mês" })).toBeVisible();
  const month = await prisma.month.findFirstOrThrow({ where: { householdId: home.id } });
  const day = new Date(Date.UTC(month.year, month.month - 1, 10)).toISOString().slice(0, 10);
  const file = {
    format: "financas-da-casa/open-finance", version: 1, source: "belvo", institution: "Banco Exemplo", exportedAt: new Date().toISOString(),
    cards: [{ externalId: "card-e2e", bankName: "Banco Exemplo", name: "Visa", limit: "1500.00", closingDay: 20 }],
    transactions: [
      { externalId: "e2e-salary", kind: "CASH", date: day, description: "Salário importado", amount: "2500.00", direction: "INFLOW" },
      { externalId: "e2e-pix", kind: "CASH", date: day, description: "Pix importado", amount: "45.90", direction: "OUTFLOW" },
      { externalId: "e2e-card", kind: "CARD_PURCHASE", cardExternalId: "card-e2e", installment: { number: 1, count: 2 }, purchaseKey: "e2e-tv", date: day, description: "TV importada", amount: "100.00", direction: "OUTFLOW" },
      { externalId: "e2e-sweep", kind: "INTERNAL", date: day, description: "Aplicação automática", amount: "10.00", direction: "OUTFLOW" },
    ],
  };
  const upload = { name: "open-finance.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) };

  await page.goto(`/familias/${home.id}/meses/${month.id}?visao=ajustes`);
  await page.getByRole("link", { name: "Importar do banco" }).click();
  await expect(page.getByRole("heading", { name: "Importar do banco" })).toBeVisible();
  await page.getByLabel("Arquivo do Open Finance (.json)").setInputFiles(upload);
  await expect(page.getByRole("heading", { name: "Serão importados (3)" })).toBeVisible();
  await expect(page.getByText("TV importada (parc. 1/2)")).toBeVisible();
  await expect(page.getByLabel("Dia de fechamento da fatura")).toHaveValue("20");
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Importar 3 itens" }).click();
  await expect(page.getByRole("heading", { name: "Importação concluída" })).toBeVisible();
  await expect(page.getByText("2 lançamentos e 1 compras no cartão importados, 1 cartão criado. 1 itens ignorados.")).toBeVisible();
  await page.getByRole("link", { name: "Ver o mês" }).click();
  await expect(page).toHaveURL(new RegExp(`/meses/${month.id}`));
  expect(await prisma.entry.count({ where: { householdId: home.id, deletedAt: null } })).toBe(3);

  await page.goto(`/familias/${home.id}/importar`);
  await page.getByLabel("Arquivo do Open Finance (.json)").setInputFiles(upload);
  await expect(page.getByText("Nada novo para importar.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Importar 0 itens" })).toBeDisabled();
});

test("bank inbox receives transactions with a key, shows a banner in both visuals and launches after review", async ({ page, context, request }) => {
  const home = await ownerFixture(context);
  await page.goto("/");
  await page.getByRole("button", { name: "Criar mês" }).click();
  await expect(page.getByRole("heading", { name: "Visão do mês" })).toBeVisible();
  const month = await prisma.month.findFirstOrThrow({ where: { householdId: home.id } });
  const day = new Date(Date.UTC(month.year, month.month - 1, 10)).toISOString().slice(0, 10);

  await page.goto(`/familias/${home.id}/meses/${month.id}?visao=ajustes`);
  await page.getByRole("link", { name: "Caixa de entrada do banco" }).click();
  await expect(page.getByRole("heading", { name: "Caixa de entrada do banco" })).toBeVisible();
  await expect(page.getByText("Nada esperando revisão.", { exact: false })).toBeVisible();
  await page.getByText("Envio automático (chaves)").click();
  await page.getByRole("button", { name: "Criar chave" }).click();
  const key = await page.getByLabel("Nova chave").inputValue();
  expect(key).toMatch(/^fdc_/u);
  await expect(page.getByText("nunca usada")).toBeVisible();

  const file = {
    format: "financas-da-casa/open-finance", version: 1, source: "belvo", institution: "Banco Exemplo", exportedAt: new Date().toISOString(),
    cards: [{ externalId: "card-inbox", bankName: "Banco Exemplo", name: "Visa", limit: "1500.00", closingDay: 20 }],
    transactions: [
      { externalId: "inbox-pix", kind: "CASH", date: day, description: "Pix da padaria", amount: "18.40", direction: "OUTFLOW" },
      { externalId: "inbox-card", kind: "CARD_PURCHASE", cardExternalId: "card-inbox", date: day, description: "Farmácia no cartão", amount: "62.00", direction: "OUTFLOW" },
      { externalId: "inbox-spam", kind: "CASH", date: day, description: "Transferência repetida", amount: "5.00", direction: "OUTFLOW" },
      { externalId: "inbox-bill", kind: "CARD_PAYMENT", date: day, description: "Pagamento de fatura", amount: "300.00", direction: "OUTFLOW" },
    ],
  };
  expect((await request.post("/api/caixa-de-entrada", { data: file })).status()).toBe(401);
  expect((await request.post("/api/caixa-de-entrada", { data: file, headers: { Authorization: "Bearer fdc_wrong" } })).status()).toBe(401);
  const sent = await request.post("/api/caixa-de-entrada", { data: file, headers: { Authorization: `Bearer ${key}` } });
  expect(sent.status()).toBe(200);
  expect(await sent.json()).toEqual({ received: 4, added: 3, known: 0, ignored: 1 });
  expect(await prisma.entry.count({ where: { householdId: home.id } })).toBe(0);

  await page.goto(`/familias/${home.id}/meses/${month.id}`);
  const banner = page.getByRole("link", { name: /3 movimentações do banco esperando revisão/u });
  await expect(banner).toBeVisible();
  await context.addCookies([{ name: "financas_visual", value: "new", domain: "localhost", path: "/" }]);
  await page.reload();
  await expect(banner).toBeVisible();
  await banner.click();
  await expect(page.getByRole("heading", { name: "Prontos para lançar (3)" })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Descartar Transferência repetida" }).click();
  await expect(page.getByRole("heading", { name: "Prontos para lançar (2)" })).toBeVisible();
  await page.getByRole("button", { name: "Lançar 2 itens" }).click();
  await expect(page.getByText("1 lançamentos e 1 compras no cartão lançados, 1 cartão criado.")).toBeVisible();
  await expect(page.getByText("Nada esperando revisão.", { exact: false })).toBeVisible();
  expect(await prisma.entry.count({ where: { householdId: home.id, deletedAt: null } })).toBe(2);

  // Sending the same export again brings nothing back, including the discarded row.
  expect(await (await request.post("/api/caixa-de-entrada", { data: file, headers: { Authorization: `Bearer ${key}` } })).json()).toMatchObject({ added: 0 });
  await page.getByRole("link", { name: "Ver o mês" }).click();
  await expect(page).toHaveURL(new RegExp(`/meses/${month.id}`));
  await expect(page.getByText(/esperando revisão/u)).toHaveCount(0);
});
