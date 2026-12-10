import "server-only";

/**
 * Cliente HTTP mínimo do Z-API Omni (api.omni.z-api.io), canal WhatsApp Web
 * (Z_API_WHATSAPP, conectado por QR Code). Só roda no servidor: a Secret Key
 * ("Chave de API", sk_live_...) nunca vai para o navegador. Erros devolvem
 * mensagens sem dados sensíveis.
 *
 * Rotas (developer.omni.z-api.io): status e QR em /v1/channels/{id}/zapi/...,
 * envio em /v1/channels/{id}/messages, webhook em /v1/channels/{id}/webhooks.
 */
export type ZapiConfig = { channelId: string; secretKey: string };

export class ZapiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

const API = "https://api.omni.z-api.io";

type ErrorBody = {
  error?: string | number | { errors?: { name?: string; code?: string; description?: string; message?: string }[] };
  message?: string;
  code?: string;
  subCode?: string;
};

function describe(status: number, body: ErrorBody): ZapiError {
  const provider = typeof body.error === "object" ? body.error?.errors?.[0] : undefined;
  const code = body.subCode ?? provider?.name ?? (typeof body.error === "string" ? body.error : undefined);
  if (status === 401) return new ZapiError("A Z-API recusou a Chave de API. Confira a Secret Key (sk_live_…) em Segurança.", 401, code);
  if (status === 403 && code === "ip_not_allowed") return new ZapiError("A Z-API bloqueou o acesso por restrição de IP (Segurança → Restrição de IP).", 403, code);
  if (status === 403) return new ZapiError("A Chave de API não tem permissão para esta operação.", 403, code);
  if (status === 404) return new ZapiError("Canal não encontrado na Z-API. Confira o ID do canal.", 404, code);
  if (code === "NEED_SIGN_ZAPI") return new ZapiError("O canal precisa de assinatura ativa na Z-API (o teste pode ter vencido).", status, code);
  if (code === "CHANNEL_DISCONNECTED") return new ZapiError("O WhatsApp do canal está desconectado.", status, code);
  if (code === "channel_type_not_enabled") return new ZapiError("WhatsApp Web não está habilitado nesta conta da Z-API (fale com o suporte deles).", status, code);
  const text = provider?.description ?? provider?.message ?? body.message ?? (typeof body.error === "string" ? body.error : "");
  return new ZapiError(`A Z-API respondeu com erro (${status})${text ? `: ${String(text).slice(0, 120)}` : ""}.`, status, code);
}

async function call<T>(cfg: ZapiConfig, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}/v1/channels/${encodeURIComponent(cfg.channelId)}${path}`, {
      method: init.method ?? "GET",
      headers: { "content-type": "application/json", authorization: `Bearer ${cfg.secretKey}` },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch {
    throw new ZapiError("Não foi possível falar com a Z-API (sem resposta).");
  }
  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) throw describe(res.status, (data ?? {}) as ErrorBody);
  return data as T;
}

/** Conectado ao WhatsApp? (também serve para conferir as credenciais) */
export async function status(cfg: ZapiConfig): Promise<{ connected: boolean }> {
  const r = await call<{ connected?: boolean; phoneConnected?: boolean; whatsappConnected?: boolean }>(cfg, "/zapi/status");
  return { connected: r?.connected === true || r?.whatsappConnected === true };
}

/** Normaliza a imagem do QR: data URL, ou base64 puro → data URL. Outros formatos são recusados. */
export function toQrImage(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  if (v.startsWith("data:image/")) return v;
  if (/^[A-Za-z0-9+/=\s]+$/.test(v) && v.length > 100) return `data:image/png;base64,${v.replace(/\s/g, "")}`;
  return null;
}

/** QR Code para conectar (imagem). Nunca é gravado. */
export async function qrCode(cfg: ZapiConfig): Promise<{ qr: string | null; connected: boolean }> {
  const r = await call<{ qrcode?: string; value?: string; connected?: boolean }>(cfg, "/zapi/qr-code/image");
  if (r?.connected === true) return { qr: null, connected: true };
  return { qr: toQrImage(r?.qrcode ?? r?.value), connected: false };
}

export async function disconnect(cfg: ZapiConfig) {
  await call(cfg, "/zapi/disconnect", { method: "POST" });
}

/**
 * Aviso de mensagens recebidas (para o "SAIR"), no formato da Z-API clássica
 * (type "ReceivedCallback", phone, fromMe, text.message).
 */
export async function createWebhook(cfg: ZapiConfig, url: string) {
  await call(cfg, "/webhooks", {
    method: "POST",
    body: { url, events: ["MESSAGE_RECEIVED"], payloadFormat: "Z_API", description: "Kairós: respostas SAIR" },
  });
}

export async function sendText(cfg: ZapiConfig, phone: string, message: string): Promise<{ id: string | null }> {
  const r = await call<{ messageId?: string }>(cfg, "/messages", {
    method: "POST",
    body: { recipient: { identifier: phone }, content: { type: "TEXT", body: { message } } },
  });
  return { id: r?.messageId ?? null };
}
