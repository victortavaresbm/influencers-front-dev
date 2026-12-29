"use client"
import { Fragment, useEffect, useState } from "react"
import { Download, ExternalLink } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { LineDescription, lineSections, useBillingError, useCreatorNames } from "@/components/financial/closing-detail"
import {
  chargeDateNote,
  daysOverdue,
  getCharge,
  invoiceFileName,
  invoicePath,
  isChargeDetail,
  mergedChargeState,
  payableUrl,
  monthLabel,
  type ChargeDetail,
  type ChargeInvoice,
  type ChargeState,
  type ChargeSummary,
} from "@/lib/api/billing"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { fileSize } from "@/lib/file-size"
import { useI18n } from "@/lib/i18n"
import { saveFile } from "@/lib/save-file"
import { formatCents } from "@/lib/sales/sales"

export function ChargeBadge({ charge }: { charge: ChargeSummary }) {
  const { t } = useI18n()
  if (daysOverdue(charge) > 0) return <Badge variant="destructive">{t("billing.charge.overdue")}</Badge>
  if (charge.state === "paid") return <Badge variant="secondary">{t("billing.charge.paid")}</Badge>
  if (charge.state === "open") return <Badge>{t("billing.charge.open")}</Badge>
  return <Badge variant="outline">{t("billing.charge.pending")}</Badge>
}

interface Props {
  chargeId: string
  // What the list, read apart, says of this charge.
  listedState?: ChargeState
  // Bumped to read the charge again, keeping it on screen meanwhile.
  version: number
  awaiting: boolean
  onPay: () => void
  onRefresh: () => void
  onRead: (id: string, state: ChargeState) => void
}

// One charge with its composition and invoices, for the Dono.
export function ChargeDetailCard({ chargeId, listedState, version, awaiting, onPay, onRefresh, onRead }: Props) {
  const { t, locale } = useI18n()
  const { request, download } = useApi()
  const errorMessage = useBillingError()
  const [charge, setCharge] = useState<ChargeDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)
  const name = useCreatorNames(charge?.lines)

  useEffect(() => {
    let current = true
    getCharge(request, chargeId)
      .then((answer) => {
        if (!current) return
        // The summary means finance does not take this Usuário for the Dono.
        if (!isChargeDetail(answer)) return setError(t("billing.forbidden"))
        setCharge(answer)
        setError(null)
        onRead(chargeId, answer.state)
      })
      .catch((err: unknown) => current && setError(errorMessage(err)))
    return () => {
      current = false
    }
  }, [request, chargeId, errorMessage, t, version, onRead])

  const alert = error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (!charge) return alert || <p className="text-sm text-zinc-500">{t("billing.loading")}</p>

  const shown = { ...charge, state: mergedChargeState(listedState, charge.state) }
  const paymentUrl = payableUrl(listedState, charge)
  const late = daysOverdue(shown)
  const note = chargeDateNote(shown)
  const save = async (invoice: ChargeInvoice) => {
    setDownloading(invoice.id)
    try {
      const file = await download(invoicePath(charge.id, invoice.id))
      saveFile(file.blob, invoiceFileName(invoice, file.fileName))
    } catch (err) {
      toast.add({ type: "error", title: errorMessage(err) })
    } finally {
      setDownloading(null)
    }
  }

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-zinc-900">{monthLabel(charge.referenceMonth, locale)}</h2>
            <ChargeBadge charge={shown} />
          </div>
          <p className="text-xl font-semibold tabular-nums text-zinc-900">{formatCents(charge.amountCents)}</p>
          <p className="text-sm text-zinc-600">{t("billing.charge.due")}: {formatDateBR(charge.dueOn)}</p>
          {late > 0 && (
            <p className="text-sm font-medium text-red-700">
              {late === 1 ? t("billing.charge.overdueOne") : t("billing.charge.overdueDays", { days: late })}
            </p>
          )}
          {note && (
            <p className={note.kind === "paidOn" ? "text-sm text-zinc-600" : "text-sm font-medium text-red-700"}>
              {t(`billing.charge.${note.kind}`, { date: formatDateBR(note.date) })}
            </p>
          )}
        </div>
        {paymentUrl && (
          <a href={paymentUrl} target="_blank" rel="noopener noreferrer" onClick={onPay} className={buttonVariants({ size: "sm" })}>
            {t("billing.charge.pay")}
            <ExternalLink />
          </a>
        )}
      </div>

      {alert}
      {awaiting && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <p>{t("billing.charge.awaiting")}</p>
          <Button size="sm" variant="outline" onClick={onRefresh}>{t("billing.charge.refresh")}</Button>
        </div>
      )}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("billing.creator")}</TableHead>
            <TableHead>{t("billing.line")}</TableHead>
            <TableHead className="text-right">{t("billing.amount")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lineSections(charge.lines).map((section) => (
            <Fragment key={section.title}>
              <TableRow className="bg-zinc-50">
                <TableCell colSpan={3} className="text-xs font-medium text-zinc-500">{t(section.title)}</TableCell>
              </TableRow>
              {section.rows.map((line, index) => (
                <TableRow key={index}>
                  <TableCell>{line.creatorId ? name(line.creatorId) : "—"}</TableCell>
                  <TableCell className="whitespace-normal">
                    <LineDescription line={line} referenceMonth={charge.referenceMonth} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatCents(line.amountCents)}</TableCell>
                </TableRow>
              ))}
            </Fragment>
          ))}
        </TableBody>
      </Table>

      <div className="space-y-2">
        <h3 className="text-xs font-medium text-zinc-500">{t("billing.charge.invoices")}</h3>
        {charge.invoices.length === 0 && <p className="text-sm text-zinc-500">{t("billing.charge.noInvoices")}</p>}
        <div className="flex flex-wrap gap-2">
          {charge.invoices.map((invoice) => (
            <Button key={invoice.id} size="sm" variant="outline" disabled={downloading === invoice.id} onClick={() => void save(invoice)}>
              <Download />
              {t("billing.charge.download", { type: invoice.contentType === "application/xml" ? "XML" : "PDF" })}
              <span className="text-xs text-zinc-500">
                {t("billing.charge.revision", { revision: invoice.revision })} · {fileSize(invoice.sizeBytes)}
              </span>
            </Button>
          ))}
        </div>
      </div>
    </Card>
  )
}
