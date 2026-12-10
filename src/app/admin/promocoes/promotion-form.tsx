"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, Input, Select, Textarea } from "@/components/ui/input";
import { formatMoney } from "@/modules/inventory/domain";
import { toLocalInput } from "@/modules/promotions/domain";
import type { PromotionDetail } from "@/modules/promotions/service";
import { deletePromotionAction, savePromotionAction } from "./actions";

type ProductOption = { id: string; name: string; aroma: string | null; sale_price: number; show_in_store: boolean };

export function PromotionForm({
  promotion,
  categories,
  products,
  canEdit,
}: {
  promotion: PromotionDetail | null;
  categories: { id: string; path: string }[];
  products: ProductOption[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [type, setType] = useState(promotion?.discount_type ?? "percent");
  const [appliesTo, setAppliesTo] = useState(promotion?.applies_to ?? "all");
  const [selected, setSelected] = useState<Set<string>>(new Set(promotion?.product_ids ?? []));
  const [filter, setFilter] = useState("");
  const defaultStart = useMemo(() => toLocalInput(promotion?.starts_at ?? new Date().toISOString()), [promotion]);

  const visible = products.filter((p) => `${p.name} ${p.aroma ?? ""}`.toLowerCase().includes(filter.trim().toLowerCase()));

  function submit(form: HTMLFormElement) {
    const f = new FormData(form);
    setErrors({});
    setFeedback(null);
    start(async () => {
      const r = await savePromotionAction(promotion?.id ?? null, {
        name: f.get("name"),
        description: f.get("description"),
        discount_type: type,
        discount_value: f.get("discount_value"),
        applies_to: appliesTo,
        category_id: f.get("category_id") ?? "",
        product_ids: [...selected],
        starts_at: f.get("starts_at"),
        ends_at: f.get("ends_at") ?? "",
        active: f.get("active") === "on",
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        setFeedback({ ok: false, text: r.error ?? "Confira os campos destacados." });
        return;
      }
      setFeedback({ ok: true, text: r.message ?? "Salvo." });
      if (!promotion) router.push(`/admin/promocoes/${r.data.id}`);
      else router.refresh();
    });
  }

  function remove() {
    if (!promotion || !window.confirm(`Excluir a promoção "${promotion.name}"? Os preços na loja voltam ao normal.`)) return;
    start(async () => {
      const r = await deletePromotionAction(promotion.id);
      if (r.ok) router.push("/admin/promocoes");
      else setFeedback({ ok: false, text: r.error ?? "Não foi possível excluir." });
    });
  }

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget);
      }}
    >
      <fieldset disabled={!canEdit || pending} className="grid gap-4 md:grid-cols-2">
        <Field label="Nome da promoção" htmlFor="name" error={errors.name} hint="Aparece na loja. Ex.: Semana das velas" className="md:col-span-2">
          <Input id="name" name="name" defaultValue={promotion?.name} maxLength={80} required />
        </Field>
        <Field label="Descrição (opcional)" htmlFor="description" error={errors.description} hint="Uma frase curta para a loja e para a mensagem." className="md:col-span-2">
          <Textarea id="description" name="description" rows={2} maxLength={300} defaultValue={promotion?.description ?? ""} />
        </Field>

        <Field label="Tipo de desconto" htmlFor="discount_type">
          <Select id="discount_type" value={type} onChange={(e) => setType(e.target.value as "percent" | "amount")}>
            <option value="percent">Porcentagem (%)</option>
            <option value="amount">Valor em reais (R$)</option>
          </Select>
        </Field>
        <Field label={type === "percent" ? "Desconto (%)" : "Desconto (R$ por unidade)"} htmlFor="discount_value" error={errors.discount_value}>
          <Input
            id="discount_value"
            name="discount_value"
            inputMode="decimal"
            defaultValue={promotion ? String(promotion.discount_value).replace(".", ",") : ""}
            placeholder={type === "percent" ? "15" : "10,00"}
            required
          />
        </Field>

        <Field label="Vale para" htmlFor="applies_to" className="md:col-span-2">
          <Select id="applies_to" value={appliesTo} onChange={(e) => setAppliesTo(e.target.value as "all" | "category" | "products")}>
            <option value="all">Todos os produtos da loja</option>
            <option value="category">Uma categoria (inclui as subcategorias)</option>
            <option value="products">Produtos escolhidos</option>
          </Select>
        </Field>

        {appliesTo === "category" && (
          <Field label="Categoria" htmlFor="category_id" error={errors.category_id} className="md:col-span-2">
            <Select id="category_id" name="category_id" defaultValue={promotion?.category_id ?? ""}>
              <option value="">Escolha…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.path}
                </option>
              ))}
            </Select>
          </Field>
        )}

        {appliesTo === "products" && (
          <div className="space-y-2 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">
                Produtos <span className="font-normal text-muted-foreground">({selected.size} escolhido(s))</span>
              </p>
              <Input type="search" placeholder="Filtrar por nome ou aroma" value={filter} onChange={(e) => setFilter(e.target.value)} className="md:w-64" aria-label="Filtrar produtos" />
            </div>
            <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {visible.map((p) => (
                <li key={p.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted">
                    <input
                      type="checkbox"
                      className="size-4 accent-tinta"
                      checked={selected.has(p.id)}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(p.id);
                        else next.delete(p.id);
                        setSelected(next);
                      }}
                    />
                    <span className="flex-1">
                      {p.name}
                      {p.aroma && <span className="text-muted-foreground"> · {p.aroma}</span>}
                      {!p.show_in_store && <span className="text-muted-foreground"> (fora da loja)</span>}
                    </span>
                    <span className="tabular-nums text-muted-foreground">{formatMoney(p.sale_price)}</span>
                  </label>
                </li>
              ))}
              {!visible.length && <li className="px-3 py-4 text-center text-sm text-muted-foreground">Nenhum produto encontrado.</li>}
            </ul>
            <FieldError message={errors.product_ids} />
          </div>
        )}

        <Field label="Início" htmlFor="starts_at" error={errors.starts_at} hint="Horário de Brasília">
          <Input id="starts_at" name="starts_at" type="datetime-local" defaultValue={defaultStart} required />
        </Field>
        <Field label="Fim (opcional)" htmlFor="ends_at" error={errors.ends_at} hint="Sem fim: vale até você pausar ou excluir.">
          <Input id="ends_at" name="ends_at" type="datetime-local" defaultValue={toLocalInput(promotion?.ends_at)} />
        </Field>

        <label className="flex items-center gap-3 text-sm md:col-span-2">
          <input type="checkbox" name="active" defaultChecked={promotion?.active ?? true} className="size-4 accent-tinta" />
          Promoção ativa (desmarque para pausar sem excluir)
        </label>
      </fieldset>

      {feedback && (feedback.ok ? <p className="text-sm text-success">{feedback.text}</p> : <FieldError message={feedback.text} />)}

      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
            Salvar promoção
          </Button>
          {promotion && (
            <Button type="button" variant="ghost" onClick={remove} disabled={pending}>
              <Trash2 aria-hidden /> Excluir
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
