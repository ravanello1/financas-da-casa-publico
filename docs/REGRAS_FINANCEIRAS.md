# Regras financeiras e invariantes

Este documento descreve o comportamento que a interface e os serviços devem
preservar. As funções em `src/server/finance/` e `src/lib/finance/` e seus testes
são a referência executável para casos de borda.

## Competência, período e data real

- `Month.year/month` identifica a **competência**. `periodStart` e `periodEnd`
  são datas inclusivas e podem atravessar meses do calendário. Quando ambos
  são nulos, vale o mês calendário. O sistema valida que o fim não antecede o
  início; atualmente **não impede sobreposição** entre períodos de competências
  diferentes. Não presuma exclusividade das datas ao criar relatórios.
- A competência de um lançamento é seu `monthId`, não a data `occurredOn`.
  Mudar o período ou excluir um salário não move lançamentos já associados.
  Datas reais fora do período podem ser informadas; a UI sinaliza a diferença.
- Exemplo: competência **outubro** configurada de **25/09 a 24/10** aceita um
  salário recebido em 25/09 e uma conta de outubro paga nessa data. Ajustar o
  fim para 23/10 não reclassifica os registros.
- O salário pode definir o início do período na mesma transação da entrada.
  Meses fechados bloqueiam alterações até reabertura pelo OWNER.

## Valores, fundos e saldos

O banco usa `NUMERIC(14,2)` e a aplicação usa `bigint` em centavos para somas,
totais e porcentagens. Formulários aceitam moeda brasileira; DTOs expõem strings
decimais como `"125.50"`. Não use `number` ou float para calcular dinheiro.

| Lançamento | Origem/destino | Efeito no saldo do mês |
| --- | --- | --- |
| `INCOME` em `CASH` | salário ou outra entrada | soma ao dinheiro |
| `INCOME` em `VA` ou `VR` | benefício | soma ao respectivo benefício |
| `EXPENSE` em `CASH` | débito ou pagamento de fatura | subtrai do dinheiro |
| `EXPENSE` em `VA` ou `VR` | gasto do benefício | subtrai do respectivo benefício |
| `INVESTMENT` | apenas `CASH` | subtrai do dinheiro; aparece como investimento, sem duplicar saída por categoria |

Saldo de dinheiro = entradas `CASH` − saídas de caixa `CASH` − investimentos.
Saldo de benefícios = entradas `VA` + `VR` − saídas `VA` − `VR`. Os saldos são
do mês selecionado, **sem transporte automático** do mês anterior. Salário e
outras entradas aparecem juntos no KPI de dinheiro. Comparações do Resumo usam
o mês de referência imediatamente anterior, quando existe; representam meses
completos. Evolução de investimentos representa aportes acumulados, não valor de
mercado ou rendimento.

As categorias iniciais são Débito, Crédito, VA e VR. O catálogo global fornece
padrões; `MonthCategory` guarda o snapshot de nome e previsão da competência.
Renomear ou arquivar um padrão não reescreve meses anteriores. Uma categoria
arquivada com gastos continua nos históricos e gráficos.
Os nomes padrão Débito, Crédito, VA e VR são protegidos contra renomeação.
Métodos já usados em mês fechado também não podem ser renomeados. Categoria,
método e origem do saldo são conceitos distintos; não derive todas as regras
apenas do rótulo mostrado na tela.

## Compras no crédito, limite e parcelas

- Cada cartão tem banco, nome opcional, cor, limite e dia de fechamento de 1 a
  31. Em mês curto, o fechamento cai no último dia existente. O vencimento é
  **sete dias corridos** após o fechamento. As datas de fatura já criada são
  snapshots: editar o cartão não as recalcula.
- O valor digitado na compra é **o valor de uma parcela**. Há de 1 a 120
  parcelas. Total da compra = valor da parcela × quantidade, calculado em
  centavos. A primeira parcela pertence à competência escolhida; as demais
  avançam mês a mês. Todas as obrigações ficam no banco mesmo que o orçamento
  dos meses futuros ainda não exista; criar/reabrir o mês materializa a linha
  visível, sem criar meses automaticamente.
- O limite usado soma **todas as parcelas ativas não pagas**, inclusive as
  futuras e as que ainda não têm mês criado. Limite disponível = limite
  cadastrado − limite usado. A barra e a cor são apresentação desses dados.
  O cadastro atual não recusa uma compra por ultrapassar o limite; o disponível
  pode ficar negativo. Não transforme o KPI em bloqueio sem uma decisão de produto.
- Uma compra até o fechamento entra na fatura daquele ciclo; depois dele, na
  próxima. A compra/parcelas são compromissos e **não são saídas de caixa**.
  `cashFlowWhere` em `src/server/finance/common.ts` é o filtro compartilhado
  que evita contá-las em saldos, gráficos e histórico de caixa.

Exemplo: compra de 3 × R$ 100 em cartão de limite R$ 1.000. Ao registrar a
compra, o limite usado passa a R$ 300 e o disponível a R$ 700; a saída de caixa
é R$ 0. Após pagar uma fatura de R$ 100, uma única saída de R$ 100 aparece na
competência escolhida para o pagamento, o usado cai para R$ 200 e o disponível
sobe para R$ 800. As duas parcelas seguintes continuam comprometidas.

## Pagamento de fatura

- Marcar **Fatura paga** requer mês financeiro aberto e data real de pagamento.
  A operação cria ou restaura uma única `Entry` de saída `CASH`, marca a fatura
  e suas parcelas como pagas e libera exatamente o valor pago. Tudo ocorre na
  mesma transação com auditoria. Marcar novamente é idempotente.
- Desmarcar remove logicamente a saída e reabre as obrigações, voltando a
  consumir limite. O mês da saída original também precisa estar aberto. Não é
  permitido editar ou excluir essa saída como lançamento comum.
- Nova compra em fatura já paga exige desfazer o pagamento antes. Parcelas
  excluídas não renascem ao reabrir um mês. Pagamentos históricos sem fatura
  permanecem no histórico conforme o filtro legado.
- No mês de cada compra, a UI mostra número da parcela, total contratado e
  quanto foi pago até essa competência; o progresso vem dos pagamentos da
  fatura, não da simples existência da parcela.

## Importação Open Finance

Arquivos importados seguem as mesmas regras: entradas e saídas no débito entram
na competência cujo período contém a data; compras no cartão são compromissos,
fora do caixa; pagamentos de fatura, estornos e aplicações automáticas não são
importados. Meses fechados e faturas pagas não recebem linhas. A caixa de
entrada recebe movimentações automaticamente, mas só lança depois da confirmação
de OWNER ou EDITOR, com as mesmas regras. Detalhes e
exemplos em [`IMPORTACAO_OPEN_FINANCE.md`](IMPORTACAO_OPEN_FINANCE.md).

## Integridade, autorização e histórico

Cada leitura e escrita financeira é limitada à família autorizada; a associação
é revalidada dentro das transações de escrita. FKs compostas impedem referências
entre famílias. Escritas usam isolamento `Serializable`, repetem conflitos
`P2034` com limite e registram `AuditEvent` na mesma transação. Exclusão de
lançamento é lógica; mês fechado impede alterações. Fechar/reabrir mês requer
OWNER. A exportação CSV é somente de saída; arquivos CSV importados no passado
mantêm sua origem histórica, mas não existe nova importação CSV na interface.

Ao alterar qualquer uma dessas regras, adicione um caso de domínio ou
integração que teste o efeito no saldo, no limite, na competência e na auditoria.
Para faturas, teste também repetição e reversão do pagamento.

## Papéis da família

| Operação | OWNER | EDITOR |
| --- | --- | --- |
| Consultar meses, resumos e exportar | sim | sim |
| Criar mês; alterar período/lançamentos em mês aberto | sim | sim |
| Cadastrar/editar categorias, métodos e cartões | sim | sim |
| Pagar/desfazer fatura respeitando meses abertos | sim | sim |
| Aplicar categoria global em lote aos meses abertos | sim | não |
| Fechar/reabrir mês; criar/listar convites | sim | não |

Ocultar um botão não substitui o controle no servidor. Aplique os papéis nos
serviços e nas ações, preservando os testes de acesso entre famílias.
