"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { setDefaultRemote } from "@/components/forms/remote-actions"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"
import type { ApplicationForm } from "@/lib/mock-data/forms"
import { useFormStore } from "@/lib/stores/forms"

// The default form serves every Campaign, so the Member reads what the switch
// changes before confirming it.
export function SetDefaultDialog({ form, open, onOpenChange }: { form: ApplicationForm; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useI18n()
  const api = useApi()
  const markDefault = useFormStore((state) => state.markDefault)
  const [busy, setBusy] = useState(false)

  const confirm = async () => {
    setBusy(true)
    const done = await setDefaultRemote(api.request, form, markDefault, t)
    setBusy(false)
    if (done) onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("forms.setDefaultTitle", { title: form.title })}</DialogTitle>
          <DialogDescription>{t("forms.setDefaultHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            {t("pages.cancel")}
          </Button>
          <Button type="button" size="sm" disabled={busy} onClick={() => void confirm()}>
            {t("forms.setDefault")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
