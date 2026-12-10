/** Regras do WhatsApp sem acesso a banco ou rede (testáveis). */

export const DEFAULT_ORDER_TEMPLATE = `Olá, {nome}! Recebemos seu pedido nº {pedido} na {loja}.

{itens}

Subtotal: {subtotal}
{entrega}
Total: {total}

{pagamento}

Acompanhe seu pedido: {link}`;

export const ORDER_VARIABLES: [string, string][] = [
  ["{nome}", "primeiro nome do cliente"],
  ["{pedido}", "número do pedido"],
  ["{loja}", "nome da loja"],
  ["{itens}", "lista de produtos com quantidade e valor"],
  ["{subtotal}", "soma dos produtos"],
  ["{entrega}", "retirada ou entrega com a taxa"],
  ["{total}", "valor total"],
  ["{pagamento}", "instruções de pagamento da loja"],
  ["{link}", "link para acompanhar o pedido"],
];

export const MESSAGE_STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  pending: { label: "Na fila", tone: "warning" },
  sending: { label: "Enviando", tone: "warning" },
  sent: { label: "Enviada", tone: "success" },
  failed: { label: "Falhou", tone: "danger" },
  skipped: { label: "Não enviada", tone: "neutral" },
};

export const MESSAGE_KIND: Record<string, string> = {
  order_created: "Confirmação de pedido",
  promotion: "Promoção",
  test: "Teste",
};

export type OrderContext = {
  storeName: string;
  customerName: string;
  number: number;
  items: { name: string; quantity: number; unit: string; total: number }[];
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  deliveryMethod: "retirada" | "entrega" | null;
  paymentInstructions: string;
  link: string;
};

const money = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
const qty = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);

export function renderOrderMessage(template: string, ctx: OrderContext): string {
  const firstName = ctx.customerName.trim().split(/\s+/)[0] ?? "";
  const items = ctx.items.map((i) => `• ${qty(i.quantity)}${i.unit === "un" ? "x" : ` ${i.unit}`} ${i.name} — ${money(i.total)}`).join("\n");
  const delivery =
    ctx.deliveryMethod === "entrega" ? `Entrega: ${ctx.shipping > 0 ? money(ctx.shipping) : "sem taxa"}` : ctx.deliveryMethod === "retirada" ? "Retirada na loja" : "";
  const discount = ctx.discount > 0 ? `\nDesconto: -${money(ctx.discount)}` : "";
  const values: Record<string, string> = {
    "{nome}": firstName,
    "{pedido}": String(ctx.number),
    "{loja}": ctx.storeName,
    "{itens}": items,
    "{subtotal}": money(ctx.subtotal),
    "{entrega}": delivery + discount,
    "{total}": money(ctx.total),
    "{pagamento}": ctx.paymentInstructions,
    "{link}": ctx.link,
  };
  return template
    .replace(/\{(nome|pedido|loja|itens|subtotal|entrega|total|pagamento|link)\}/g, (m) => values[m] ?? m)
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 4000);
}

/** Respostas que significam "não quero mais receber". */
export function isOptOut(text: string | null | undefined): boolean {
  const t = (text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toUpperCase()
    .replace(/[.!\s]+$/g, "");
  return ["SAIR", "PARAR", "STOP", "CANCELAR", "DESCADASTRAR"].includes(t);
}

/**
 * Números possíveis de um remetente do WhatsApp (55 + DDD + número).
 * Celulares brasileiros às vezes chegam sem o 9 inicial; testamos as duas formas.
 */
export function phoneCandidates(jid: string | null | undefined): string[] {
  const d = (jid ?? "").split("@")[0].split(":")[0].replace(/\D/g, "");
  if (!/^55\d{10,11}$/.test(d)) return [];
  const out = [d];
  if (d.length === 12 && /^[6-9]$/.test(d[4])) out.push(`${d.slice(0, 4)}9${d.slice(4)}`);
  if (d.length === 13 && d[4] === "9") out.push(`${d.slice(0, 4)}${d.slice(5)}`);
  return out;
}

/** Texto padrão para divulgar uma promoção. */
export function defaultPromotionMessage(p: { name: string; description: string | null; discount_type: string; discount_value: number; ends_at: string | null }, siteUrl: string) {
  const off = p.discount_type === "percent" ? `${p.discount_value}% de desconto` : `${money(p.discount_value)} de desconto`;
  const until = p.ends_at ? ` até ${new Date(p.ends_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "";
  return [`Olá, {nome}! ${p.name}: ${off}${until}.`, p.description ?? "", `Confira: ${siteUrl}/produtos?promocao=1`].filter(Boolean).join("\n\n");
}
