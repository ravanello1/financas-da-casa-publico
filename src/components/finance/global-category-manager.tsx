import { NavigationLink as Link } from "@/components/navigation-link";

import { GlobalCategoryForm } from "./forms";
import { ArrowRightIcon, HomeIcon, TagsIcon } from "./icons";
import type { FinanceFormAction, GlobalCategoryView } from "./types";

export interface GlobalCategoryManagerProps {
  householdId: string;
  householdName: string;
  categories: GlobalCategoryView[];
  createAction: FinanceFormAction;
  applyAction?: FinanceFormAction;
  backHref: string;
  notice?: string;
  error?: string;
}

export function GlobalCategoryManager({
  householdId,
  householdName,
  categories,
  createAction,
  applyAction,
  backHref,
  notice,
  error,
}: GlobalCategoryManagerProps) {
  return (
    <main className="catalog-page">
      <a className="skip-link" href="#catalog-content">Pular para o conteúdo</a>
      <div className="catalog-shell" id="catalog-content">
        <header className="catalog-topbar">
          <Link className="finance-brand finance-brand--catalog" href={backHref} aria-label="Voltar ao painel">
            <span className="finance-brand__symbol"><HomeIcon /></span>
            <span><strong>casa.</strong><small>{householdName}</small></span>
          </Link>
          <Link href={backHref} className="text-link">Voltar ao mês</Link>
        </header>

        <div className="catalog-heading">
          <span className="eyebrow eyebrow--accent">ORGANIZAÇÃO DA FAMÍLIA</span>
          <h1>Categorias globais</h1>
          <p>Defina nomes e previsões padrão para os meses futuros. Cada mês mantém sua própria cópia para preservar o histórico.</p>
        </div>

        {notice ? <div className="notice-banner" role="status">{notice}</div> : null}
        {error ? <div className="notice-banner notice-banner--error" role="alert">{error}</div> : null}

        <div className="catalog-grid">
          <section className="panel catalog-list" aria-label="Categorias cadastradas">
            <div className="panel__heading">
              <div><span className="eyebrow">Catálogo</span><h2>Suas categorias</h2><p>Ativas para os próximos meses.</p></div>
              <span className="panel__heading-icon"><TagsIcon /></span>
            </div>
            {categories.length === 0 ? (
              <div className="empty-state"><span className="empty-state__icon"><TagsIcon /></span><strong>Nenhuma categoria global</strong><p>Crie a primeira categoria ao lado.</p></div>
            ) : (
              <ul className="catalog-items">
                {categories.map((category) => {
                  const applicable = category.applicableMonths ?? 0;
                  const conflicts = category.conflictingMonths ?? 0;
                  return (
                    <li key={category.id}>
                      <div className="catalog-item__top">
                        <div>
                          <strong>{category.name}</strong>
                          <span className={`catalog-status ${category.active ? "catalog-status--active" : ""}`}>{category.active ? "Ativa" : "Arquivada"}</span>
                        </div>
                        {category.editHref ? <Link href={category.editHref} className="catalog-edit" aria-label={`Editar categoria global ${category.name}`}><ArrowRightIcon /></Link> : null}
                      </div>
                      <p>Previsão padrão <strong>{category.defaultExpected}</strong></p>
                      {category.active && applyAction ? (
                        <div className="catalog-apply">
                          <div className="catalog-apply__counts">
                            <span>{applicable} {applicable === 1 ? "mês aberto receberá" : "meses abertos receberão"} esta categoria</span>
                            {conflicts > 0 ? <span className="catalog-apply__warning">{conflicts} {conflicts === 1 ? "conflito precisa ser resolvido" : "conflitos precisam ser resolvidos"}</span> : null}
                          </div>
                          <details className="catalog-apply__confirm">
                            <summary>Aplicar aos meses abertos</summary>
                            <form action={applyAction}>
                              <input type="hidden" name="categoryId" value={category.id} />
                              <p>As cópias existentes serão preservadas. Renomeie categorias locais conflitantes antes de aplicar.</p>
                              <button type="submit" className="button button--secondary" disabled={applicable === 0 || conflicts > 0}>Confirmar aplicação</button>
                            </form>
                          </details>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="panel catalog-create" aria-label="Criar categoria global">
            <div className="panel__heading">
              <div><span className="eyebrow">Novo padrão</span><h2>Adicionar categoria</h2><p>Você poderá ajustar a cópia em cada mês.</p></div>
            </div>
            <GlobalCategoryForm action={createAction} householdId={householdId} canApplyToOpenMonths={Boolean(applyAction)} />
          </section>
        </div>
      </div>
    </main>
  );
}
