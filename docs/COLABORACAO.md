# Colaboração entre usuário e agentes

O usuário define produto e prioridade. Agentes podem pesquisar, implementar,
revisar e testar em conjunto, mas o resultado é uma única mudança coerente,
revisável e rastreável. Estas orientações complementam `AGENTS.md`; não dão
permissão automática para publicar, migrar ou alterar dados reais.

## Ao assumir uma tarefa

1. Leia `AGENTS.md`, este guia e os documentos do domínio afetado. Faça
   `git status --short`, confira branch e commits recentes. Trate arquivos
   modificados por outra pessoa como trabalho em andamento.
2. Descreva a responsabilidade concreta de cada agente: arquivos ou módulo,
   interface esperada e verificação. Prefira tarefas independentes. Se duas
   tarefas tocam o mesmo arquivo, combine a ordem de integração antes de editar.
3. Para trabalho longo, registre objetivo, etapa concluída, arquivos alterados,
   testes executados, limitações e próximo passo em uma nota versionada de
   progresso. O arquivo de implementação visual é um exemplo, não um plano
   aberto obrigatório para toda tarefa.
4. Respeite decisões explícitas do usuário e o escopo autorizado na conversa.
   Mudanças de produto que afetam cálculo, permissões ou histórico precisam
   ser expostas com exemplos claros; escolhas normais de implementação podem
   ser resolvidas pelos agentes.

## Contratos de integração

- Uma tarefa de UI consome DTO/view model, sem gravar direto no banco.
  Alterações em DTO exigem combinar produtor (`src/server/finance/types.ts`
  ou serviço) e consumidores (`src/lib/finance/view-model.ts` e componentes).
- Uma tarefa de domínio preserva autorização, transação, auditoria, filtros de
  caixa e meses fechados. Ao mudar schema, inclua migration e teste em banco
  local novo. Não aplique migrations em Neon/produção para experimentar.
- Se um agente trabalha no visual clássico e outro no novo, ambos verificam
  componentes compartilhados, navegação e o interruptor. Mudança em
  `globals.css` pode afetar os dois; a maioria dos ajustes novos pertence ao
  CSS escopado do novo visual.
- Não formate o repositório inteiro nem remova arquivo de outra tarefa. Não
  faça rebase, reset, force-push ou merge em branch compartilhada sem combinar
  com quem a está usando. Revise o diff completo antes do commit.

## Entrega e handoff

Cada agente informa: **o que mudou, por que mudou, arquivos relevantes, testes
e resultado, riscos/pendências e estado do Git**. Inclua uma forma curta de
reproduzir o comportamento. Quem integra confere o conjunto, roda as
verificações adequadas e atualiza os documentos afetados; não basta somar
relatórios individuais. Commits feitos por agentes devem ter o trailer de
coautoria exato de `AGENTS.md`.

Para publicação, use `docs/DEPLOY.md`: confirme ambiente e banco, CI/build,
migrations necessárias, deploy e URL/estado finais. Uma implantação saudável
não prova sozinha o fluxo OAuth ou a interface autenticada; relate o que foi
verificado de fato. Dados de produção nunca devem entrar em testes, screenshots
ou artefatos versionados.

## Checklist de revisão por tipo de mudança

| Tipo | Perguntas de revisão |
| --- | --- |
| Financeiro | Competência, centavos, fundos, caixa vs crédito, limite, mês fechado e auditoria continuam corretos? |
| Autorização | Família/OWNER são verificados no servidor e dentro da transação? IDs de outra família são rejeitados? |
| Banco | A migration funciona em banco vazio e existente? Constraints/índices SQL fora do Prisma foram preservados? |
| UI | Ambos os visuais funcionam? Celular/iPad/desktop, foco e movimento reduzido foram conferidos? |
| Operação | Segredos ficam fora do diff? O deploy e as migrations usam o ambiente pretendido? Há rollback compatível? |

Quando um teste depende de credenciais indisponíveis, registre o limite e
continue com as verificações independentes. Não marque uma validação não
executada como aprovada.

## Modelo de nota para retomada

```text
Objetivo e pedido do usuário:
Branch / commit de base:
Responsável e escopo de arquivos:
Decisões combinadas com os demais agentes:
Concluído:
Verificação executada e resultados:
Pendências / dependências / limitações:
Próximo passo concreto:
Estado do Git e arquivos ainda não commitados:
```

Preencha com fatos e caminhos relativos ao repositório. Não inclua tokens,
sessões, dados financeiros reais ou autorização inferida fora da conversa.
