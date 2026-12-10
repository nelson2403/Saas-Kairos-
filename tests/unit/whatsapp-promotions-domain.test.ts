import { describe, expect, it } from "vitest";
import { DEFAULT_ORDER_TEMPLATE, defaultPromotionMessage, isOptOut, phoneCandidates, renderOrderMessage } from "@/modules/whatsapp/domain";
import { fromLocalInput, promotionState, toLocalInput } from "@/modules/promotions/domain";
import { discountBadge } from "@/modules/store/domain";

const ctx = {
  storeName: "Kairós",
  customerName: "Ana Maria Souza",
  number: 42,
  items: [
    { name: "Vela aromática 200g", quantity: 2, unit: "un", total: 160 },
    { name: "Essência chá branco", quantity: 0.5, unit: "kg", total: 30 },
  ],
  subtotal: 190,
  shipping: 15,
  discount: 0,
  total: 205,
  deliveryMethod: "entrega" as const,
  paymentInstructions: "Pix: chave CNPJ.",
  link: "https://loja.exemplo/pedido/abc",
};

describe("mensagem de confirmação do pedido", () => {
  it("preenche as variáveis com nome, itens, valores, entrega e link", () => {
    const text = renderOrderMessage(DEFAULT_ORDER_TEMPLATE, ctx).replace(/ /g, " ");
    expect(text).toContain("Olá, Ana! Recebemos seu pedido nº 42 na Kairós.");
    expect(text).toContain("• 2x Vela aromática 200g — R$ 160,00");
    expect(text).toContain("• 0,5 kg Essência chá branco — R$ 30,00");
    expect(text).toContain("Entrega: R$ 15,00");
    expect(text).toContain("Total: R$ 205,00");
    expect(text).toContain("Pix: chave CNPJ.");
    expect(text).toContain("https://loja.exemplo/pedido/abc");
    expect(text).not.toMatch(/\{\w+\}/);
  });

  it("retirada e variáveis desconhecidas ficam como estão", () => {
    const text = renderOrderMessage("{nome} · {entrega} · {outra}", { ...ctx, deliveryMethod: "retirada" });
    expect(text).toBe("Ana · Retirada na loja · {outra}");
  });
});

describe("pedido para sair", () => {
  it("reconhece SAIR e variações, mas não frases", () => {
    for (const t of ["SAIR", "sair", " Sair. ", "parar", "Stop!", "descadastrar"]) expect(isOptOut(t)).toBe(true);
    for (const t of ["quero sair do grupo?", "obrigada", "", null]) expect(isOptOut(t)).toBe(false);
  });

  it("gera o número com e sem o 9 inicial", () => {
    expect(phoneCandidates("5511987654321@s.whatsapp.net")).toEqual(["5511987654321", "551187654321"]);
    expect(phoneCandidates("551187654321@s.whatsapp.net")).toEqual(["551187654321", "5511987654321"]);
    expect(phoneCandidates("1203630@g.us")).toEqual([]);
    expect(phoneCandidates(undefined)).toEqual([]);
  });
});

describe("promoções", () => {
  it("datas do formulário em horário de Brasília", () => {
    expect(fromLocalInput("2026-12-11T08:00")).toBe("2026-12-11T11:00:00.000Z");
    expect(toLocalInput("2026-12-11T11:00:00.000Z")).toBe("2026-12-11T08:00");
    expect(fromLocalInput("ontem")).toBeNull();
  });

  it("situação: pausada, agendada, em andamento, encerrada", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(promotionState({ active: false, starts_at: "2026-12-01T00:00:00Z", ends_at: null }, now)).toBe("paused");
    expect(promotionState({ active: true, starts_at: "2026-12-11T00:00:00Z", ends_at: null }, now)).toBe("scheduled");
    expect(promotionState({ active: true, starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z" }, now)).toBe("active");
    expect(promotionState({ active: true, starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-05T00:00:00Z" }, now)).toBe("ended");
  });

  it("selo de desconto e mensagem padrão", () => {
    expect(discountBadge(80, 100)).toBe("-20%");
    expect(discountBadge(100, null)).toBeNull();
    const msg = defaultPromotionMessage({ name: "Semana das velas", description: null, discount_type: "percent", discount_value: 15, ends_at: null }, "https://loja.exemplo");
    expect(msg).toBe("Olá, {nome}! Semana das velas: 15% de desconto.\n\nConfira: https://loja.exemplo/produtos?promocao=1");
  });
});
