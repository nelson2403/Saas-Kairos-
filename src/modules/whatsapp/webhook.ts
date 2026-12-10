import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { open, safeEqual, type Sealed } from "@/lib/integrations/crypto";
import { isOptOut, phoneCandidates } from "./domain";

/** Evento do Z-API Omni no formato Z_API (payloadFormat "Z_API"), igual ao da Z-API clássica. */
type Payload = {
  type?: string;
  instanceId?: string;
  phone?: string;
  fromMe?: boolean;
  isGroup?: boolean;
  isNewsletter?: boolean;
  text?: { message?: string };
};

/** Devolve o status HTTP. 401 para token inválido; 200 para o resto (evita reenvios inúteis). */
export async function handleWhatsappWebhook(token: string, raw: unknown): Promise<number> {
  if (!token || token.length > 200) return 401;
  const admin = createAdminClient();
  const { data: integrations } = await admin
    .from("integrations")
    .select("id, company_id, status, secret:integration_secrets(name, ciphertext, iv, auth_tag)")
    .eq("provider", "whatsapp_evolution");

  type Row = { id: string; company_id: string; status: string; secret: (Sealed & { name: string })[] };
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
  const type = (p.type ?? "").toLowerCase();

  if (type.includes("disconnected") || type.includes("connected")) {
    const status = type.includes("disconnected") ? "disconnected" : "connected";
    if (status !== match.status) {
      await admin.from("integrations").update({ status, last_checked_at: new Date().toISOString(), last_error: null }).eq("id", match.id);
    }
    return 200;
  }

  if (type === "receivedcallback") {
    if (p.fromMe || p.isGroup || p.isNewsletter || !isOptOut(p.text?.message)) return 200;
    for (const phone of phoneCandidates(p.phone)) await admin.rpc("fn_whatsapp_opt_out", { p_phone: phone });
  }
  return 200;
}
