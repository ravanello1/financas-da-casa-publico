import { NavigationLink as Link } from "@/components/navigation-link";

import { TagsIcon, ArrowRightIcon } from "./icons";
import type { CategoryView } from "./types";

interface CategoryBudgetProps {
  categories: CategoryView[];
  children?: React.ReactNode;
  canEdit?: boolean;
  globalCategoriesHref?: string;
  title?: string;
}

export function CategoryBudget({ categories, children, canEdit = true, globalCategoriesHref, title = "Categorias" }: CategoryBudgetProps) {
  return (
    <section className="panel budget-panel" id="categorias" aria-label="Planejamento por categoria">
      <div className="panel__heading">
        <div>
          <span className="eyebrow">Planejamento</span>
          <h2>{title}</h2>
          <p>Compare o previsto com o que foi gasto.</p>
        </div>
        <span className="panel__heading-icon"><TagsIcon /></span>
      </div>
      {categories.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state__icon"><TagsIcon /></span>
          <strong>Comece pelas categorias</strong>
          <p>Crie categorias para acompanhar suas saídas e previsões.</p>
        </div>
      ) : (
        <div className="budget-list">
          {categories.map((category) => {
            const percent = category.utilizationPercent;
            const isOver = percent != null && percent > 100;
            return (
              <div className="budget-item" key={category.id}>
                <div className="budget-item__top">
                  <div className="budget-item__name">
                    <strong>{category.name}</strong>
                    <span className={`scope-badge ${category.scope === "GLOBAL" ? "scope-badge--global" : ""}`}>
                      {category.scope === "GLOBAL" ? "Global" : "Este mês"}
                    </span>
                  </div>
                  {canEdit && category.editHref ? <Link href={category.editHref} aria-label={`Editar categoria ${category.name}`}><ArrowRightIcon /></Link> : null}
                </div>
                <div className="budget-item__amounts">
                  <span>Gasto <strong>{category.actual}</strong></span>
                  <span>Previsto <strong>{category.expected}</strong></span>
                </div>
                {percent == null ? (
                  <span className="budget-item__caption">Sem previsão para comparar</span>
                ) : (
                  <>
                    <progress
                      className={`progress-track progress-track--budget ${isOver ? "is-over" : ""}`}
                      max={100}
                      value={Math.min(100, Math.max(0, percent))}
                      aria-label={`Orçamento utilizado em ${category.name}`}
                      aria-valuetext={`${percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
                    />
                    <span className={`budget-item__caption ${isOver ? "text-negative" : ""}`}>
                      {percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do previsto{isOver ? " · acima do previsto" : ""}
                    </span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
      {globalCategoriesHref ? <div className="budget-panel__catalog"><Link href={globalCategoriesHref}>Gerenciar catálogo global <ArrowRightIcon /></Link></div> : null}
      {children}
    </section>
  );
}
