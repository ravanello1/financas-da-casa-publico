# Uso, instalação e verificação

Guia prático do Finanças da Casa. A visão de arquitetura e as decisões estão no
[README](../README.md).

Aplicação privada de finanças domésticas em Next.js 16, React 19, TypeScript, PostgreSQL e Prisma. Login Google por Auth.js e acesso individual por convite.

## Funcionalidades

- Histórico por mês, entradas, saídas, investimentos e previsões por categoria.
- Cartões de crédito com banco, apelido, limite e cor da barra; Resumo com limite gasto/disponível e detalhes por cartão e categoria em modal.
- Compras no crédito em até 120 parcelas: valor da parcela, total da compra, progresso de pagamento e geração nos meses existentes ou criados posteriormente.
- Criação de categoria na tela de lançamento, mantendo os demais campos preenchidos.
- Mês financeiro com início e término ajustáveis ao salário, mantendo a data real de cada lançamento.
- Categorias principais Débito, Crédito, VA e VR, com previsões mensais independentes.
- Visão mensal com KPIs empilhados, navegação por setas e saldos separados de dinheiro e benefícios.
- Visão do mês com calendário, Resumo com gráficos e comparações, Atividade em linha do tempo e Ajustes com categorias, período, convites, exportação e saída.
- Navegação inferior em celular e iPad: Resumo, Mês atual, novo lançamento, Atividade e Ajustes. No celular, saldos juntos e investimento ao lado de entradas/saídas empilhadas.
- Gráficos interativos de entradas/saídas, aportes acumulados e percentuais por categoria, com estados vazios e comparações apenas quando existe o mês anterior.
- Carregamento antecipado das telas do menu, consultas independentes em paralelo e dados carregados conforme a tela. A sessão é deduplicada apenas dentro de cada renderização; mutações invalidam o cache de navegação.
- Índice parcial da linha do tempo, criado por migration SQL, para buscar lançamentos ativos por família/mês e ordená-los por data.
- Fechamento e reabertura pelo responsável; meses fechados bloqueiam alterações.
- Exportação CSV, exclusão lógica e auditoria das alterações.
- Importação de extratos Open Finance por arquivo JSON, com prévia, competência pelo período financeiro, compras parceladas no cartão e sem duplicidade.
- Convites vinculados ao e-mail Google, com validade de 24 horas e uso único.
- Interface em português, adaptada a computador e celular.
- Dois visuais sobre os mesmos dados: o clássico continua padrão e o novo pode
  ser ativado ou desativado em Ajustes, sem recarregar o documento.

## Ambiente local

Ao criar um mês, escolha a competência e ajuste o início para a data do salário.
Por exemplo, outubro pode abranger 25/09 a 24/10. O término sugerido é o dia
anterior ao pagamento do mês seguinte, mas pode ser ajustado para salários que
variam entre os dias 24 e 25. Em meses existentes, use **Ajustar período**.
Ao cadastrar ou editar uma entrada, a opção **Usar este recebimento como início
do mês financeiro** salva o salário e o início do ciclo na mesma transação.
Se o término já foi configurado e continua válido, ele é preservado.

Lançamentos contam na competência em que foram cadastrados, mesmo quando a
data real pertence a outro mês ou está fora do período (nesse caso, a tela avisa).
Ajustar o período ou excluir o salário não transfere lançamentos entre meses.
Meses fechados só podem ser ajustados após reabertura. Meses anteriores sem
configuração continuam usando o calendário, sem alteração de seu histórico.

Em entradas, selecione **Destino da entrada**: salário/outras entradas, VA ou VR.
Gastos em Débito e pagamentos de fatura descontam do dinheiro disponível; gastos em VA e VR
descontam dos benefícios. O tipo **Investimento** registra uma reserva/aporte e
desconta do dinheiro, sem somá-lo novamente às saídas por categoria. Os saldos
são do mês selecionado, sem transporte automático do saldo do mês anterior.
As migrações arquivam as opções antigas, preservando os lançamentos e os meses
fechados, e criam as quatro opções nos meses abertos. A criação de meses também
prepara esse catálogo para famílias novas. A importação CSV foi removida da
interface e das rotas; os registros de importações anteriores são preservados.
Extratos do banco podem ser importados por arquivo Open Finance em **Ajustes →
Importar do banco**, com prévia e sem duplicar, ou chegar sozinhos na **caixa de
entrada do banco**, enviados por um remetente automático e lançados após revisão
(veja `docs/IMPORTACAO_OPEN_FINANCE.md`).

Em **Ajustes → Cartão de Crédito**, cadastre os bancos, limites, cores e o dia
de fechamento (1 a 31). O vencimento ocorre **7 dias corridos após o fechamento**;
em meses curtos, o fechamento usa o último dia disponível. Compras até o dia
do fechamento entram nessa fatura; compras posteriores entram na seguinte.
As datas de faturas já geradas são preservadas ao editar o cartão. Cartões
anteriores à migration precisam ter o fechamento informado, sem data inventada.

No novo lançamento, escolha **Método → Crédito**, o cartão, o valor de **uma
parcela** e a quantidade. O total é calculado exatamente em centavos e consome
o limite. Compras e parcelas **não entram nas saídas**: elas compõem as faturas.
Nenhum orçamento mensal é criado automaticamente. As obrigações e faturas
futuras ficam no banco; meses abertos recebem os registros de suas parcelas,
e meses fechados os recebem apenas ao reabrir.

No Resumo e em Ajustes, abra **Cartão de Crédito → Faturas**. Selecione o cartão
e a fatura, confira as compras e informe a data real do pagamento. Marcar
**Fatura paga** registra uma única saída no mês financeiro selecionado e libera
o limite pelo valor pago, mantendo as parcelas futuras reservadas. Desmarcar
desfaz essa saída e volta a comprometer o limite. Repetir a marcação não duplica
o pagamento; meses fechados bloqueiam alterações, inclusive desfazer pagamentos.

Na Visão do mês e na Atividade, cada compra mostra parcela atual, total e quanto
foi pago até aquela competência. O progresso é atualizado pelo pagamento da
fatura, sem somar a compra novamente nas saídas. Pagamentos automáticos de
fatura são gerenciados nessa aba, em vez de editados como lançamentos comuns.
Os limites no Resumo são atuais e incluem parcelas futuras ainda não pagas,
mesmo sem um mês cadastrado. Os detalhes por categoria usam o mês selecionado.
Excluir uma parcela remove apenas essa obrigação. O valor, o cartão e a
quantidade da compra original são preservados na edição de uma parcela.
Lançamentos antigos não recebem cartões inventados: podem ser vinculados
individualmente a um cartão como parcela única, passando a ser pagos pela fatura.
Pagamentos antigos de parcelas sem fatura continuam no histórico. A exportação
identifica registros de compras como `COMPRA_CREDITO`, separados das saídas.

Use Node.js 22 e PostgreSQL 17 ou posterior. Os testes locais também foram executados com Node 20.19 e PostgreSQL 18.

1. Execute `npm ci`.
2. Copie `.env.example` para `.env.local` e preencha suas próprias credenciais. Não versione esse arquivo.
3. Execute `npm run check:env` e `npm run db:generate`.
4. Aplique as migrações no banco de desenvolvimento:

   ```sh
   node --env-file=.env.local node_modules/prisma/build/index.js migrate deploy
   ```

5. Configure `BOOTSTRAP_OWNER_EMAIL`, o nome da família e um token aleatório local de pelo menos 32 caracteres. Execute `npm run db:seed:owner` uma única vez em um banco vazio.
6. Execute `npm run dev`, entre com a conta Google indicada e use o código na página `/convite`.
7. Remova `BOOTSTRAP_INVITE_TOKEN` do arquivo após aceitar o convite.

As ferramentas Prisma não carregam `.env.local` automaticamente. O comando acima carrega esse arquivo explicitamente. Na Vercel, configure as variáveis no projeto.

## Google OAuth

Crie um cliente **Aplicativo da Web** no Google Cloud, configure o consentimento e cadastre exatamente estes callbacks:

- Local: `http://localhost:3000/api/auth/callback/google`.
- Produção: `https://SEU-DOMINIO/api/auth/callback/google`.
- Homologação: URL HTTPS estável própria, com banco e segredo independentes.

Use `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_SECRET` e `AUTH_URL` no ambiente correspondente. Não use prefixo `NEXT_PUBLIC_` para credenciais. O login Google não concede acesso automaticamente: é necessário um convite válido para aquele e-mail. [Documentação do provedor](https://authjs.dev/getting-started/providers/google).

## Verificação

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm audit --omit=dev
```

Para integração e navegador, configure `TEST_DATABASE_URL` com um banco **local descartável** cujo nome termine em `_test`. Aplique as migrações nesse banco, execute `npm test`, instale Chromium com `npx playwright install chromium` e execute `npm run test:e2e` após o build. Os testes inserem dados fictícios no banco indicado. A configuração rejeita URLs externas e nomes diferentes de `_test`.

O teste opcional `LEGACY_CSV_SAMPLE` lê um CSV local sem incorporá-lo ao repositório. O CI usa exclusivamente dados sintéticos. As sessões de teste são assinadas pelo processo de testes com um segredo local; a aplicação não contém login alternativo nem rota de bypass. O consentimento real no Google precisa de credenciais configuradas e verificação no ambiente publicado.

## Limites desta versão

O CSV exportado inclui competência, data real, origem do saldo e período financeiro.
Lançamentos antigos sem origem informada usam dinheiro por padrão; podem ser
reclassificados individualmente em meses abertos. Datas ausentes do histórico
continuam vazias até serem informadas pelo usuário.

Não há sincronização bancária ou recorrência geral. A auditoria já é persistida; sua consulta administrativa e a gestão completa de membros ainda não possuem telas. Categorias arquivadas preservam o histórico. Métodos usados em meses fechados não podem ser renomeados.

## Documentação

- [Guia global e mapa do projeto](GUIA_GLOBAL.md)
- [Desenvolvimento, variáveis e testes](DESENVOLVIMENTO.md)
- [Regras financeiras e exemplos](REGRAS_FINANCEIRAS.md)
- [Arquitetura e modelo relacional](ARQUITETURA.md)
- [Interface, navegação e identidade visual](INTERFACE.md)
- [Colaboração e handoff entre agentes](COLABORACAO.md)
- [Como contribuir](../CONTRIBUTING.md)
- [Instruções obrigatórias para agentes](../AGENTS.md)
- [Segurança e operação](SEGURANCA.md)
- [Publicação na Vercel](DEPLOY.md)
- [Progresso e capturas da implementação visual](IMPLEMENTACAO_VISUAL_PROGRESSO.md)
- [Plano inicial — histórico](../PLANO_IMPLEMENTACAO.md)
