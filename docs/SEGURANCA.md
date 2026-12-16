# Segurança e operação

## Controles implementados

| Risco | Controle |
| --- | --- |
| Login forjado | Auth.js Google OIDC; PKCE, state e nonce; `email_verified` obrigatório e correspondência do subject com a conta do provedor |
| Acesso de não moradores | Convite individual vinculado ao e-mail completo; identidade Google sozinha não cria associação |
| Roubo/reuso de convite | 32 bytes aleatórios; somente SHA-256 no banco; expiração em 24h e reivindicação atômica; código fora de URLs e logs |
| Abuso de criação de convites | OWNER obrigatório, máximo de 10 pendentes e 50 criações por 24h por família |
| IDOR/BOLA | Associação verificada em cada entrada de servidor e novamente nas escritas; referências limitadas por família/mês; FKs compostas |
| SQL injection | Consultas parametrizadas do Prisma; nenhuma montagem de SQL com texto do usuário |
| XSS | Escape do React, ausência de HTML dinâmico e CSP com nonce por resposta; scripts externos não necessários |
| CSRF | Proteções Auth.js/Server Actions; as rotas antigas de importação não estão expostas |
| Clickjacking e sniffing | `frame-ancestors 'none'`, `X-Frame-Options: DENY` e `nosniff` |
| Vazamento via cache | Páginas dinâmicas, respostas privadas sem cache e arquivos CSV autenticados; sem cache compartilhado de finanças |
| Upload abusivo | Não há upload CSV exposto; o leitor legado retido no código tem limite de 100.000 bytes por arquivo e 150.000 bytes no corpo multipart |
| Fórmulas na exportação | Células iniciadas por `=`, `+`, `-` ou `@` recebem prefixo de texto; campos são escapados e delimitados |
| Corrupção do histórico | Snapshots mensais, bloqueio de mês fechado, transações, exclusão lógica e auditoria; registros de importações antigas são preservados |
| Exposição de segredos | Variáveis apenas de servidor, `.env` ignorado pelo Git, sem credenciais em `NEXT_PUBLIC_`; dados reais fora dos testes publicados |

A sessão usa JWT cifrado do Auth.js em cookie HttpOnly, SameSite e Secure em HTTPS, com duração de 12 horas. As permissões não são fixadas no JWT: são lidas no banco a cada operação. O token de acesso Google não é necessário para nenhuma API adicional e não é enviado ao navegador pela sessão.

A CSP permite estilos inline para compatibilidade com a interface e o framework; scripts inline exigem nonce. O formulário de login permite redirecionamento apenas para o próprio site e `accounts.google.com`. Renderização dinâmica é necessária para os nonces. [Guia oficial Next.js](https://nextjs.org/docs/app/guides/content-security-policy).

O preview por HTTP em `localhost`, `127.0.0.1` ou `[::1]` omite apenas `upgrade-insecure-requests`, para permitir que Safari/WebKit carregue os arquivos do servidor local. URLs públicas e conexões HTTPS mantêm essa diretiva; os nonces e as demais proteções seguem ativos em todos os ambientes. [Comportamento da diretiva na MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/upgrade-insecure-requests).

## Configuração externa antes de uso real

1. Google, GitHub, Vercel e o provedor do banco com MFA e menor acesso necessário.
2. Credenciais e bancos separados para desenvolvimento, preview e produção. Nunca conectar um preview de branch não confiável ao banco real.
3. HTTPS na aplicação e TLS na conexão PostgreSQL. Usar conexão com pooling no runtime e credencial administrativa separada para migrações.
4. Criar papel de banco para o runtime sem DDL; limitar auditoria a INSERT/SELECT. A migração não configura automaticamente usuários e permissões do provedor.
5. Ativar backup/PITR no provedor, definir retenção e testar restauração em um banco separado antes de considerar o backup operacional.
6. Definir alertas de erro, consumo, indisponibilidade e falhas de login; restringir acesso aos logs. Não registrar cookies, tokens, corpos de upload nem descrições financeiras nos logs.
7. Validar limites de requisição no WAF antes de abrir uso real. A aplicação não usa contadores em memória como proteção distribuída.

## Regras propostas para o WAF da Vercel

Valores iniciais para uma família pequena, sujeitos à disponibilidade no plano contratado e ajuste com tráfego observado:

| Caminho/condição | Janela e limite por IP | Implantação |
| --- | --- | --- |
| `/api/auth/*` | 60 requisições por minuto | Observar login/callback completos, depois limitar |
| Upload CSV | Não aplicável | Rota de importação removida; revisar se um upload voltar ao produto |
| Importação Open Finance (Server Action) | Coberta pelo limite de `Next-Action` | JSON de até 100 KB validado por esquema estrito; sem tokens bancários no app |
| POST `/api/caixa-de-entrada` | 30 por minuto | Chave `Bearer` da família (só o hash SHA-256 fica no banco), JSON de até 100 KB; grava apenas itens pendentes |
| POST com header `Next-Action` | 120 por minuto | Observar formulários legítimos, depois limitar |
| POST `/convite` | 30 por minuto | Observar aceitação e reenvios, depois limitar |

Começar com ação de registro, verificar falsos positivos e testar bloqueio em preview. Revisar o diff antes de publicar regras de produção. Não aplicar desafios indiscriminados ao callback OAuth. A proteção DDoS da plataforma não substitui autorização nem controles do aplicativo. [Rate limiting da Vercel](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting).

## Incidentes e revogação

Remover a associação de um usuário no banco revoga o acesso financeiro na próxima requisição, mesmo com sessão ainda válida. Na suspeita de roubo de segredo de sessão, rotacionar AUTH_SECRET e fazer novo deploy para invalidar sessões. Revogar convites pendentes ajustando sua expiração com acesso administrativo autorizado. Na suspeita de vazamento de uma chave da caixa de entrada, revogá-la na própria caixa (OWNER) e descartar os itens que não forem reconhecidos; a chave nunca lança nada sozinha. Não alterar diretamente saldos: corrigir lançamentos em mês reaberto e preservar a auditoria.

A proteção em camadas reduz riscos; não há garantia de ausência de vulnerabilidades. OAuth real, regras WAF, backups e observabilidade dependem da configuração da conta e precisam ser verificados no ambiente publicado.
