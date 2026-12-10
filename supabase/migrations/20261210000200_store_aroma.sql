-- Loja pública: mostra o aroma na página do produto e permite buscar por aroma.
-- Apenas redefine as funções de leitura (mesma assinatura e permissões).

create or replace function public.store_product(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id, 'slug', p.slug, 'name', p.name, 'aroma', p.aroma, 'description', p.description, 'price', p.sale_price,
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
   where p.company_id = private.store_company_id() and p.slug = p_slug and p.status = 'active' and p.show_in_store;
$$;

create or replace function public.store_products(
  p_category uuid default null,
  p_search   text default null,
  p_limit    int default 48,
  p_offset   int default 0
)
returns table (id uuid, slug text, name text, price numeric, category_id uuid, category_name text,
               image_path text, available numeric, total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with visible as (
    select p.*, cat.name as cat_name
      from public.products p
      left join public.product_categories cat on cat.id = p.category_id
     where p.company_id = private.store_company_id() and p.status = 'active' and p.show_in_store
       and (p_category is null or p.category_id = p_category
            or p.category_id in (select c.id from public.product_categories c where c.parent_id = p_category))
       and (coalesce(btrim(p_search), '') = ''
            or p.name ilike '%' || btrim(p_search) || '%'
            or p.aroma ilike '%' || btrim(p_search) || '%')
  )
  select v.id, v.slug, v.name, v.sale_price, v.category_id, v.cat_name,
         private.store_main_image(v.id),
         greatest(coalesce(b.quantity - b.reserved_quantity, 0), 0),
         count(*) over ()
    from visible v
    left join public.stock_balances b on b.company_id = v.company_id and b.product_id = v.id
   order by (coalesce(b.quantity - b.reserved_quantity, 0) > 0) desc, v.created_at desc, v.id
   limit least(greatest(coalesce(p_limit, 48), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;
