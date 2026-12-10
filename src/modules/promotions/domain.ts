/** Regras das promoções sem acesso a banco (testáveis). */

export type PromotionState = "active" | "scheduled" | "ended" | "paused";

export const PROMOTION_STATE: Record<PromotionState, { label: string; tone: "success" | "warning" | "neutral" | "danger" }> = {
  active: { label: "Em andamento", tone: "success" },
  scheduled: { label: "Agendada", tone: "warning" },
  ended: { label: "Encerrada", tone: "neutral" },
  paused: { label: "Pausada", tone: "neutral" },
};

export function promotionState(p: { active: boolean; starts_at: string; ends_at: string | null }, now = new Date()): PromotionState {
  if (!p.active) return "paused";
  if (p.ends_at && new Date(p.ends_at) <= now) return "ended";
  if (new Date(p.starts_at) > now) return "scheduled";
  return "active";
}

/** Brasil sem horário de verão desde 2019: horário de Brasília = UTC-3. */
const BRT_OFFSET = "-03:00";

/** "2026-12-11T08:00" (campo do formulário, horário de Brasília) → ISO. */
export function fromLocalInput(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00${BRT_OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO → "2026-12-11T08:00" no horário de Brasília (valor do campo). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function discountLabel(type: string, value: number) {
  return type === "percent"
    ? `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value)}% de desconto`
    : `${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value)} de desconto`;
}
