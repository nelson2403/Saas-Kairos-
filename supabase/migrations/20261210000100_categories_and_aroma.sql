-- =====================================================================
-- SAS KAIRÓS — Categorias de matérias-primas
-- Mesmo modelo das categorias de produtos (árvore, nome único por nível,
-- sem ciclos, sem cruzar empresas). São listas separadas: categorias de
-- matérias-primas nunca aparecem na loja.
-- =====================================================================

create table public.raw_material_categories (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  parent_id   uuid,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  sort_order  int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, parent_id) references public.raw_material_categories (company_id, id) on delete set null (parent_id),
  check (parent_id is null or parent_id <> id)
);
create unique index raw_material_categories_name_uq
  on public.raw_material_categories (company_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create or replace function private.check_raw_material_category_cycle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is not null and exists (
    with recursive up as (
      select c.id, c.parent_id from public.raw_material_categories c where c.id = new.parent_id
      union all
      select c.id, c.parent_id from public.raw_material_categories c join up on c.id = up.parent_id
    )
    select 1 from up where up.id = new.id
  ) then
    raise exception 'Categoria não pode ser subcategoria de si mesma' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger raw_material_categories_cycle before insert or update of parent_id on public.raw_material_categories
  for each row execute function private.check_raw_material_category_cycle();
create trigger raw_material_categories_updated_at before update on public.raw_material_categories
  for each row execute function private.set_updated_at();
create trigger raw_material_categories_audit after insert or update or delete on public.raw_material_categories
  for each row execute function private.audit_row();

alter table public.raw_materials add column category_id uuid;
alter table public.raw_materials
  add constraint raw_materials_category_fk foreign key (company_id, category_id)
  references public.raw_material_categories (company_id, id) on delete set null (category_id);
create index raw_materials_category_idx on public.raw_materials (category_id) where category_id is not null;

alter table public.raw_material_categories enable row level security;
create policy raw_material_categories_select on public.raw_material_categories for select to authenticated
  using (private.is_company_member(company_id));
create policy raw_material_categories_insert on public.raw_material_categories for insert to authenticated
  with check (private.has_company_role(company_id, array['owner', 'admin', 'manager']));
create policy raw_material_categories_update on public.raw_material_categories for update to authenticated
  using (private.has_company_role(company_id, array['owner', 'admin', 'manager']))
  with check (private.has_company_role(company_id, array['owner', 'admin', 'manager']));
create policy raw_material_categories_delete on public.raw_material_categories for delete to authenticated
  using (private.has_company_role(company_id, array['owner', 'admin', 'manager']));
revoke insert, update, delete, truncate on public.raw_material_categories from anon;

-- ---------------------------------------------------------------------
-- Aroma do produto (ex.: Categoria "Velas aromáticas", Produto "Vela 200g", Aroma "Chá branco")
-- ---------------------------------------------------------------------
alter table public.products
  add column aroma text check (aroma is null or char_length(btrim(aroma)) between 1 and 80);
