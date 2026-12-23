"use client"
import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { TopBar } from "@/components/layout/top-bar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { applicationStatusKey, currentOnboarding, entryLink, listMyEntries, type MyEntry } from "@/lib/api/brand-entry"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"

// The Brands where the Creator applied or has an onboarding (identity
// listMyEntries). Each one opens the entry page.
export default function ApplicationsPage() {
  const { t } = useI18n()
  const { request, signedIn } = useApi()
  const [entries, setEntries] = useState<MyEntry[] | null>(null)
  const [error, setError] = useState<unknown>(null)

  const load = useCallback(async () => {
    try {
      setEntries(await listMyEntries(request))
      setError(null)
    } catch (err) {
      setError(err)
    }
  }, [request])

  useEffect(() => {
    if (!signedIn) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [signedIn, load])

  const retry = () => {
    setError(null)
    void load()
  }

  return (
    <div className="flex flex-col flex-1">
      <TopBar title={t("pages.applications")} subtitle={entries ? t("pages.applicationsCount", { count: entries.length }) : undefined} />
      <div className="mx-auto grid w-full max-w-2xl gap-3 p-6">
        {error ? (
          <Card className="grid gap-2 p-6">
            <p className="text-sm text-zinc-500">{t("applications.loadFailed")}</p>
            <p role="alert" className="text-xs text-red-600">{apiErrorMessage(t, error)}</p>
            <div>
              <Button variant="outline" size="sm" onClick={retry}>{t("marca.retry")}</Button>
            </div>
          </Card>
        ) : !entries ? (
          <p className="text-sm text-zinc-500">{t("applications.loading")}</p>
        ) : entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 py-16 text-center text-sm text-zinc-400">
            {t("applications.empty")}
          </div>
        ) : (
          entries.map((entry) => {
            const href = entryLink(entry)
            const onboarding = currentOnboarding(entry)
            const card = (
              <Card className={href ? "p-4 transition-colors hover:bg-zinc-50" : "p-4"}>
                <div className="flex items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-zinc-900">{entry.name}</p>
                    <p className="truncate text-xs text-zinc-400">{entry.address}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge variant="outline" data-application={entry.applicationStatus ?? "none"}>
                        {t(applicationStatusKey(entry.applicationStatus))}
                      </Badge>
                      {onboarding && (
                        <Badge variant="secondary">{t(`onboarding.status.${onboarding}` as MessageKey)}</Badge>
                      )}
                    </div>
                  </div>
                  {href && <ArrowUpRight size={14} className="shrink-0 text-zinc-400" />}
                </div>
              </Card>
            )
            return href ? (
              <Link key={entry.brandId} href={href} className="block">{card}</Link>
            ) : (
              <div key={entry.brandId}>{card}</div>
            )
          })
        )}
      </div>
    </div>
  )
}
