import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { PageHeader, SectionSkeleton } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Badge, Card, CardDescription, CardTitle } from "@/components/ui/card";
import { requireMembership } from "@/lib/auth/dal";
import { canManageCatalog, categoryPaths, listCategories } from "@/modules/inventory/service";
import { PROMOTION_STATE, promotionState } from "@/modules/promotions/domain";
import { getPromotion, listProductOptions } from "@/modules/promotions/service";
import { defaultPromotionMessage } from "@/modules/whatsapp/domain";
import { campaignProgress, getAudienceCount, getWhatsappOverview } from "@/modules/whatsapp/service";
import { Campaign } from "../campaign";
import { PromotionForm } from "../promotion-form";

export const metadata: Metadata = { title: "Promoção" };

export default function PromotionPage({ params }: PageProps<"/admin/promocoes/[id]">) {
  return (
    <>
      <PageHeader title="Promoção">
        <Link href="/admin/promocoes" className={buttonVariants({ variant: "ghost" })}>
          <ArrowLeft aria-hidden /> Promoções
        </Link>
      </PageHeader>
      <Suspense fallback={<SectionSkeleton lines={6} />}>
        <Content params={params} />
      </Suspense>
    </>
  );
}

async function Content({ params }: { params: PageProps<"/admin/promocoes/[id]">["params"] }) {
  const { id } = await params;
  const { role } = await requireMembership();
  const promotion = await getPromotion(id);
  if (!promotion) notFound();
  const canEdit = canManageCatalog(role);
  const [categories, products] = await Promise.all([listCategories().then(categoryPaths), listProductOptions()]);
  const state = promotionState(promotion);

  return (
    <div className="space-y-4">
      <Card>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <CardTitle>{promotion.name}</CardTitle>
          <Badge tone={PROMOTION_STATE[state].tone}>{PROMOTION_STATE[state].label}</Badge>
        </div>
        <PromotionForm promotion={promotion} categories={categories} products={products} canEdit={canEdit} />
      </Card>
      {canEdit && (
        <Card>
          <CardTitle className="flex items-center gap-2">
            <MessageCircle className="size-5" aria-hidden /> Divulgar no WhatsApp
          </CardTitle>
          <CardDescription className="mb-4 mt-1">Envia a promoção do número conectado da loja para os clientes que autorizaram.</CardDescription>
          {state === "active" || state === "scheduled" ? (
            <Suspense fallback={<SectionSkeleton lines={3} />}>
              <CampaignBox promotion={promotion} />
            </Suspense>
          ) : (
            <p className="text-sm text-muted-foreground">Só é possível divulgar promoções ativas ou agendadas.</p>
          )}
        </Card>
      )}
    </div>
  );
}

async function CampaignBox({ promotion }: { promotion: NonNullable<Awaited<ReturnType<typeof getPromotion>>> }) {
  const [overview, audience, progress] = await Promise.all([getWhatsappOverview(), getAudienceCount(), campaignProgress(promotion.id)]);
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
  const ready = overview.status === "connected" && overview.settings.promotions_enabled;
  return (
    <Campaign
      promotionId={promotion.id}
      defaultMessage={defaultPromotionMessage(promotion, siteUrl)}
      audience={audience}
      initial={progress}
      ready={ready}
    />
  );
}
