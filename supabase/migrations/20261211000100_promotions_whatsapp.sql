-- =====================================================================
-- SAS KAIRÓS — Promoções na loja e WhatsApp (Evolution API)
--
-- Promoções:
--  * Desconto em % ou em R$, para toda a loja, uma categoria (com as
--    subcategorias) ou produtos escolhidos, com início e fim.
--  * O preço promocional é calculado SEMPRE no banco: catálogo, carrinho e
--    checkout usam a mesma função. O navegador nunca define preço.
--  * Valem só na loja virtual; vendas do painel seguem o preço informado.
--
-- WhatsApp:
--  * Mensagens passam por uma fila (whatsapp_messages) com chave única por
--    motivo (pedido, promoção+cliente), então nunca há envio duplicado.
--  * Confirmação de pedido da loja: entra na fila junto com o pedido (mesma
--    transação), se a integração estiver conectada e o envio ativado.
--  * Promoções vão só para clientes que autorizaram WhatsApp (LGPD) e podem
--    sair respondendo SAIR. A autorização é conferida de novo na hora do envio.
--  * Credenciais da Evolution ficam em integration_secrets (criptografadas
--    no servidor). QR Code nunca é gravado.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Promoções
-- ---------------------------------------------------------------------
create table public.promotions (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 2 and 80),
  description     text check (description is null or char_length(description) <= 300),
  discount_type   text not null check (discount_type in ('percent', 'amount')),
  discount_value  numeric(14, 2) not null check (discount_value > 0),
  applies_to      text not null default 'all' check (applies_to in ('all', 'category', 'products')),
  category_id     uuid,
  starts_at       timestamptz not null default now(),
  ends_at         timestamptz,
  active          boolean not null default true,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (company_id, id),
  check (discount_type <> 'percent' or discount_value <= 90),
  check (ends_at is null or ends_at > starts_at),
  foreign key (company_id, category_id) references public.product_categories (company_id, id) on delete set null (category_id)
);
create index promotions_company_idx on public.promotions (company_id, starts_at desc);

create table public.promotion_products (
  company_id    uuid not null,
  promotion_id  uuid not null,
  product_id    uuid not null,
  primary key (promotion_id, product_id),
  foreign key (company_id, promotion_id) references public.promotions (company_id, id) on delete cascade,
  foreign key (company_id, product_id) references public.products (company_id, id) on delete cascade
);
create index promotion_products_product_idx on public.promotion_products (product_id);

create trigger promotions_updated_at before update on public.promotions
  for each row execute function private.set_updated_at();
create trigger promotions_audit after insert or update or delete on public.promotions
  for each row execute function private.audit_row();

alter table public.promotions enable row level security;
alter table public.promotion_products enable row level security;
create policy promotions_select on public.promotions for select to authenticated
  using (private.is_company_member(company_id));
create policy promotions_insert on public.promotions for insert to authenticated
  with check (private.has_company_role(company_id, array['owner', 'admin', 'manager']));
create policy promotions_update on public.promotions for update to authenticated
  using (private.has_company_role(company_id, array['owner', 'admin', 'manager']))
  with check (private.has_company_role(company_id, array['owner', 'admin', 'manager']));
create policy promotions_delete on public.promotions for delete to authenticated
  using (private.has_company_role(company_id, array['owner', 'admin', 'manager']));
create policy promotion_products_select on public.promotion_products for select to authenticated
  using (private.is_company_member(company_id));
create policy promotion_products_insert on public.promotion_products for insert to authenticated
  with check (private.has_company_role(company_id, array['owner', 'admin', 'manager']));
create policy promotion_products_delete on public.promotion_products for delete to authenticated
  using (private.has_company_role(company_id, array['owner', 'admin', 'manager']));
revoke insert, update, delete, truncate on public.promotions, public.promotion_products from anon;

-- Melhor preço promocional vigente para um produto (nenhuma linha = sem promoção).
-- Desconto que zeraria o preço não se aplica.
create or replace function private.promo_price(p_company_id uuid, p_product_id uuid, p_category_id uuid, p_price numeric)
returns table (price numeric, promotion_id uuid, promotion_name text, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select x.price, x.id, x.name, x.ends_at
    from (
      select round(case when pr.discount_type = 'percent' then p_price * (1 - pr.discount_value / 100)
                        else p_price - pr.discount_value end, 2) as price,
             pr.id, pr.name, pr.ends_at, pr.created_at
        from public.promotions pr
       where pr.company_id = p_company_id and pr.active
         and pr.starts_at <= now() and (pr.ends_at is null or pr.ends_at > now())
         and (pr.applies_to = 'all'
              or (pr.applies_to = 'category' and pr.category_id is not null and p_category_id is not null
                  and (p_category_id = pr.category_id
                       or p_category_id in (select c.id from public.product_categories c where c.parent_id = pr.category_id)))
              or (pr.applies_to = 'products'
                  and exists (select 1 from public.promotion_products pp where pp.promotion_id = pr.id and pp.product_id = p_product_id)))
    ) x
   where p_price > 0 and x.price > 0 and x.price < p_price
   order by x.price, x.created_at
   limit 1;
$$;
revoke execute on function private.promo_price(uuid, uuid, uuid, numeric) from public, anon, authenticated;

-- Item do pedido guarda qual promoção definiu o preço (relatórios).
alter table public.order_items add column promotion_id uuid references public.promotions (id) on delete set null;

-- ---------------------------------------------------------------------
-- Núcleo de criação de pedido: na loja o preço é o promocional vigente
-- (única mudança em relação à versão da Fase 6).
-- ---------------------------------------------------------------------
create or replace function private.create_order(
  p_company_id      uuid,
  p_channel         text,
  p_customer_id     uuid,
  p_items           jsonb,
  p_discount        numeric,
  p_shipping        numeric,
  p_due_date        date,
  p_notes           text,
  p_reserved_until  timestamptz,
  p_delivery_method text,
  p_delivery_address jsonb,
  p_idempotency_key text,
  p_store_only      boolean
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_number bigint;
  v_item jsonb;
  v_product public.products;
  v_qty numeric;
  v_price numeric;
  v_promo uuid;
  v_subtotal numeric := 0;
  v_total numeric;
  v_seen uuid[] := '{}';
  v_sort int := 0;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Inclua ao menos um produto' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'Pedido com itens demais (máximo 200)' using errcode = 'P0001';
  end if;
  if coalesce(p_discount, 0) < 0 or coalesce(p_shipping, 0) < 0 then
    raise exception 'Desconto e frete não podem ser negativos' using errcode = 'P0001';
  end if;

  v_number := private.next_document_number(p_company_id, 'order');
  insert into public.orders (company_id, number, channel, customer_id, subtotal, discount, shipping, total, due_date, notes,
                             reserved_until, delivery_method, delivery_address, idempotency_key, created_by)
  values (p_company_id, v_number, p_channel, p_customer_id, 0, 0, 0, 0, p_due_date, nullif(btrim(p_notes), ''),
          p_reserved_until, p_delivery_method, p_delivery_address, p_idempotency_key, (select auth.uid()))
  returning * into v_order;

  -- ordem fixa de travamento (id do produto)
  for v_item in select e from jsonb_array_elements(p_items) e order by (e ->> 'product_id')
  loop
    select * into v_product from public.products where id = (v_item ->> 'product_id')::uuid and company_id = p_company_id;
    if v_product.id is null or (p_store_only and not v_product.show_in_store) then
      raise exception 'Produto não encontrado' using errcode = 'P0001';
    end if;
    if v_product.status <> 'active' then
      raise exception '"%" não está disponível para venda', v_product.name using errcode = 'P0001';
    end if;
    if v_product.id = any (v_seen) then
      raise exception '"%" aparece mais de uma vez', v_product.name using errcode = 'P0001';
    end if;
    v_seen := v_seen || v_product.id;
    v_qty := (v_item ->> 'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantidade inválida para "%"', v_product.name using errcode = 'P0001';
    end if;
    -- na loja o preço é sempre o do cadastro, ou o promocional vigente
    v_promo := null;
    if p_store_only then
      select pp.price, pp.promotion_id into v_price, v_promo
        from private.promo_price(p_company_id, v_product.id, v_product.category_id, v_product.sale_price) pp;
      v_price := round(coalesce(v_price, v_product.sale_price), 2);
    else
      v_price := round(coalesce((v_item ->> 'unit_price')::numeric, v_product.sale_price), 2);
    end if;
    if v_price < 0 then
      raise exception 'Preço inválido para "%"', v_product.name using errcode = 'P0001';
    end if;

    perform private.reserve_product(p_company_id, v_product.id, v_qty, v_product.name);
    insert into public.order_items (company_id, order_id, product_id, quantity, unit_price, total, sort_order, promotion_id)
    values (p_company_id, v_order.id, v_product.id, v_qty, v_price, round(v_qty * v_price, 2), v_sort, v_promo);
    v_subtotal := v_subtotal + round(v_qty * v_price, 2);
    v_sort := v_sort + 1;
  end loop;

  v_total := v_subtotal - round(coalesce(p_discount, 0), 2) + round(coalesce(p_shipping, 0), 2);
  if v_total < 0 then
    raise exception 'Desconto maior que o valor do pedido' using errcode = 'P0001';
  end if;
  update public.orders
     set subtotal = v_subtotal, discount = round(coalesce(p_discount, 0), 2), shipping = round(coalesce(p_shipping, 0), 2), total = v_total
   where id = v_order.id
  returning * into v_order;

  if v_total > 0 then
    insert into public.financial_transactions (company_id, type, category_id, description, amount, due_date, competence_date,
                                               customer_id, source_type, source_id, created_by)
    values (p_company_id, 'income', private.category_id('sales'), 'Pedido ' || v_number, v_total,
            coalesce(p_due_date, v_today), v_today, p_customer_id, 'order', v_order.id, (select auth.uid()));
  end if;
  return v_order;
end;
$$;
revoke execute on function private.create_order(uuid, text, uuid, jsonb, numeric, numeric, date, text, timestamptz, text, jsonb, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Leitura pública da loja com preço promocional (e aroma)
-- ---------------------------------------------------------------------
drop function public.store_products(uuid, text, int, int);
create function public.store_products(
  p_category uuid default null,
  p_search   text default null,
  p_limit    int default 48,
  p_offset   int default 0,
  p_on_sale  boolean default false
)
returns table (id uuid, slug text, name text, price numeric, original_price numeric, category_id uuid, category_name text,
               image_path text, available numeric, total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with visible as (
    select p.*, cat.name as cat_name, pp.price as promo
      from public.products p
      left join public.product_categories cat on cat.id = p.category_id
      left join lateral private.promo_price(p.company_id, p.id, p.category_id, p.sale_price) pp on true
     where p.company_id = private.store_company_id() and p.status = 'active' and p.show_in_store
       and (p_category is null or p.category_id = p_category
            or p.category_id in (select c.id from public.product_categories c where c.parent_id = p_category))
       and (coalesce(btrim(p_search), '') = ''
            or p.name ilike '%' || btrim(p_search) || '%'
            or p.aroma ilike '%' || btrim(p_search) || '%')
       and (not coalesce(p_on_sale, false) or pp.price is not null)
  )
  select v.id, v.slug, v.name, coalesce(v.promo, v.sale_price), case when v.promo is not null then v.sale_price end,
         v.category_id, v.cat_name,
         private.store_main_image(v.id),
         greatest(coalesce(b.quantity - b.reserved_quantity, 0), 0),
         count(*) over ()
    from visible v
    left join public.stock_balances b on b.company_id = v.company_id and b.product_id = v.id
   order by (coalesce(b.quantity - b.reserved_quantity, 0) > 0) desc, v.created_at desc, v.id
   limit least(greatest(coalesce(p_limit, 48), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.store_product(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id, 'slug', p.slug, 'name', p.name, 'aroma', p.aroma, 'description', p.description,
           'price', coalesce(pp.price, p.sale_price),
           'original_price', case when pp.price is not null then p.sale_price end,
           'promotion', case when pp.price is null then null
                             else jsonb_build_object('id', pp.promotion_id, 'name', pp.promotion_name, 'ends_at', pp.ends_at) end,
           'sku', p.sku, 'unit', u.code,
           'category', case when cat.id is null then null else jsonb_build_object('id', cat.id, 'name', cat.name) end,
           'available', greatest(coalesce(b.quantity - b.reserved_quantity, 0), 0),
           'images', coalesce((select jsonb_agg(jsonb_build_object('path', i.storage_path, 'alt', i.alt) order by i.sort_order, i.created_at)
                                 from public.product_images i where i.product_id = p.id), '[]'::jsonb),
           'updated_at', p.updated_at)
    from public.products p
    join public.measurement_units u on u.id = p.unit_id
    left join public.product_categories cat on cat.id = p.category_id
    left join public.stock_balances b on b.company_id = p.company_id and b.product_id = p.id
    left join lateral private.promo_price(p.company_id, p.id, p.category_id, p.sale_price) pp on true
   where p.company_id = private.store_company_id() and p.slug = p_slug and p.status = 'active' and p.show_in_store;
$$;

drop function public.store_quote(uuid[]);
create function public.store_quote(p_product_ids uuid[])
returns table (id uuid, slug text, name text, price numeric, original_price numeric, image_path text, available numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.slug, p.name, coalesce(pp.price, p.sale_price), case when pp.price is not null then p.sale_price end,
         private.store_main_image(p.id),
         greatest(coalesce(b.quantity - b.reserved_quantity, 0), 0)
    from public.products p
    left join public.stock_balances b on b.company_id = p.company_id and b.product_id = p.id
    left join lateral private.promo_price(p.company_id, p.id, p.category_id, p.sale_price) pp on true
   where p.company_id = private.store_company_id() and p.status = 'active' and p.show_in_store
     and p.id = any (p_product_ids[1:100]);
$$;

-- Promoções vigentes (destaque na página inicial).
create or replace function public.store_promotions()
returns table (id uuid, name text, description text, discount_type text, discount_value numeric, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select pr.id, pr.name, pr.description, pr.discount_type, pr.discount_value, pr.ends_at
    from public.promotions pr
   where pr.company_id = private.store_company_id() and pr.active
     and pr.starts_at <= now() and (pr.ends_at is null or pr.ends_at > now())
   order by pr.ends_at nulls last, pr.created_at desc
   limit 6;
$$;

revoke execute on function public.store_products(uuid, text, int, int, boolean), public.store_quote(uuid[]), public.store_promotions() from public;
grant execute on function public.store_products(uuid, text, int, int, boolean), public.store_quote(uuid[]), public.store_promotions()
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- WhatsApp: fila de mensagens
-- ---------------------------------------------------------------------
create table public.whatsapp_messages (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  kind                 text not null check (kind in ('order_created', 'promotion', 'test')),
  order_id             uuid references public.orders (id) on delete set null,
  promotion_id         uuid references public.promotions (id) on delete set null,
  customer_id          uuid references public.customers (id) on delete set null,
  phone                text check (phone is null or phone ~ '^55[0-9]{10,11}$'),
  body                 text check (body is null or char_length(body) <= 4000),
  status               text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts             int not null default 0,
  error                text check (error is null or char_length(error) <= 300),
  provider_message_id  text,
  dedupe_key           text not null,
  claimed_at           timestamptz,
  sent_at              timestamptz,
  created_by           uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (company_id, dedupe_key),
  check (status not in ('pending', 'sending') or phone is not null)
);
create index whatsapp_messages_pending_idx on public.whatsapp_messages (company_id, created_at) where status = 'pending';
create index whatsapp_messages_company_idx on public.whatsapp_messages (company_id, created_at desc);
create index whatsapp_messages_promotion_idx on public.whatsapp_messages (promotion_id) where promotion_id is not null;

create trigger whatsapp_messages_updated_at before update on public.whatsapp_messages
  for each row execute function private.set_updated_at();

alter table public.whatsapp_messages enable row level security;
create policy whatsapp_messages_select on public.whatsapp_messages for select to authenticated
  using (private.has_company_role(company_id, array['owner', 'admin', 'manager']));
revoke insert, update, delete, truncate on public.whatsapp_messages from anon, authenticated;

-- Telefone no formato do WhatsApp (55 + DDD + número) ou null.
create or replace function private.wa_phone(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when d ~ '^[0-9]{10,11}$' then '55' || d
           when d ~ '^55[0-9]{10,11}$' then d
         end
    from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) x;
$$;

-- Configuração da integração (dados não sensíveis).
create or replace function private.whatsapp_ready(p_company_id uuid, p_flag text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select i.status = 'connected' and coalesce((i.config ->> p_flag)::boolean, true)
                     from public.integrations i
                    where i.company_id = p_company_id and i.provider = 'whatsapp_evolution'), false);
$$;
revoke execute on function private.whatsapp_ready(uuid, text) from public, anon, authenticated;

-- Pedido da loja → confirmação na fila (mesma transação do pedido).
create or replace function private.whatsapp_enqueue_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
begin
  if new.channel <> 'loja' or new.customer_id is null or not private.whatsapp_ready(new.company_id, 'order_message_enabled') then
    return null;
  end if;
  select private.wa_phone(c.phone) into v_phone from public.customers c where c.id = new.customer_id;
  if v_phone is null then
    return null;
  end if;
  insert into public.whatsapp_messages (company_id, kind, order_id, customer_id, phone, dedupe_key)
  values (new.company_id, 'order_created', new.id, new.customer_id, v_phone, 'order_created:' || new.id)
  on conflict (company_id, dedupe_key) do nothing;
  return null;
end;
$$;
create trigger orders_whatsapp_enqueue after insert on public.orders
  for each row execute function private.whatsapp_enqueue_order();

-- Cliente anonimizado: some da fila e do histórico de mensagens.
create or replace function private.whatsapp_forget_customer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.anonymized_at is not null and old.anonymized_at is null then
    update public.whatsapp_messages
       set phone = null, body = null,
           status = case when status in ('pending', 'sending') then 'skipped' else status end,
           error = case when status in ('pending', 'sending') then 'Cliente anonimizado' else error end
     where customer_id = new.id;
  end if;
  return null;
end;
$$;
create trigger customers_whatsapp_forget after update on public.customers
  for each row execute function private.whatsapp_forget_customer();

-- Clientes que podem receber promoções pelo WhatsApp.
create or replace function private.whatsapp_audience(p_company_id uuid)
returns table (customer_id uuid, name text, phone text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (private.wa_phone(c.phone)) c.id, c.name, private.wa_phone(c.phone)
    from public.customers c
   where c.company_id = p_company_id and c.whatsapp_opt_in and c.status = 'active' and c.anonymized_at is null
     and private.wa_phone(c.phone) is not null
   order by private.wa_phone(c.phone), c.created_at;
$$;
revoke execute on function private.whatsapp_audience(uuid) from public, anon, authenticated;

-- Painel: quantos clientes receberiam uma divulgação.
create or replace function public.fn_whatsapp_audience_count()
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_company uuid := private.current_company_id();
begin
  if v_company is null or not private.has_company_role(v_company, array['owner', 'admin', 'manager']) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return (select count(*) from private.whatsapp_audience(v_company));
end;
$$;

-- Painel: coloca a divulgação de uma promoção na fila (uma vez por cliente).
-- {nome} no texto vira o primeiro nome do cliente. A instrução de saída é sempre incluída.
create or replace function public.fn_whatsapp_enqueue_promotion(p_promotion_id uuid, p_body text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_promo public.promotions;
  v_body text := btrim(coalesce(p_body, ''));
  v_count int;
begin
  select * into v_promo from public.promotions where id = p_promotion_id;
  if v_promo.id is null or not private.has_company_role(v_promo.company_id, array['owner', 'admin', 'manager']) then
    raise exception 'Promoção não encontrada ou sem permissão' using errcode = '42501';
  end if;
  if not v_promo.active or (v_promo.ends_at is not null and v_promo.ends_at <= now()) then
    raise exception 'Esta promoção não está ativa' using errcode = 'P0001';
  end if;
  if char_length(v_body) not between 10 and 1500 then
    raise exception 'A mensagem deve ter entre 10 e 1500 caracteres' using errcode = 'P0001';
  end if;
  if not private.whatsapp_ready(v_promo.company_id, 'promotions_enabled') then
    raise exception 'Conecte o WhatsApp em Integrações antes de divulgar' using errcode = 'P0001';
  end if;

  insert into public.whatsapp_messages (company_id, kind, promotion_id, customer_id, phone, body, dedupe_key, created_by)
  select v_promo.company_id, 'promotion', v_promo.id, a.customer_id, a.phone,
         replace(v_body, '{nome}', split_part(btrim(a.name), ' ', 1))
           || E'\n\nPara não receber mais mensagens como esta, responda SAIR.',
         'promotion:' || v_promo.id || ':' || a.phone, (select auth.uid())
    from private.whatsapp_audience(v_promo.company_id) a
  on conflict (company_id, dedupe_key) do nothing;
  get diagnostics v_count = row_count;

  insert into public.audit_logs (company_id, actor_id, action, entity, entity_id, metadata)
  values (v_promo.company_id, (select auth.uid()), 'whatsapp_campaign', 'promotions', v_promo.id::text,
          jsonb_build_object('queued', v_count));
  return v_count;
end;
$$;

-- Painel: mensagem de teste para um número.
create or replace function public.fn_whatsapp_enqueue_test(p_phone text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid := private.current_company_id();
  v_phone text := private.wa_phone(p_phone);
  v_id uuid;
begin
  if v_company is null or not private.has_company_role(v_company, array['owner', 'admin']) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_phone is null then
    raise exception 'Informe o WhatsApp com DDD' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 1000 then
    raise exception 'Escreva a mensagem de teste' using errcode = 'P0001';
  end if;
  insert into public.whatsapp_messages (company_id, kind, phone, body, dedupe_key, created_by)
  values (v_company, 'test', v_phone, btrim(p_body), 'test:' || gen_random_uuid(), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- Painel: devolve para a fila uma mensagem que falhou.
create or replace function public.fn_whatsapp_retry(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_msg public.whatsapp_messages;
begin
  select * into v_msg from public.whatsapp_messages where id = p_message_id for update;
  if v_msg.id is null or not private.has_company_role(v_msg.company_id, array['owner', 'admin', 'manager']) then
    raise exception 'Mensagem não encontrada ou sem permissão' using errcode = '42501';
  end if;
  if v_msg.status <> 'failed' or v_msg.phone is null then
    raise exception 'Só é possível reenviar mensagens que falharam' using errcode = 'P0001';
  end if;
  update public.whatsapp_messages set status = 'pending', error = null, claimed_at = null where id = p_message_id;
end;
$$;

-- Servidor: separa mensagens para envio (sem que dois envios peguem a mesma).
create or replace function public.fn_whatsapp_claim(p_kinds text[], p_limit int, p_ids uuid[] default null)
returns setof public.whatsapp_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid := private.store_company_id();
begin
  -- envio interrompido (servidor caiu no meio): não reenvia sozinho para não duplicar
  update public.whatsapp_messages
     set status = 'failed', error = 'Envio interrompido. Confira no WhatsApp antes de reenviar.'
   where company_id = v_company and status = 'sending' and claimed_at < now() - interval '10 minutes';
  -- confirmação de pedido muito antiga não é mais útil
  update public.whatsapp_messages
     set status = 'skipped', error = 'Confirmação expirada (mais de 24 horas)'
   where company_id = v_company and status = 'pending' and kind = 'order_created' and created_at < now() - interval '24 hours';
  -- promoção: confere de novo a autorização do cliente e a validade da promoção
  update public.whatsapp_messages m
     set status = 'skipped', error = 'Cliente sem autorização ou promoção encerrada'
   where m.company_id = v_company and m.status = 'pending' and m.kind = 'promotion'
     and (not exists (select 1 from public.customers c
                       where c.id = m.customer_id and c.whatsapp_opt_in and c.anonymized_at is null and c.status = 'active')
          or not exists (select 1 from public.promotions p
                          where p.id = m.promotion_id and p.active and (p.ends_at is null or p.ends_at > now())));

  return query
  update public.whatsapp_messages m
     set status = 'sending', attempts = m.attempts + 1, claimed_at = now()
   where m.id in (select x.id from public.whatsapp_messages x
                   where x.company_id = v_company and x.status = 'pending' and x.kind = any (p_kinds)
                     and (p_ids is null or x.id = any (p_ids))
                   order by x.created_at
                   limit least(greatest(coalesce(p_limit, 1), 1), 20)
                   for update skip locked)
  returning m.*;
end;
$$;

-- Servidor: resultado do envio.
create or replace function public.fn_whatsapp_mark(p_message_id uuid, p_ok boolean, p_error text default null, p_provider_id text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.whatsapp_messages
     set status = case when p_ok then 'sent' else 'failed' end,
         sent_at = case when p_ok then now() end,
         error = case when p_ok then null else left(coalesce(p_error, 'Falha no envio'), 300) end,
         provider_message_id = left(p_provider_id, 120)
   where id = p_message_id and status = 'sending';
$$;

-- Servidor: cliente respondeu SAIR → revoga a autorização de WhatsApp (histórico de consentimento registra).
alter table public.customer_consents drop constraint customer_consents_source_check;
alter table public.customer_consents add constraint customer_consents_source_check
  check (source in ('painel', 'loja', 'anonimizacao', 'whatsapp'));

create or replace function public.fn_whatsapp_opt_out(p_phone text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid := private.store_company_id();
  v_phone text := private.wa_phone(p_phone);
  v_count int;
begin
  if v_phone is null then
    return 0;
  end if;
  perform set_config('kairos.consent_source', 'whatsapp', true);
  update public.customers
     set whatsapp_opt_in = false
   where company_id = v_company and whatsapp_opt_in and anonymized_at is null and private.wa_phone(phone) = v_phone;
  get diagnostics v_count = row_count;
  perform set_config('kairos.consent_source', '', true);
  update public.whatsapp_messages
     set status = 'skipped', error = 'Cliente pediu para sair'
   where company_id = v_company and status = 'pending' and kind = 'promotion' and phone = v_phone;
  return v_count;
end;
$$;

revoke execute on function public.fn_whatsapp_claim(text[], int, uuid[]), public.fn_whatsapp_mark(uuid, boolean, text, text),
  public.fn_whatsapp_opt_out(text) from public, anon, authenticated;
grant execute on function public.fn_whatsapp_claim(text[], int, uuid[]), public.fn_whatsapp_mark(uuid, boolean, text, text),
  public.fn_whatsapp_opt_out(text) to service_role;
revoke execute on function public.fn_whatsapp_audience_count(), public.fn_whatsapp_enqueue_promotion(uuid, text),
  public.fn_whatsapp_enqueue_test(text, text), public.fn_whatsapp_retry(uuid) from public, anon;
grant execute on function public.fn_whatsapp_audience_count(), public.fn_whatsapp_enqueue_promotion(uuid, text),
  public.fn_whatsapp_enqueue_test(text, text), public.fn_whatsapp_retry(uuid) to authenticated;
