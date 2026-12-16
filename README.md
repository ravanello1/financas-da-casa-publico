# Finanças da Casa

Aplicação web privada para uma família controlar o próprio dinheiro mês a mês.
Registra entradas, gastos, vale-alimentação e vale-refeição, investimentos,
cartões de crédito e compras parceladas, e importa extratos do banco pelo Open
Finance. O acesso é por login Google com convite individual.

Este repositório é a cópia pública do código, publicada com um histórico novo
para não expor dados reais da família. O desenvolvimento acontece num
repositório privado.

Este README explica como o sistema foi desenhado e por quê. Para instalar,
usar e testar, veja [docs/USO.md](docs/USO.md). Para o mapa completo da
documentação, veja [docs/GUIA_GLOBAL.md](docs/GUIA_GLOBAL.md).

## O problema e as restrições

O mês financeiro de uma casa não segue o calendário: ele vai de um salário ao
outro. Uma compra no cartão não é uma saída de dinheiro no dia em que acontece,
e sim um compromisso que vira saída quando a fatura é paga. Planilhas costumam
misturar essas coisas, e o saldo deixa de bater.

As restrições que guiaram o desenho:

- Poucos usuários e dados sensíveis. É uma família, não um SaaS. Não há
  problema de escala, mas um erro de cálculo ou um vazamento custa caro.
- Correção acima de tudo. O saldo precisa bater sempre, com histórico que
  não muda depois que o mês é fechado.
- Manutenção por uma pessoa e por agentes de IA. O código e a documentação
  precisam deixar claro onde cada regra mora, para que qualquer mudança possa
  ser feita sem quebrar as outras.

## Visão geral da arquitetura

É um monolito em Next.js 16 (App Router) com PostgreSQL. Não há API separada:
as telas chamam Server Actions, que passam pelas mesmas camadas até o banco.

```mermaid
flowchart LR
  U[Navegador] -->|HTTPS| P[proxy.ts<br/>CSP com nonce]
  P --> A[Server Components<br/>e Server Actions]
  G[Google OIDC] -.login.-> A
  A --> V[Validação<br/>de fronteira]
  V --> C[Contexto autorizado<br/>família e papel]
  C --> S[Serviços financeiros<br/>src/server/finance]
  S --> DB[(PostgreSQL)]
  B[Remetente externo<br/>Open Finance] -->|POST com chave<br/>da família| I[Caixa de entrada]
  I --> S
```

Toda escrita segue o mesmo caminho: componente, Server Action, validação,
contexto autorizado, serviço financeiro e transação no PostgreSQL com auditoria.
O que muda de uma funcionalidade para outra é só o serviço no fim da fila.

O código se divide em três partes com papéis diferentes:

| Pasta | Papel |
|---|---|
| `src/server/finance/` | Regras do domínio, transações e auditoria. É o único lugar que grava. |
| `src/lib/finance/` | Funções puras: cálculos, parsers e conversão para a tela. Testáveis sem banco. |
| `src/components/` | Interface. Recebe dados prontos e nunca calcula dinheiro. |

## Decisões e seus custos

### Dinheiro em centavos inteiros

O banco guarda `NUMERIC(14,2)` e o código calcula em `bigint` de centavos. A
tela recebe strings como `"125.50"`, nunca números de ponto flutuante. Assim
somas, parcelas e porcentagens nunca acumulam erro de arredondamento.

O custo é disciplina: toda conversão acontece na borda, e um `number` usado para
dinheiro em qualquer ponto é tratado como bug.

### Competência separada da data real

Cada lançamento pertence a um mês financeiro (a competência), definido no
momento do cadastro, e guarda também a data real em que aconteceu. O mês pode
começar no dia do salário, por exemplo de 25/09 a 24/10.

Isso permite que um salário recebido em setembro sustente as contas de outubro
sem truques. O custo é que ajustar o período depois não move lançamentos
antigos, e o sistema ainda não impede que dois meses tenham períodos
sobrepostos. Relatórios não podem presumir que as datas sejam exclusivas.

### Compra no crédito não é saída de caixa

Uma compra parcelada gera todas as parcelas no banco de uma vez, mesmo para
meses que ainda não existem, e consome o limite do cartão. Só o pagamento da
fatura vira uma saída de dinheiro. Um único filtro compartilhado
(`cashFlowWhere`) garante que resumo, gráficos e histórico nunca contem a mesma
compra duas vezes.

O ganho é um saldo que bate com o extrato do banco. O custo é um modelo mais
rico (compra, parcela, fatura e pagamento são tabelas diferentes) e regras de
reversão: desmarcar uma fatura paga precisa reabrir exatamente as parcelas que
ela tinha liberado.

### Meses fechados e histórico imutável

O responsável pela família pode fechar um mês. A partir daí nenhuma escrita é
aceita até a reabertura. Nome e previsão de cada categoria ficam copiados no
mês (snapshot), então renomear uma categoria hoje não reescreve o passado.
Exclusões são lógicas e toda alteração gera um evento de auditoria na mesma
transação.

O custo é armazenamento duplicado de propósito e mais cuidado nas migrations,
que precisam preservar os snapshots.

### Transações Serializable com nova tentativa

Escritas rodam com isolamento Serializable. Se duas pessoas da família gravarem
ao mesmo tempo e o PostgreSQL detectar conflito, a operação é repetida até cinco
vezes, com espera crescente. Leituras de resumo usam Repeatable Read, para que
os números de uma tela venham do mesmo instante.

Com poucos usuários, conflitos são raros e o custo de desempenho é desprezível.
Em troca, nenhum saldo depende de sorte na ordem das requisições.

### Integridade também no banco

As regras mais importantes não dependem só do código. Chaves estrangeiras
compostas impedem que um lançamento aponte para o mês de outra família, e
CHECKs validam parcelas, ciclos de fatura e valores. Algumas dessas regras, e um
índice parcial para a linha do tempo, ficam em SQL nas migrations porque o
Prisma não consegue expressá-las.

O custo é que o schema do Prisma deixa de ser a fonte única: quem muda o banco
precisa olhar também as migrations.

### Prisma direto nos serviços, sem camada de repositório

Os serviços usam o Prisma diretamente, sem uma arquitetura hexagonal completa.
Só existe um banco e trocar de ORM não está no horizonte, então essa camada
extra custaria mais do que entregaria. O acoplamento fica explícito e concentrado em
`src/server/finance/` e `src/lib/prisma.ts`. Se um dia for preciso trocar, é ali
que se mexe.

### Autorização no servidor, a cada operação

A sessão do Auth.js carrega só a identidade. O papel da pessoa (responsável ou
editor) e a família a que pertence são lidos do banco a cada operação, e
conferidos de novo dentro da transação de escrita. Tirar alguém da família
corta o acesso na próxima requisição, mesmo com a sessão ainda válida.

Isso custa uma consulta a mais por requisição, aceitável para o volume do app.

### Open Finance por arquivo, sem tokens bancários

A importação usa um JSON normalizado, com prévia antes de gravar, e uma tabela
de registros externos para nunca importar a mesma transação duas vezes. O
arquivo chega por upload ou é enviado para uma caixa de entrada autenticada por
uma chave da família, guardada só como hash. Nada é lançado sem que alguém da
família revise.

A decisão mais importante aqui foi o que não fazer: o app não guarda credenciais
do banco nem sincroniza sozinho. Perdemos automação total e ganhamos uma
superfície de ataque bem menor.

### Dois visuais sobre os mesmos dados

Um redesenho completo foi entregue sem substituir o visual antigo. Um cookie
escolhe qual dos dois renderizar, e a troca acontece sem recarregar a página.
Como os dois consomem os mesmos serviços e os mesmos dados prontos para a tela,
nenhuma regra financeira foi duplicada.

O custo é manter duas árvores de componentes enquanto as duas existirem.

## Segurança

O modelo parte do princípio de que identidade Google não é autorização.

- Convites têm 32 bytes aleatórios, valem 24 horas, são de uso único e ficam no
  banco só como hash.
- CSP com nonce por resposta, sem scripts externos, mais `frame-ancestors 'none'`
  e `nosniff`.
- Exportação CSV protegida contra injeção de fórmulas em planilhas.
- Nenhum segredo em variável `NEXT_PUBLIC_`, e testes nunca apontam para o banco
  real.

Detalhes e regras propostas de WAF em [docs/SEGURANCA.md](docs/SEGURANCA.md).

## Como a qualidade é garantida

- Testes puros para cálculos, períodos, parcelas e parsers.
- Testes de integração contra um PostgreSQL de verdade, porque as regras
  dependem de transações, constraints e estado acumulado. Um dublê não provaria
  nada. O banco de teste precisa terminar em `_test`, e a configuração recusa
  qualquer outro.
- Testes de navegador com Playwright, no Chromium e em cenários WebKit para
  as telas de celular.
- CI em todo push: lint, tipos, testes, auditoria de dependências, build e
  Playwright com PostgreSQL descartável.

## Limites conhecidos

- Não há sincronização bancária automática nem lançamentos recorrentes.
- Investimentos registram aportes, não rendimento.
- A auditoria é gravada, mas ainda não tem tela de consulta.
- A gestão de membros é por convite, sem painel completo para revogar papéis.
- Períodos de meses diferentes podem se sobrepor.

## Stack

Next.js 16, React 19, TypeScript, PostgreSQL (Neon), Prisma 6, Auth.js v5 com
Google, Zod, Vitest, Playwright, GitHub Actions e Vercel.

## Documentação

| Assunto | Documento |
|---|---|
| Mapa geral para pessoas e agentes | [docs/GUIA_GLOBAL.md](docs/GUIA_GLOBAL.md) |
| Instalação, uso e verificação | [docs/USO.md](docs/USO.md) |
| Regras financeiras com exemplos | [docs/REGRAS_FINANCEIRAS.md](docs/REGRAS_FINANCEIRAS.md) |
| Módulos, modelo relacional e concorrência | [docs/ARQUITETURA.md](docs/ARQUITETURA.md) |
| Formato da importação Open Finance | [docs/IMPORTACAO_OPEN_FINANCE.md](docs/IMPORTACAO_OPEN_FINANCE.md) |
| Telas e os dois visuais | [docs/INTERFACE.md](docs/INTERFACE.md) |
| Segurança e operação | [docs/SEGURANCA.md](docs/SEGURANCA.md) |
| Publicação e migrations | [docs/DEPLOY.md](docs/DEPLOY.md) |
| Como trabalhar junto com agentes | [docs/COLABORACAO.md](docs/COLABORACAO.md) |
