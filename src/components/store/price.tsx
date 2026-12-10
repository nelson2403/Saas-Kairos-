import { formatMoney } from "@/modules/inventory/domain";

/** Preço da loja: com promoção mostra o original riscado antes do novo. */
export function Price({ price, original, className }: { price: number; original?: number | null; className?: string }) {
  if (!original || original <= price) return <span className={`tabular-nums ${className ?? ""}`}>{formatMoney(price)}</span>;
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-2 tabular-nums ${className ?? ""}`}>
      <s className="text-[0.8em] text-muted-foreground" aria-label={`de ${formatMoney(original)}`}>
        {formatMoney(original)}
      </s>
      <span aria-label={`por ${formatMoney(price)}`}>{formatMoney(price)}</span>
    </span>
  );
}
