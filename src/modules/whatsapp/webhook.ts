import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { open, safeEqual, type Sealed } from "@/lib/integrations/crypto";
import { isOptOut, phoneCandidates } from "./domain";

type Payload = {
  event?: string;
  instance?: string;
  data?: {
    state?: string;
    key?: { remoteJid?: string; remoteJidAlt?: string; senderPn?: string; fromMe?: boolean };
    message?: { conversation?: string; extendedTextMessage?: { text?: string } };
  };
};

/** Devolve o status HTTP. 401 para token inválido; 200 para o resto (evita reenvios inúteis). */
export async function handleWhatsappWebhook(token: string, raw: unknown): Promise<number> {
  if (!token || token.length > 200) return 401;
  const admin = createAdminClient();
  const { data: integrations } = await admin
    .from("integrations")
    .select("id, company_id, status, config, secret:integration_secrets(name, ciphertext, iv, auth_tag)")
    .eq("provider", "whatsapp_evolution");

  type Row = { id: string; company_id: string; status: string; config: { instance?: string }; secret: (Sealed & { name: string })[] };
  const match = ((integrations ?? []) as unknown as Row[]).find((row) => {
    const s = row.secret.find((x) => x.name === "webhook_token");
    if (!s) return false;
    try {
      return safeEqual(open(s), token);
    } catch {
      return false;
    }
  });
  if (!match) return 401;

  const p = (raw ?? {}) as Payload;
  if (p.instance && p.instance !== (match.config.instance ?? "kairos")) return 200;
  const event = (p.event ?? "").toLowerCase().replace(/_/g, ".");

  if (event === "connection.update") {
    const state = p.data?.state;
    const status = state === "open" ? "connected" : state === "close" ? "disconnected" : null;
    if (status && status !== match.status) {
      await admin.from("integrations").update({ status, last_checked_at: new Date().toISOString(), last_error: null }).eq("id", match.id);
    }
    return 200;
  }

  if (event === "messages.upsert") {
    const key = p.data?.key;
    const text = p.data?.message?.conversation ?? p.data?.message?.extendedTextMessage?.text;
    if (!key || key.fromMe || !isOptOut(text)) return 200;
    const candidates = new Set([...phoneCandidates(key.remoteJid), ...phoneCandidates(key.senderPn), ...phoneCandidates(key.remoteJidAlt)]);
    for (const phone of candidates) await admin.rpc("fn_whatsapp_opt_out", { p_phone: phone });
    return 200;
  }
  return 200;
}
