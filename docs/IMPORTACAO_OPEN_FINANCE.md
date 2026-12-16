# Importação Open Finance

A tela `/familias/[householdId]/importar` recebe um arquivo JSON normalizado com
dados exportados do Open Finance (hoje gerado a partir da Belvo), mostra uma
prévia e só grava depois da confirmação. OWNER e EDITOR podem importar. O link
fica em Ajustes, nos dois visuais (no novo, em **Nossa casa**).

Não é sincronização bancária: o aplicativo não guarda tokens nem acessa o banco.
O arquivo é preparado fora do aplicativo e enviado por uma pessoa da família, ou
entregue automaticamente na [caixa de entrada](#caixa-de-entrada-envio-automático).

## Formato (`financas-da-casa/open-finance`, versão 1)

O esquema executável está em `src/lib/finance/open-finance.ts`. Campos extras
são recusados; valores são strings com duas casas (`"1234.56"`), nunca números
com ponto flutuante. O arquivo tem no máximo 100 KB e 500 transações e **não deve
conter CPF/CNPJ, números de conta ou de cartão, tokens ou dados de terceiros**.

```json
{
  "format": "financas-da-casa/open-finance",
  "version": 1,
  "source": "belvo",
  "institution": "Banco Exemplo",
  "exportedAt": "2045-12-08T13:40:00-03:00",
  "cards": [{ "externalId": "card-1", "bankName": "Banco Exemplo", "name": "Cartão Exemplo", "limit": "3000.00", "closingDay": 20 }],
  "transactions": [
    { "externalId": "tx-1", "kind": "CASH", "date": "2045-11-24", "description": "Pix recebido", "amount": "1500.00", "direction": "INFLOW" },
    { "externalId": "tx-2", "kind": "CARD_PURCHASE", "cardExternalId": "card-1", "purchaseKey": "loja-2045-10-28-50.00-3",
      "installment": { "number": 2, "count": 3 }, "date": "2045-11-30", "description": "Loja", "amount": "50.00", "direction": "OUTFLOW" }
  ]
}
```

| `kind` | Efeito |
| --- | --- |
| `CASH` | entrada `INCOME`/`CASH` ou saída `EXPENSE`/`CASH` com categoria e método Débito |
| `CARD_PURCHASE` | compra no crédito (`CreditPurchase`), fora do fluxo de caixa |
| `CARD_PAYMENT` | ignorado: a fatura continua sendo paga em Cartões, evitando saída duplicada |
| `CARD_CREDIT` | ignorado: estornos e créditos no cartão |
| `INTERNAL` | ignorado: aplicações e resgates automáticos entre conta e investimento |

`category` é opcional e só é usada se o mês já tiver uma categoria ativa com esse
nome; Débito, Crédito, VA e VR nunca são escolhidos pelo arquivo.

## Regras

- **Competência:** cada linha entra no mês cujo período financeiro contém a data.
  Sem mês, mês fechado ou períodos sobrepostos, a linha é ignorada com o motivo
  na prévia. A importação nunca cria meses.
- **Parcelas:** o banco envia uma linha por parcela. Linhas com o mesmo
  `purchaseKey` são a mesma compra; a primeira importada cria uma compra com as
  parcelas restantes (`count − number + 1`) a partir da competência da linha, e
  as seguintes são ignoradas. Assim o limite usado conta só o que ainda falta.
- **Cartão:** na primeira importação a pessoa escolhe um cartão existente ou cria
  um novo; cartão novo exige dia de fechamento real (do arquivo ou da tela). O
  vínculo fica salvo e as próximas importações atualizam o limite.
- **Fatura paga:** compra que cairia em fatura já marcada como paga é ignorada.
- **Sem duplicidade:** `external_records` guarda `(família, source, externalId)`
  de cada lançamento, compra (por `purchaseKey`) e cartão. Reenviar o mesmo
  arquivo ou um período sobreposto não cria nada novo.
- **Atomicidade:** a confirmação refaz o plano dentro de uma transação
  Serializable, confere o hash SHA-256 do arquivo da prévia e registra auditoria
  por lançamento/compra/cartão e um evento `OPEN_FINANCE_IMPORTED`.

## Caixa de entrada (envio automático)

`/familias/[householdId]/caixa-de-entrada` recebe o mesmo formato sem que alguém
abra o aplicativo. Um remetente automático (por exemplo, uma tarefa agendada que
lê o Open Finance) faz:

```sh
curl -X POST https://<domínio>/api/caixa-de-entrada \
  -H "Authorization: Bearer fdc_…" -H "Content-Type: application/json" \
  --data @extrato.json
# {"received":9,"added":6,"known":0,"ignored":3}
```

- **Chaves:** só OWNER cria e revoga, na própria caixa de entrada (seção “Envio
  automático”). A chave aparece uma única vez; o banco guarda apenas o SHA-256
  (`inbox_tokens`). No máximo 5 ativas por família. A chave deixa de valer se for
  revogada ou se quem a criou deixar de ser OWNER. Ela só coloca itens na caixa:
  não lê dados nem lança nada.
- **Recebimento:** só `CASH` e `CARD_PURCHASE` entram (`inbox_items`); pagamentos
  de fatura, estornos e aplicações são contados em `ignored`. Itens já importados
  (`external_records`) ou já recebidos, lançados ou descartados não voltam
  (`known`), então reenviar um período sobreposto é seguro. Os cartões do arquivo
  ficam em `inbox_cards` com o limite mais recente. Nada financeiro é gravado; a
  auditoria `INBOX_RECEIVED` usa quem criou a chave como autor.
- **Revisão:** OWNER e EDITOR veem os pendentes com a mesma prévia da importação
  por arquivo (até 300 por vez, os mais antigos primeiro). **Lançar** reconstrói um
  arquivo com os pendentes e aplica as regras acima numa transação Serializable;
  lançados e linhas que o app já tem passam a `ACCEPTED`. Itens sem mês, de mês
  fechado, de fatura paga ou de cartão sem fechamento continuam pendentes com o
  motivo. **Descartar** marca `DISMISSED` e registra `INBOX_ITEM_DISMISSED`.
- O painel do mês mostra, nos dois visuais, um aviso com o número de pendentes e
  link para a caixa; Ajustes também tem o link.

## Limites atuais

O pagamento de fatura não é marcado automaticamente, porque o aplicativo calcula
fechamento e vencimento pelo dia de fechamento (vencimento = fechamento + 7 dias)
e as datas do banco podem ser diferentes. Categorias do banco não são criadas.
Não há desfazer em lote: lançamentos importados são excluídos como qualquer outro.
O aplicativo não busca dados no banco sozinho: algo externo precisa enviar o arquivo
para a caixa de entrada.
