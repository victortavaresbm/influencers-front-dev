"use client"

import Link from "next/link"
import { BrandHome } from "@/components/dashboard/brand-home"
import { DashboardDataProvider } from "@/components/dashboard/dashboard-data"
import { TopBar } from "@/components/layout/top-bar"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

export default function DashboardPage() {
  const { t } = useI18n()
  const user = useAuthStore((state) => state.user)

  return (
    <div className="flex flex-1 flex-col">
      <TopBar
        title={t("nav.dashboard")}
        subtitle={t("dashboard.welcome", { name: user?.name?.split(" ")[0] ?? "" })}
        actions={
          <Button type="button" variant="outline" size="sm" render={<Link href="/reports" />}>
            {t("home.seeReports")}
          </Button>
        }
      />
      <DashboardDataProvider>
        <BrandHome />
      </DashboardDataProvider>
    </div>
  )
}
