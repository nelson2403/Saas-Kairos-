import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createTestDb, createUser, type TestDb } from "./harness";

let db: TestDb;
let owner: string;
let viewer: string;
let company: string;
let other: string;
let gram: string;

const q = <T,>(user: string, sql: string, params: unknown[] = []) =>
  asUser(db, user, async (tx) => (await tx.query<T>(sql, params)).rows, { commit: true });

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dono@example.com");
  viewer = await createUser(db, "leitura@example.com");
  const outsider = await createUser(db, "outra@example.com");
  await db.exec("update private.app_config set single_company = false");
  company = (await q<{ id: string }>(owner, "select public.create_company_with_owner('Kairós') as id"))[0].id;
  other = (await q<{ id: string }>(outsider, "select public.create_company_with_owner('Outra') as id"))[0].id;
  await db.query(
    "insert into public.company_members (company_id, user_id, role_id) select $1, $2, id from public.roles where company_id is null and key = 'viewer'",
    [company, viewer],
  );
  gram = (await db.query<{ id: string }>("select id from public.measurement_units where company_id is null and code = 'g'")).rows[0].id;
}, 60_000);

describe("categorias de matérias-primas", () => {
  it("cria árvore, recusa nome repetido no mesmo nível e ciclo", async () => {
    const [ceras] = await q<{ id: string }>(owner, "insert into public.raw_material_categories (company_id, name) values ($1, 'Ceras') returning id", [company]);
    const [soja] = await q<{ id: string }>(
      owner,
      "insert into public.raw_material_categories (company_id, name, parent_id) values ($1, 'Soja', $2) returning id",
      [company, ceras.id],
    );
    await expect(q(owner, "insert into public.raw_material_categories (company_id, name) values ($1, 'ceras')", [company])).rejects.toThrow(/raw_material_categories_name_uq/);
    await expect(q(owner, "update public.raw_material_categories set parent_id = $1 where id = $2", [soja.id, ceras.id])).rejects.toThrow(/si mesma/);
  });

  it("matéria-prima recebe categoria; excluir a categoria deixa a matéria-prima sem categoria", async () => {
    const [cat] = await q<{ id: string }>(owner, "insert into public.raw_material_categories (company_id, name) values ($1, 'Essências') returning id", [company]);
    const [mp] = await q<{ id: string }>(
      owner,
      "insert into public.raw_materials (company_id, name, unit_id, category_id) values ($1, 'Essência chá branco', $2, $3) returning id",
      [company, gram, cat.id],
    );
    await q(owner, "delete from public.raw_material_categories where id = $1", [cat.id]);
    const [row] = await q<{ category_id: string | null }>(owner, "select category_id from public.raw_materials where id = $1", [mp.id]);
    expect(row.category_id).toBeNull();
  });

  it("não usa categoria de outra empresa; leitura não cria categoria", async () => {
    const [foreign] = await db
      .query<{ id: string }>("insert into public.raw_material_categories (company_id, name) values ($1, 'Alheia') returning id", [other])
      .then((r) => r.rows);
    await expect(
      q(owner, "insert into public.raw_materials (company_id, name, unit_id, category_id) values ($1, 'Pavio', $2, $3)", [company, gram, foreign.id]),
    ).rejects.toThrow(/raw_materials_category_fk/);
    await expect(q(viewer, "insert into public.raw_material_categories (company_id, name) values ($1, 'X')", [company])).rejects.toThrow(/row-level security/);
    expect(await q(viewer, "select id from public.raw_material_categories where company_id = $1", [other])).toHaveLength(0);
  });
});

describe("aroma do produto", () => {
  it("guarda o aroma e recusa vazio ou longo demais", async () => {
    const unit = (await db.query<{ id: string }>("select id from public.measurement_units where company_id is null and code = 'un'")).rows[0].id;
    const [p] = await q<{ aroma: string }>(
      owner,
      "insert into public.products (company_id, name, slug, unit_id, sale_price, aroma) values ($1, 'Vela aromática 200g', 'vela-200g', $2, 84, 'Chá branco') returning aroma",
      [company, unit],
    );
    expect(p.aroma).toBe("Chá branco");
    await expect(
      q(owner, "insert into public.products (company_id, name, slug, unit_id, sale_price, aroma) values ($1, 'Outra', 'outra', $2, 1, '  ')", [company, unit]),
    ).rejects.toThrow(/check/);
    await expect(
      q(owner, "insert into public.products (company_id, name, slug, unit_id, sale_price, aroma) values ($1, 'Outra', 'outra', $2, 1, $3)", [company, unit, "a".repeat(81)]),
    ).rejects.toThrow(/check/);
  });
});
