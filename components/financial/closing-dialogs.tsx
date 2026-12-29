"use client"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { adjustClosing, adjustmentInput, adjustmentRefused, approveClosing, type AdjustmentForm, type ClosingDetail } from "@/lib/api/billing"
import { apiErrorCode } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { formatCents } from "@/lib/sales/sales"

// Errors shown beside their field, with the dialog still open.
const FIELD_ERRORS: Record<string, { field: "amount" | "reason"; message: MessageKey }> = {
  adjustment_below_zero: { field: "amount", message: "api.error.adjustmentBelowZero" },
  adjustment_amount_invalid: { field: "amount", message: "billing.adjust.amountInvalid" },
  adjustment_reason_required: { field: "reason", message: "billing.adjust.reasonRequired" },
  adjustment_reason_invalid: { field: "reason", message: "billing.adjust.reasonInvalid" },
}

// One request at a time: neither POST may be sent twice by a second click.
function useSubmit() {
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const submit = async (send: () => Promise<void>) => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    try {
      await send()
    } finally {
      sending.current = false
      setBusy(false)
    }
  }
  return { busy, submit }
}

interface AdjustProps {
  closingId: string
  creator: { id: string; name: string }
  onClose: () => void
  onAdjusted: (closing: ClosingDetail) => void
  // The screen may be behind the server: read it again.
  onStale: () => void
  errorMessage: (err: unknown) => string
}

export function AdjustDialog({ closingId, creator, onClose, onAdjusted, onStale, errorMessage }: AdjustProps) {
  const { t } = useI18n()
  const { request } = useApi()
  const { busy, submit } = useSubmit()
  const [form, setForm] = useState<AdjustmentForm>({ direction: "add", amount: "", reason: "" })
  const [problem, setProblem] = useState<{ field: "amount" | "reason" | "form"; text: string } | null>(null)
  const change = (patch: Partial<AdjustmentForm>) => {
    setForm((current) => ({ ...current, ...patch }))
    setProblem(null)
  }

  const send = (event: React.FormEvent) => {
    event.preventDefault()
    const { input, invalid } = adjustmentInput(creator.id, form)
    if (!input) {
      return setProblem({ field: invalid!, text: t(invalid === "amount" ? "billing.adjust.amountInvalid" : "billing.adjust.reasonRequired") })
    }
    void submit(async () => {
      try {
        onAdjusted(await adjustClosing(request, closingId, input))
        toast.add({ type: "success", title: t("billing.adjust.done") })
      } catch (err) {
        const code = apiErrorCode(err)
        const known = FIELD_ERRORS[code]
        if (known) return setProblem({ field: known.field, text: t(known.message) })
        const refused = adjustmentRefused(err)
        // Refused and still open (403, for one): nothing changed, say why here.
        if (refused && code !== "closing_not_open" && code !== "closing_balance_carried") {
          return setProblem({ field: "form", text: errorMessage(err) })
        }
        toast.add({ type: "error", title: refused ? errorMessage(err) : t("billing.adjust.unknown") })
        onStale()
      }
    })
  }

  const error = (field: "amount" | "reason" | "form") =>
    problem?.field === field && <p role="alert" className="text-xs text-red-600">{problem.text}</p>

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <form onSubmit={send} className="space-y-3">
          <DialogHeader>
            <DialogTitle>{t("billing.adjust.title", { name: creator.name })}</DialogTitle>
            <DialogDescription>{t("billing.adjust.description")}</DialogDescription>
          </DialogHeader>
          <RadioGroup value={form.direction} onValueChange={(direction) => change({ direction: direction as AdjustmentForm["direction"] })} className="flex gap-4">
            {(["add", "abate"] as const).map((direction) => (
              <Label key={direction}>
                <RadioGroupItem value={direction} /> {t(`billing.adjust.${direction}`)}
              </Label>
            ))}
          </RadioGroup>
          <div className="space-y-1">
            <Label htmlFor="adjust-amount">{t("billing.adjust.amount")}</Label>
            <Input id="adjust-amount" inputMode="decimal" placeholder="1.234,56" value={form.amount} aria-invalid={problem?.field === "amount"} onChange={(e) => change({ amount: e.target.value })} />
            {error("amount")}
          </div>
          <div className="space-y-1">
            <Label htmlFor="adjust-reason">{t("billing.adjust.reason")}</Label>
            <Textarea id="adjust-reason" maxLength={500} value={form.reason} aria-invalid={problem?.field === "reason"} onChange={(e) => change({ reason: e.target.value })} />
            <p className="text-xs text-zinc-500">{t("billing.adjust.reasonHint")}</p>
            {error("reason")}
          </div>
          {error("form")}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t("billing.cancel")}</Button>
            <Button type="submit" disabled={busy}>{t("billing.adjust.submit")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface ApproveProps {
  closing: ClosingDetail
  month: string
  onClose: () => void
  // Approved or refused, the Fechamento is read again.
  onDone: () => void
  errorMessage: (err: unknown) => string
}

export function ApproveDialog({ closing, month, onClose, onDone, errorMessage }: ApproveProps) {
  const { t } = useI18n()
  const { request } = useApi()
  const { busy, submit } = useSubmit()

  const approve = () =>
    void submit(async () => {
      try {
        await approveClosing(request, closing.id)
        toast.add({ type: "success", title: t("billing.approve.done") })
      } catch (err) {
        toast.add({ type: "error", title: errorMessage(err) })
      }
      onDone()
    })

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("billing.approve.title", { month })}</DialogTitle>
          <DialogDescription>{t("billing.approve.confirm", { total: formatCents(closing.totalCents) })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>{t("billing.cancel")}</Button>
          <Button disabled={busy} onClick={approve}>{t("billing.approve.submit")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
