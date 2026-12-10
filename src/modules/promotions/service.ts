import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireMembership, requireRole } from "@/lib/auth/dal";
import { dbErrorMessage, toFieldErrors, type ActionResult } from "@/lib/action-result";
import { parseDecimal } from "@/modules/inventory/domain";
import { CATALOG_ROLES } from "@/modules/inventory/service";
import { fromLocalInput } from "./domain";

export type Promotion = {
  id: string;
  name: string;
  description: string | null;
  discount_type: "percent" | "amount";
  discount_value: number;
  applies_to: "all" | "category" | "products";
  category_id: string | null;
  starts_at: string;
  ends_at: string | null;
  active: boolean;
  created_at: string;
};
export type PromotionDetail = Promotion & { product_ids: string[] };
export type PromotionListItem = Promotion & { category: { name: string } | null; products: { count: number }[] };

const COLUMNS = "id, name, description, discount_type, discount_value, applies_to, category_id, starts_at, ends_at, active, created_at";

export async function listPromotions(): Promise<PromotionListItem[]> {
  const { companyId } = await requireMembership();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("promotions")
    .select(`${COLUMNS}, category:product_categories(name), products:promotion_products(count)`)
    .eq("company_id", companyId)
    .order("starts_at", { ascending: false })
    .limit(200);
  if (error) throw new Error("Não foi possível carregar as promoções.");
  return ((data ?? []) as unknown as PromotionListItem[]).map((p) => ({ ...p, discount_value: Number(p.discount_value) }));
}

export async function getPromotion(id: string): Promise<PromotionDetail | null> {
  const { companyId } = await requireMembership();
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("promotions").select(`${COLUMNS}, items:promotion_products(product_id)`).eq("company_id", companyId).eq("id", id).maybeSingle();
  if (!data) return null;
  const { items, ...p } = data as unknown as Promotion & { items: { product_id: string }[] };
  return { ...p, discount_value: Number(p.discount_value), product_ids: items.map((i) => i.product_id) };
}

/** Produtos para escolher na promoção. */
export async function listProductOptions() {
  const { companyId } = await requireMembership();
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("id, name, aroma, sale_price, show_in_store")
    .eq("company_id", companyId)
    .eq("status", "active")
    .order("name")
    .limit(1000);
  return (data ?? []).map((p) => ({ ...p, sale_price: Number(p.sale_price) })) as {
    id: string;
    name: string;
    aroma: string | null;
    sale_price: number;
    show_in_store: boolean;
  }[];
}

const promotionSchema = z
  .object({
    name: z.string().trim().min(2, "Dê um nome à promoção.").max(80, "Máximo de 80 caracteres."),
    description: z
      .string()
      .trim()
      .max(300, "Máximo de 300 caracteres.")
      .optional()
      .transform((v) => v || null),
    discount_type: z.enum(["percent", "amount"]),
    discount_value: z
      .string()
      .trim()
      .refine((v) => v !== "" && !Number.isNaN(parseDecimal(v)) && parseDecimal(v) > 0, "Informe o desconto.")
      .transform(parseDecimal),
    applies_to: z.enum(["all", "category", "products"]),
    category_id: z
      .string()
      .optional()
      .transform((v) => v || null)
      .pipe(z.uuid().nullable()),
    product_ids: z.array(z.uuid()).max(500).default([]),
    starts_at: z.string().transform((v, ctx) => {
      const iso = fromLocalInput(v);
      if (!iso) ctx.addIssue({ code: "custom", message: "Informe o início." });
      return iso ?? "";
    }),
    ends_at: z
      .string()
      .optional()
      .transform((v, ctx) => {
        if (!v) return null;
        const iso = fromLocalInput(v);
        if (!iso) ctx.addIssue({ code: "custom", message: "Data inválida." });
        return iso;
      }),
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.discount_type === "percent" && v.discount_value > 90) ctx.addIssue({ code: "custom", path: ["discount_value"], message: "No máximo 90%." });
    if (v.applies_to === "category" && !v.category_id) ctx.addIssue({ code: "custom", path: ["category_id"], message: "Escolha a categoria." });
    if (v.applies_to === "products" && v.product_ids.length === 0) ctx.addIssue({ code: "custom", path: ["product_ids"], message: "Escolha ao menos um produto." });
    if (v.ends_at && v.starts_at && v.ends_at <= v.starts_at) ctx.addIssue({ code: "custom", path: ["ends_at"], message: "O fim deve ser depois do início." });
  });

export async function savePromotion(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const { companyId, user } = await requireRole(CATALOG_ROLES);
  const parsed = promotionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error.issues) };
  const { product_ids, ...v } = parsed.data;
  const row = {
    ...v,
    discount_value: Math.round(v.discount_value * 100) / 100,
    category_id: v.applies_to === "category" ? v.category_id : null,
  };
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from("promotions").update(row).eq("company_id", companyId).eq("id", id).select("id").single()
    : await supabase.from("promotions").insert({ ...row, company_id: companyId, created_by: user.id }).select("id").single();
  if (error || !data) return { ok: false, error: dbErrorMessage(error) };

  // produtos escolhidos: substitui a lista
  const ids = v.applies_to === "products" ? [...new Set(product_ids)] : [];
  const { error: delError } = await supabase.from("promotion_products").delete().eq("promotion_id", data.id);
  if (delError) return { ok: false, error: dbErrorMessage(delError) };
  if (ids.length) {
    const { error: insError } = await supabase
      .from("promotion_products")
      .insert(ids.map((product_id) => ({ company_id: companyId, promotion_id: data.id, product_id })));
    if (insError) return { ok: false, error: dbErrorMessage(insError) };
  }
  return { ok: true, data: { id: data.id }, message: "Promoção salva. A loja atualiza em alguns minutos." };
}

export async function deletePromotion(id: string): Promise<ActionResult> {
  const { companyId } = await requireRole(CATALOG_ROLES);
  const supabase = await createClient();
  const { error } = await supabase.from("promotions").delete().eq("company_id", companyId).eq("id", id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return { ok: true, message: "Promoção excluída." };
}
