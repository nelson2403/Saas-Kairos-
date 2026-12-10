"use server";

import { revalidatePath } from "next/cache";
import {
  disconnectWhatsapp,
  refreshWhatsappStatus,
  removeWhatsappServer,
  retryMessage,
  saveWhatsappPreferences,
  saveWhatsappServer,
  sendTestMessage,
  startWhatsappConnection,
} from "@/modules/whatsapp/service";

const done = <T extends { ok: boolean }>(r: T): T => {
  revalidatePath("/admin/integracoes");
  return r;
};

export async function saveServerAction(input: unknown) {
  return done(await saveWhatsappServer(input));
}
export async function connectAction() {
  return startWhatsappConnection();
}
export async function refreshStatusAction() {
  return done(await refreshWhatsappStatus());
}
export async function disconnectAction() {
  return done(await disconnectWhatsapp());
}
export async function removeServerAction() {
  return done(await removeWhatsappServer());
}
export async function savePreferencesAction(input: unknown) {
  return done(await saveWhatsappPreferences(input));
}
export async function sendTestAction(input: { phone?: unknown; body?: unknown }) {
  return done(await sendTestMessage(input));
}
export async function retryMessageAction(id: string) {
  return done(await retryMessage(id));
}
