import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireMembership, requireRole } from "@/lib/auth/dal";
import { dbErrorMessage, toFieldErrors, type ActionResult } from "@/lib/action-result";
import { hasEncryptionKey, open, randomToken, seal, type Sealed } from "@/lib/integrations/crypto";
import * as zapi from "@/lib/integrations/zapi";
import { DEFAULT_ORDER_TEMPLATE, renderOrderMessage, type OrderContext } from "./domain";

/**
 * WhatsApp via Z-API (conexão hospedada pela Z-API). Token e Client-Token
 * ficam criptografados em integration_secrets (lidos só com a chave secreta do
 * servidor). O envio sempre passa pela fila whatsapp_messages: o banco garante
 * que cada mensagem é separada uma única vez.
 *
 * Observação: a linha em `integrations` usa o provider "whatsapp_evolution"
 * (nome do esqueleto da Fase 1); ele representa "a integração de WhatsApp",
 * e config.engine = "zapi" diz qual serviço está em uso.
 */

const PROVIDER = "whatsapp_evolution";

export type WhatsappSettings = {
  engine: "zapi";
  instance_id: string | null;
  order_message_enabled: boolean;
  promotions_enabled: boolean;
  order_template: string;
};
export type WhatsappStatus = "not_configured" | "configured" | "connected" | "disconnected" | "error";

type IntegrationRow = { id: string; company_id: string; status: WhatsappStatus; config: Partial<WhatsappSettings>; last_error: string | null; last_checked_at: string | null };

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");

function settingsOf(row: IntegrationRow | null): WhatsappSettings {
  const c = row?.config ?? {};
  return {
    engine: "zapi",
    instance_id: c.engine === "zapi" ? (c.instance_id ?? null) : null,
    order_message_enabled: c.order_message_enabled !== false,
    promotions_enabled: c.promotions_enabled !== false,
    order_template: c.order_template || DEFAULT_ORDER_TEMPLATE,
  };
}

async function loadIntegration(companyId: string): Promise<IntegrationRow | null> {
  const { data } = await createAdminClient()
    .from("integrations")
    .select("id, company_id, status, config, last_error, last_checked_at")
    .eq("company_id", companyId)
    .eq("provider", PROVIDER)
    .maybeSingle();
  return (data as IntegrationRow | null) ?? null;
}

async function readSecret(integrationId: string, name: string): Promise<string | null> {
  const { data } = await createAdminClient()
    .from("integration_secrets")
    .select("ciphertext, iv, auth_tag")
    .eq("integration_id", integrationId)
    .eq("name", name)
    .maybeSingle();
  if (!data) return null;
  try {
    return open(data as Sealed);
  } catch {
    return null; // chave de criptografia trocada: credencial precisa ser informada de novo
  }
}

async function writeSecret(row: { id: string; company_id: string }, name: string, value: string) {
  const { error } = await createAdminClient()
    .from("integration_secrets")
    .upsert({ integration_id: row.id, company_id: row.company_id, name, ...seal(value), last4: value.slice(-4) }, { onConflict: "integration_id,name" });
  if (error) throw new Error("Não foi possível guardar a credencial.");
}

async function zapiConfig(row: IntegrationRow | null): Promise<zapi.ZapiConfig | null> {
  if (!row) return null;
  const instanceId = settingsOf(row).instance_id;
  if (!instanceId) return null;
  const [token, clientToken] = await Promise.all([readSecret(row.id, "zapi_token"), readSecret(row.id, "zapi_client_token")]);
  return token ? { instanceId, token, clientToken: clientToken ?? null } : null;
}

async function setStatus(row: { id: string }, status: WhatsappStatus, lastError: string | null = null) {
  await createAdminClient().from("integrations").update({ status, last_error: lastError, last_checked_at: new Date().toISOString() }).eq("id", row.id);
}

const errText = (e: unknown) => (e instanceof Error ? e.message : "Erro inesperado.").slice(0, 300);

// ---------------------------------------------------------------------------
// Painel: visão geral
// ---------------------------------------------------------------------------
export type WhatsappMessageRow = {
  id: string;
  kind: string;
  status: string;
  phone: string | null;
  error: string | null;
  created_at: string;
  sent_at: string | null;
  order: { number: number } | null;
  promotion: { name: string } | null;
};

export async function getWhatsappOverview() {
  const { companyId, role } = await requireRole(["owner", "admin", "manager"]);
  const row = await loadIntegration(companyId);
  const supabase = await createClient();
  const { data: messages } = await supabase
    .from("whatsapp_messages")
    .select("id, kind, status, phone, error, created_at, sent_at, order:orders(number), promotion:promotions(name)")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(50);
  const cfg = await zapiConfig(row);
  return {
    canManage: role === "owner" || role === "admin",
    encryptionReady: hasEncryptionKey(),
    siteUrlReady: /^https:\/\//.test(siteUrl()),
    status: (cfg ? (row?.status ?? "configured") : "not_configured") as WhatsappStatus,
    lastError: row?.last_error ?? null,
    lastCheckedAt: row?.last_checked_at ?? null,
    hasAccount: Boolean(cfg),
    settings: settingsOf(row),
    messages: (messages ?? []) as unknown as WhatsappMessageRow[],
  };
}

// ---------------------------------------------------------------------------
// Painel: conta Z-API, conexão e preferências (proprietário/administrador)
// ---------------------------------------------------------------------------
const accountSchema = z.object({
  instance_id: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{8,80}$/, "Cole o ID da instância (painel da Z-API → Instâncias)"),
  token: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{8,120}$/, "Cole o token da instância"),
  client_token: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || null)
    .refine((v) => v === null || /^[A-Za-z0-9_-]{8,120}$/.test(v), "Client-Token inválido"),
});

export async function saveZapiAccount(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireRole(["owner", "admin"]);
  if (!hasEncryptionKey()) return { ok: false, error: "Falta configurar INTEGRATIONS_ENCRYPTION_KEY no servidor (veja .env.example)." };
  if (!/^https:\/\//.test(siteUrl())) return { ok: false, error: "Falta configurar NEXT_PUBLIC_SITE_URL com o endereço https do site." };
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error.issues) };
  const cfg: zapi.ZapiConfig = { instanceId: parsed.data.instance_id, token: parsed.data.token, clientToken: parsed.data.client_token };

  let connected: boolean;
  try {
    connected = (await zapi.status(cfg)).connected;
  } catch (e) {
    return { ok: false, error: errText(e) };
  }

  const current = await loadIntegration(companyId);
  const config = { ...settingsOf(current), engine: "zapi", instance_id: cfg.instanceId };
  const { data: row, error } = await createAdminClient()
    .from("integrations")
    .upsert(
      { company_id: companyId, provider: PROVIDER, status: connected ? "connected" : "configured", config, last_error: null, last_checked_at: new Date().toISOString() },
      { onConflict: "company_id,provider" },
    )
    .select("id, company_id")
    .single();
  if (error || !row) return { ok: false, error: dbErrorMessage(error) };

  try {
    const webhookToken = randomToken();
    await writeSecret(row, "zapi_token", cfg.token);
    if (cfg.clientToken) await writeSecret(row, "zapi_client_token", cfg.clientToken);
    else await createAdminClient().from("integration_secrets").delete().eq("integration_id", row.id).eq("name", "zapi_client_token");
    await writeSecret(row, "webhook_token", webhookToken);
    await zapi.setReceivedWebhook(cfg, `${siteUrl()}/api/webhooks/whatsapp?token=${webhookToken}`);
  } catch (e) {
    await setStatus(row, "error", errText(e));
    return { ok: false, error: errText(e) };
  }
  return {
    ok: true,
    message: connected ? "Conta Z-API salva. O WhatsApp já está conectado." : "Conta Z-API salva. Agora leia o QR Code com o celular da loja.",
  };
}

export async function startWhatsappConnection(): Promise<ActionResult<{ qr: string | null; pairingCode: string | null; connected: boolean }>> {
  const { companyId } = await requireRole(["owner", "admin"]);
  const row = await loadIntegration(companyId);
  const cfg = await zapiConfig(row);
  if (!row || !cfg) return { ok: false, error: "Cadastre a conta da Z-API primeiro." };
  try {
    const r = await zapi.qrCode(cfg);
    if (r.connected) {
      await setStatus(row, "connected");
      return { ok: true, data: { qr: null, pairingCode: null, connected: true } };
    }
    return { ok: true, data: { qr: r.qr, pairingCode: null, connected: false } };
  } catch (e) {
    return { ok: false, error: errText(e) };
  }
}

export async function refreshWhatsappStatus(): Promise<ActionResult<{ status: WhatsappStatus }>> {
  const { companyId } = await requireRole(["owner", "admin", "manager"]);
  const row = await loadIntegration(companyId);
  const cfg = await zapiConfig(row);
  if (!row || !cfg) return { ok: true, data: { status: "not_configured" } };
  try {
    const status: WhatsappStatus = (await zapi.status(cfg)).connected ? "connected" : "disconnected";
    await setStatus(row, status);
    return { ok: true, data: { status } };
  } catch (e) {
    await setStatus(row, "error", errText(e));
    return { ok: false, error: errText(e) };
  }
}

export async function disconnectWhatsapp(): Promise<ActionResult> {
  const { companyId } = await requireRole(["owner", "admin"]);
  const row = await loadIntegration(companyId);
  const cfg = await zapiConfig(row);
  if (!row || !cfg) return { ok: false, error: "WhatsApp não configurado." };
  try {
    await zapi.disconnect(cfg);
  } catch (e) {
    return { ok: false, error: errText(e) };
  }
  await setStatus(row, "disconnected");
  return { ok: true, message: "WhatsApp desconectado. Nenhuma mensagem automática sai até conectar de novo." };
}

export async function removeWhatsappAccount(): Promise<ActionResult> {
  const { companyId } = await requireRole(["owner", "admin"]);
  const row = await loadIntegration(companyId);
  if (!row) return { ok: true };
  const admin = createAdminClient();
  await admin.from("integration_secrets").delete().eq("integration_id", row.id);
  await admin
    .from("integrations")
    .update({ status: "not_configured", config: { ...settingsOf(row), instance_id: null }, last_error: null })
    .eq("id", row.id);
  return { ok: true, message: "Conta removida e credenciais apagadas. Os botões de envio manual continuam funcionando." };
}

const preferencesSchema = z.object({
  order_message_enabled: z.boolean(),
  promotions_enabled: z.boolean(),
  order_template: z.string().trim().min(10, "Escreva a mensagem").max(2000, "Máximo de 2000 caracteres"),
});

export async function saveWhatsappPreferences(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireRole(["owner", "admin"]);
  const parsed = preferencesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error.issues) };
  const row = await loadIntegration(companyId);
  const config = { ...settingsOf(row), ...parsed.data };
  const { error } = await createAdminClient()
    .from("integrations")
    .upsert({ company_id: companyId, provider: PROVIDER, config, ...(row ? {} : { status: "not_configured" }) }, { onConflict: "company_id,provider" });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return { ok: true, message: "Preferências salvas." };
}

// ---------------------------------------------------------------------------
// Envio
// ---------------------------------------------------------------------------
type QueuedMessage = { id: string; company_id: string; kind: string; order_id: string | null; phone: string; body: string | null };

async function orderContext(orderId: string, companyId: string): Promise<OrderContext | null> {
  const admin = createAdminClient();
  const [{ data: o }, { data: company }] = await Promise.all([
    admin
      .from("orders")
      .select(
        "number, subtotal, shipping, discount, total, delivery_method, public_token, customer:customers(name), items:order_items(quantity, total, sort_order, product:products(name, unit:measurement_units(code)))",
      )
      .eq("id", orderId)
      .single(),
    admin.from("companies").select("name, settings").eq("id", companyId).single(),
  ]);
  if (!o) return null;
  type Row = {
    number: number;
    subtotal: number;
    shipping: number;
    discount: number;
    total: number;
    delivery_method: "retirada" | "entrega" | null;
    public_token: string;
    customer: { name: string } | null;
    items: { quantity: number; total: number; sort_order: number; product: { name: string; unit: { code: string } | null } | null }[];
  };
  const r = o as unknown as Row;
  const store = ((company?.settings as Record<string, unknown> | null)?.store ?? {}) as { payment_instructions?: string };
  return {
    storeName: company?.name ?? "Kairós",
    customerName: r.customer?.name ?? "",
    number: r.number,
    items: [...r.items]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((i) => ({ name: i.product?.name ?? "Produto", quantity: Number(i.quantity), unit: i.product?.unit?.code ?? "un", total: Number(i.total) })),
    subtotal: Number(r.subtotal),
    shipping: Number(r.shipping),
    discount: Number(r.discount),
    total: Number(r.total),
    deliveryMethod: r.delivery_method,
    paymentInstructions: store.payment_instructions || "Após o pedido, entraremos em contato para combinar o pagamento.",
    link: `${siteUrl()}/pedido/${r.public_token}`,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Envia mensagens da fila. `paceMs` espaça os envios (divulgações), para o
 * número não parecer robô e não ser bloqueado pelo WhatsApp.
 */
export async function processQueue(opts: { kinds: string[]; limit: number; ids?: string[]; paceMs?: [number, number] }) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("fn_whatsapp_claim", { p_kinds: opts.kinds, p_limit: opts.limit, p_ids: opts.ids ?? null });
  if (error) return { sent: 0, failed: 0 };
  const messages = (data ?? []) as QueuedMessage[];
  const configs = new Map<string, { row: IntegrationRow | null; cfg: zapi.ZapiConfig | null }>();
  let sent = 0;
  let failed = 0;

  for (const [index, m] of messages.entries()) {
    if (!configs.has(m.company_id)) {
      const row = await loadIntegration(m.company_id);
      configs.set(m.company_id, { row, cfg: row?.status === "connected" || m.kind === "test" ? await zapiConfig(row) : null });
    }
    const { row, cfg } = configs.get(m.company_id)!;
    let text = m.body;
    if (m.kind === "order_created" && m.order_id) {
      const ctx = await orderContext(m.order_id, m.company_id);
      text = ctx ? renderOrderMessage(settingsOf(row).order_template, ctx) : null;
    }
    if (!cfg || !text) {
      await admin.rpc("fn_whatsapp_mark", { p_message_id: m.id, p_ok: false, p_error: !cfg ? "WhatsApp não conectado" : "Mensagem vazia" });
      failed++;
      continue;
    }
    if (index > 0 && opts.paceMs) await sleep(opts.paceMs[0] + Math.random() * (opts.paceMs[1] - opts.paceMs[0]));
    try {
      const r = await zapi.sendText(cfg, m.phone, text);
      await admin.rpc("fn_whatsapp_mark", { p_message_id: m.id, p_ok: true, p_provider_id: r.id });
      sent++;
    } catch (e) {
      await admin.rpc("fn_whatsapp_mark", { p_message_id: m.id, p_ok: false, p_error: errText(e) });
      failed++;
      // WhatsApp caiu? não tenta as próximas agora (ficam como falha, para reenviar depois)
      if (row) {
        const down = await zapi.status(cfg).then((st) => !st.connected).catch(() => true);
        if (down) {
          await setStatus(row, "disconnected", errText(e));
          configs.set(m.company_id, { row, cfg: null });
        }
      }
    }
  }
  return { sent, failed };
}

/** Logo após um pedido da loja: envia a confirmação (falha não afeta o pedido). */
export async function sendOrderConfirmations() {
  try {
    await processQueue({ kinds: ["order_created"], limit: 3 });
  } catch {
    // fica registrada como falha/na fila; a equipe reenvia pelo painel
  }
}

export async function sendTestMessage(input: { phone?: unknown; body?: unknown }): Promise<ActionResult> {
  await requireRole(["owner", "admin"]);
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("fn_whatsapp_enqueue_test", {
    p_phone: String(input.phone ?? ""),
    p_body: String(input.body ?? ""),
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  const r = await processQueue({ kinds: ["test"], limit: 1, ids: [id as string] });
  return r.sent ? { ok: true, message: "Mensagem de teste enviada." } : { ok: false, error: "Não foi enviada. Veja o motivo no histórico abaixo." };
}

export async function retryMessage(messageId: string): Promise<ActionResult> {
  await requireRole(["owner", "admin", "manager"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_whatsapp_retry", { p_message_id: messageId });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  const r = await processQueue({ kinds: ["order_created", "promotion", "test"], limit: 1, ids: [messageId] });
  return r.sent ? { ok: true, message: "Mensagem reenviada." } : { ok: false, error: "Não foi enviada. Veja o motivo no histórico." };
}

// ---------------------------------------------------------------------------
// Divulgação de promoções
// ---------------------------------------------------------------------------
export async function getAudienceCount(): Promise<number> {
  await requireRole(["owner", "admin", "manager"]);
  const supabase = await createClient();
  const { data } = await supabase.rpc("fn_whatsapp_audience_count");
  return Number(data ?? 0);
}

export async function campaignProgress(promotionId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("whatsapp_messages").select("status").eq("promotion_id", promotionId);
  const counts = { pending: 0, sending: 0, sent: 0, failed: 0, skipped: 0 } as Record<string, number>;
  for (const m of data ?? []) counts[m.status] = (counts[m.status] ?? 0) + 1;
  return counts;
}

export async function queuePromotion(promotionId: string, body: string): Promise<ActionResult<{ queued: number }>> {
  await requireRole(["owner", "admin", "manager"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_whatsapp_enqueue_promotion", { p_promotion_id: promotionId, p_body: body });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return { ok: true, data: { queued: Number(data ?? 0) } };
}

/** Envia um lote da divulgação (chamado em sequência pela tela enquanto estiver aberta). */
export async function sendPromotionBatch(promotionId: string) {
  await requireRole(["owner", "admin", "manager"]);
  const supabase = await createClient();
  const { data: own } = await supabase.from("whatsapp_messages").select("id").eq("promotion_id", promotionId).eq("status", "pending").limit(4);
  const ids = (own ?? []).map((m) => m.id as string);
  const r = ids.length ? await processQueue({ kinds: ["promotion"], limit: ids.length, ids, paceMs: [4000, 9000] }) : { sent: 0, failed: 0 };
  return { ...r, progress: await campaignProgress(promotionId) };
}

// ---------------------------------------------------------------------------
// Envio manual (sem servidor): abre o WhatsApp da loja com a mensagem pronta
// ---------------------------------------------------------------------------
/** Texto da confirmação de um pedido, no modelo configurado em Integrações. */
export async function getOrderConfirmationText(orderId: string): Promise<string | null> {
  const { companyId } = await requireMembership();
  const supabase = await createClient();
  // confere pelo RLS que o pedido é da empresa de quem pediu
  const { data: own } = await supabase.from("orders").select("id").eq("company_id", companyId).eq("id", orderId).maybeSingle();
  if (!own) return null;
  const ctx = await orderContext(orderId, companyId);
  if (!ctx) return null;
  return renderOrderMessage(settingsOf(await loadIntegration(companyId)).order_template, ctx);
}

export type AudienceMember = { id: string; name: string; phone: string };

/** Clientes que autorizaram receber novidades pelo WhatsApp (divulgação manual). */
export async function getAudienceList(): Promise<AudienceMember[]> {
  const { companyId } = await requireRole(["owner", "admin", "manager"]);
  const supabase = await createClient();
  const { data } = await supabase
    .from("customers")
    .select("id, name, phone")
    .eq("company_id", companyId)
    .eq("whatsapp_opt_in", true)
    .eq("status", "active")
    .is("anonymized_at", null)
    .not("phone", "is", null)
    .order("name")
    .limit(2000);
  const seen = new Set<string>();
  return ((data ?? []) as AudienceMember[]).filter((c) => {
    const d = c.phone.replace(/\D/g, "");
    if (d.length < 10 || seen.has(d)) return false;
    seen.add(d);
    return true;
  });
}
