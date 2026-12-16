# Interface, navegação e identidade visual

Há dois visuais sobre os **mesmos serviços e dados**. `classic` é o padrão para
um navegador novo; o interruptor em Ajustes grava `financas_visual=new|classic`
por um ano. `src/app/layout.tsx` coloca o valor em `html[data-visual]`; a página
do mês escolhe `FinanceDashboard` ou `LegacyFinanceDashboard`. A troca atualiza
a árvore React com `router.refresh()` sem recarregar o documento. Preserve a
opção de voltar ao visual clássico ao evoluir a interface nova.

## Rotas e componentes

| Tela/ação | Rota ou parâmetro | Componente/arquivo principal |
| --- | --- | --- |
| Resumo | mês + `?visao=resumo` | `summary-overview.tsx`, `evolution-panel.tsx` |
| Visão do mês | rota do mês, sem `visao` | `monthly-overview.tsx`, `category-budget.tsx` |
| Atividade e parcelas | mês + `?visao=atividade` | `entry-timeline.tsx`, `installment-details.tsx` |
| Cartões e faturas (novo visual) | mês + `?visao=cartoes` | `credit-card-overview.tsx`, `credit-card-tabs.tsx` |
| Ajustes | mês + `?visao=ajustes` e opcional `secao` | `settings-panel.tsx`, `visual-preference.tsx` |
| Novo/editar lançamento | `/lancamentos/novo` ou `/lancamentos/[entryId]/editar` sob o mês | `forms.tsx` e páginas correspondentes |
| Mês novo; catálogo; métodos; convites | rotas próprias em `src/app/familias/` | páginas e ações correspondentes |
| Importar do banco (Open Finance) | `/familias/[householdId]/importar?voltar=…`, link em Ajustes nos dois visuais | `open-finance-import.tsx` |
| Caixa de entrada do banco | `/familias/[householdId]/caixa-de-entrada?voltar=…`, aviso no painel do mês e link em Ajustes nos dois visuais | `bank-inbox.tsx`, `inbox-tokens.tsx` |
| Login e convite | `/entrar`, `/convite` | `src/app/(auth)/` |

`src/app/familias/[householdId]/meses/[monthId]/page.tsx` é o orquestrador do
painel: autoriza a família, busca resumo e dados necessários à visão em paralelo,
converte DTOs para view models e vincula Server Actions. Evite colocar cálculos
financeiros no JSX. `NavigationLink` usa `next/link` e cancela um clique que
levaria à página já aberta; preserve a navegação cliente sem recarga total.

## Identidade do visual novo

- Papel `#f7f6f0`, texto `#243b33`, verde `#244e3c`, divisórias `#dedfd5`.
  A fonte local é Montserrat com fallback local Roboto. Os ícones são SVGs de
  `src/components/finance/icons.tsx`, não emojis dependentes do aparelho.
- Use cartões sobretudo para saldos e limites; o restante usa listas, respiro e
  divisórias. No Resumo, mostre evolução, porcentagens e comparações com rótulos
  claros. Gráficos não devem sugerir rendimento de investimento ou comparação
  parcial quando os dados representam aportes e meses completos.
- No celular, a navegação inferior é fixa: **Resumo, Mês atual, +, Atividade,
  Ajustes**. A Visão do mês tem os dois saldos na mesma linha e, abaixo,
  investimento à esquerda com entradas/saídas empilhadas à direita. O menu
  lateral organiza a navegação em telas largas; iPad adapta as colunas.
- O mês selecionado fica junto ao título. O dropdown mostra meses cadastrados
  e acesso à criação de mês; clique fora deve fechá-lo. Lançamento novo é uma
  tela focada, sem bloco duplicado de ações rápidas.
- Formulários devem manter rótulos, erro e foco visíveis, inclusive em 320 px,
  teclado virtual e áreas seguras. Modais e dropdowns devem responder a teclado,
  Escape e clique fora quando aplicável. Animações são suaves e respeitam
  `prefers-reduced-motion`.

`src/app/globals.css` contém a base e o visual clássico. O novo visual está
majoritariamente em `src/app/visual-refresh.css`, escopado por
`html[data-visual="new"]`. Compartilhar um componente pode afetar ambos os
temas; confira os dois antes de concluir. A foto do gatinho é
`public/images/cat-header.jpg`.

## Ícone e instalação no celular

O favicon e os ícones de instalação usam a imagem do gatinho “Casa dos Bobs”
fornecida pelo usuário. `src/app/favicon.ico` contém tamanhos de 16, 32 e 48 px;
`src/app/apple-icon.png` tem 180 px para a tela inicial do iPhone/iPad.
`public/icons/casa-dos-bobs-{192,512}.png` atende ao manifesto
`src/app/manifest.ts`, servido automaticamente em `/manifest.webmanifest`.
As imagens preservam a arte completa, sem distorção.

O manifesto abre o aplicativo em modo `standalone`, começando em `/`, que
mantém o redirecionamento de autenticação existente. O layout também declara
o modo webapp para dispositivos Apple. A configuração é compartilhada pelos
dois visuais. Não há suporte offline. Após publicar, adicione o site à tela
inicial pelo navegador; atalhos antigos podem precisar ser removidos e
adicionados novamente para atualizar o ícone.

## Referências e revisão visual

As capturas versionadas em `docs/capturas-visual/chromium/` e `webkit/` cobrem
Resumo, Visão do mês, lançamento, atividade, cartões, Ajustes, acesso e estados
vazios/fechados. O mapeamento e as diferenças intencionais estão em
`IMPLEMENTACAO_VISUAL_PROGRESSO.md`. A galeria original de 41 telas/estados
vive fora deste repositório no workspace do autor; **não é necessária** para
entender os fluxos reais. Números e ações simulados nessa galeria nunca são
fonte das regras financeiras.

Para mudanças visuais relevantes, compare no navegador em 320, 390, 768,
1440 e 1920 px, além de tamanhos intermediários. Confirme ausência de rolagem
horizontal, textos não cortados, ordem dos KPIs, estabilidade do menu inferior,
foco/teclado e legibilidade no Chromium e no WebKit para fluxos móveis. Execute
`npm run test:e2e` depois do build e use dados sintéticos locais.
