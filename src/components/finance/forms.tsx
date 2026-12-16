"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { PlusIcon } from "./icons";
import { calendarPeriod, type FinancialPeriod, formatPeriodDate, isOutsidePeriod, suggestedPeriodEnd } from "@/lib/finance/financial-period";
import type { EntryKind, MoneySource, FinanceFormAction, SelectOption } from "./types";
import { parseBrlInput } from "@/lib/finance/form-input";
import { installmentTotal, MAX_INSTALLMENTS } from "@/lib/finance/installments";
import { firstStatement } from "@/lib/finance/credit-statement";
import { cents, formatBrl } from "@/lib/finance/money-format";
import { NavigationLink as Link } from "@/components/navigation-link";

function SubmitButton({ children, className = "button button--primary", disabled = false }: { children: React.ReactNode; className?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <button className={className} type="submit" disabled={pending || disabled} aria-busy={pending}>{pending ? <><span className="button__spinner" aria-hidden="true" />Salvando…</> : children}</button>;
}

export interface EntryFormProps {
  action: FinanceFormAction;
  monthId: string;
  categories: SelectOption[];
  paymentMethods: SelectOption[];
  createCategoryAction?: (name: string) => Promise<{ category?: SelectOption; error?: string }>;
  creditCards?: Array<SelectOption & { available: string; closingDay: number | null }>;
  creditSettingsHref?: string;
  competence?: { year: number; month: number };
  financialPeriod?: FinancialPeriod;
  defaultOccurredOn?: string;
  initial?: {
    id: string;
    kind: EntryKind;
    moneySource?: MoneySource;
    description: string;
    occurredOn: string;
    amount: string;
    monthCategoryId?: string | null;
    paymentMethodId?: string | null;
    installment?: { number: number; count: number; total: string; creditCardId: string };
  };
  message?: string;
}

export function EntryForm({ action, monthId, categories, paymentMethods, createCategoryAction, creditCards = [], creditSettingsHref, competence, financialPeriod, defaultOccurredOn, initial, message }: EntryFormProps) {
  const [kind, setKind] = useState<EntryKind>(initial?.kind ?? "EXPENSE");
  const [occurredOn, setOccurredOn] = useState(initial?.occurredOn ?? defaultOccurredOn ?? "");
  const [startsFinancialMonth, setStartsFinancialMonth] = useState(false);
  const [categoryId, setCategoryId] = useState(initial?.monthCategoryId ?? "");
  const [methodId, setMethodId] = useState(initial?.paymentMethodId ?? "");
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [installmentCount, setInstallmentCount] = useState(initial?.installment?.count ?? 1);
  const [cardId, setCardId] = useState(initial?.installment?.creditCardId ?? "");
  const [createdCategories, setCreatedCategories] = useState<SelectOption[]>([]);
  const [addingCategory, setAddingCategory] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const [savingCategory, startCategoryTransition] = useTransition();
  const categoryNameRef = useRef<HTMLInputElement>(null);
  const categorySelectRef = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (addingCategory) categoryNameRef.current?.focus(); }, [addingCategory]);
  const isExpense = kind === "EXPENSE";
  const isIncome = kind === "INCOME";
  const categoryOptions = [...categories, ...createdCategories.filter((item) => !categories.some((category) => category.id === item.id))];
  const isCredit = isExpense && paymentMethods.find((method) => method.id === methodId)?.label.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") === "crédito";
  const lockedPurchase = Boolean(initial?.installment);
  const requiresCreditCard = isCredit && (!initial || (!lockedPurchase && methodId !== initial.paymentMethodId));
  const total = installmentTotal(parseBrlInput(amount) ?? "", installmentCount);
  const totalLabel = total ? formatBrl(total) : "Informe o valor da parcela";
  const selectedCard = creditCards.find((card) => card.id === cardId);
  const committedTotal = total ? cents(total) : null;
  const availableAfterPurchase = selectedCard && committedTotal !== null ? cents(selectedCard.available) - committedTotal : null;
  const invoiceDates = selectedCard?.closingDay && /^\d{4}-\d{2}-\d{2}$/.test(occurredOn) ? firstStatement(occurredOn, selectedCard.closingDay) : null;
  const decimalFromCents = (value: bigint) => `${value < 0n ? "-" : ""}${(value < 0n ? -value : value) / 100n}.${((value < 0n ? -value : value) % 100n).toString().padStart(2, "0")}`;
  const saveCategory = () => {
    if (!createCategoryAction || savingCategory) return;
    setCategoryError("");
    startCategoryTransition(async () => {
      try {
        const result = await createCategoryAction(categoryName);
        if (result.category) {
          setCreatedCategories((items) => [...items, result.category!]);
          setCategoryId(result.category.id);
          setCategoryName("");
          setAddingCategory(false);
          categorySelectRef.current?.focus();
        } else setCategoryError(result.error ?? "Não foi possível criar a categoria.");
      } catch { setCategoryError("Não foi possível criar a categoria. Tente novamente."); }
    });
  };
  const period = financialPeriod ?? (competence ? calendarPeriod(competence.year, competence.month) : undefined);
  const isOutsideCompetence = period && !startsFinancialMonth && isOutsidePeriod(occurredOn, period);
  const competenceLabel = competence ? new Intl.DateTimeFormat("pt-BR", {
    month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(Date.UTC(competence.year, competence.month - 1, 1))) : undefined;

  return (
    <form action={action} className="finance-form" aria-label={initial ? "Editar lançamento" : "Novo lançamento"}>
      <input type="hidden" name="monthId" value={monthId} />
      {competenceLabel ? <p className="finance-form__hint">{isCredit ? <>Compra registrada em <strong>{competenceLabel}</strong>, sem entrar nas saídas. O pagamento da fatura será a saída.</> : <>Este lançamento contará em <strong>{competenceLabel}</strong>. Informe a data real do pagamento ou recebimento.</>}</p> : null}
      {initial ? <input type="hidden" name="entryId" value={initial.id} /> : null}
      <fieldset className="segmented-field">
        <legend>Tipo de lançamento</legend>
        <label className={isExpense ? "is-selected" : undefined}>
          <input type="radio" name="kind" value="EXPENSE" checked={isExpense} disabled={lockedPurchase} onChange={() => { setKind("EXPENSE"); setStartsFinancialMonth(false); }} /> Saída
        </label>
        <label className={isIncome ? "is-selected" : undefined}>
          <input type="radio" name="kind" value="INCOME" checked={isIncome} disabled={lockedPurchase} onChange={() => setKind("INCOME")} /> Entrada
        </label>
        <label className={kind === "INVESTMENT" ? "is-selected" : undefined}>
          <input type="radio" name="kind" value="INVESTMENT" checked={kind === "INVESTMENT"} disabled={lockedPurchase} onChange={() => { setKind("INVESTMENT"); setStartsFinancialMonth(false); }} /> Investimento
        </label>
      </fieldset>
      {lockedPurchase ? <input type="hidden" name="kind" value="EXPENSE" /> : null}
      <div className="field entry-description">
        <label htmlFor="entry-description">Descrição</label>
        <input id="entry-description" name="description" type="text" maxLength={160} required autoComplete="off" placeholder="Ex.: mercado da semana" defaultValue={initial?.description} />
      </div>
      <div className="form-row entry-main-fields">
        <div className="field entry-amount">
          <label htmlFor="entry-amount">{isCredit ? "Valor da parcela (R$)" : "Valor (R$)"}</label>
          <input id="entry-amount" name="amount" type="text" inputMode="decimal" maxLength={24} required placeholder="0,00" value={amount} onChange={(event) => setAmount(event.target.value)} readOnly={lockedPurchase} aria-describedby="entry-amount-hint" />
          <small id="entry-amount-hint">Use vírgula para centavos.</small>
        </div>
        <div className="field entry-date">
          <label htmlFor="entry-date">{isIncome ? "Data do recebimento" : "Data da operação"}</label>
          <input id="entry-date" name="occurredOn" type="date" required={startsFinancialMonth || !initial || Boolean(initial.occurredOn)} value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} aria-describedby={isOutsideCompetence ? "entry-date-warning" : undefined} />
        </div>
      </div>
      {initial && !initial.occurredOn ? <p className="finance-form__hint">{lockedPurchase ? "Esta parcela está prevista. A data pode ser informada quando você registrar o pagamento." : "Este lançamento antigo não tem data. Você pode deixá-la em branco."}</p> : null}
      {isIncome ? (
        <div className="salary-period-option">
          <div className="field">
            <label htmlFor="entry-source">Destino da entrada</label>
            <select id="entry-source" name="moneySource" defaultValue={initial?.moneySource ?? "CASH"} required>
              <option value="CASH">Salário + outras entradas</option>
              <option value="VA">VA · Vale alimentação</option>
              <option value="VR">VR · Vale refeição</option>
            </select>
          </div>
          <label className="checkbox-field"><input type="checkbox" name="startsFinancialMonth" value="true" checked={startsFinancialMonth} onChange={(event) => setStartsFinancialMonth(event.target.checked)} /> Usar este recebimento como início do mês financeiro</label>
          <p className="finance-form__hint">Para o salário, marque esta opção se o recebimento inicia o orçamento do mês escolhido. Você pode ajustar o término em “Ajustar período”.</p>
        </div>
      ) : null}
      {isOutsideCompetence ? <p className="finance-form__warning" id="entry-date-warning">A data está fora do período financeiro selecionado. O lançamento continuará contando em {competenceLabel ?? "este mês"}.</p> : null}
      {startsFinancialMonth && occurredOn ? <p className="finance-form__hint" role="status">O mês financeiro começará em {formatPeriodDate(occurredOn)} ao salvar este recebimento.</p> : null}
      {isExpense ? (
        <><div className="form-row">
          <div className="field">
            <label htmlFor="entry-category">Categoria</label>
            <select ref={categorySelectRef} id="entry-category" name="monthCategoryId" required value={categoryId} onChange={(event) => {
              setCategoryId(event.target.value);
              const selected = categoryOptions.find((item) => item.id === event.target.value);
              const matching = paymentMethods.find((method) => method.label.toLocaleLowerCase("pt-BR") === selected?.label.toLocaleLowerCase("pt-BR"));
              if (matching && !lockedPurchase) setMethodId(matching.id);
            }}>
              <option value="" disabled>Selecione</option>
              {categoryOptions.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
            {createCategoryAction ? <button type="button" className="field-inline-action" aria-expanded={addingCategory} aria-controls="entry-new-category" onClick={() => { setAddingCategory((open) => !open); setCategoryError(""); }} disabled={savingCategory}><PlusIcon />Nova categoria</button> : null}
          </div>
          <div className="field">
            <label htmlFor="entry-method">Método</label>
            <select id="entry-method" name="paymentMethodId" required value={methodId} onChange={(event) => setMethodId(event.target.value)} disabled={lockedPurchase}>
              <option value="" disabled>Selecione</option>
              {paymentMethods.map((method) => <option key={method.id} value={method.id}>{method.label}</option>)}
            </select>
            {lockedPurchase ? <input type="hidden" name="paymentMethodId" value={methodId} /> : null}
          </div>
        </div>
        {addingCategory ? <div className="entry-new-category" id="entry-new-category" role="group" aria-label="Criar categoria neste mês">
          <div className="field"><label htmlFor="entry-category-name">Nome da nova categoria</label><input ref={categoryNameRef} id="entry-category-name" type="text" maxLength={100} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); saveCategory(); } }} /></div>
          <p className="finance-form__hint">Disponível neste mês. O parcelamento levará esta categoria aos meses das próximas parcelas.</p>
          {categoryError ? <p className="finance-form__warning" role="alert">{categoryError}</p> : null}
          <div className="entry-new-category__actions"><button className="button button--secondary" type="button" onClick={saveCategory} disabled={savingCategory || !categoryName.trim()} aria-busy={savingCategory}>{savingCategory ? "Criando…" : "Criar categoria"}</button><button className="button button--outline" type="button" onClick={() => { setAddingCategory(false); categorySelectRef.current?.focus(); }} disabled={savingCategory}>Cancelar</button></div>
        </div> : null}
        {isCredit ? <div className="installment-preview" role="group" aria-label="Parcelamento no crédito">
          <div className="field"><label htmlFor="entry-credit-card">Cartão de crédito</label><select id="entry-credit-card" name={lockedPurchase ? undefined : "creditCardId"} value={cardId} onChange={(event) => setCardId(event.target.value)} required={requiresCreditCard} disabled={lockedPurchase}><option value="">{initial && !lockedPurchase && !requiresCreditCard ? "Sem cartão · lançamento antigo" : "Selecione o cartão"}</option>{creditCards.map((card) => <option key={card.id} value={card.id} disabled={!lockedPurchase && !card.closingDay}>{card.label}{!card.closingDay ? " · configure o fechamento" : ""}</option>)}</select></div>
          {!creditCards.length && !lockedPurchase ? <p className="finance-form__warning">Cadastre um cartão para registrar compras no crédito. {creditSettingsHref ? <Link href={creditSettingsHref}>Abrir Cartão de Crédito em Ajustes</Link> : null}</p> : null}
          {selectedCard ? <p className="finance-form__hint">Limite disponível agora: <strong>{formatBrl(selectedCard.available)}</strong>.</p> : null}
          <div className="field"><label htmlFor="entry-installments">Quantidade de parcelas</label><select id="entry-installments" name={initial ? undefined : "installmentCount"} value={installmentCount} onChange={(event) => setInstallmentCount(Number(event.target.value))} disabled={Boolean(initial)}>{Array.from({ length: MAX_INSTALLMENTS }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}x{index === 0 ? " · parcela única" : ""}</option>)}</select></div>
          <div className="installment-preview__total" role="status" aria-live="polite"><span>Total da compra</span><strong>{totalLabel}</strong><small>{installmentCount} {installmentCount === 1 ? "parcela" : "parcelas"} pelo valor informado acima.</small></div>
          {initial?.installment ? <p className="finance-form__hint">Parcela {initial.installment.number} de {initial.installment.count}. O valor, o cartão e a quantidade pertencem à compra original. Descrição, categoria e data são ajustadas apenas nesta parcela.</p> : initial ? <p className="finance-form__hint">Você pode vincular este lançamento antigo a um cartão como parcela única. O pagamento passa a ser registrado na fatura.</p> : <><p className="finance-form__hint">A compra consome o limite total. As parcelas entram nas faturas seguintes, sem criar novos meses automaticamente.</p>{invoiceDates ? <p className="finance-form__hint">Primeira fatura: fecha em <strong>{formatPeriodDate(invoiceDates.closingOn.toISOString().slice(0, 10))}</strong> e vence em <strong>{formatPeriodDate(invoiceDates.dueOn.toISOString().slice(0, 10))}</strong>.</p> : null}{availableAfterPurchase !== null ? <p className={availableAfterPurchase < 0n ? "finance-form__warning" : "finance-form__hint"}>Após esta compra, o limite disponível será {formatBrl(decimalFromCents(availableAfterPurchase))}.{availableAfterPurchase < 0n ? " O valor ultrapassa o limite cadastrado." : ""}</p> : null}</>}
        </div> : null}</>
      ) : null}
      {kind === "INVESTMENT" ? <p className="finance-form__hint">O valor será reservado para investimento e descontado do saldo de salário + entradas.</p> : null}
      {message ? <p className="form-message" role="status">{message}</p> : null}
      <SubmitButton disabled={savingCategory || (requiresCreditCard && !selectedCard?.closingDay)}><PlusIcon /> {initial ? "Salvar alterações" : "Adicionar lançamento"}</SubmitButton>
    </form>
  );
}

export interface CategoryFormProps {
  action: FinanceFormAction;
  monthId: string;
  message?: string;
  canApplyToOpenMonths?: boolean;
  initial?: {
    id: string;
    scope: "GLOBAL" | "MONTH";
    name: string;
    expectedAmount: string;
  };
}

export interface GlobalCategoryFormProps {
  action: FinanceFormAction;
  householdId: string;
  message?: string;
  canApplyToOpenMonths?: boolean;
}

export function GlobalCategoryForm({ action, householdId, message, canApplyToOpenMonths = false }: GlobalCategoryFormProps) {
  return (
    <form action={action} className="finance-form global-category-form" aria-label="Nova categoria global">
      <input type="hidden" name="householdId" value={householdId} />
      <div className="form-row">
        <div className="field">
          <label htmlFor="global-category-name">Nome da categoria</label>
          <input id="global-category-name" name="name" type="text" maxLength={80} required placeholder="Ex.: alimentação" />
        </div>
        <div className="field">
          <label htmlFor="global-category-expected">Previsão padrão (R$)</label>
          <input id="global-category-expected" name="expectedAmount" type="text" inputMode="decimal" maxLength={24} required defaultValue="0,00" />
        </div>
      </div>
      {canApplyToOpenMonths ? <label className="checkbox-field"><input type="checkbox" name="applyToOpenMonths" value="true" /> Aplicar também aos meses abertos, após verificar conflitos</label> : null}
      <p className="finance-form__hint">Esta categoria ficará disponível nos meses novos. Meses fechados preservam o histórico.</p>
      {message ? <p className="form-message" role="status">{message}</p> : null}
      <SubmitButton><PlusIcon /> Criar categoria global</SubmitButton>
    </form>
  );
}

export function CategoryForm({ action, monthId, message, initial, canApplyToOpenMonths = false }: CategoryFormProps) {
  const [scope, setScope] = useState<"GLOBAL" | "MONTH">(initial?.scope ?? "MONTH");

  return (
    <form action={action} className="finance-form finance-form--embedded" aria-label={initial ? "Editar categoria" : "Nova categoria"}>
      <input type="hidden" name="monthId" value={monthId} />
      {initial ? <input type="hidden" name="categoryId" value={initial.id} /> : null}
      <div className="form-row">
        <div className="field">
          <label htmlFor="category-name">Nome</label>
          <input id="category-name" name="name" type="text" maxLength={80} required placeholder="Ex.: alimentação" defaultValue={initial?.name} readOnly={Boolean(initial && ["Débito", "Crédito", "VA", "VR"].includes(initial.name))} />
        </div>
        <div className="field">
          <label htmlFor="category-expected">Previsão (R$)</label>
          <input id="category-expected" name="expectedAmount" type="text" inputMode="decimal" maxLength={24} required placeholder="0,00" defaultValue={initial?.expectedAmount ?? "0,00"} />
        </div>
      </div>
      {!initial ? (
        <>
          <fieldset className="scope-fieldset">
            <legend>Disponibilidade</legend>
            <label><input type="radio" name="scope" value="MONTH" checked={scope === "MONTH"} onChange={() => setScope("MONTH")} /> Só neste mês</label>
            <label><input type="radio" name="scope" value="GLOBAL" checked={scope === "GLOBAL"} onChange={() => setScope("GLOBAL")} /> Global, para meses futuros</label>
          </fieldset>
          {scope === "GLOBAL" && canApplyToOpenMonths ? (
            <label className="checkbox-field"><input type="checkbox" name="applyToOpenMonths" value="true" /> Aplicar também aos meses abertos</label>
          ) : null}
        </>
      ) : <input type="hidden" name="scope" value={scope} />}
      {message ? <p className="form-message" role="status">{message}</p> : null}
      <SubmitButton className="button button--secondary"><PlusIcon /> {initial ? "Salvar categoria" : "Criar categoria"}</SubmitButton>
    </form>
  );
}

export interface PaymentMethodFormProps {
  action: FinanceFormAction;
  message?: string;
  initial?: { id: string; name: string };
}

export function PaymentMethodForm({ action, message, initial }: PaymentMethodFormProps) {
  return (
    <form action={action} className="finance-form finance-form--embedded" aria-label={initial ? "Editar método" : "Novo método"}>
      {initial ? <input type="hidden" name="paymentMethodId" value={initial.id} /> : null}
      <div className="field">
        <label htmlFor="method-name">Nome do método</label>
        <input id="method-name" name="name" type="text" maxLength={80} required placeholder="Ex.: Débito" defaultValue={initial?.name} />
      </div>
      {message ? <p className="form-message" role="status">{message}</p> : null}
      <SubmitButton className="button button--secondary"><PlusIcon /> {initial ? "Salvar método" : "Criar método"}</SubmitButton>
    </form>
  );
}

export interface MonthFormProps {
  action: FinanceFormAction;
  householdId: string;
  defaultYear: number;
  defaultMonth: number;
  message?: string;
}

export function MonthForm({ action, householdId, defaultYear, defaultMonth, message }: MonthFormProps) {
  const [month, setMonth] = useState(defaultMonth);
  const [year, setYear] = useState(String(defaultYear));
  const parsedYear = Number(year);
  const period = calendarPeriod(parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : defaultYear, month);
  return (
    <form action={action} className="finance-form" aria-label="Criar mês">
      <input type="hidden" name="householdId" value={householdId} />
      <div className="form-row">
        <div className="field">
          <label htmlFor="new-month">Mês</label>
          <select id="new-month" name="month" required value={month} onChange={(event) => setMonth(Number(event.target.value))}>
            {[
              "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
              "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
            ].map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="new-year">Ano</label>
          <input id="new-year" name="year" type="number" min={2000} max={2100} required value={year} onChange={(event) => setYear(event.target.value)} />
        </div>
      </div>
      <FinancialPeriodFields key={`${year}-${month}`} initial={period} />
      <p className="finance-form__hint">O mês acima é onde os valores serão contabilizados. Ex.: outubro pode começar com o salário de 25/09 e terminar em 24/10.</p>
      <p className="finance-form__hint">As categorias globais ativas serão copiadas para o novo mês.</p>
      {message ? <p className="form-message" role="status">{message}</p> : null}
      <SubmitButton><PlusIcon /> Criar mês</SubmitButton>
    </form>
  );
}

function FinancialPeriodFields({ initial }: { initial: FinancialPeriod }) {
  const [periodStart, setPeriodStart] = useState(initial.periodStart);
  const [periodEnd, setPeriodEnd] = useState(initial.periodEnd);
  return (
    <div className="form-row">
      <div className="field">
        <label htmlFor="period-start">Início do mês financeiro</label>
        <input id="period-start" name="periodStart" type="date" required value={periodStart} onChange={(event) => {
          const start = event.target.value;
          setPeriodStart(start);
          if (start) setPeriodEnd(suggestedPeriodEnd(start));
        }} />
      </div>
      <div className="field">
        <label htmlFor="period-end">Término do mês financeiro</label>
        <input id="period-end" name="periodEnd" type="date" required min={periodStart || undefined} value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} aria-describedby="period-end-hint" />
        <small id="period-end-hint">Dia anterior ao próximo salário. Ajuste a previsão quando necessário.</small>
      </div>
    </div>
  );
}

export function MonthPeriodForm({ action, monthId, initial }: { action: FinanceFormAction; monthId: string; initial: FinancialPeriod }) {
  return (
    <form action={action} className="finance-form" aria-label="Ajustar período financeiro">
      <input type="hidden" name="monthId" value={monthId} />
      <FinancialPeriodFields key={`${initial.periodStart}-${initial.periodEnd}`} initial={initial} />
      <p className="finance-form__hint">O período organiza este orçamento. As datas reais e o mês dos lançamentos já cadastrados são preservados.</p>
      <SubmitButton>Salvar período</SubmitButton>
    </form>
  );
}
