"use client"

import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { apiErrorMessage } from "@/lib/api/errors"
import { listOnboardings, type Onboarding } from "@/lib/api/onboardings"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"

// The Marca's open onboardings, with what the server says is still missing.
// `version` changes when an approval opened one or a save changed one.
export function OnboardingsPanel({ version, onOpen }: { version: number; onOpen: (onboarding: Onboarding) => void }) {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [items, setItems] = useState<Onboarding[] | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    listOnboardings(request).then(
      (list) => {
        if (cancelled) return
        setItems(list)
        setError(null)
      },
      (err: unknown) => {
        if (!cancelled) setError(err)
      }
    )
    return () => {
      cancelled = true
    }
  }, [marcaId, request, version])

  if (error) return <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, error)}</p>
  if (items === null) return <p className="text-sm text-zinc-500">{t("onboarding.loading")}</p>
  if (items.length === 0) return <p className="text-sm text-zinc-500">{t("onboarding.panel.empty")}</p>
  return (
    <ul className="divide-y rounded-md border">
      {items.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="grid gap-1">
            <span className="text-sm font-medium text-zinc-900">{item.couponCode ?? item.creatorId.slice(0, 8)}</span>
            <span className="flex items-center gap-2 text-xs text-zinc-500">
              <Badge variant="outline">{t(`onboarding.status.${item.status}` as MessageKey)}</Badge>
              {item.missing.length > 0 && t("onboarding.panel.missingCount", { count: item.missing.length })}
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => onOpen(item)}>
            {t("onboarding.panel.open")}
          </Button>
        </li>
      ))}
    </ul>
  )
}
