"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { STORE_TAG } from "@/modules/store/data";
import { deletePromotion, savePromotion } from "@/modules/promotions/service";
import { queuePromotion, sendPromotionBatch } from "@/modules/whatsapp/service";

export async function savePromotionAction(id: string | null, input: unknown) {
  const r = await savePromotion(id, input);
  if (r.ok) {
    revalidateTag(STORE_TAG, "max");
    revalidatePath("/admin/promocoes", "layout");
  }
  return r;
}

export async function deletePromotionAction(id: string) {
  const r = await deletePromotion(id);
  if (r.ok) {
    revalidateTag(STORE_TAG, "max");
    revalidatePath("/admin/promocoes", "layout");
  }
  return r;
}

export async function queuePromotionAction(id: string, body: string) {
  return queuePromotion(id, typeof body === "string" ? body : "");
}

export async function sendPromotionBatchAction(id: string) {
  return sendPromotionBatch(id);
}
