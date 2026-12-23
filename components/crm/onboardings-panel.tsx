"use client"

import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { brandCreatorsByIds, creatorHandle, creatorLabel, type BrandCreator } from "@/lib/api/brand-creators"
import { apiErrorMessage } from "@/lib/api/errors"
import { listOnboardings, type Onboarding } from "@/lib/api/onboardings"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"

// The Marca's open onboardings, with what the server says is still missing.
// `version` changes when an approval opened one or a save changed one.
export function OnboardingsPanel({ version, onOpen }: { version: number; onOpen: (onboarding: Onboarding, creatorName?: string) => void }) {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [items, setItems] = useState<Onboarding[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [creators, setCreators] = useState<Map<string, BrandCreator>>(new Map())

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

  // Without the names the short id still shows.
  useEffect(() => {
    if (!items?.length) return
    let cancelled = false
    brandCreatorsByIds(request, items.map((item) => item.creatorId)).then(
      (list) => {
        if (!cancelled) setCreators(new Map(list.map((creator) => [creator.id, creator])))
      },
      () => undefined
    )
    return () => {
      cancelled = true
    }
  }, [items, request])

  if (error) return <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, error)}</p>
  if (items === null) return <p className="text-sm text-zinc-500">{t("onboarding.loading")}</p>
  if (items.length === 0) return <p className="text-sm text-zinc-500">{t("onboarding.panel.empty")}</p>
  return (
    <ul className="divide-y rounded-md border">
      {items.map((item) => {
        const creator = creators.get(item.creatorId)
        const name = creator ? creatorLabel(creator) : undefined
        return (
          <li key={item.id}>
            <button type="button" onClick={() => onOpen(item, name)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/50 focus-visible:bg-muted">
              <span className="grid min-w-0 gap-1">
                <span className="truncate text-sm font-medium text-zinc-900">{name ?? item.creatorId.slice(0, 8)}</span>
                <span className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  {creator && creatorHandle(creator) !== name ? <span>{creatorHandle(creator)}</span> : null}
                  {item.couponCode ? <span className="font-mono">{item.couponCode}</span> : null}
                  <Badge variant="outline">{t(`onboarding.status.${item.status}` as MessageKey)}</Badge>
                  {item.status !== "closed" && item.missing.length > 0 && t("onboarding.panel.missingCount", { count: item.missing.length })}
                </span>
              </span>
              <span className="text-sm font-medium text-zinc-700">{t("onboarding.panel.open")}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
