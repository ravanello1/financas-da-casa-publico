# Publicação na Vercel

## Ordem de implantação

1. Publicar o código em repositório privado no GitHub. Não incluir `.env`, CSV real, resultados de testes ou `docs/private`.
2. Importar o repositório na Vercel como **Next.js**, diretório raiz `.`, Node.js 22, instalação `npm ci` e build `npm run build`. O arquivo `vercel.json` contém esses comandos.
3. Configurar um PostgreSQL gerenciado, por exemplo Neon no Marketplace. Selecionar uma região próxima das funções. Criar banco próprio para preview e outro para produção.
4. Definir por ambiente: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` e `AUTH_URL`. Gerar um AUTH_SECRET diferente e aleatório em cada ambiente. Marcar segredos como sensíveis. O Google usa callback `${AUTH_URL}/api/auth/callback/google`, com URL exata e estável.
5. Com a credencial de migração do banco correto no ambiente de uma estação/CI confiável, executar `npm run db:migrate:deploy`. Não executar migração de produção automaticamente em todo build de preview.
6. Criar a primeira família em banco vazio pelo script `prisma/seed.mjs`, informando nome, e-mail Google do responsável e um token aleatório através de variáveis de ambiente. Nunca colocar o token em comando público, descrição de PR ou log. O script local `npm run db:seed:owner` lê `.env.local`.
7. Publicar uma prévia, verificar login Google, convite, lançamentos, período financeiro, saldos de dinheiro e VA/VR, investimento, Resumo, Atividade e Ajustes, saída e nova entrada. Confirmar que um segundo usuário sem convite não consegue acessar os dados.
8. Configurar permissões do banco, backup, alertas e WAF conforme `SEGURANCA.md`. Confirmar que nenhum preview acessa produção.
9. Publicar/promover produção, verificar status READY, HTTPS, redirecionamento OAuth, cabeçalhos, permissões e persistência após novo login. Remover as variáveis temporárias de bootstrap.
10. Configurar proteção da branch principal e exigir o workflow `Verify` para alterações futuras. A integração Git da Vercel cuida dos deploys; conferir os gates da conta para impedir promoção antes do CI.

## Comandos locais

```sh
npm ci
npm run db:generate
npm run lint
npm run typecheck
npm test
npm run build
```

O CI disponibiliza PostgreSQL descartável e executa integração e Playwright com dados sintéticos. Nunca compartilhar `AUTH_SECRET` de produção com os testes. O bootstrap falha se já existir uma família; convites posteriores são criados pela tela do OWNER.

## Migrações existentes

`prisma/migrations/` contém a criação inicial e as evoluções de período
financeiro, investimento, saldos/catálogo, índice da atividade, cartões/parcelas
e faturas. Aplique **todas as pendentes**, na ordem do Prisma, com
`npm run db:migrate:deploy` e `DATABASE_URL` apontando para o banco do ambiente
correto. O build da Vercel gera o Prisma Client, mas não aplica migrações.
Use conexão direta do banco para migrations e teste primeiro em uma branch Neon
ou banco de homologação. A migração do índice parcial usa SQL específico do
PostgreSQL. As migrations preservam histórico e snapshots; não execute o
bootstrap de primeira família em banco existente.

## Rollback

A migration `20261209120000_bank_inbox` cria as tabelas da caixa de entrada, que o
painel do mês consulta: aplique-a no banco do ambiente **antes** de publicar o código
que a usa, senão o painel falha. Ela só adiciona tabelas e não altera dados existentes.

Guardar a URL e o commit da última implantação saudável. Um rollback de aplicação na Vercel não desfaz migrações. Mudanças futuras de banco devem seguir expansão compatível → migração de dados → remoção em uma entrega posterior. Restauração de backup exige plano separado e validação do ponto de recuperação.

## Pendências dependentes de conta

Instalar conectores não cria automaticamente cliente OAuth, banco ou variáveis do projeto. Sem configuração completa, o site mostra que o acesso está sendo preparado e mantém o login indisponível. Isso permite publicar o código e uma prévia sem habilitar cadastros ou expor dados.
