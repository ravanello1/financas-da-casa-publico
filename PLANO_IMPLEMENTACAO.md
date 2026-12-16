# Plano de implementação — financeiro doméstico

> Documento histórico do planejamento inicial. A importação CSV foi removida,
> cartões/parcelas/faturas já foram implementados e a organização do código
> evoluiu. Para atuar no projeto atual, leia [AGENTS.md](AGENTS.md) e o
> [Guia global](docs/GUIA_GLOBAL.md). As regras abaixo não substituem a
> [documentação financeira atual](docs/REGRAS_FINANCEIRAS.md).

## 1. Objetivo e decisões iniciais

Construir um sistema privado para uma família, com interface React e aplicação Next.js (App Router, TypeScript) na Vercel. Cada mês terá lançamentos, previsões por categoria, totais calculados e histórico consultável. Categorias podem vir de um catálogo global da família ou existir somente em um mês.

**Entrega inicial (MVP):** autenticação e acesso por família; meses; entradas e saídas individuais; métodos de pagamento; categorias globais e mensais; valores previstos; painel e histórico; importação assistida do CSV; exportação; trilha de alterações; implantação com ambientes separados. Parcelamentos, conexão bancária, transferências entre contas e recorrência automática de lançamentos ficam para uma etapa posterior, pois o CSV não define suas regras.

**Decisões adotadas:**

1. O mês de competência será escolhido na importação. Datas embutidas nas descrições não serão interpretadas automaticamente.
2. `Saldo` significa resultado dos lançamentos do mês (`entradas − saídas`), não saldo bancário acumulado. Saldo inicial e transferências podem ser adicionados depois se necessários.
3. Categoria global vale para meses novos e pode ser aplicada em lote aos meses **abertos** existentes. Meses fechados preservam a configuração histórica; para alterá-los, o responsável precisa reabrir o mês, com registro da ação.
4. Para o MVP, acesso por convite e login com OAuth via Auth.js. O provedor de identidade escolhido é Google; não permitir cadastro público irrestrito.

## 2. Leitura do CSV e regras de importação

Fonte: template CSV fornecido pelo usuário. Seus dados financeiros ficam fora do repositório. O formato tem seções posicionais e não é uma tabela única de lançamentos.

| Área do CSV | Significado | Destino |
| --- | --- | --- |
| Colunas B/D, linhas 10–11 | Duas entradas com descrição e valor | Dois lançamentos de entrada |
| Colunas H–K, linhas 5–15 | Categoria, método, previsto, gasto | Categoria mensal e, se `Valor gasto > 0`, um lançamento de saída por linha |
| Colunas B/D/E, linhas 19–23 | Resumo de saídas por método | Somente conciliação, sem criar novos lançamentos |
| Célula de saldo, totais e porcentagens | Resultados da planilha | Somente conciliação, calculados de novo no sistema |

Categorias repetidas produzem lançamentos distintos associados à mesma categoria mensal. Previsões sem gastos produzem apenas o orçamento; valores zerados não criam lançamentos. O método de pagamento é lido da coluna própria.

**Controle obrigatório da importação:** conciliar os totais de entradas, saídas, saldo e percentual declarados no próprio arquivo. Uma divergência impede a confirmação. A importação mostra prévia e usa hash do arquivo + linha + coluna para identificar a origem. A primeira versão aceita o template conhecido; mapeamento manual ficará para evolução posterior.

Valores `R$ 1.234,56` serão convertidos para `NUMERIC(14,2)` sem `float` JavaScript. Porcentagens são derivadas, nunca importadas como fatos. Linhas vazias e zeros de fórmulas não criam lançamentos. A data de um lançamento importado pode ficar vazia quando o arquivo só fornece descrição; novos lançamentos manuais exigem data.

## 3. Regras de negócio

1. A família possui membros com papéis `OWNER` e `EDITOR`; todas as consultas e alterações verificam vínculo com a família.
2. Existe no máximo um registro de mês por `(família, ano, mês)`. O mês pode estar `ABERTO` ou `FECHADO`.
3. Lançamentos guardam valor positivo e tipo `ENTRADA` ou `SAÍDA`. Saídas exigem categoria do próprio mês e método de pagamento; entradas usam descrição e podem não ter categoria no MVP.
4. O usuário atribui explicitamente o mês do lançamento. A data da operação pode divergir do mês escolhido, com aviso visual, para contemplar receitas recebidas antes do mês planejado.
5. `Total entradas = Σ entradas`; `total saídas = Σ saídas`; `saldo do mês = entradas − saídas`; `uso da renda = saídas / entradas`, exibido como “sem base” quando entradas forem zero.
6. `Gasto por categoria = Σ saídas da categoria`; `previsto` é um valor separado. Previsão nunca reduz saldo. Gráficos e percentuais usam lançamentos reais.
7. Criar um mês copia, em uma transação, o catálogo global ativo para categorias mensais com nome e previsão daquele momento. A categoria mensal pode ser editada sem alterar o catálogo.
8. Criar uma categoria só neste mês não gera item global. Criar no catálogo global a disponibiliza para meses futuros; aplicar aos meses abertos existentes é uma operação explícita, com prévia de conflitos e auditoria.
9. Editar ou excluir um lançamento recalcula os totais; exclusão lógica preserva auditoria. Um mês fechado é somente leitura até reabertura autorizada.
10. Os métodos do resumo da planilha (`Débito`, `Crédito`, `Nubank`, `Inter`, `Boleto`) serão cadastrados como opções distintas inicialmente. Nenhuma hierarquia de cartão/banco será presumida a partir desse CSV.

## 4. Arquitetura e responsabilidades

**Pilha proposta:** Next.js App Router + React + TypeScript; PostgreSQL gerenciado via integração de armazenamento da Vercel (por exemplo, Neon); Prisma ORM e migrações versionadas; Auth.js para login; Zod para validação de fronteira; testes com Vitest e Playwright. Fixar versões no lockfile e revisar compatibilidade no início da implementação. A Vercel oferece PostgreSQL por integrações do Marketplace, e recomenda conexão com pooling em ambiente serverless ([documentação](https://vercel.com/docs/marketplace-storage)).

```text
src/
  app/                         rotas, páginas, layouts, Server Actions e Route Handlers
  components/                  componentes reutilizáveis de interface
  modules/finance/domain/      entidades, regras e cálculos puros
  modules/finance/application/ casos de uso e contratos de repositório
  modules/finance/infra/       Prisma, importador CSV, integração de identidade
  modules/finance/ui/          formulários, tabelas, painéis e estados de tela
  lib/                         autenticação, validação e formatação compartilhadas
prisma/                        schema e migrações
tests/                         testes unitários, integração e jornada
docs/                          decisões de arquitetura e diagrama atualizado
```

**Fluxo:** página React → Server Action/Route Handler → validação e autorização → caso de uso → repositório → PostgreSQL. Leitura de páginas feita em Server Components diretamente pela camada de aplicação; componentes cliente ficam para formulários, filtros e interações. Server Actions servem às mutações da interface; Route Handlers servem à importação, exportação e eventuais integrações. O Next.js recomenda validar autorização em cada Server Function, pois elas recebem requisições diretas, e centralizar acesso seguro aos dados ([mutações](https://nextjs.org/docs/app/getting-started/mutating-data), [autenticação](https://nextjs.org/docs/app/guides/authentication)).

**Aplicação objetiva dos princípios:**

- **GRASP:** a interface controla a interação; casos de uso coordenam operações; o cálculo do resumo pertence ao domínio que conhece os lançamentos; cada módulo tem alta coesão e baixo acoplamento.
- **SOLID:** funções pequenas com uma responsabilidade; dependência da aplicação em contratos de repositório; validação, importação e persistência são componentes separados. Criar interfaces apenas onde há fronteira real, sem abstrações por arquivo.
- **GoF:** Adapter para isolar o formato peculiar do CSV; Strategy somente quando houver um segundo formato de importação ou política realmente variável. A criação do mês fica em uma fábrica simples do domínio, sem hierarquia artificial de classes.
- **Clean Code:** nomes do domínio em um vocabulário consistente, funções que expressem regras, erros de negócio explícitos, transações atômicas e testes de comportamento. Evitar lógica financeira em componentes React e em `route.ts`.

## 5. Modelo relacional e formas normais

```mermaid
erDiagram
    HOUSEHOLDS ||--o{ HOUSEHOLD_MEMBERS : possui
    HOUSEHOLDS ||--o{ HOUSEHOLD_INVITES : convida
    USERS ||--o{ HOUSEHOLD_MEMBERS : participa
    HOUSEHOLDS ||--o{ MONTHS : organiza
    HOUSEHOLDS ||--o{ GLOBAL_CATEGORIES : define
    HOUSEHOLDS ||--o{ PAYMENT_METHODS : define
    MONTHS ||--o{ MONTH_CATEGORIES : possui
    GLOBAL_CATEGORIES o|--o{ MONTH_CATEGORIES : origina
    MONTHS ||--o{ ENTRIES : registra
    MONTH_CATEGORIES o|--o{ ENTRIES : classifica
    PAYMENT_METHODS o|--o{ ENTRIES : paga
    HOUSEHOLDS ||--o{ IMPORT_BATCHES : importa
    MONTHS ||--o{ IMPORT_BATCHES : recebe
    IMPORT_BATCHES ||--o{ IMPORT_ROWS : contem
    ENTRIES o|--o| IMPORT_ROWS : provem
    HOUSEHOLDS ||--o{ AUDIT_EVENTS : registra
    USERS ||--o{ AUDIT_EVENTS : executa

    HOUSEHOLDS {
      uuid id PK
      text name
      char currency
      text timezone
    }
    USERS {
      uuid id PK
      text auth_subject UK
      text email
    }
    HOUSEHOLD_MEMBERS {
      uuid household_id PK,FK
      uuid user_id PK,FK
      text role
    }
    HOUSEHOLD_INVITES {
      uuid id PK
      uuid household_id FK
      text email
      text role
      text token_hash
      timestamptz expires_at
      timestamptz accepted_at
    }
    MONTHS {
      uuid id PK
      uuid household_id FK
      smallint year
      smallint month
      text status
      timestamptz closed_at
    }
    GLOBAL_CATEGORIES {
      uuid id PK
      uuid household_id FK
      text name
      numeric default_expected
      boolean active
    }
    MONTH_CATEGORIES {
      uuid id PK
      uuid month_id FK
      uuid global_category_id FK
      text name_snapshot
      numeric expected_amount
      int position
    }
    PAYMENT_METHODS {
      uuid id PK
      uuid household_id FK
      text name
      boolean active
    }
    ENTRIES {
      uuid id PK
      uuid month_id FK
      uuid month_category_id FK
      uuid payment_method_id FK
      text kind
      text description
      date occurred_on
      numeric amount
      timestamptz deleted_at
    }
    IMPORT_BATCHES {
      uuid id PK
      uuid household_id FK
      uuid month_id FK
      text file_hash
      text filename
    }
    IMPORT_ROWS {
      uuid id PK
      uuid import_batch_id FK
      int source_row
      uuid entry_id FK
      text status
    }
    AUDIT_EVENTS {
      uuid id PK
      uuid household_id FK
      uuid actor_user_id FK
      text action
      timestamptz occurred_at
    }
```

`ENTRIES.month_category_id` e `payment_method_id` são nulos apenas quando o tipo e a regra de negócio permitirem (por exemplo, entrada). `GLOBAL_CATEGORIES` é o modelo reutilizável; `MONTH_CATEGORIES` é a instância histórica. Uma categoria local tem `global_category_id = NULL`. `USERS.auth_subject` identifica a conta no provedor OAuth escolhido; se forem aceitos vários provedores, criar uma tabela separada de identidades `(provider, subject, user_id)`. Os campos completos de auditoria, origem, datas de criação/edição e identidade serão definidos na migração.

**Restrições e índices essenciais:** `UNIQUE(household_id, year, month)`; mês entre 1 e 12; valor de lançamento > 0; previsto ≥ 0; `UNIQUE(month_id, global_category_id)` quando houver vínculo global; `UNIQUE(import_batch_id, source_row)`; hash único por família/mês para impedir importação duplicada; índices nos filtros por mês/tipo, mês/categoria, mês/método e data. Garantir por chave composta ou verificação transacional que categoria e método usados pertençam ao mesmo mês/família do lançamento. Impedir exclusão física de categorias já usadas; arquivá-las.

**Normalização:**

- **1FN:** um lançamento por linha, valores atômicos; gastos repetidos não são colunas extras nem uma célula agregada.
- **2FN:** atributos de associação, como previsão e nome daquele mês, pertencem à categoria mensal; valores padrão pertencem à categoria global.
- **3FN:** nomes de método e família não se repetem em cada lançamento; totais, saldo e porcentagens são consultas calculadas, evitando dependência transitiva e inconsistência de atualização.
- O `name_snapshot` da categoria mensal é um fato temporal daquele mês, deliberado para preservar história. Metadados brutos de auditoria/importação podem usar JSONB fora do núcleo financeiro normalizado, se houver necessidade comprovada.

## 6. Sequência de implementação

| Ordem | Etapa | Trabalho e entrega verificável |
| --- | --- | --- |
| 0 | Fechar regras | Confirmar significado de mês/saldo, papéis, provedor de login e política de categorias globais; registrar decisões em `docs/adr/`. |
| 1 | Inicializar projeto | Criar repositório Git e Next.js com TypeScript, lint/format, aliases, scripts, `.env.example`, proteção de segredos e README com execução local. |
| 2 | Infraestrutura de dados | Provisionar PostgreSQL de desenvolvimento e preview; definir modelo, constraints, migração inicial e dados de exemplo não reais. Aplicar migrações localmente e documentar diagrama. |
| 3 | Autenticação e acesso | Implementar login, associação família/usuário e papéis; negar acesso sem vínculo; testar acesso cruzado a meses, lançamentos e exportações. |
| 4 | Núcleo do mês | Criar/listar/fechar/reabrir meses; fábrica de mês que copia categorias globais; garantir operação atômica e mês único. |
| 5 | Cadastros | CRUD de categorias globais, categorias mensais e métodos; prévia de aplicação global a meses abertos; comportamento de edição local. |
| 6 | Lançamentos | CRUD de entradas e saídas com validação, confirmação de exclusão, auditoria e recálculo; estado vazio e mensagens acessíveis. |
| 7 | Painel e histórico | Visão de mês com entradas, saídas, saldo, previsto × gasto por categoria, distribuição por método e navegação entre meses. |
| 8 | Importador do CSV | Parser posicional versionado, prévia, mapeamento, conciliação, importação transacional e idempotente; relatório de linhas ignoradas ou conflitantes. |
| 9 | Exportação e qualidade | Exportar mês em formato tabular; testes de regras, banco e fluxos de usuário; acessibilidade, responsividade e desempenho. |
| 10 | Preview na Vercel | Conectar Git, criar projeto, configurar segredos de preview, banco isolado e domínio de autenticação; validar importação e navegação com dados de teste. |
| 11 | Produção | Provisionar banco de produção, backup e restauração; aplicar migrações; publicar versão validada, importar CSV real e conferir os quatro totais de controle. |
| 12 | Operação | Monitorar erros, testar restauração periodicamente, revisar permissões, custos e atualizações das dependências. |

## 7. Testes e critérios de aceite

- **Domínio:** cálculo exato com decimais, renda zero, exclusão/edição, orçamento sem gasto, mês fechado, categoria local/global e criação de mês sem duplicações.
- **Integração:** restrições e transações do PostgreSQL; autorização em cada caso de uso; importação repetida do mesmo arquivo; falha no meio da importação sem dados parciais.
- **Ponta a ponta:** login → criar mês → registrar entrada/saída → alterar previsão → consultar histórico → importar CSV → exportar. Testar em tela pequena e desktop, teclado e estados de erro.
- **Aceite do CSV:** gastos repetidos são preservados, previsões sem gasto não viram saídas e todos os totais conciliam com os controles presentes no arquivo.
- **Segurança:** nenhum usuário de outra família consegue ler, editar, importar ou exportar dados por URL ou por chamada direta da ação. Segredos não entram no repositório; logs não exibem valores financeiros nem conteúdo do CSV.

## 8. Implantação na Vercel, em ordem

1. Criar repositório remoto e vincular à Vercel. Branches de trabalho terão deployments de Preview; a branch de produção terá o deployment final ([fluxo Git da Vercel](https://vercel.com/docs/git)).
2. Provisionar PostgreSQL via Marketplace, com recursos separados para Preview e Produção. Selecionar região próxima à aplicação, conexão com pooling e política de backup/restauração compatível com o plano contratado ([armazenamento](https://vercel.com/docs/marketplace-storage)). Nunca apontar Preview ao banco real de produção.
3. Configurar URLs de banco, autenticação e OAuth por ambiente, como variáveis de ambiente sensíveis; registrar nomes em `.env.example`, sem valores. Conferir domínios/callbacks do provedor em Preview e Produção ([variáveis por ambiente](https://vercel.com/docs/environment-variables/manage-across-environments)).
4. CI em cada alteração: instalação determinística, verificação de tipos, lint, testes, build e migrações de Preview no banco de Preview. Testes de ponta a ponta rodam contra o deployment de Preview.
5. Versionar migrações e aplicá-las em uma etapa controlada do pipeline, **fora do build da Vercel**. Usar migrações compatíveis com a versão anterior da aplicação quando a troca de código e banco não for simultânea; nunca usar reset/push destrutivo em produção ([migrações Prisma](https://docs.prisma.io/docs/orm/prisma-client/deployment/deploy-database-changes-with-prisma-migrate)).
6. Para lançamento controlado, configurar deploy de produção em estado *staged* sem atribuição automática do domínio: executar migração de produção, gerar build de produção, fazer testes rápidos no deployment staged e promovê-lo. O rollback de código não desfaz migrações; por isso as migrações devem ser reversíveis por nova migração ou compatíveis com o código anterior ([promoção na Vercel](https://vercel.com/docs/deployments/promoting-a-deployment)).
7. Após a promoção, importar o arquivo real pela interface, verificar os controles, restringir quem pode acessar o deployment e registrar procedimento de restauração. Configurar domínio próprio se desejado e alertas para erros de função/banco.

## 9. Evoluções após o MVP

Contas e saldo inicial; transferências que não contam como despesa; cartões com fatura, parcelas e instituição; recorrência de lançamentos; regras de categorização; importação de extratos bancários; metas/reservas (caso `Porquinho` represente poupança); relatórios anuais. Cada evolução precisa de regra própria e migração de banco, sem reinterpretar silenciosamente o histórico importado.
