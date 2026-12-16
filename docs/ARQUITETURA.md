# Arquitetura

## Organização implementada

```text
src/app/                 Next.js: páginas, Server Actions e Route Handlers
src/components/          React: painel, visão mensal e formulários
src/lib/auth/            identidade Google, autorização e convites
src/lib/finance/         validação HTTP, formulários e apresentação dos DTOs
src/server/finance/      serviços financeiros, transações e regras do domínio
  money.ts               aritmética exata, validação de moeda, nomes e datas
  legacy-csv.ts          adaptador puro do template legado
  months.ts              criação, períodos financeiros, snapshots e fechamento
  period.ts              validação e atualização atômica do ciclo salarial
  default-catalog.ts     catálogo inicial Débito, Crédito, VA e VR
  catalog.ts             categorias e métodos
  entries.ts             lançamentos e resumo
  installments.ts        compras, agenda das parcelas e materialização por competência
  statements.ts          fechamento, faturas e pagamento atomicamente com liberação de limite
  credit-cards.ts         bancos, limites e consumo atual dos cartões
  import.ts              serviço legado mantido sem rota de importação ativa
  open-finance.ts        prévia e importação Open Finance com deduplicação por external_records
  inbox.ts               caixa de entrada do banco: chaves, recebimento automático, revisão e descarte
  common.ts              autorização, transações, auditoria e DTOs
src/lib/prisma.ts        acesso de servidor ao PostgreSQL
prisma/                  schema, migração SQL e bootstrap inicial
tests/                   domínio, integração PostgreSQL e jornadas no navegador
```

Para navegar pelo projeto como um todo, comece por [`GUIA_GLOBAL.md`](GUIA_GLOBAL.md).
Regras financeiras estão em [`REGRAS_FINANCEIRAS.md`](REGRAS_FINANCEIRAS.md)
e a interface, incluindo os dois visuais, em [`INTERFACE.md`](INTERFACE.md).

O fluxo é React → Server Action/Route Handler → validação de fronteira → autorização por família → serviço financeiro → transação Prisma → PostgreSQL. O contexto autorizado é construído no servidor. A associação do usuário é conferida novamente dentro das transações de escrita.

A interface e as rotas de importação CSV foram removidas. O adaptador e os registros
legados permanecem para preservar compatibilidade e a origem do histórico.
A importação Open Finance (JSON normalizado, prévia e confirmação por Server
Actions) é descrita em [`IMPORTACAO_OPEN_FINANCE.md`](IMPORTACAO_OPEN_FINANCE.md);
`external_records` guarda os identificadores externos já importados. A caixa de
entrada (`inbox_items`, `inbox_cards`, `inbox_tokens`) recebe o mesmo formato pelo
Route Handler `POST /api/caixa-de-entrada`, autenticado por chave da família, e
reaproveita `buildPlan`/`applyPlan` de `open-finance.ts` ao lançar.
Cada mês tem `period_start` e `period_end` inclusivos; meses antigos com ambos nulos
usam o calendário. A competência é sempre definida pelo `month_id`, independente
da data real do lançamento. Ajustar o período não move lançamentos.

Lançamentos têm `money_source` (`CASH`, `VA`, `VR`) e tipo `INCOME`, `EXPENSE`
ou `INVESTMENT`. O resumo deriva saldo em dinheiro (entradas CASH menos gastos
CASH e investimentos) e saldo de benefícios (entradas VA/VR menos gastos VA/VR).
Investimentos usam apenas dinheiro e não são duplicados nas saídas por categoria.
As migrações mantêm os lançamentos antigos e os snapshots de meses fechados.

Os cálculos e o parser são funções puras testáveis. A apresentação recebe DTOs com dinheiro em strings decimais, nunca objetos Prisma. Os serviços persistentes desta primeira versão usam diretamente a API de repositórios gerada pelo Prisma; não se trata de uma arquitetura hexagonal totalmente independente do ORM. A fronteira de substituição do banco está concentrada nos serviços de servidor e em `lib/prisma.ts`.

## Princípios utilizados

- **GRASP:** controladores HTTP coordenam a requisição; serviços de domínio conhecem os invariantes; componentes cuidam da interação e apresentação.
- **SOLID:** responsabilidades separadas entre identidade, autorização, moeda, CSV e persistência. Contratos de DTO e ações mantêm a UI independente do banco. As funções puras não dependem de React, Next ou rede. O acoplamento ao Prisma está explícito na camada de serviços persistentes.
- **GoF:** Adapter converte o CSV posicional para um modelo intermediário de importação. Não há Strategy ou hierarquia de classes sem uma segunda implementação que justifique essa extensão.
- **Clean Code:** nomes do domínio, erros explícitos, transações atômicas e validação em camadas. `server-only` impede importação da infraestrutura por componentes cliente.

## Diagrama relacional

```mermaid
erDiagram
  USERS ||--o{ HOUSEHOLD_MEMBERS : participa
  HOUSEHOLDS ||--o{ HOUSEHOLD_MEMBERS : tem
  HOUSEHOLDS ||--o{ HOUSEHOLD_INVITES : convida
  HOUSEHOLDS ||--o{ MONTHS : organiza
  HOUSEHOLDS ||--o{ GLOBAL_CATEGORIES : define
  HOUSEHOLDS ||--o{ PAYMENT_METHODS : define
  MONTHS ||--o{ MONTH_CATEGORIES : possui
  GLOBAL_CATEGORIES o|--o{ MONTH_CATEGORIES : origina
  MONTHS ||--o{ ENTRIES : registra
  MONTH_CATEGORIES o|--o{ ENTRIES : classifica
  PAYMENT_METHODS o|--o{ ENTRIES : paga
  HOUSEHOLDS ||--o{ CREDIT_CARDS : cadastra
  CREDIT_CARDS ||--o{ CREDIT_PURCHASES : financia
  CREDIT_PURCHASES ||--|{ CREDIT_INSTALLMENTS : parcela
  CREDIT_CARDS ||--o{ CREDIT_STATEMENTS : fatura
  CREDIT_STATEMENTS o|--o{ CREDIT_INSTALLMENTS : agrupa
  CREDIT_STATEMENTS o|--o| ENTRIES : pagamento
  CREDIT_INSTALLMENTS o|--o| ENTRIES : contabiliza
  MONTHS ||--o{ IMPORT_BATCHES : recebe
  IMPORT_BATCHES ||--o{ IMPORT_ROWS : rastreia
  ENTRIES o|--o| IMPORT_ROWS : origem
  HOUSEHOLDS ||--o{ AUDIT_EVENTS : audita
  USERS ||--o{ AUDIT_EVENTS : executa
```

O schema Prisma é a referência executável. A migração acrescenta CHECKs e um trigger de integridade de importação que não são expressos completamente pelo Prisma.

## Formas normais e decisões

1. **1FN:** valores atômicos; lançamentos e categorias em linhas individuais. Não existem colunas separadas para cada mês.
2. **2FN:** o papel de membro depende do par família/usuário. O orçamento mensal depende da categoria mensal, não de um lançamento.
3. **3FN:** identidade, membros, convites, métodos, meses, categorias e lançamentos têm relações próprias. Totais e percentuais são derivados, não duplicados como fonte de verdade.
4. **Snapshots:** nome e previsão da categoria mensal são fatos históricos independentes do padrão global atual. Atualizar o catálogo não reescreve esses fatos.
5. **Redundância controlada:** `household_id` em entidades filhas reforça consultas e FKs compostas. É uma desnormalização deliberada: as constraints obrigam a família a coincidir com o mês, categoria e método referenciados. Os campos normalizados de nome são chaves de comparação derivadas e mantidas no mesmo comando.
6. **Auditoria:** `details` é um documento JSON de evento, separado do modelo transacional normalizado. Sua função é registrar alterações históricas.

## Integridade e concorrência

Dinheiro usa `NUMERIC(14,2)` no banco e `bigint` em centavos nos cálculos. Há unicidade de mês por família/ano/mês, categoria mensal por mês/nome e por mês/categoria global, e arquivo por família/mês/hash. Lançamentos importados são identificados pela linha e coluna, pois uma linha física pode conter receita e despesa.

Escritas usam isolamento Serializable; conflitos `P2034` são repetidos até cinco vezes com intervalo crescente e jitter (até aproximadamente um segundo de espera acumulada). Apenas callbacks com trabalho de banco podem usar esse executor. Erros de validação ou referência não são repetidos. O resumo usa Repeatable Read. Exclusão é lógica, com auditoria na mesma transação. Fechamento exige OWNER e é consultado em toda escrita mensal. Aplicações globais preservam cópias existentes e são totalmente revertidas quando há conflitos de nomes locais.

## Cartões e parcelas

`credit_cards` armazena banco, apelido, limite, cor e dia de fechamento. `credit_purchases` mantém
o contrato da compra (valor por parcela, quantidade, cartão, categoria de origem
e data da compra). `credit_installments` registra todas as competências, número,
pagamento e exclusão, independentemente da existência de um orçamento mensal.
Ao criar/reabrir um mês ou cadastrar a compra, as parcelas desse orçamento são
materializadas em `entries`, sem criar outros meses. Inserções em lote evitam
uma consulta por parcela; a categoria da compra é copiada quando necessário.

Unicidade por compra/número, compra/competência e parcela/família impede
duplicação. FKs compostas mantêm cartão, compra, parcela e lançamento na mesma
família. CHECKs validam quantidade, total monetário, competências, cor e forma
da saída no crédito. Índices cobrem a busca por competência e obrigações abertas.
Esses CHECKs vivem na migration `20260929011000_credit_cards_and_installments`.

O limite usado soma as parcelas não pagas e não excluídas, incluindo as que não
possuem `entry` ainda. Limite disponível é limite cadastrado menos esse valor.
Compras e parcelas são excluídas do fluxo de caixa. `credit_statements` agrupa
parcelas por cartão e ciclo; fechamento/vencimento são snapshots imutáveis.
Compras no dia do fechamento entram na fatura atual, e as posteriores na próxima.
O vencimento é o fechamento mais sete dias corridos, usando UTC para não variar
por fuso. Fechamentos 29–31 usam o último dia dos meses curtos.

Pagar a fatura cria/restaura uma única `entry` de saída, com FK composta única
para a fatura, na competência escolhida e na data real informada. Na mesma
transação Serializable, todas as parcelas da fatura recebem `paidAt`, liberando
o limite pago. Desmarcar remove logicamente a saída e reabre as obrigações;
uma marcação repetida é idempotente. Compras novas em faturas pagas exigem
desfazer o pagamento primeiro. O valor pago é um snapshot para auditoria.
Pagamentos antigos de parcelas sem fatura são preservados pelo filtro de caixa.
Pagamento de fatura não pode ser editado/excluído como lançamento comum.

Resumo, gráficos e histórico usam o mesmo filtro de caixa. O detalhamento de
categorias por cartão continua baseado nas compras, separadamente. O progresso
histórico de cada compra soma pagamentos até o número da parcela daquele mês.
Totais e limite aberto são derivados em centavos inteiros.
Parcelas excluídas não são recriadas ao reabrir um mês; exclusão, pagamento e
edição respeitam o bloqueio de meses fechados e a auditoria.

A migration `20260929120000_credit_card_statements` adiciona campos/tabela e
CHECKs de dia, ciclo, vencimento e forma do pagamento, sem reescrever lançamentos.
Cartões existentes usam fechamento nulo até configuração pelo usuário. Agenda
e associação das faturas usam inserções em lote e uma atualização SQL
parametrizada, sem criar orçamentos ou fazer uma consulta por parcela.


## Resumo, navegação e consultas

O painel usa cinco visões na rota do mês: mensal (padrão), `visao=resumo`,
`visao=atividade`, `visao=cartoes` (novo visual) e `visao=ajustes`. No visual
clássico, `visao=cartoes` abre Resumo. O menu usa navegação React e prefetch completo
nas telas principais. Links da própria página ignoram novo clique. A barra móvel
abre o mês financeiro que contém a data atual em São Paulo; ao consultar um mês
passado, o calendário volta para esse orçamento atual.

O nome da casa vem da consulta de autorização já existente. A sessão usa
`React.cache` por renderização, sem cache compartilhado entre usuários. Após
validar acesso, resumo e meses são consultados em paralelo. Atividade busca a
lista completa de lançamentos; o resumo mensal também carrega as compras no
crédito para mostrar suas parcelas. Atividade/Ajustes buscam métodos, Resumo
busca histórico agregado, e Resumo/Ajustes consultam limites e faturas dos cartões.
Server Actions revalidam as rotas dos meses para atualizar as visões previamente
carregadas, inclusive quando um pagamento libera limite em outro orçamento.

`getFinanceHistory` agrupa lançamentos ativos da família até o mês selecionado
em uma transação de leitura consistente. A comparação usa o mês de referência
imediatamente anterior, não o último mês cadastrado. Base zero usa diferença em
reais; ausência de histórico ou de entradas mostra um estado neutro. Percentuais
e totais usam centavos inteiros. Gráficos exibem até seis meses, mas o acumulado
de investimentos inclui todo o histórico anterior e representa aportes, sem
estimar rendimentos. Categorias arquivadas com gastos permanecem no gráfico.

A migration `20260928143000_activity_index` cria `entries_active_timeline_idx`
concorrentemente, sem bloquear gravações durante a construção. O índice cobre
família/mês e a ordenação por data decrescente (datas nulas por último), criação
e ID, apenas para linhas com `deleted_at IS NULL`. A definição fica em SQL porque
Prisma 6 não representa índice parcial e `NULLS LAST`; preserve-a em migrations
futuras. Os índices de totais, categorias, métodos e competências já existentes
são mantidos. A migration deve ser testada em uma branch Neon antes da aplicação
por Prisma Migrate com conexão direta.
