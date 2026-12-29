"use client"
import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ClosingDetailCard, StateBadge, useBillingError } from "@/components/financial/closing-detail"
import { defaultClosingId, listClosings, monthLabel, type ClosingSummary } from "@/lib/api/billing"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"
import { formatCents } from "@/lib/sales/sales"

// The months of the Marca with their totals. The Dono also opens one of them;
// the Gestor sees this list only.
export function Closings({ owner }: { owner: boolean }) {
  const { t, locale } = useI18n()
  const { request } = useApi()
  const errorMessage = useBillingError()
  const [closings, setClosings] = useState<ClosingSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((current) => current + 1), [])

  useEffect(() => {
    let current = true
    listClosings(request)
      .then((list) => {
        if (!current) return
        setClosings(list)
        // Fixed on the first load, so approving does not jump to another month.
        setChosen((id) => id ?? defaultClosingId(list))
        setError(null)
      })
      .catch((err: unknown) => current && setError(errorMessage(err)))
    return () => {
      current = false
    }
  }, [request, errorMessage, version])

  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (closings === null) return <p className="text-sm text-zinc-500">{t("billing.loading")}</p>
  if (closings.length === 0) return <p className="text-sm text-zinc-500">{t("billing.empty")}</p>

  return (
    <>
      <div className="rounded-xl border border-zinc-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("billing.month")}</TableHead>
              <TableHead>{t("billing.situation")}</TableHead>
              <TableHead className="text-right">{t("billing.total")}</TableHead>
              {owner && <TableHead className="w-24" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {closings.map((closing) => (
              <TableRow key={closing.id} data-state={owner && closing.id === chosen ? "selected" : undefined}>
                <TableCell>{monthLabel(closing.referenceMonth, locale)}</TableCell>
                <TableCell><StateBadge state={closing.state} /></TableCell>
                <TableCell className="text-right tabular-nums">{formatCents(closing.totalCents)}</TableCell>
                {owner && (
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" aria-pressed={closing.id === chosen} onClick={() => setChosen(closing.id)}>
                      {t("billing.view")}
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {owner && chosen && <ClosingDetailCard key={chosen} closingId={chosen} onChanged={reload} />}
    </>
  )
}
