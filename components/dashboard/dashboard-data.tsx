"use client"

import { createContext, useContext, useMemo, type ReactNode } from "react"
import { CAMPAIGNS } from "@/lib/mock-data/campaigns"
import { CREATORS } from "@/lib/mock-data/creators"
import { CAMPAIGN_METRICS, MONTHLY_OVERVIEW } from "@/lib/mock-data/metrics"
import { useI18n } from "@/lib/i18n"
import { useMembershipStore } from "@/lib/stores/membership"
import { useAuthStore } from "@/lib/stores/auth"
import { buildDashboardData, type DashboardData } from "@/lib/dashboard/data"

export type { RankedInfluencer, SalesMember } from "@/lib/dashboard/data"

const DashboardDataContext = createContext<DashboardData | null>(null)

export function DashboardDataProvider({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user)
  const roles = useMembershipStore((state) => state.roles)
  const { t } = useI18n()

  const value = useMemo<DashboardData>(
    () =>
      buildDashboardData({
        organizationId: user?.organizationId,
        campaigns: CAMPAIGNS,
        creators: CREATORS,
        metrics: CAMPAIGN_METRICS,
        monthly: MONTHLY_OVERVIEW,
        roles,
        series: {
          revenue: t("dashboard.revenueSeries"),
          spend: t("dashboard.spendSeries"),
          reach: t("dashboard.col.reach"),
          engagement: t("dashboard.col.engagement"),
          clicks: t("dashboard.col.clicks"),
        },
      }),
    [roles, t, user?.organizationId]
  )

  return <DashboardDataContext.Provider value={value}>{children}</DashboardDataContext.Provider>
}

export function useDashboardData() {
  const value = useContext(DashboardDataContext)
  if (!value) throw new Error("useDashboardData must be used within DashboardDataProvider")
  return value
}
