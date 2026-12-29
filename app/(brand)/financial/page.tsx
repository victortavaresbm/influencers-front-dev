"use client"
import { TopBar } from "@/components/layout/top-bar"
import { Closings } from "@/components/financial/closings"
import { useActiveBrand } from "@/lib/api/marca"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"

export default function FinancialPage() {
  const { t } = useI18n()
  const { signedIn, marcaId } = useApi()
  const brand = useActiveBrand()

  return (
    <div className="flex flex-col flex-1">
      <TopBar title={t("pages.financial")} subtitle={t("pages.financialSub")} />
      <div className="p-6 space-y-4">
        {signedIn && marcaId ? (
          // Keyed so nothing of one Marca stays on screen after switching.
          <Closings key={marcaId} owner={brand?.role === "owner"} />
        ) : (
          <p className="text-sm text-zinc-500">{t("billing.signIn")}</p>
        )}
      </div>
    </div>
  )
}
