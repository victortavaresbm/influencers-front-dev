"use client"
import { Suspense, useState } from "react"
import { useSearchParams } from "next/navigation"
import { TopBar } from "@/components/layout/top-bar"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { BillingProfileCard } from "@/components/financial/billing-profile"
import { Charges } from "@/components/financial/charges"
import { Closings } from "@/components/financial/closings"
import { Commissions } from "@/components/financial/commissions"
import { CommissionTermsCard } from "@/components/financial/commission-terms"
import { useActiveBrand } from "@/lib/api/marca"
import { useApi } from "@/lib/api/use-api"
import { financialTab, financialTabs } from "@/lib/financial-tabs"
import { useI18n } from "@/lib/i18n"

export default function FinancialPage() {
  return (
    <Suspense>
      <Financial />
    </Suspense>
  )
}

function Financial() {
  const { t } = useI18n()
  const { signedIn, marcaId } = useApi()
  const brand = useActiveBrand()
  // A notice links to a tab (`?tab=`): every tab below is listed here.
  const requested = useSearchParams().get("tab")
  const shown = financialTabs(brand?.role, brand?.modules)
  const key = `${marcaId}:${requested}`
  // The tab clicked since the link was followed.
  const [picked, setPicked] = useState<{ key: string; tab: string } | null>(null)
  const tab = financialTab(picked?.key === key ? picked.tab : requested, shown)
  const rated = shown.includes("commission")

  return (
    <div className="flex flex-col flex-1">
      <TopBar title={t("pages.financial")} subtitle={t("pages.financialSub")} />
      <div className="p-6 space-y-4">
        {signedIn && marcaId ? (
          // Keyed so nothing of one Marca stays on screen after switching, and
          // so a link followed from this page opens its tab.
          <Tabs key={key} value={tab} onValueChange={(value) => setPicked({ key, tab: String(value) })} className="gap-4">
            <TabsList>
              <TabsTrigger value="closings">{t("billing.tab.closings")}</TabsTrigger>
              <TabsTrigger value="charges">{t("billing.tab.charges")}</TabsTrigger>
              {brand && <TabsTrigger value="commissions">{t("brandCommissions.tab")}</TabsTrigger>}
              {rated && <TabsTrigger value="commission">{t("commission.tab")}</TabsTrigger>}
              {brand?.role === "owner" && <TabsTrigger value="profile">{t("billing.tab.profile")}</TabsTrigger>}
            </TabsList>
            <TabsContent value="closings" className="space-y-4">
              <Closings owner={brand?.role === "owner"} />
            </TabsContent>
            <TabsContent value="charges" className="space-y-4">
              <Charges owner={brand?.role === "owner"} />
            </TabsContent>
            {brand && (
              <TabsContent value="commissions" className="space-y-4">
                <Commissions
                  owner={brand.role === "owner"}
                  onDefineRate={rated ? () => setPicked({ key, tab: "commission" }) : undefined}
                />
              </TabsContent>
            )}
            {rated && (
              <TabsContent value="commission">
                <CommissionTermsCard />
              </TabsContent>
            )}
            {brand?.role === "owner" && (
              <TabsContent value="profile">
                <BillingProfileCard />
              </TabsContent>
            )}
          </Tabs>
        ) : (
          <p className="text-sm text-zinc-500">{t("billing.signIn")}</p>
        )}
      </div>
    </div>
  )
}
