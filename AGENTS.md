<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Coautoria dos commits

Por solicitação do usuário, todos os commits feitos por agentes neste projeto devem incluir este trailer na mensagem:

```text
Co-authored-by: Iury Ravanello Nogueira <115492427+ravanello1@users.noreply.github.com>
```

Mantenha essa coautoria também nos commits de documentação e nos commits emendados.

## Ponto de entrada para agentes

Leia [docs/GUIA_GLOBAL.md](docs/GUIA_GLOBAL.md) antes de alterar o projeto. Use
[docs/REGRAS_FINANCEIRAS.md](docs/REGRAS_FINANCEIRAS.md) para invariantes,
[docs/INTERFACE.md](docs/INTERFACE.md) para navegação e os dois visuais e
[docs/COLABORACAO.md](docs/COLABORACAO.md) para coordenar mudanças com outras
pessoas e agentes. O código, o schema Prisma e as migrations são a referência
executável quando uma descrição divergir da implementação. Corrija a
documentação no mesmo trabalho que mudar o comportamento.

## Regras de trabalho

- Antes de editar, consulte `git status`, leia as instruções da versão instalada
  do Next.js e identifique quais arquivos outra pessoa ou agente está alterando.
  Não sobrescreva trabalho alheio nem faça `reset`, `clean` ou `pull` destrutivo.
- Preserve autorização por família, meses fechados, auditoria e a separação entre
  compras no crédito, faturas pagas e fluxo de caixa. Valores monetários devem
  ser calculados em centavos inteiros; o banco usa `NUMERIC(14,2)`.
- Testes de integração e navegador usam exclusivamente PostgreSQL local
  descartável com nome terminado em `_test`. Nunca aponte testes, seed ou
  migrations experimentais para Neon/produção. Não exponha `.env.local`, tokens,
  convites ou dados reais em logs, capturas ou commits.
- O visual `classic` continua padrão; `new` é selecionado pelo cookie
  `financas_visual`. Mudanças visuais devem considerar ambos, celular, iPad,
  desktop, teclado e movimento reduzido. Consulte as capturas em
  `docs/capturas-visual/`.
- Execute verificações proporcionais à mudança. Para regras financeiras, inclua
  testes de domínio/integração; para fluxo visual, confira no navegador.
  Documente comandos, resultados e limites da verificação na entrega.
- Combine escopo e propriedade dos arquivos com os demais agentes antes de
  editar em paralelo. Compartilhe interfaces e achados; integre e revise o
  resultado antes de commitar. Não publique nem migre um ambiente externo fora
  do escopo autorizado pela tarefa.
