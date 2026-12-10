import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, SectionSkeleton } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/dal";
import { CATALOG_ROLES, categoryPaths, listCategories } from "@/modules/inventory/service";
import { listProductOptions } from "@/modules/promotions/service";
import { PromotionForm } from "../promotion-form";

export const metadata: Metadata = { title: "Nova promoção" };

export default function NewPromotionPage() {
  return (
    <>
      <PageHeader title="Nova promoção" />
      <Card>
        <Suspense fallback={<SectionSkeleton lines={5} />}>
          <Form />
        </Suspense>
      </Card>
    </>
  );
}

async function Form() {
  await requireRole(CATALOG_ROLES);
  const [categories, products] = await Promise.all([listCategories().then(categoryPaths), listProductOptions()]);
  return <PromotionForm promotion={null} categories={categories} products={products} canEdit />;
}
