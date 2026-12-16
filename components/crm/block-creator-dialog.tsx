"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { blockCreator } from "@/lib/api/entry-funnel"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { blockReasonProblem } from "@/lib/crm/entry-funnel"
import { useI18n } from "@/lib/i18n"

// Blocks a Creator that applied to the Brand for good. The reason is the
// Brand's own: it stays in this dialog's state and goes only to the block call.
export function BlockCreatorDialog({
  creator,
  onClose,
}: {
  creator: { id: string; name: string } | null
  onClose: (blocked: boolean) => void
}) {
  const { t } = useI18n()
  const { request } = useApi()
  const [reason, setReason] = useState("")
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const missing = blockReasonProblem(reason) !== null

  const close = (blocked: boolean) => {
    setReason("")
    setTouched(false)
    onClose(blocked)
  }

  const submit = async () => {
    if (!creator || busy) return
    if (missing) return setTouched(true)
    setBusy(true)
    try {
      await blockCreator(request, creator.id, reason)
      toast.add({ type: "success", title: t("crm.block.done"), description: creator.name })
      close(true)
    } catch (err) {
      toast.add({ type: "error", title: apiErrorMessage(t, err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={creator !== null} onOpenChange={(open) => !open && close(false)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("crm.block.title", { name: creator?.name ?? "" })}</DialogTitle>
          <DialogDescription>{t("crm.block.help")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="block-reason">{t("crm.block.reason")}</Label>
          <Textarea
            id="block-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={touched && missing}
            rows={3}
          />
          {touched && missing && (
            <p role="alert" className="text-xs text-red-600">
              {t("crm.block.reasonRequired")}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)} disabled={busy}>
            {t("crm.block.cancel")}
          </Button>
          <Button variant="destructive" onClick={() => void submit()} disabled={busy}>
            {t("crm.block.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
