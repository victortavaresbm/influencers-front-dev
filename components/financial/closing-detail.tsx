"use client"
import { Fragment, useCallback, useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AdjustDialog, ApproveDialog } from "@/components/financial/closing-dialogs"
import {
  creatorFallback,
  getClosing,
  groupLines,
  isClosingDetail,
  isLateLine,
  monthLabel,
  type ClosingDetail,
  type ClosingLine,
  type ClosingState,
} from "@/lib/api/billing"
import { brandCreatorsByIds, creatorHandle, type BrandCreator } from "@/lib/api/brand-creators"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { formatCents } from "@/lib/sales/sales"

const TYPE_LABEL: Record<string, MessageKey> = {
  prize: "billing.type.prize",
  adjustment: "billing.type.adjustment",
  correction: "billing.type.correction",
  carry_over: "billing.type.carry_over",
  platform_fee: "billing.type.platform_fee",
  subscription: "billing.type.subscription",
}

export function useBillingError() {
  const { t } = useI18n()
  // finance answers a bare `forbidden`, for one the Admin acting on the Marca.
  return useCallback((err: unknown) => (apiErrorCode(err) === "forbidden" ? t("billing.forbidden") : apiErrorMessage(t, err)), [t])
}

export function StateBadge({ state }: { state: ClosingState }) {
  const { t } = useI18n()
  return <Badge variant={state === "open" ? "default" : "secondary"}>{t(`billing.state.${state}`)}</Badge>
}

// One Fechamento with its lines, for the Dono.
export function ClosingDetailCard({ closingId, onChanged }: { closingId: string; onChanged: () => void }) {
  const { t, locale } = useI18n()
  const { request } = useApi()
  const errorMessage = useBillingError()
  const [closing, setClosing] = useState<ClosingDetail | null>(null)
  const [creators, setCreators] = useState<BrandCreator[]>([])
  const [error, setError] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState<string | null>(null)
  const [approving, setApproving] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let current = true
    getClosing(request, closingId)
      .then((answer) => {
        if (!current) return
        // The summary means finance does not take this Usuário for the Dono.
        if (!isClosingDetail(answer)) return setError(t("billing.forbidden"))
        setClosing(answer)
        setError(null)
        const ids = answer.lines.flatMap((line) => line.creatorId ?? [])
        // Names are a courtesy: without them the lines still show.
        brandCreatorsByIds(request, ids)
          .then((found) => current && setCreators(found))
          .catch(() => {})
      })
      .catch((err: unknown) => current && setError(errorMessage(err)))
    return () => {
      current = false
    }
  }, [request, closingId, errorMessage, t, version])

  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (!closing) return <p className="text-sm text-zinc-500">{t("billing.loading")}</p>

  const groups = groupLines(closing.lines)
  const name = (creatorId: string) => {
    const creator = creators.find((item) => item.id === creatorId)
    return creator?.name.trim() || (creator && creatorHandle(creator)) || creatorFallback(creatorId)
  }
  const open = closing.state === "open"
  // One "Adjust" per Creator, on its first line. Taxa and Assinatura take none.
  const adjustable = new Set(open ? groups.creators.map((group) => group.lines[0]) : [])
  const settle = () => {
    setAdjusting(null)
    setApproving(false)
  }
  const reread = () => {
    // No action on a stale Fechamento while it is read again.
    setClosing(null)
    settle()
    setVersion((current) => current + 1)
    onChanged()
  }
  const sections: { title: MessageKey; rows: ClosingLine[] }[] = [
    { title: "billing.section.creators", rows: groups.creators.flatMap((group) => group.lines) },
    { title: "billing.section.fees", rows: groups.fees },
    { title: "billing.section.others", rows: groups.others },
  ]

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-zinc-900">{monthLabel(closing.referenceMonth, locale)}</h2>
            <StateBadge state={closing.state} />
          </div>
          <p className="text-xl font-semibold tabular-nums text-zinc-900">{formatCents(closing.totalCents)}</p>
          {open && <p className="text-sm text-zinc-600">{t("billing.deadline", { date: formatDateBR(closing.approvalDueOn) })}</p>}
        </div>
        {open && <Button size="sm" onClick={() => setApproving(true)}>{t("billing.approve.action")}</Button>}
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("billing.creator")}</TableHead>
            <TableHead>{t("billing.line")}</TableHead>
            <TableHead className="text-right">{t("billing.amount")}</TableHead>
            {open && <TableHead className="w-24" />}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sections.filter((section) => section.rows.length > 0).map((section) => (
            <Fragment key={section.title}>
              <TableRow className="bg-zinc-50">
                <TableCell colSpan={open ? 4 : 3} className="text-xs font-medium text-zinc-500">{t(section.title)}</TableCell>
              </TableRow>
              {section.rows.map((line, index) => (
                <TableRow key={index}>
                  <TableCell>{line.creatorId ? name(line.creatorId) : "—"}</TableCell>
                  <TableCell className="whitespace-normal">
                    <p>{TYPE_LABEL[line.type] ? t(TYPE_LABEL[line.type]) : t("billing.type.other")}</p>
                    {line.reason && <p className="text-xs text-zinc-500">{line.reason}</p>}
                    {isLateLine(line, closing.referenceMonth) && (
                      <p className="text-xs text-amber-700">{t("billing.origin", { month: monthLabel(line.originMonth, locale) })}</p>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatCents(line.amountCents)}</TableCell>
                  {open && (
                    <TableCell className="text-right">
                      {adjustable.has(line) && line.creatorId && (
                        <Button size="sm" variant="outline" onClick={() => setAdjusting(line.creatorId)}>{t("billing.adjust.action")}</Button>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </Fragment>
          ))}
        </TableBody>
      </Table>
      {closing.lines.some((line) => line.creatorId && line.amountCents < 0) && (
        <p className="text-xs text-zinc-500">{t("billing.negativeNote")}</p>
      )}
      {adjusting && (
        <AdjustDialog
          closingId={closing.id}
          creator={{ id: adjusting, name: name(adjusting) }}
          onClose={settle}
          onAdjusted={(next) => {
            setClosing(next)
            settle()
            onChanged()
          }}
          onStale={reread}
          errorMessage={errorMessage}
        />
      )}
      {approving && (
        <ApproveDialog closing={closing} month={monthLabel(closing.referenceMonth, locale)} onClose={settle} onDone={reread} errorMessage={errorMessage} />
      )}
    </Card>
  )
}
