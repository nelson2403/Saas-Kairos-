import { NextResponse } from "next/server";
import { handleWhatsappWebhook } from "@/modules/whatsapp/webhook";

/**
 * Webhook da Z-API (mensagens recebidas). Validado por token secreto (na URL configurada
 * pelo próprio Kairós, comparado em tempo constante). Não grava o conteúdo das
 * mensagens: só reage a mudança de conexão e a pedidos de "SAIR".
 */
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const status = await handleWhatsappWebhook(token, payload);
  return NextResponse.json({ ok: status === 200 }, { status });
}
