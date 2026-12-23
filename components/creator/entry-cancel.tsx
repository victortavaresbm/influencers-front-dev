"use client"

import { useState } from "react"
import { CancelOnboardingDialog } from "@/components/onboardings/cancel-onboarding-dialog"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { cancelBrandEntry, entryCancelErrorKey, entryMoved } from "@/lib/api/brand-entry"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"

// The Creator gives up the entry, at any point before the acceptance.
export function EntryCancel({ address, onChanged }: { address: string; onChanged: () => Promise<void> }) {
  const { t } = useI18n()
  const { request } = useApi()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const cancel = async () => {
    if (busy) return
    setBusy(true)
    try {
      await cancelBrandEntry(request, address)
      toast.add({ type: "success", title: t("entry.cancel.done") })
      setOpen(false)
      await onChanged()
    } catch (err) {
      const code = apiErrorCode(err)
      const key = entryCancelErrorKey(code)
      toast.add({ type: "error", title: key ? t(key) : apiErrorMessage(t, err) })
      if (entryMoved(code)) {
        setOpen(false)
        await onChanged()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>{t("entry.cancel.action")}</Button>
      <CancelOnboardingDialog
        open={open}
        busy={busy}
        title={t("entry.cancel.title")}
        help={t("entry.cancel.help")}
        confirm={t("entry.cancel.action")}
        back={t("entry.cancel.back")}
        onClose={() => setOpen(false)}
        onConfirm={() => void cancel()}
      />
    </div>
  )
}
