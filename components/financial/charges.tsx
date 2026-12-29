"use client"
import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ChargeBadge, ChargeDetailCard } from "@/components/financial/charge-detail"
import { useBillingError } from "@/components/financial/closing-detail"
import { chargeNeedsReread, defaultChargeId, listCharges, type ChargeState, type ChargeSummary } from "@/lib/api/billing"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { useI18n } from "@/lib/i18n"
import { formatCents } from "@/lib/sales/sales"

// Payment is confirmed to finance by an asynchronous notice: keep asking.
const AWAIT_POLL_MS = 10_000

// The charges of the Marca. The Dono also opens one; the Gestor sees this list only.
export function Charges({ owner }: { owner: boolean }) {
  const { t } = useI18n()
  const { request } = useApi()
  const errorMessage = useBillingError()
  const [charges, setCharges] = useState<ChargeSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  // The charge whose payment page was opened from here.
  const [paying, setPaying] = useState<string | null>(null)
  const [detail, setDetail] = useState<{ id: string; state: ChargeState } | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((current) => current + 1), [])
  const onRead = useCallback((id: string, state: ChargeState) => setDetail({ id, state }), [])
  const awaiting = chargeNeedsReread({ charges: charges ?? [], chosen, paying, detail })

  useEffect(() => {
    let current = true
    listCharges(request)
      .then((list) => {
        if (!current) return
        setCharges(list)
        setChosen((id) => id ?? defaultChargeId(list))
        setError(null)
      })
      .catch((err: unknown) => current && setError(errorMessage(err)))
    return () => {
      current = false
    }
  }, [request, errorMessage, version])

  useEffect(() => {
    if (!awaiting) return
    const refresh = () => {
      if (document.visibilityState === "visible") reload()
    }
    window.addEventListener("focus", refresh)
    const timer = window.setInterval(refresh, AWAIT_POLL_MS)
    return () => {
      window.removeEventListener("focus", refresh)
      window.clearInterval(timer)
    }
  }, [awaiting, reload])

  // A failed refresh keeps what is already on screen, and says so.
  const alert = error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (charges === null) return alert || <p className="text-sm text-zinc-500">{t("billing.loading")}</p>
  if (charges.length === 0) return <p className="text-sm text-zinc-500">{t("billing.charge.empty")}</p>

  return (
    <>
      {alert}
      <div className="rounded-xl border border-zinc-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("billing.charge.due")}</TableHead>
              <TableHead>{t("billing.situation")}</TableHead>
              <TableHead className="text-right">{t("billing.total")}</TableHead>
              {owner && <TableHead className="w-24" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {charges.map((charge) => (
              <TableRow key={charge.id} data-state={owner && charge.id === chosen ? "selected" : undefined}>
                <TableCell>{formatDateBR(charge.dueOn)}</TableCell>
                <TableCell><ChargeBadge charge={charge} /></TableCell>
                <TableCell className="text-right tabular-nums">{formatCents(charge.amountCents)}</TableCell>
                {owner && (
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" aria-pressed={charge.id === chosen} onClick={() => setChosen(charge.id)}>
                      {t("billing.view")}
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {owner && chosen && (
        <ChargeDetailCard
          key={chosen}
          chargeId={chosen}
          listedState={charges.find((charge) => charge.id === chosen)?.state}
          version={version}
          awaiting={awaiting && paying === chosen}
          onRead={onRead}
          onPay={() => setPaying(chosen)}
          onRefresh={reload}
        />
      )}
    </>
  )
}
