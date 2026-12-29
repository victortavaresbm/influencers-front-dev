"use client"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TopBar } from "@/components/layout/top-bar"
import { AccountingPanel } from "@/components/admin/accounting-panel"
import { AccountsPanel } from "@/components/admin/accounts-panel"
import { AgenciesPanel } from "@/components/admin/agencies-panel"
import { BaseDataPanel } from "@/components/admin/base-data-panel"
import { BrandsPanel } from "@/components/admin/brands-panel"
import { CoinsPanel } from "@/components/admin/coins-panel"
import { LeadsPanel } from "@/components/admin/leads-panel"
import { PermissionsPanel } from "@/components/admin/permissions-panel"
import { ScoringPanel } from "@/components/admin/scoring-panel"
import { TermsPanel } from "@/components/admin/terms-panel"
import { useAuthStore } from "@/lib/stores/auth"

const TABS = [
  { value: "base", label: "Dados de base", panel: BaseDataPanel },
  { value: "accounts", label: "Contas", panel: AccountsPanel },
  { value: "brands", label: "Marcas", panel: BrandsPanel },
  { value: "leads", label: "Leads", panel: LeadsPanel },
  { value: "accounting", label: "Contabilidade", panel: AccountingPanel },
  { value: "permissions", label: "Permissões", panel: PermissionsPanel },
  { value: "terms", label: "Termos", panel: TermsPanel },
  { value: "coins", label: "Planos e moedas", panel: CoinsPanel },
  { value: "agencies", label: "Assessorias e Creators", panel: AgenciesPanel },
  { value: "scoring", label: "Pontuação", panel: ScoringPanel },
] as const

export default function AdminPage() {
  const role = useAuthStore((s) => s.user?.role)
  const appHome = role === "creator" ? "/creator/dashboard" : "/dashboard"

  return (
    <>
      {/* contents: no box of its own, so the sticky header stays. */}
      <div className="contents print:hidden">
        <TopBar
          title="Admin da plataforma"
          subtitle="Cria e ajusta os dados globais: Marcas, contas, termos, permissões e moedas."
          actions={
            <Button variant="outline" size="sm" render={<Link href={appHome} />}>
              Abrir o app
            </Button>
          }
        />
      </div>
      <main className="mx-auto w-full max-w-7xl p-6">
        <Tabs defaultValue="base">
          <TabsList className="flex-wrap print:hidden">
            {TABS.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value}>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {TABS.map(({ value, panel: Panel }) => (
            <TabsContent key={value} value={value} className="pt-4">
              <Panel />
            </TabsContent>
          ))}
        </Tabs>
      </main>
    </>
  )
}
