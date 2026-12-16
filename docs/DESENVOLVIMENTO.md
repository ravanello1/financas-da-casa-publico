# Desenvolvimento e verificação

Use este guia depois de ler `AGENTS.md` e `GUIA_GLOBAL.md`. Os comandos devem
ser executados na raiz do repositório. A fonte dos scripts é `package.json`;
versões instaladas vêm do lockfile. Node.js 22 é o ambiente usado no CI.

## Scripts disponíveis

| Comando | Uso |
| --- | --- |
| `npm ci` | instala as versões do lockfile |
| `npm run dev` | servidor de desenvolvimento Next.js, normalmente porta 3000 |
| `npm run build` | gera Prisma Client e compila a aplicação |
| `npm start` | serve o build já criado |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript sem emissão |
| `npm test` | Vitest; integração só roda com `TEST_DATABASE_URL` |
| `npm run test:e2e` | Playwright, usando build e PostgreSQL local descartável |
| `npm run db:generate` | atualiza Prisma Client após instalar/mudar schema |
| `npm run db:migrate:dev` | cria/aplica migration no banco de desenvolvimento |
| `npm run db:migrate:deploy` | aplica migrations pendentes sem criar novas |
| `npm run db:seed:owner` | bootstrap único da primeira família em banco vazio |
| `npm run check:env` | valida presença/formato das variáveis; não prova conexão externa |

O Prisma CLI não carrega `.env.local` automaticamente. Para aplicar migrations
com esse arquivo sem imprimir os valores, use:

```sh
node --env-file=.env.local node_modules/prisma/build/index.js migrate deploy
```

Next.js lê `.env.local` normalmente. Os scripts de seed e verificação do
ambiente também o carregam explicitamente.

## Variáveis

| Variável | Propósito |
| --- | --- |
| `DATABASE_URL` | PostgreSQL do ambiente da aplicação; runtime pode usar pooling |
| `AUTH_URL` | URL estável do ambiente, compatível com o callback Google |
| `AUTH_SECRET` | segredo de sessão do ambiente, com pelo menos 32 caracteres aleatórios |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | cliente OAuth Web do Google |
| `BOOTSTRAP_HOUSEHOLD_NAME`, `BOOTSTRAP_OWNER_EMAIL` | primeira família e destinatário OWNER |
| `BOOTSTRAP_INVITE_TOKEN`, `BOOTSTRAP_INVITE_TTL_HOURS` | convite inicial temporário; TTL padrão 24h |
| `TEST_DATABASE_URL` | banco local descartável terminado em `_test`, para integração/E2E |
| `TEST_BROWSER_PATH` | caminho opcional do executável do navegador no Playwright |
| `LEGACY_CSV_SAMPLE` | CSV local opcional para teste legado, nunca versionado |

Use `.env.example` como modelo, com suas próprias credenciais locais. Migrations
externas devem usar conexão direta e o ambiente autorizado; não há uma variável
`DIRECT_URL` configurada no schema atual. Não copie segredos de produção para
testes. OAuth exige callback exato `/api/auth/callback/google` e convite válido
para o e-mail da conta.

## Testes com PostgreSQL local

Crie um banco descartável com nome terminado em `_test`. Os testes rejeitam
hosts externos; `localhost` e `127.0.0.1` são aceitos. A URL abaixo é um exemplo,
ajuste apenas para o seu PostgreSQL local:

```sh
export TEST_DATABASE_URL='postgresql://test:senha-local@127.0.0.1:5432/finance_test'
DATABASE_URL="$TEST_DATABASE_URL" npm run db:generate
DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate:deploy
npm run lint
npm run typecheck
npm test
DATABASE_URL="$TEST_DATABASE_URL" npm run build
npx playwright install chromium
npm run test:e2e
```

Para WebKit, instale-o com `npx playwright install webkit` e execute
`npm run test:e2e -- --browser=webkit`. As dependências do sistema do navegador
precisam estar disponíveis; o CI instala Chromium com `--with-deps`. A
configuração usa um worker, inicia `npm start` em `127.0.0.1:3100` e define
credenciais OAuth/segredo locais de teste. Os testes criam dados sintéticos e
assinam sessões no próprio processo; a aplicação não tem rota de bypass de
autenticação. Consentimento Google real é verificado separadamente no ambiente
configurado.

Sem `TEST_DATABASE_URL`, Vitest ignora as suites de integração. O teste de CSV
real também é ignorado sem `LEGACY_CSV_SAMPLE`. Relate esses casos; não considere
uma execução somente de funções puras como prova da integração financeira.
Playwright exige a URL de teste desde a leitura da configuração. Não gere o
Prisma Client em paralelo com suites que o estão importando.

## Verificação proporcional à alteração

- Documentação: confira os caminhos, links locais, exemplos contra o código e
  `git diff --check`. Não é necessário reconstruir a aplicação por mudar texto.
- Cálculo ou validação: rode os testes do domínio afetado e tipos/lint; mudanças
  persistentes precisam de integração local com migrations aplicadas.
- UI ou navegação: build e testes E2E pertinentes, comparação visual nos dois
  temas e larguras de `INTERFACE.md`. Use Chromium e WebKit nos fluxos móveis.
- Schema/migration: teste aplicação em banco novo e compatibilidade da evolução,
  confira constraints SQL fora do Prisma e rode a integração afetada.

O workflow `Verify` em `.github/workflows/ci.yml` roda PostgreSQL 17, lint,
tipos, Vitest, `npm audit --omit=dev --audit-level=high`, build e E2E Chromium.
As capturas versionadas são evidência da implementação visual; resultados,
traces e relatórios temporários de execução permanecem fora do Git.

## Diagnóstico local

| Sintoma | Primeiro diagnóstico |
| --- | --- |
| Login indisponível | `npm run check:env`; cliente Google, callback e ambiente corretos |
| Login funciona mas não há acesso | convite/e-mail e associação à família em `src/lib/auth/` |
| Prisma não conecta ou não encontra tabela | banco/ambiente corretos, migrations e client gerado |
| Teste recusou URL | host local e nome `_test`; não contorne essa guarda |
| Playwright não inicia | build existente, porta 3100 e navegador/dependências instalados |
| Valor duplicado no caixa após crédito | filtro `cashFlowWhere` e pagamento único da fatura |
| Visual novo não aparece | interruptor em Ajustes e cookie `financas_visual` do navegador |

Consulte apenas os dados necessários ao diagnóstico e não imprima credenciais.
Problemas em produção seguem o procedimento de `SEGURANCA.md` e `DEPLOY.md`.
