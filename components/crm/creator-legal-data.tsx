"use client"

import { useEffect, useState } from "react"
import {
  formatCpf,
  formatPostalCode,
  getBrandCreatorLegalData,
  legalAddressOf,
  type BrandCreatorLegalData,
} from "@/lib/api/brand-legal-data"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The Creator's CPF and one address, for a Creator in onboarding or linked.
// Fetched when the block opens and kept in this component's state only: never
// a store, localStorage, the URL or a log. A Creator not visible to the Brand
// (404) shows no block at all.
export function CreatorLegalData({ creatorId }: { creatorId: string }) {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [data, setData] = useState<BrandCreatorLegalData | null>(null)
  const [error, setError] = useState<unknown>(null)
  const enabled = Boolean(marcaId) && UUID.test(creatorId)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    getBrandCreatorLegalData(request, creatorId).then(
      (result) => {
        if (cancelled) return
        setData(result)
        setError(null)
      },
      (err: unknown) => {
        if (cancelled) return
        setData(null)
        setError(err)
      }
    )
    return () => {
      cancelled = true
      setData(null)
    }
  }, [enabled, request, creatorId])

  if (error) return <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, error)}</p>
  if (!enabled || !data) return null
  const { kind, address } = legalAddressOf(data)
  return (
    <section aria-label={t("crm.legalData.title")} className="space-y-2 rounded-lg bg-zinc-50 px-3 py-2.5">
      <p className="text-xs font-medium text-zinc-500">{t("crm.legalData.title")}</p>
      <div>
        <p className="text-xs text-zinc-400">{t("crm.legalData.cpf")}</p>
        <p className="text-sm font-medium text-zinc-900">{formatCpf(data.cpf)}</p>
      </div>
      <div>
        <p className="text-xs text-zinc-400">{t(kind === "delivery" ? "crm.legalData.address.delivery" : "crm.legalData.address.legal")}</p>
        {address ? (
          <p className="text-sm text-zinc-900">
            {address.street}, {address.number}
            {address.complement ? ` – ${address.complement}` : ""} · {address.district} · {address.city}/{address.state} · {formatPostalCode(address.postalCode)}
          </p>
        ) : (
          <p className="text-sm text-zinc-500">{t("crm.legalData.address.missing")}</p>
        )}
      </div>
      <p className="text-xs text-zinc-400">{t("crm.legalData.note")}</p>
    </section>
  )
}
