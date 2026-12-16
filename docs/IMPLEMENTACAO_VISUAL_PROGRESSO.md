# Proposta visual aprovada — progresso

Referência: a proposta visual aprovada, guardada fora do repositório (`IMPLEMENTACAO.md` e `todas-as-telas/`).
Branches: `feat/visual-proposta-aprovada` e `main`.

## Etapas

- [x] Conferir estado do Git, regras do projeto, protótipo e capturas em celular, iPad e desktop.
- [x] Base visual compartilhada, navegação e responsividade. O visual atual foi preservado como padrão, com alternância em Ajustes sem recarregar o documento.
- [x] Resumo e Visão do mês com dados reais, gráfico de evolução e barras percentuais.
- [x] Lançamentos, atividade, edição e parcelas: formulário focado, busca/filtros e componentes financeiros existentes.
- [x] Cartões, faturas e formulários: nova entrada em Ajustes, aba Faturas e pagamento testado no banco local.
- [x] Ajustes, períodos, categorias, métodos, acesso e estados vazios: lista de tarefas e vistas focadas, reaproveitando as ações reais.
- [x] Comparação visual em 320, 390, 768, 1440 e 1920 px; Chromium e WebKit. Ajustadas largura dos saldos, ordem mobile e campos de data.
- [x] Lint, tipos, build e testes; commit coautorado, push e deploy.

## Verificação concluída

- `npm run lint`, `npm run typecheck`, `npm run build` e `git diff --check`: aprovados.
- `TEST_DATABASE_URL=... npm test`: 64 testes aprovados, 1 caso explicitamente ignorado.
- Chromium: 16 cenários E2E aprovados; WebKit: 3 cenários novos aprovados, inclusive alternância visual e compra/fatura.
- Capturas: `docs/capturas-visual/chromium/` e `docs/capturas-visual/webkit/`. Conferidas contra Resumo, Mês, lançamento, Ajustes, Atividade, Cartões, acesso e estados do protótipo.
- Navegação do menu e troca de visual preservam o documento. O teste confere a ausência de rolagem horizontal nas cinco larguras e o alinhamento dos campos em 320 px.
- Commit de implementação `38240c7` enviado às duas branches com Iury Ravanello Nogueira como coautor. O GitHub registrou deploy Vercel `Production` para esse SHA em 29/09/2026, estado `success`. O deploy ficou protegido pelo login da Vercel.

## Decisões e diferenças

- O protótipo especifica a apresentação. Valores e transições financeiras vêm dos serviços e ações existentes.
- Comparações mensais existentes usam meses de referência completos; a interface não deve dizer “mesmo período”.
- O visual atual é o padrão para cada navegador. A preferência usa cookie local de um ano e pode ser alterada em Ajustes; a troca usa `router.refresh()` e preserva o documento.
- Os 41 itens do inventário são telas e estados. As ações de cartão, período, categorias e métodos usam seções focadas da mesma rota de Ajustes; faturas ficam em abas e os detalhes de parcelas na linha do tempo.
- A interface nova preenche a data de um novo lançamento com o dia atual, se ele estiver no período financeiro, ou com o primeiro dia do período. O campo continua editável.
- O bloco “Como você usou as entradas” e o resumo dos aportes acumulados permanecem abaixo da evolução para preservar os indicadores reais que já existiam.

## Mapeamento do inventário

| Grupo do protótipo | Fluxo real |
| --- | --- |
| Resumo, mês, atividade | `?visao=resumo`, mês principal, `?visao=atividade` |
| Novo lançamento, crédito, entrada, investimento | `/lancamentos/novo`, com seletores e campos condicionais |
| Detalhe, edição e compra parcelada | Linha do tempo com progresso, `/lancamentos/[entryId]/editar` |
| Cartões, cartão, faturas, estados pago/aberto | `?visao=cartoes`, abas Limites/Faturas, detalhes e checkbox de pagamento |
| Novo/editar cartão | `?visao=ajustes&secao=cartoes`, formulários existentes |
| Ajustes, período, novo mês | Índice `?visao=ajustes`, `secao=periodo`, `/meses/novo` |
| Categorias do mês, catálogo, novo/editar | `secao=categorias`, `/categorias`, formulários e rotas de edição |
| Métodos, novo/editar | `secao=metodos`, formulário e rota de edição |
| Exportar, família, convidar, convite criado | `secao=casa`, exportação CSV de saída, `/convites` |
| Entrar, aceitar convite | `/entrar` com OAuth real, `/convite` com código real |
| Primeiro mês, vazios, fechado, inválido, erro | Estados das páginas e componentes reais correspondentes |

## Estado

Implementação concluída e publicada. Revisar este arquivo e as capturas antes de ajustes futuros.
