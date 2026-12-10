import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { asRole, asUser, createTestDb, createUser, type TestDb } from "./harness";

let db: TestDb;
let owner: string;
let viewer: string;
let company: string;
let unitUn: string;

const q = <T,>(user: string, sql: string, params: unknown[] = []) =>
  asUser(db, user, async (tx) => (await tx.query<T>(sql, params)).rows, { commit: true });
const anon = <T,>(sql: string, params: unknown[] = []) => asRole(db, "anon", null, async (tx) => (await tx.query<T>(sql, params)).rows);
const server = <T,>(sql: string, params: unknown[] = []) =>
  asRole(db, "service_role", null, async (tx) => (await tx.query<T>(sql, params)).rows, { commit: true });

async function product(opts: { price?: number; category?: string | null; stock?: number } = {}) {
  const slug = `vela-${randomUUID().slice(0, 8)}`;
  const id = (
    await db.query<{ id: string }>(
      "insert into public.products (company_id, name, slug, unit_id, sale_price, show_in_store, category_id) values ($1, $2, $3, $4, $5, true, $6) returning id",
      [company, `Vela ${slug}`, slug, unitUn, opts.price ?? 100, opts.category ?? null],
    )
  ).rows[0].id;
  await asUser(db, owner, (tx) => tx.query("select public.fn_register_stock_movement($1, 'product', $2, 'entrada', $3)", [randomUUID(), id, opts.stock ?? 10]), {
    commit: true,
  });
  return { id, slug };
}

async function promotion(fields: Record<string, unknown>) {
  const cols = Object.keys(fields);
  const [row] = await q<{ id: string }>(
    owner,
    `insert into public.promotions (company_id, ${cols.join(", ")}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")}) returning id`,
    [company, ...Object.values(fields)],
  );
  return row.id;
}

const checkout = (items: { product_id: string; quantity: number }[], phone = "(11) 98765-4321", consents: Record<string, boolean> = {}, email = "ana@exemplo.com") =>
  server<{ r: { order_id: string; total: string } }>("select public.fn_store_checkout($1, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb) as r", [
    randomUUID(),
    JSON.stringify({ name: "Ana Souza", email, phone }),
    JSON.stringify(items),
    JSON.stringify({ method: "retirada" }),
    JSON.stringify(consents),
  ]).then((r) => r[0].r);

const setWhatsapp = (status: string, config: Record<string, unknown> = {}) =>
  db.query(
    `insert into public.integrations (company_id, provider, status, config) values ($1, 'whatsapp_evolution', $2, $3)
     on conflict (company_id, provider) do update set status = excluded.status, config = excluded.config`,
    [company, status, JSON.stringify(config)],
  );

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dono@example.com");
  viewer = await createUser(db, "leitura@example.com");
  company = (await q<{ id: string }>(owner, "select public.create_company_with_owner('Kairós') as id"))[0].id;
  await db.query(
    "insert into public.company_members (company_id, user_id, role_id) select $1, $2, id from public.roles where company_id is null and key = 'viewer'",
    [company, viewer],
  );
  unitUn = (await db.query<{ id: string }>("select id from public.measurement_units where code = 'un' and company_id is null")).rows[0].id;
  await db.query("update public.companies set settings = jsonb_build_object('store', jsonb_build_object('enabled', true, 'pickup_enabled', true)) where id = $1", [
    company,
  ]);
}, 60_000);

describe("promoções", () => {
  it("loja mostra preço promocional e o original; checkout cobra o promocional", async () => {
    const p = await product({ price: 100 });
    const promo = await promotion({ name: "Semana das velas", discount_type: "percent", discount_value: 20, applies_to: "products" });
    await q(owner, "insert into public.promotion_products (company_id, promotion_id, product_id) values ($1, $2, $3)", [company, promo, p.id]);

    const [card] = await anon<{ price: string; original_price: string }>("select price, original_price from public.store_products(p_on_sale => true) where id = $1", [p.id]);
    expect({ price: Number(card.price), original: Number(card.original_price) }).toEqual({ price: 80, original: 100 });
    const [detail] = await anon<{ p: { price: number; original_price: number; promotion: { name: string } } }>("select public.store_product($1) as p", [p.slug]);
    expect(detail.p).toMatchObject({ price: 80, original_price: 100, promotion: { name: "Semana das velas" } });
    const [quote] = await anon<{ price: string }>("select price from public.store_quote($1)", [[p.id]]);
    expect(Number(quote.price)).toBe(80);

    const r = await checkout([{ product_id: p.id, quantity: 2 }]);
    expect(Number(r.total)).toBe(160);
    const [item] = await db.query<{ unit_price: string; promotion_id: string }>("select unit_price, promotion_id from public.order_items where order_id = $1", [r.order_id]).then((x) => x.rows);
    expect({ price: Number(item.unit_price), promo: item.promotion_id }).toEqual({ price: 80, promo });
  });

  it("vale a melhor promoção; categoria inclui subcategorias; encerrada, futura ou inativa não vale", async () => {
    const [velas] = await q<{ id: string }>(owner, "insert into public.product_categories (company_id, name) values ($1, 'Velas') returning id", [company]);
    const [sub] = await q<{ id: string }>(owner, "insert into public.product_categories (company_id, name, parent_id) values ($1, 'Velas 200g', $2) returning id", [company, velas.id]);
    const p = await product({ price: 50, category: sub.id });
    await promotion({ name: "Categoria", discount_type: "amount", discount_value: 5, applies_to: "category", category_id: velas.id });
    await promotion({ name: "Melhor", discount_type: "amount", discount_value: 10, applies_to: "category", category_id: sub.id });
    await promotion({ name: "Encerrada", discount_type: "percent", discount_value: 90, applies_to: "category", category_id: velas.id, starts_at: "2020-01-01", ends_at: "2020-02-01" });
    await promotion({ name: "Futura", discount_type: "percent", discount_value: 90, applies_to: "category", category_id: velas.id, starts_at: "2999-01-01" });
    await promotion({ name: "Inativa", discount_type: "percent", discount_value: 90, applies_to: "category", category_id: velas.id, active: false });
    await promotion({ name: "Zeraria", discount_type: "amount", discount_value: 50, applies_to: "category", category_id: velas.id });
    const [d] = await anon<{ p: { price: number; promotion: { name: string } } }>("select public.store_product($1) as p", [p.slug]);
    expect(d.p).toMatchObject({ price: 40, promotion: { name: "Melhor" } });
    const promos = await anon<{ name: string }>("select name from public.store_promotions()");
    expect(promos.map((x) => x.name)).not.toContain("Encerrada");
    expect(promos.map((x) => x.name)).not.toContain("Futura");
  });

  it("recusa percentual acima de 90 e fim antes do início; leitura não cria promoção", async () => {
    await expect(promotion({ name: "Demais", discount_type: "percent", discount_value: 95 })).rejects.toThrow(/check/);
    await expect(promotion({ name: "Datas", discount_type: "percent", discount_value: 10, starts_at: "2030-01-02", ends_at: "2030-01-01" })).rejects.toThrow(/check/);
    await expect(q(viewer, "insert into public.promotions (company_id, name, discount_type, discount_value) values ($1, 'X', 'percent', 10)", [company])).rejects.toThrow(
      /row-level security/,
    );
  });
});

describe("WhatsApp", () => {
  it("pedido da loja entra na fila uma única vez, só com o WhatsApp conectado", async () => {
    const p = await product({ price: 30 });
    await setWhatsapp("not_configured");
    const off = await checkout([{ product_id: p.id, quantity: 1 }]);
    expect((await db.query("select 1 from public.whatsapp_messages where order_id = $1", [off.order_id])).rows).toHaveLength(0);

    await setWhatsapp("connected", { order_message_enabled: true });
    const on = await checkout([{ product_id: p.id, quantity: 1 }]);
    const rows = (await db.query<{ phone: string; kind: string; status: string }>("select phone, kind, status from public.whatsapp_messages where order_id = $1", [on.order_id])).rows;
    expect(rows).toEqual([{ phone: "5511987654321", kind: "order_created", status: "pending" }]);

    // dois envios ao mesmo tempo não pegam a mesma mensagem
    const a = await server<{ id: string }>("select id from public.fn_whatsapp_claim(array['order_created'], 5)");
    const b = await server<{ id: string }>("select id from public.fn_whatsapp_claim(array['order_created'], 5)");
    expect(a.map((x) => x.id)).toHaveLength(1);
    expect(b).toHaveLength(0);
    await server("select public.fn_whatsapp_mark($1, true, null, 'abc')", [a[0].id]);
    await server("select public.fn_whatsapp_mark($1, false, 'x')", [a[0].id]); // já enviada: não muda
    const [m] = (await db.query<{ status: string }>("select status from public.whatsapp_messages where id = $1", [a[0].id])).rows;
    expect(m.status).toBe("sent");

    await setWhatsapp("connected", { order_message_enabled: false });
    const disabled = await checkout([{ product_id: p.id, quantity: 1 }]);
    expect((await db.query("select 1 from public.whatsapp_messages where order_id = $1", [disabled.order_id])).rows).toHaveLength(0);
  });

  it("divulgação vai só para quem autorizou, uma vez por cliente, com opção de sair", async () => {
    await setWhatsapp("connected");
    const p = await product();
    await checkout([{ product_id: p.id, quantity: 1 }], "11911112222", { whatsapp: true }, "sim@ex.com");
    await checkout([{ product_id: p.id, quantity: 1 }], "11933334444", { whatsapp: false }, "nao@ex.com");
    const promo = await promotion({ name: "Outono", discount_type: "percent", discount_value: 10 });

    const [count] = await q<{ n: number }>(owner, "select public.fn_whatsapp_audience_count() as n");
    const [queued] = await q<{ n: number }>(owner, "select public.fn_whatsapp_enqueue_promotion($1, $2) as n", [promo, "Oi {nome}, promoção de outono!"]);
    expect(queued.n).toBe(count.n);
    const msgs = (await db.query<{ phone: string; body: string }>("select phone, body from public.whatsapp_messages where promotion_id = $1", [promo])).rows;
    expect(msgs.map((x) => x.phone)).toContain("5511911112222");
    expect(msgs.map((x) => x.phone)).not.toContain("5511933334444");
    expect(msgs.find((x) => x.phone === "5511911112222")!.body).toMatch(/^Oi Ana, promoção de outono!\n\n.*SAIR/);
    const [again] = await q<{ n: number }>(owner, "select public.fn_whatsapp_enqueue_promotion($1, $2) as n", [promo, "Oi {nome}, promoção de outono!"]);
    expect(again.n).toBe(0);

    // cliente responde SAIR: perde a autorização e a mensagem pendente não sai
    const [out] = await server<{ n: number }>("select public.fn_whatsapp_opt_out('5511911112222') as n");
    expect(out.n).toBe(1);
    const [st] = (await db.query<{ status: string }>("select status from public.whatsapp_messages where phone = '5511911112222' and promotion_id = $1", [promo])).rows;
    expect(st.status).toBe("skipped");
    const consent = await db.query("select source from public.customer_consents where channel = 'whatsapp' and not granted");
    expect(consent.rows).toContainEqual({ source: "whatsapp" });
  });

  it("permissões: leitura não divulga; anônimo e painel não chamam funções do servidor", async () => {
    const promo = await promotion({ name: "Restrita", discount_type: "percent", discount_value: 10 });
    await expect(q(viewer, "select public.fn_whatsapp_enqueue_promotion($1, 'Mensagem de teste')", [promo])).rejects.toThrow(/permissão/);
    await expect(q(owner, "select public.fn_whatsapp_claim(array['test'], 1)")).rejects.toThrow(/permission denied/);
    await expect(anon("select public.fn_whatsapp_opt_out('5511911112222')")).rejects.toThrow(/permission denied/);
    await expect(q(owner, "insert into public.whatsapp_messages (company_id, kind, phone, dedupe_key) values ($1, 'test', '5511999999999', 'x')", [company])).rejects.toThrow(
      /permission denied/,
    );
    expect(await q(viewer, "select id from public.whatsapp_messages")).toHaveLength(0);
  });

  it("anonimizar o cliente apaga telefone e texto das mensagens", async () => {
    await setWhatsapp("connected");
    const p = await product();
    const r = await checkout([{ product_id: p.id, quantity: 1 }], "21955556666", {}, "anon@ex.com");
    const [{ customer_id }] = (await db.query<{ customer_id: string }>("select customer_id from public.orders where id = $1", [r.order_id])).rows;
    await q(owner, "select public.fn_anonymize_customer($1, 'pedido do titular')", [customer_id]);
    const [m] = (await db.query<{ phone: string | null; status: string }>("select phone, status from public.whatsapp_messages where order_id = $1", [r.order_id])).rows;
    expect(m).toEqual({ phone: null, status: "skipped" });
  });
});
