# Guia global do Finanças da Casa

Este é o ponto de entrada para pessoas e agentes que vão manter o projeto. O
aplicativo é privado, em português, e organiza as finanças de uma família por
competência mensal. O usuário escolhe o período financeiro, registra dinheiro,
VA/VR e investimentos, acompanha cartões e paga faturas. Login Google exige
convite individual para entrar em uma família.

## Como ler esta documentação

| Se precisa de… | Leia |
| --- | --- |
| Orientações obrigatórias para agentes e coautoria | [`../AGENTS.md`](../AGENTS.md) |
| Invariantes, fórmulas e exemplos financeiros | [`REGRAS_FINANCEIRAS.md`](REGRAS_FINANCEIRAS.md) |
| Formato e regras da importação Open Finance | [`IMPORTACAO_OPEN_FINANCE.md`](IMPORTACAO_OPEN_FINANCE.md) |
| Caminhos do código, modelo relacional e transações | [`ARQUITETURA.md`](ARQUITETURA.md) |
| Rotas, dois visuais e critérios de UX | [`INTERFACE.md`](INTERFACE.md) |
| Coordenação, entrega e retomada entre agentes | [`COLABORACAO.md`](COLABORACAO.md) |
| Visão geral, arquitetura e decisões | [`../README.md`](../README.md) |
| Instalação e uso básico | [`USO.md`](USO.md) |
| Comandos, variáveis, testes e diagnóstico local | [`DESENVOLVIMENTO.md`](DESENVOLVIMENTO.md) |
| Segurança e operação | [`SEGURANCA.md`](SEGURANCA.md) |
| Migrações e publicação | [`DEPLOY.md`](DEPLOY.md) |
| Evidência da proposta visual implementada | [`IMPLEMENTACAO_VISUAL_PROGRESSO.md`](IMPLEMENTACAO_VISUAL_PROGRESSO.md) e [`capturas-visual/`](capturas-visual/) |

Em caso de divergência, confirme primeiro o comportamento no código e nos
testes, depois no `prisma/schema.prisma` **e nas migrations SQL** (há constraints e
índice parcial fora do schema), e atualize o texto. A proposta original guardada
em um caminho local fora do repositório é referência histórica; estas páginas e
as capturas versionadas precisam bastar para quem fizer um clone novo.

## Mapa rápido do produto

1. `/` consulta identidade e família: redireciona para `/entrar`, `/convite`,
   criação do primeiro mês ou o mês cadastrado mais recente.
2. `/familias/[householdId]/meses/[monthId]` é a área principal. A rota usa
   `?visao=resumo`, `?visao=atividade`, `?visao=cartoes` ou `?visao=ajustes`;
   sem parâmetro mostra a Visão do mês. No visual clássico, `cartoes` cai em
   Resumo, onde ficam os cartões.
3. Ajustes do visual novo usam `&secao=cartoes|periodo|categorias|metodos|casa`.
   Lançamento novo/edição, criação de mês, catálogo global, edição de categorias
   e métodos e convites possuem rotas próprias em `src/app/familias/`.
4. Cartão e compra parcelada comprometem limite; somente o pagamento da fatura
   entra como saída de caixa. A fatura tem fechamento e vencimento próprios.
5. A exportação CSV é um Route Handler autenticado. **Importação CSV foi removida
   da interface e das rotas**; adaptador e tabelas permanecem para preservar
   histórico legado. A importação de arquivos Open Finance, com prévia, fica em
   `/familias/[householdId]/importar` ([`IMPORTACAO_OPEN_FINANCE.md`](IMPORTACAO_OPEN_FINANCE.md)).
   A caixa de entrada `/familias/[householdId]/caixa-de-entrada` recebe o mesmo
   formato por `POST /api/caixa-de-entrada` (chave da família) e só lança após revisão.

## Stack e estrutura

- Next.js 16 App Router, React 19 e TypeScript; `src/app/` tem páginas, Server
  Actions e Route Handlers. Para APIs de Next, leia a documentação da versão
  instalada em `node_modules/next/dist/docs/` antes de editar.
- PostgreSQL com Prisma 6.19.3. `prisma/schema.prisma` modela as entidades;
  `prisma/migrations/` contém SQL de integridade, evolução e índices.
- Auth.js v5 com Google OIDC. `src/lib/auth/` verifica identidade, convite e
  associação; `src/auth.ts` configura o provedor.
- `src/server/finance/` guarda autorização de escrita, domínio financeiro,
  transações e auditoria; `src/lib/finance/` tem cálculos puros, parsers e
  view models. `src/components/finance/` renderiza as telas.
- `tests/data/` contém testes puros e integração PostgreSQL; `tests/e2e/` testa jornadas
  no Chromium; há cenários WebKit para responsividade e regras críticas.
- `.github/workflows/ci.yml` executa lint, tipos, Vitest, auditoria de
  dependências, build e Playwright em PostgreSQL descartável.

O caminho de uma mutação é **componente → Server Action → validação → contexto
autorizado → serviço financeiro → transação Prisma/auditoria → PostgreSQL**. A
camada de apresentação recebe DTOs com dinheiro em strings decimais. Não use
um estado visual como fonte de verdade financeira.

## Ambiente de desenvolvimento

Requisitos: Node.js 22 recomendado (`package.json` aceita 20.19 a 24.x), npm e
PostgreSQL 17 ou superior. Comece com `npm ci`, copie `.env.example` para
`.env.local`, configure **credenciais próprias de desenvolvimento**, execute
`npm run check:env` e `npm run db:generate`. O Prisma CLI não lê `.env.local`
sozinho; aplique as migrations no banco local com:

```sh
node --env-file=.env.local node_modules/prisma/build/index.js migrate deploy
npm run dev
```

`DATABASE_URL`, `AUTH_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID` e
`AUTH_GOOGLE_SECRET` são os valores essenciais. Para uma família inicial em
**banco vazio**, leia o bootstrap em `USO.md` e use `npm run db:seed:owner` uma
única vez. Não versione `.env.local`; não use credenciais ou dados de produção
para reproduzir telas.

Os comandos principais são `npm run lint`, `npm run typecheck`, `npm test`,
`npm run build` e `npm run test:e2e`. Integração/E2E exigem
`TEST_DATABASE_URL` apontando para PostgreSQL **local descartável** cujo nome
termina em `_test`. O Playwright usa `npm start` na porta 3100 e precisa de um
build prévio; instale o navegador com `npx playwright install chromium` quando
necessário. Consulte `USO.md` para a sequência e `playwright.config.ts` para a
guarda do banco. Não execute `prisma generate` simultaneamente com testes que
importam o client gerado.

## Onde começar uma mudança

| Mudança | Primeiro lugar para olhar | Verificação essencial |
| --- | --- | --- |
| Login, convite ou autorização | `src/auth.ts`, `src/lib/auth/`, `src/app/(auth)/` | testes de acesso e isolamento |
| Mês, salário, período | `src/server/finance/months.ts`, `period.ts` | `tests/data/financial-period.test.ts` |
| Lançamento, saldo, categorias | `entries.ts`, `catalog.ts`, `common.ts` | domínio/integração e saldo em dois fundos |
| Cartão, parcela, fatura | `credit-cards.ts`, `installments.ts`, `statements.ts` | `tests/data/credit.integration.test.ts` e `credit-statement.test.ts` |
| Gráficos, KPIs e comparação | `history.ts`, `src/lib/finance/analytics.ts` | `tests/data/analytics.test.ts` |
| Navegação e design | página do mês, `src/components/finance/`, CSS | E2E, Chromium/WebKit, larguras documentadas |
| Schema, índice ou migration | `prisma/schema.prisma`, `prisma/migrations/` | banco local migrado do zero e testes de integração |
| Publicação | `docs/DEPLOY.md`, `vercel.json`, CI | build, deploy e verificação do ambiente certo |

## Limites conhecidos

O app não consulta o banco sozinho nem há recorrência geral; a importação Open
Finance chega por arquivo ou pela caixa de entrada (enviada por um remetente
externo) e não marca faturas como pagas. O investimento registra
aporte, sem rendimento automático. A aplicação já persiste auditoria, mas não
oferece uma tela administrativa completa para consultá-la. Gestão de membros é
por convite; não há um painel completo para revogar ou alterar todos os papéis.
Meses antigos sem datas de período usam o calendário. Compras históricas sem
cartão não recebem um cartão inventado. `docs/IMPLEMENTACAO_VISUAL_PROGRESSO.md`
registra as diferenças intencionais entre a proposta visual e a aplicação real.

## Manutenção dos documentos

Atualize o documento junto com o código correspondente: regras e permissões em
`REGRAS_FINANCEIRAS.md`, módulos/schema em `ARQUITETURA.md`, telas/temas em
`INTERFACE.md`, comandos/variáveis em `DESENVOLVIMENTO.md` e mudanças de operação
em `DEPLOY.md` ou `SEGURANCA.md`. O plano inicial é histórico; não o use como
backlog atual. Notas de progresso devem distinguir trabalho concluído,
verificação realmente executada e próximo passo.
