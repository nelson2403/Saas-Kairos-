# PROJECT_STATUS — SAS Kairós

Estados: **Não iniciado · Em desenvolvimento · Implementado · Testado · Concluído · Bloqueado**
Uma fase só é **Concluída** quando o critério de aceite é atendido no ambiente de teste.

Última atualização: 11/12/2026

## Resumo

| Fase | Status | Observação |
|---|---|---|
| 0 — Auditoria e planejamento | Concluído | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 1 — Fundação + PWA | **Concluído** (aceito em 24/11/2026) | Publicado na Vercel, login e banco validados pelo usuário. Pendente: teste de instalação em Android/iPhone reais |
| 2 — Produtos e estoque | **Concluído** (aceito em 25/11/2026) | Publicado em produção. Pendentes menores: leitor de código de barras pela câmera, teste offline no aparelho |
| 3 — Produção | **Concluído** (aceito em 27/11/2026) | Publicado em produção |
| 4 — Clientes, fornecedores e compras | **Concluído** (aceito em 28/11/2026) | Publicado em produção |
| 5 — Vendas e financeiro | **Concluído** (aceito em 29/11/2026) | Publicado em produção |
| 6 — Loja virtual | **Concluído** (aceito em 30/11/2026) | Publicado em produção. Pendente: revisão da política de privacidade pela proprietária |
| 7 — Personalização da loja | **Concluído** (aceito pelo usuário) | Publicado em produção |
| Equipe (acessos) | **Testado** (publicado em produção; aguardando validação) | Migration aplicada em 01/12 |
| 8 — Asaas | Não iniciado | Depende de conta Asaas (sandbox) |
| 9 — WhatsApp + Promoções | **Testado** (publicado em produção; migrations aplicadas em 11/12) | Promoções funcionam sem dependências. Envio manual pelo WhatsApp da loja funcionando. O envio automático foi trocado para a **Z-API** (11/12, publicado em produção) e ainda **não foi testado com uma instância real**, por isso não está concluído |
| 10 — PWA avançada e finalização | Não iniciado | |

## Dependências externas em aberto

| Dependência | Bloqueia | Responsável |
|---|---|---|
| Logo oficial (SVG ou PNG ≥ 1024 px, fundo transparente) | Ícones e assinatura definitivos (hoje provisórios) | Kairós |
| ~~Projeto Supabase + migration da fundação~~ | — | feito em 24/11 |
| ~~Projeto Vercel + variáveis de ambiente~~ | — | feito em 24/11 (`saas-kairos.vercel.app`) |
| ~~Migrations da Fase 2~~ | — | aplicadas em 25/11 |
| ~~Migration da Fase 3~~ | — | aplicada em 26/11 |
| ~~Migration da Fase 4~~ | — | aplicada em 27/11 |
| ~~Migration da Fase 5~~ | — | aplicada em 28/11 |
| ~~Migration da Fase 6~~ | — | aplicada em 29/11 |
| ~~Migration da Fase 7~~ | — | aplicada em 30/11 |
| Variável `CRON_SECRET` na Vercel (e conferir `SUPABASE_SECRET_KEY` e `NEXT_PUBLIC_SITE_URL` = endereço público) | Expiração diária de reservas; checkout; sitemap/SEO | dev |
| Revisão da Política de Privacidade (`/privacidade`) pela proprietária | Publicação da loja | Kairós |
| Aparelho Android e iPhone para teste de instalação | Pendência da Fase 1 | Kairós |
| Instância Z-API ativa (ID, token e Client-Token) | Envio automático de WhatsApp (Fase 9) | dev/Kairós |
| Variável `INTEGRATIONS_ENCRYPTION_KEY` na Vercel (Production e Preview) | Guardar a API key do WhatsApp | dev |
| ~~Migrations `20261210000200_store_aroma.sql` e `20261211000100_promotions_whatsapp.sql`~~ | — | aplicadas em 11/12 |
| ~~Migration da Equipe~~ | — | aplicada em 01/12 |
| ~~Migration de categorias de matérias-primas e aroma~~ | — | aplicada em 10/12 |
| Transferir a propriedade do sistema para o responsável da Kairós (hoje o proprietário é a conta do desenvolvedor) | Entrega | Kairós / dev — Equipe → Tornar proprietário |

## Fase 1 — Fundação + PWA

Critério: *aplicação publicada em ambiente de teste, com login funcional, banco conectado e instalação PWA testada nos dispositivos compatíveis.*

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Next.js 16.4 + TypeScript strict + Tailwind 4 | Testado | `package.json`, `next.config.ts`, `tsconfig.json` | build de produção e lint sem erros | — |
| Identidade Kairós (Paleta Mineral, tipografia) | Implementado | `src/app/globals.css`, `src/components/brand/logo.tsx` | inspeção visual (login, offline, home) | logo oficial |
| Migration de fundação (empresas, perfis, papéis, membros, auditoria, idempotência, push, integrações) | Testado | `supabase/migrations/20261124000100_foundation.sql` | 15 testes em Postgres real (PGlite) | aplicar no Supabase |
| RLS multi-tenant por `company_id` | Testado | mesma migration | isolamento entre empresas, papéis, anônimo, segredos inacessíveis | — |
| Credenciais de integrações isoladas (`integration_secrets` sem acesso pela API) | Testado | mesma migration | teste de permissão | criptografia AES-GCM entra na Fase 8 |
| Autenticação (login, logout, sessão, proteção de rotas) | Implementado | `src/proxy.ts`, `src/lib/supabase/*`, `src/lib/auth/dal.ts`, `src/app/login/*` | redirecionamento de `/admin` sem sessão verificado por HTTP | **teste de login real exige Supabase**; recuperação de senha (Fase 10 ou antes, se pedido) |
| Onboarding da empresa (primeiro acesso → proprietário) | Implementado | `src/app/onboarding/*`, `src/modules/company/*` | função SQL testada | teste ponta a ponta exige Supabase |
| Configurações → Empresa (edição persistida, validação de CPF/CNPJ) | Implementado | `src/app/admin/configuracoes/*` | 3 testes de validação de documento | teste ponta a ponta exige Supabase |
| Layout do painel: menu lateral, barra superior, navegação inferior (Início, Estoque, Produção, Pedidos, Mais) | Implementado | `src/app/admin/layout.tsx`, `src/components/layout/*`, `src/config/modules.ts` | build | inspeção visual exige login |
| Páginas de status de módulos futuros (sem telas falsas) | Removido na Fase 9 | (rota `[modulo]` apagada: todos os módulos do menu já existem) | — | — |
| Manifest (nome, ícones, standalone, atalhos) | Testado | `src/app/manifest.ts` | servido em `/manifest.webmanifest` | — |
| Ícones (192, 512, maskable, Apple, favicon, badge) | Implementado | `public/icons/*`, `scripts/generate-icons.mjs` | gerados e conferidos | provisórios até a logo |
| Service Worker (cache de assets, fallback offline, atualização controlada, limpeza no logout, push) | Testado | `public/sw.js`, `src/components/pwa/service-worker.tsx` | Edge real: registro, controle da página, conteúdo dos caches, fallback offline | — |
| Instalação (Android via `beforeinstallprompt`, instruções iOS) | Implementado | `src/components/pwa/install-prompt.tsx` | — | **teste em aparelhos reais** |
| Status de conexão (Online/Offline/Sincronizando/Sincronizado/Falha) + tela Status do app | Implementado | `src/hooks/use-connection-status.ts`, `src/components/pwa/connection-status.tsx`, `src/app/admin/status/*` | — | — |
| Fila offline (IndexedDB) + motor de sincronização idempotente | Testado | `src/lib/offline/*` | 7 testes (ordem, reenvio com mesmo id, conflito, limite de tentativas, concorrência, isolamento por usuário) | endpoint `/api/sync` entra com a 1ª operação real (Fase 2) |
| Cabeçalhos de segurança | Testado | `next.config.ts` | conferidos por HTTP | CSP completa na Fase 10 |
| SEO básico (robots, metadados) | Implementado | `src/app/robots.ts`, `src/app/layout.tsx` | — | sitemap e dados estruturados na Fase 6 |
| `.env.example`, README | Concluído | | | |

### Como concluir a Fase 1

1. Criar o projeto Supabase e aplicar a migration (README → "Configurando o Supabase").
2. Importar o repositório na Vercel e cadastrar as variáveis (código já está no GitHub).
3. Validar no preview: login, criação da empresa, edição em Configurações, Status do app mostrando "Banco de dados: Conectado".
4. Instalar no Android (Chrome) e no iPhone (Safari) e abrir em modo aplicativo.

## Fase 2 — Produtos, matérias-primas e estoque

Critério: *movimentações persistidas e saldos consistentes (testes de concorrência na função de movimentação).*

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Empresa única (2ª empresa recusada; novo usuário vê "acesso não liberado") | Testado | `supabase/migrations/20261125000100_single_company.sql`, `src/app/onboarding/page.tsx` | 4 testes (`single-company.test.ts`) | liberar acesso de funcionários: tela Equipe |
| Unidades de medida (sistema + personalizadas) e conversões; massa↔volume por densidade | Testado | migration de estoque, `src/modules/inventory/domain.ts`, Configurações | banco (kg→g, l→g com densidade, recusa sem densidade/dimensão errada) + 5 testes de domínio | — |
| Categorias em árvore (sem ciclos, sem cruzar empresas) | Testado | `src/app/admin/produtos/categorias/*` | ciclo e FK entre empresas | — |
| Produtos: cadastro, SKU/código de barras únicos, preço, custo, margem, mínimo, situação, "exibir na loja" | Testado | `src/app/admin/produtos/*` | RLS por papel, SKU único, validação de preço | leitor de código de barras pela câmera (adiado; leitor USB funciona) |
| Fotos de produtos (até 8, principal, redução automática no aparelho, bucket com RLS por empresa e papel) | Testado | `20261125000300_product_images.sql`, `src/app/admin/produtos/[id]/product-photos.tsx` | 4 testes (bucket, envio por papel/empresa, caminho do produto, limite) | o cadastro dos produtos será feito pela proprietária |
| Matérias-primas: unidade, densidade, mínimo, último custo | Testado | `src/app/admin/materias-primas/*` | conversão e custo convertido | fornecedor preferencial entra na Fase 4 |
| Movimentação transacional (`fn_register_stock_movement`): entrada, saída, ajuste, perda, descarte, devolução | Testado | migration de estoque, `src/app/admin/movimentacoes/*` | 11 testes + **4 testes de concorrência em PostgreSQL 17 real** | — |
| Custo médio ponderado | Testado | `private.apply_stock_movement` | 2 testes | — |
| Estoque negativo bloqueado (opção da empresa em Configurações) | Testado | Configurações → Estoque | 2 testes | — |
| Estorno (uma vez, motivo obrigatório, só gerente+; documentos só pelo próprio documento) | Testado | `fn_reverse_stock_movement` | 4 testes + estorno simultâneo | — |
| Movimentações imutáveis; saldos sem escrita pela API | Testado | triggers e `revoke` | 3 testes | — |
| Inventário: abre com saldo do sistema, contagem por item (salva sozinha), aplica ajustes só nas diferenças | Testado | `src/app/admin/estoque/inventario/*` | 4 testes | — |
| Tela Estoque (abas, busca, valor em estoque) e alertas de mínimo (Dashboard) | Implementado | `src/app/admin/estoque/page.tsx`, `src/app/admin/page.tsx` | visão testada no banco | validação visual no ambiente publicado |
| Movimentação offline: fila no aparelho, envio automático, mesma chave de idempotência; conflitos ficam para o usuário decidir (Status do app) | Implementado | `movement-form.tsx`, `src/app/api/sync/route.ts`, `sync-manager.tsx`, `pending-operations.tsx` | idempotência (banco + concorrência) e motor de sync (unitários); rota responde 401 sem sessão | teste manual offline no aparelho |

Resultado: **77 testes passando** (`npm test`), lint e build sem erros.

### Como validar a Fase 2

1. No Supabase → SQL Editor, executar em ordem `20261125000100_single_company.sql`, `20261125000200_inventory.sql` e `20261125000300_product_images.sql`.
2. Abrir o preview da Vercel do branch `fase-2-estoque`.
3. Cadastrar uma matéria-prima em gramas e dar entrada em kg; conferir o saldo convertido.
4. Cadastrar um produto, dar entrada, tentar uma saída maior que o saldo (deve recusar), estornar uma movimentação.
5. Abrir um inventário, contar um item com diferença e aplicar; conferir o ajuste em Movimentações.
6. No celular: desligar a internet com a tela "Registrar movimentação" aberta, lançar, religar e conferir em Status do app.

## Fase 3 — Produção

Critério: *produção transacional, sem baixa parcial.*

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Ficha técnica por produto: rendimento, perda prevista (%), insumos em qualquer unidade compatível | Testado | `supabase/migrations/20261126000100_production.sql`, `src/app/admin/producao/fichas/*` | conversão, insumo repetido, unidade incompatível, permissão | — |
| Versões da ficha (salvar = nova versão; anteriores imutáveis; histórico na tela) | Testado | `fn_save_recipe`, trigger `recipe_guard` | 2 testes | — |
| Custo estimado e margem da ficha com o custo atual dos insumos (médio; sem ele, o último) | Testado | `src/modules/production/domain.ts` | 4 testes de domínio | — |
| Ordem de produção: numeração OP-0001 por empresa, necessidade de insumos × saldo | Testado | `fn_create_production_order`, `src/app/admin/producao/nova/*` | cálculo igual ao banco, numeração | — |
| Concluir ordem: consumo real ajustável, quantidade produzida (perda), tudo ou nada | Testado | `fn_complete_production_order`, `src/app/admin/producao/[id]/*` | 6 testes + **4 testes de concorrência em PostgreSQL 17 real** | — |
| Custo real da produção (consumo × custo médio do insumo) → custo médio e custo do produto | Testado | mesma função | custo, custo incompleto sem distorcer o médio | — |
| Cancelar ordem em aberto; estornar ordem concluída (gerente+, uma vez, sem saldo negativo) | Testado | `fn_cancel_production_order`, `fn_reverse_production_order` | 3 testes + estorno simultâneo | — |
| Conclusão offline: fila no aparelho com a mesma chave de idempotência; falta de insumo vira conflito | Implementado | `complete-form.tsx`, `/api/sync` (`production.complete`) | idempotência no banco e em concorrência | teste manual offline no aparelho |
| Integração: movimentações ligadas à ordem, unidade de estoque travada por ficha, ordens em aberto no Dashboard | Implementado | `movement-table.tsx`, páginas de produto e matéria-prima, `src/app/admin/page.tsx` | build | validação visual |

Resultado: **107 testes passando** (`npm test`), lint, typecheck e build sem erros.

### Como validar a Fase 3

1. No Supabase → SQL Editor, executar `20261126000100_production.sql`.
2. Ter ao menos 2 matérias-primas com entrada **com custo** (ex.: cera em g, pavio em un) e 1 produto.
3. Produção → Fichas técnicas → produto: montar a ficha (ex.: rende 1 un, 200 g de cera + 1 pavio) e conferir custo estimado e margem. Salvar de novo com outra quantidade e ver a versão 2 no histórico.
4. Produção → Nova ordem: produzir 3; conferir a necessidade × estoque.
5. Na ordem, concluir com consumo real diferente do planejado; conferir saldos (Estoque), custo por unidade e as movimentações "Consumo na produção"/"Entrada da produção".
6. Abrir outra ordem maior que o estoque de um insumo e tentar concluir: deve recusar sem baixar nada.
7. Estornar a ordem concluída e conferir que os saldos voltaram.

## Fase 4 — Clientes, fornecedores e compras

Critério: *compras recebidas geram entrada de estoque.*

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Clientes: cadastro (CPF/CNPJ opcional e único, contatos, endereço, nascimento), busca, CPF mascarado nas listas | Testado | `supabase/migrations/20261127000100_partners_purchases.sql`, `src/app/admin/clientes/*` | permissão por papel, CPF único, isolamento entre empresas | histórico de compras do cliente (Fase 5) |
| Consentimentos LGPD (WhatsApp e marketing) com data carimbada pelo banco e histórico imutável (quem, quando, origem) | Testado | triggers `customer_before_write` e `customer_log_consent` | concessão/revogação, data não forjável, histórico imutável | — |
| Auditoria sem dados pessoais em claro (campos pessoais mascarados) | Testado | `private.audit_row_masked` | nenhum CPF/e-mail/telefone/nome no log | — |
| Exportação dos dados do titular (JSON, registrada na auditoria) e anonimização irreversível (proprietário/admin, motivo + confirmação) | Testado | `fn_log_customer_export`, `fn_anonymize_customer`, `/admin/clientes/[id]/exportar` | anonimização (papel, dados removidos, edição bloqueada, consentimentos revogados) | — |
| Fornecedores: cadastro, fornecedor preferencial da matéria-prima, pedidos por fornecedor | Testado | `src/app/admin/fornecedores/*`, cadastro de matéria-prima | papel, FK entre empresas | — |
| Pedido de compra: numeração PC-0001, itens (matéria-prima ou produto de revenda) em unidade de compra (ex.: kg com estoque em g), total | Testado | `fn_save_purchase_order`, `src/app/admin/compras/*` | numeração, total, unidade incompatível, papel | — |
| Situação: rascunho → enviado → recebido em parte → recebido; cancelar (sem recebimento); encerrar saldo pendente | Testado | `fn_set_purchase_order_status` | 2 testes | — |
| Recebimento (conferência): parcial ou total, preço real, NF; entrada "Compra" no estoque com custo convertido, custo médio e último custo | Testado | `fn_receive_purchase` | 3 testes + **2 testes de concorrência em PostgreSQL 17** (nunca recebe acima do pedido, reenvio aplica uma vez) | recebimento offline (não previsto) |
| Estorno de recebimento (gerente+, uma vez, sem saldo negativo) | Testado | `fn_reverse_purchase_receipt` | 2 testes | — |
| Integração: movimentações ligadas ao pedido, compras aguardando recebimento no Dashboard | Implementado | `movement-table.tsx`, `src/app/admin/page.tsx` | build | validação visual |

Resultado: **134 testes passando** (`npm test`), lint, typecheck e build sem erros.

### Como validar a Fase 4

1. No Supabase → SQL Editor, executar `20261127000100_partners_purchases.sql`.
2. Abrir o Preview do branch `fase-4-compras` na Vercel.
3. Clientes: cadastrar um cliente com WhatsApp autorizado; desmarcar depois e conferir o histórico de consentimentos. Exportar os dados (JSON).
4. Fornecedores: cadastrar um fornecedor e defini-lo como preferencial de uma matéria-prima.
5. Compras: criar um pedido com uma matéria-prima em **kg** (estoque em g) e preço por kg; marcar como enviado.
6. Receber só parte; conferir em Estoque o saldo em gramas e o custo por grama; receber o restante com outro preço e conferir o custo médio.
7. Estornar um recebimento e conferir o saldo.
8. (Opcional, irreversível) Anonimizar um cliente de teste.

## Fase 5 — Pedidos, vendas, financeiro e relatórios

Critério: *pedidos e financeiro consistentes.*

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Pedido (PED-0001): itens, desconto, frete, cliente opcional, vencimento; leitor de código de barras USB na busca de produtos | Testado | `supabase/migrations/20261128000100_sales_finance.sql`, `src/app/admin/pedidos/*` | totais, desconto > total, produto inativo, papel | — |
| Reserva de estoque ao criar o pedido (disponível = saldo − reservado); saídas manuais não consomem reserva | Testado | `private.reserve_product`, `private.apply_stock_movement` | 3 testes + **30 pedidos simultâneos para 10 unidades** | expiração automática de reservas (loja, Fase 6) |
| Pagamento registrado no servidor efetiva a venda: baixa consumindo a reserva, custo médio no item, pagamento e conta a receber liquidada — uma transação | Testado | `fn_register_order_payment`, `private.confirm_order_payment` | 2 testes + pagamentos simultâneos (baixa uma vez) | Asaas (Fase 8) |
| Venda no balcão (pagamento junto com o pedido) | Testado | `fn_create_order` com pagamento | idempotência | — |
| Cancelar (libera reserva, cancela recebível), entregar, estornar venda paga (gerente+: devolve estoque, estorna pagamento, saída no caixa); histórico de situação | Testado | `fn_cancel_order`, `fn_mark_order_delivered`, `fn_refund_order` | 3 testes | — |
| Vendas: faturamento, nº de vendas, ticket médio e lucro bruto por período (data do pagamento) | Implementado | `src/app/admin/vendas/page.tsx`, visão `sales_items` | visão (desconto rateado, estornos fora) | validação visual |
| Financeiro: a receber, a pagar, liquidados; despesas/receitas manuais; liquidar, desfazer, cancelar; categorias; vencidos | Testado | `fn_save_transaction`, `fn_settle_transaction`, `fn_set_transaction_status`, `src/app/admin/financeiro/*` | 4 testes (papéis, categoria x tipo, data futura, recebível só pelo pedido) | conciliação bancária (fora do escopo) |
| Contas a pagar a partir do pedido de compra (parcelas até o total) | Testado | `fn_create_purchase_payable`, página da compra | limite do total | — |
| Fluxo de caixa diário (liquidados) com acumulado | Testado | `buildCashFlow`, `/admin/financeiro/fluxo` | domínio | saldo inicial de caixa (a definir) |
| Relatórios: vendas por pedido, vendas por produto com margem, fluxo de caixa, despesas por categoria, contas em aberto, valor do estoque; exportação **Excel (.xlsx)** e impressão/**PDF** | Implementado | `src/modules/reports/service.ts`, `/admin/relatorios`, `/admin/relatorios/exportar` | build; geração de .xlsx verificada | validação visual |
| Cliente: histórico de pedidos na ficha e na exportação LGPD; Dashboard com faturamento, vendas e ticket do mês, pedidos em andamento e contas vencidas | Implementado | páginas de cliente e Dashboard | build | — |

Resultado: **157 testes passando** (`npm test`), lint, typecheck e build sem erros. `npm audit` sem vulnerabilidades (`uuid` atualizado via `overrides` por causa do exceljs).

### Como validar a Fase 5

1. No Supabase → SQL Editor, executar `20261128000100_sales_finance.sql`.
2. Abrir o Preview do branch `fase-5-vendas` na Vercel.
3. Ter um produto com saldo (ex.: 5). Pedidos → Novo pedido de 3 unidades, sem pagamento: conferir em Estoque "Reservado 3" e no Financeiro → A receber o valor.
4. Tentar uma saída manual de 3 unidades em Movimentações: deve recusar (estoque reservado).
5. No pedido, registrar o pagamento: saldo cai para 2, reserva zera, conta aparece em Liquidados e a venda aparece em Vendas e no Dashboard.
6. Vendas → Nova venda (balcão) com pagamento em Pix.
7. Estornar uma venda (gerente+) e conferir estoque e Fluxo de caixa (saída do estorno).
8. Financeiro → Novo lançamento (ex.: aluguel), pagar, conferir o fluxo de caixa.
9. Em um pedido de compra, lançar a conta a pagar.
10. Relatórios: abrir "Vendas por produto", exportar Excel e imprimir/salvar PDF.

## Fase 6 — Loja virtual

Critério: *loja funcional integrada ao estoque.*

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Leitura pública só por funções com campos públicos (sem custo, saldo bruto ou clientes) | Testado | `supabase/migrations/20261129000100_storefront.sql` (`store_*`) | catálogo filtrado, sem custo, anônimo sem acesso às tabelas | — |
| Início, catálogo (categorias, busca, paginação), página do produto (fotos, disponibilidade), cache com invalidação ao salvar produto/fotos/configuração | Implementado | `src/app/(store)/*`, `src/modules/store/data.ts` | build; rotas respondem | validação visual |
| Carrinho no aparelho (só id e quantidade; preço e estoque sempre do servidor) | Testado | `src/components/store/cart.tsx`, `use-quote.ts` | 2 testes de domínio | — |
| Checkout no servidor: dados do cliente, retirada/entrega com taxa, consentimentos LGPD, aceite da política, campo anti-robô, limite de tentativas por IP (hash), idempotência | Testado | `fn_store_checkout`, `fn_rate_limit`, `src/modules/store/service.ts` | 6 testes + **25 checkouts simultâneos para 5 unidades** e reenvio simultâneo | pagamento online (Fase 8) |
| Pedido da loja reserva estoque com prazo; reserva vencida cancela o pedido e libera o estoque (no carrinho, no checkout, na lista de pedidos e diariamente pelo Vercel Cron) | Testado | `fn_expire_reservations`, `/api/cron/expire-reservations`, `vercel.json` | 1 teste | expiração ao minuto exigiria pg_cron |
| Acompanhamento do pedido por link secreto, sem dados pessoais | Testado | `store_order`, `/pedido/[token]` | 1 teste | — |
| Cliente reaproveitado por CPF/e-mail; loja só concede consentimento, nunca revoga; endereço de entrega mascarado na auditoria e apagado na anonimização | Testado | `fn_store_checkout`, `fn_anonymize_customer` | 3 testes | — |
| SEO: títulos, descrições, canônicos, Open Graph, dados estruturados de Produto, sitemap.xml, robots | Implementado | `generateMetadata`, `src/app/sitemap.ts`, `src/app/robots.ts` | rotas respondem | domínio próprio (opcional) |
| Configurações → Loja virtual (abrir/fechar, WhatsApp, retirada, entrega e taxa, reserva, instruções de pagamento); pedido no painel mostra contato e entrega | Implementado | `src/app/admin/configuracoes/store-settings.tsx`, página do pedido | build | — |
| Política de privacidade | Implementado | `src/app/(store)/privacidade/page.tsx` | — | revisão pela proprietária |

Resultado: **177 testes passando** (`npm test`), lint, typecheck e build sem erros.

### Como validar a Fase 6

1. No Supabase → SQL Editor, executar `20261129000100_storefront.sql`.
2. Na Vercel → Settings → Environment Variables: criar `CRON_SECRET` (texto aleatório longo) e conferir `SUPABASE_SECRET_KEY` e `NEXT_PUBLIC_SITE_URL`.
3. No painel (Preview do branch `fase-6-loja`): Configurações → Loja virtual → marcar "Loja aberta", informar WhatsApp e instruções de pagamento, salvar.
4. Em um produto com foto e saldo, marcar "Exibir na loja virtual".
5. Abrir a página inicial do Preview: produto aparece; abrir, adicionar ao carrinho, finalizar com retirada.
6. Conferir no painel: Pedidos → pedido do canal "Loja virtual" com contato; Estoque com a quantidade reservada.
7. Registrar o pagamento no painel e abrir o link do pedido: situação "Pagamento confirmado".
8. Testar no celular (layout e carrinho).

## Fase 7 — Personalizar minha loja

Critério: *admin personaliza e publica sem código.*

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Rascunho × publicado: a loja pública lê só a versão publicada | Testado | `supabase/migrations/20261130000100_storefront_editor.sql` (`storefront`, `store_theme`) | rascunho não vaza; publicado só muda ao publicar | — |
| Publicar gera versão numerada e imutável; restaurar copia a versão para o rascunho (publicar continua explícito) | Testado | `fn_publish_storefront`, `fn_restore_storefront_version`, `version-list.tsx` | 2 testes | — |
| Aparência: 6 cores (com aviso de contraste WCAG), fonte dos títulos (3 opções), cantos, logo, barra de aviso | Testado | `src/modules/storefront/schema.ts`, `storefront-chrome.tsx` | cores só #RRGGBB (sem injeção de CSS), contraste | — |
| Página inicial em seções reordenáveis/ocultáveis: destaque principal (imagem, título, botão), produtos em destaque (quantidade, categoria), categorias, banner com agendamento, texto | Testado | `home-sections.tsx`, `scheduled.tsx` | todas as seções validadas; agenda em horário de Brasília | — |
| Rodapé (sobre, Instagram, WhatsApp) e SEO da página inicial | Implementado | editor, `(store)/page.tsx` (`generateMetadata`) | links só internos ou https | — |
| Imagens da loja (logo, destaque, banners) reduzidas no aparelho e enviadas ao bucket `store-assets` (só proprietário/admin, pasta da empresa) | Testado | `src/lib/images/prepare.ts`, editor | política do bucket | limpeza de imagens não usadas (mantidas por causa das versões) |
| Prévia ao vivo do rascunho dentro do editor (somente equipe logada; única rota que aceita iframe, e só do próprio site) | Implementado | `src/app/previa/page.tsx`, `next.config.ts`, `src/proxy.ts` | cabeçalhos conferidos por HTTP | validação visual |
| Documento inválido nunca derruba a loja: cada bloco inválido volta ao padrão | Testado | `readStorefront` | 1 teste | — |

Resultado: **188 testes passando** (`npm test`), lint, typecheck e build sem erros.

### Como validar a Fase 7

1. No Supabase → SQL Editor, executar `20261130000100_storefront_editor.sql`.
2. No Preview do branch `fase-7-personalizar`: menu **Personalizar loja**.
3. Aparência: trocar a cor de fundo e a fonte; **Salvar rascunho** e ver a prévia. Abrir a loja em outra aba: ela continua igual (rascunho não vaza).
4. Página inicial: adicionar um Banner com imagem, mover para o topo, ocultar "Categorias"; salvar e conferir a prévia.
5. **Publicar** com uma nota: a loja passa a mostrar a nova aparência (pode levar até 1 min por causa do cache).
6. Em Versões publicadas, restaurar a versão anterior no rascunho e publicar de novo.


## Equipe (acessos) — entre as Fases 7 e 8

Critério: *o proprietário dá acesso a outra pessoa sem mexer no Supabase.*

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Criar acesso (nome, e-mail, papel): conta criada no servidor com a chave secreta e senha temporária mostrada uma única vez, com mensagem pronta para copiar | Testado | `supabase/migrations/20261201000100_team.sql` (`fn_add_member`), `src/modules/team/service.ts`, `src/app/admin/equipe/*` | e-mail sem diferenciar maiúsculas, pessoa repetida, e-mail sem conta | convite por e-mail (exige SMTP próprio no Supabase) |
| Troca obrigatória da senha temporária no primeiro login (marcação em `app_metadata`, que só o servidor grava); sem a troca nenhum dado é liberado | Testado | `src/lib/auth/dal.ts`, `src/app/definir-senha/*` | build + rotas protegidas | — |
| Alterar papel, suspender/reativar (corta o acesso na hora), nova senha temporária | Testado | `fn_set_member_role`, `fn_set_member_status`, `fn_member_user_for_admin` | 4 testes (ninguém altera a si mesmo nem o proprietário; administrador não mexe em administrador) | — |
| Transferir a propriedade (só o proprietário; confirmação digitada; quem transfere vira administrador) | Testado | `fn_transfer_ownership` | 1 teste | — |
| Membros só mudam pelas funções (sem escrita direta pela API) | Testado | `revoke` na migration | 1 teste | — |
| Alterar a própria senha (ícone de chave no topo do painel) | Testado | `/definir-senha` | — | — |

### Como validar a Equipe

1. No Supabase → SQL Editor, executar `20261201000100_team.sql`.
2. Conferir que `SUPABASE_SECRET_KEY` está na Vercel (Production e Preview).
3. Menu **Equipe** → Adicionar pessoa com um e-mail seu de teste, papel Operador. Copiar a mensagem com a senha temporária.
4. Em uma janela anônima, entrar com esse e-mail e a senha temporária: o sistema pede uma senha nova antes de mostrar qualquer coisa.
5. Com a conta de teste, conferir o que o papel permite; depois, na conta principal, suspender o acesso e ver que a conta de teste perde tudo.
6. Para a proprietária: criar o acesso como **Administrador**. Quando for a hora da entrega, usar **Tornar proprietário**.

## Ajustes de cadastro (pedidos da proprietária)

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Categorias de matérias-primas (árvore, igual às de produtos; nunca aparecem na loja), campo no cadastro, filtro e coluna na lista | Testado | `supabase/migrations/20261210000100_categories_and_aroma.sql`, `src/app/admin/materias-primas/categorias/*`, `src/components/catalog/category-manager.tsx` | 3 testes (nome repetido, ciclo, exclusão, outra empresa, papel) | — |
| Aroma do produto (texto com sugestões dos aromas já usados), coluna na lista e busca por aroma | Testado | mesma migration, `product-form.tsx` | 1 teste | — |
| Lista de produtos na ordem Categoria · Produto · Aroma; cadastro na mesma ordem | Testado | `src/app/admin/produtos/page.tsx` | build | — |
| Aroma na página do produto da loja e busca da loja por aroma | Testado | `supabase/migrations/20261210000200_store_aroma.sql`, `src/app/(store)/p/[slug]/page.tsx` | 1 teste | — |

### Como validar

1. No Supabase → SQL Editor, executar `20261210000100_categories_and_aroma.sql`.
2. Matérias-primas → **Categorias**: criar "Ceras" e "Essências"; editar uma matéria-prima e escolher a categoria; filtrar a lista por categoria.
3. Produtos → editar um produto: Categoria, Produto e Aroma (ex.: Chá branco); conferir as colunas da lista e a busca por "chá".
4. Executar `20261210000200_store_aroma.sql`; abrir na loja um produto com aroma (aparece abaixo do nome) e buscar "chá" em /produtos.

## Fase 9 — WhatsApp (Z-API ou envio manual) e Promoções

| Funcionalidade | Status | Arquivos | Testes | Pendências |
|---|---|---|---|---|
| Promoções: % (até 90%) ou R$, para toda a loja, uma categoria (com subcategorias) ou produtos escolhidos; início/fim em horário de Brasília; pausar sem excluir | Testado | `supabase/migrations/20261211000100_promotions_whatsapp.sql`, `src/modules/promotions/*`, `src/app/admin/promocoes/*` | 3 testes de banco + 3 de domínio | — |
| Preço promocional calculado só no banco (`private.promo_price`): catálogo, carrinho e **checkout cobram o mesmo valor**; vale o melhor desconto; desconto que zeraria o preço é ignorado; item do pedido guarda a promoção | Testado | `create_order`, `store_products`, `store_product`, `store_quote` | checkout com promoção, melhor desconto, categoria pai, encerrada/futura/inativa | promoções não se aplicam às vendas do painel (preço digitado) |
| Loja: preço original riscado, selo "-20%", nome e validade da promoção na página do produto, bloco de promoções na página inicial, filtro "Em promoção" | Implementado | `src/components/store/price.tsx`, `home-sections.tsx`, `(store)/produtos` | build | — |
| Fila de mensagens do WhatsApp com chave única por motivo (pedido, promoção+telefone): **nunca envia duplicado**; envio separado com `for update skip locked`; envio interrompido vira falha (não reenvia sozinho) | Testado | migration (`whatsapp_messages`, `fn_whatsapp_claim`, `fn_whatsapp_mark`) | 2 chamadas simultâneas não pegam a mesma mensagem; resultado não muda depois de enviada | — |
| Confirmação de pedido da loja: entra na fila na mesma transação do pedido (se conectado e ativado) e é enviada logo após a resposta ao cliente; texto editável com variáveis; expira em 24 h | Testado (banco) / **não testado com servidor real** | trigger `orders_whatsapp_enqueue`, `src/modules/whatsapp/*` | entra 1 vez; não entra desconectado ou desativado; 2 testes de texto | instância Z-API |
| Divulgação de promoção: só para clientes com autorização de WhatsApp (conferida de novo na hora do envio), uma vez por cliente, com "responda SAIR" automático; envio em lotes espaçados (4–9 s) com barra de progresso, pausar e continuar | Testado (banco) / **não testado com servidor real** | `fn_whatsapp_enqueue_promotion`, `src/app/admin/promocoes/campaign.tsx` | só autorizados, sem repetição, papel | instância Z-API |
| Cliente responde SAIR (ou PARAR/STOP/CANCELAR): perde a autorização de WhatsApp (registrado no histórico de consentimentos com origem "whatsapp") e as mensagens pendentes não saem | Testado (banco e domínio) | webhook `/api/webhooks/whatsapp`, `fn_whatsapp_opt_out` | opt-out, número com e sem o 9 | instância Z-API |
| Integrações → WhatsApp: conta Z-API Omni (ID do canal + Chave de API **criptografada AES-256-GCM**), QR Code renovado a cada ~16 s (**nunca gravado**), status, desconectar, remover, mensagem de teste, histórico com telefone mascarado e "Reenviar" | Implementado | `src/app/admin/integracoes/*`, `src/lib/integrations/{crypto,zapi}.ts` | 3 testes de criptografia + 3 do cliente Z-API (respostas simuladas); webhook recusa token inválido (401) | instância Z-API |
| **WhatsApp sem servidor (modo atual):** botão "Enviar confirmação no WhatsApp" no pedido (abre o WhatsApp da loja com a mensagem do modelo) e divulgação manual da promoção (lista dos clientes autorizados, um botão por cliente, marcação do que já foi aberto no aparelho) | Implementado | `src/app/admin/pedidos/[id]/page.tsx`, `src/app/admin/promocoes/manual-campaign.tsx`, `getOrderConfirmationText`, `getAudienceList` | build (publicado em produção) | quem responder SAIR é desmarcado à mão no cadastro do cliente |
| Webhook validado por token aleatório (comparação em tempo constante) e nome da instância; não grava o conteúdo das mensagens | Implementado | `src/modules/whatsapp/webhook.ts` | smoke test (401) | — |
| LGPD: anonimizar o cliente apaga telefone e texto das mensagens; checkout e política de privacidade explicam a confirmação pelo WhatsApp e o "SAIR" | Testado | trigger `customers_whatsapp_forget`, `checkout-form.tsx`, `privacidade` | 1 teste | revisão da política pela proprietária |

### Limitações conhecidas

- A Z-API usa o WhatsApp Web (não é a API oficial da Meta). A conexão pode cair e o WhatsApp pode restringir números que enviam muitas mensagens. Por isso as divulgações são espaçadas e só vão para quem autorizou.
- A divulgação envia enquanto a tela da promoção estiver aberta (funciona em qualquer plano da Vercel, sem tarefa em segundo plano). Fechou a tela: clique em "Continuar envio".
- **Z-API Omni** (api.omni.z-api.io), canal WhatsApp Web: credenciais = ID do canal + Chave de API (`sk_live_…`, Bearer). Rotas: `/v1/channels/{id}/zapi/status`, `/zapi/qr-code/image` (QR no próprio Kairós), `/zapi/disconnect`, `/messages`, `/webhooks` (formato Z_API, opcional). A Z-API clássica (api.z-api.io) não serve para canais criados no painel Omni (“Instance not found”). É paga por canal (há teste). Testado só com respostas simuladas.
- **Página inicial da loja (10/12/2026):** vitrine giratória com os produtos reais com foto (gira com 2+ produtos), luz de vela e fumaça animadas no destaque, categorias em cartões com foto, "Novidades" em fileira deslizante, faixa de aromas (aparece com 2+ aromas cadastrados) e seções que surgem ao rolar. Sem animação para quem usa "reduzir movimento".

### Como validar a Fase 9

1. No Supabase → SQL Editor, executar `20261210000200_store_aroma.sql` e depois `20261211000100_promotions_whatsapp.sql`.
2. Na Vercel, criar `INTEGRATIONS_ENCRYPTION_KEY` (Production e Preview). Para gerar: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
3. **Promoções** → Nova promoção: 20% em uma categoria. Na loja, conferir o preço riscado, o selo, o bloco na página inicial e o filtro "Em promoção". Fazer um pedido de teste e conferir no painel que o valor cobrado é o promocional.
4. **WhatsApp** (Z-API Omni publicada em produção em 10/12/2026): Integrações → informar o ID do canal e a Chave de API (`sk_live_…`) → ligar a chave da integração e ler o QR Code (fica num quadro fixo no card; desligar a chave desconecta o celular e volta ao envio manual) no celular da loja → Mensagem de teste → fazer um pedido na loja com o seu número → a confirmação chega. Na promoção, "Divulgar no WhatsApp" e responder SAIR de um número de teste.

## Decisões registradas

- **Service Worker próprio** em vez de plugin (ver ARCHITECTURE §3).
- **Regras críticas no Postgres** em funções transacionais; tabelas de movimentação sem escrita direta pela API.
- **Rotas do painel em `/admin`** e loja na raiz; PWA com `start_url=/admin`.
- **Cores de texto derivadas** ("tinta") adicionadas à paleta por acessibilidade — a paleta oficial não foi alterada.
- **Um usuário ↔ uma empresa** na versão 1 (multi-empresa por usuário fica para a fase SaaS).
- **Instalação de empresa única** (`private.app_config.single_company`). A estrutura multi-empresa e o RLS continuam; virar SaaS é desligar a opção.
- **Unidade de estoque fixa** após a primeira movimentação (evita saldos reinterpretados em outra unidade).
- **Inventário aplica "saldo = contado"** usando o saldo do momento da aplicação; a tela mostra quando o saldo mudou desde a abertura.
- **Ajustes de inventário não são estornados avulsos** (pertencem ao documento de inventário).
- **Ficha técnica versionada e imutável**: cada ordem guarda a versão usada; alterar a ficha nunca muda custos passados.
- **Perda prevista da ficha** é acrescida ao consumo (fator 1 + perda%). A perda real aparece como produzido < planejado e como consumo real.
- **Insumos da ficha são só matérias-primas** (produto dentro de produto fica para quando houver necessidade real).
- **Custo da produção** = Σ consumo real × custo médio do insumo no momento (sem custo médio, último custo). Se algum insumo não tem custo, a ordem fica com custo "incompleto" e não altera o custo médio nem o custo cadastrado do produto.
- **Conclusão tudo ou nada**: insumos travados em ordem fixa (id) para não haver deadlock entre ordens simultâneas.
- **Estorno de produção** devolve os insumos sem alterar o custo médio deles e não restaura o "custo" cadastrado do produto (fica o da última produção).
- **Cliente não é excluído, é anonimizado** (mantém o histórico de vendas sem dados pessoais). Consentimento sempre opt-in, com data carimbada pelo banco.
- **Auditoria mascara dados pessoais** de clientes e fornecedores (registra só que o campo mudou).
- **Pedido de compra só é editado antes do primeiro recebimento**; depois, corrige-se estornando o recebimento ou encerrando o saldo.
- **Recebimento usa o preço informado na chegada** como custo de entrada (pode diferir do pedido). Frete/rateio e contas a pagar ficam para o financeiro (Fase 5).
- **Venda = pedido pago.** Faturamento usa a data do pagamento; fluxo de caixa usa a data de liquidação dos lançamentos (visões diferentes por construção).
- **Pedido reserva, pagamento baixa.** O recebível do pedido só é liquidado pelo próprio pedido (porque baixa estoque). Pagamento parcial não existe nesta versão: um pagamento por pedido, no valor total.
- **Estoque reservado** não pode sair por movimentação manual; ajuste (contagem física) continua livre.
- **Financeiro visível só para proprietário, administrador e gerente** (operador vende, mas não vê contas a pagar/receber).
- **Vendas e pedidos exigem conexão** (não confirmar venda nem pagamento offline).
- **PDF via impressão do navegador** (Salvar como PDF); Excel gerado no servidor (.xlsx).
- **Loja lê o banco só por funções públicas**; checkout e limite de tentativas usam a chave secreta no servidor (nunca no navegador).
- **Preço da loja é sempre o do cadastro** (o navegador só envia produto e quantidade).
- **Pagamento na loja até a Fase 8**: instruções definidas pela empresa + registro manual no painel; nenhuma confirmação automática.
- **Reserva com prazo** (padrão 48 h, configurável). Expiração verificada a cada carrinho/checkout/lista de pedidos e uma vez por dia (limite do Vercel Cron no plano Hobby).
- **Cliente da loja** reaproveitado por CPF ou e-mail; a loja nunca sobrescreve dados existentes nem revoga consentimentos.
- **Personalização em documento único (rascunho/publicado)** validado por esquema, em vez de várias tabelas; versões guardam o documento inteiro. Imagens antigas não são apagadas porque versões anteriores podem usá-las.
- **Fontes de título pré-definidas** (Cormorant, Playfair, Lora): fontes arbitrárias exigiriam carregar código de terceiros na loja.
- **Banners agendados são conferidos no navegador** (a página inicial fica em cache para ser rápida).
- **Abrir ordem exige conexão** (numeração e ficha vigente vêm do servidor); **concluir** pode ser feito offline e é validado no servidor ao sincronizar.
