"use client"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Markdown } from "@/components/ui/markdown"
import { useI18n } from "@/lib/i18n"

export function TermsAcceptanceDialog({
  open,
  markdown,
  brand,
  checked,
  onCheckedChange,
  onOpenChange,
  onAccept,
}: {
  open: boolean
  markdown: string
  brand: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  onOpenChange: (open: boolean) => void
  onAccept: () => void
}) {
  const { t } = useI18n()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("terms.acceptTitle")}</DialogTitle>
          <DialogDescription>{t("terms.acceptHelp", { brand })}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[min(50vh,24rem)] overflow-y-auto rounded-lg border border-border bg-muted/50 px-4 py-3">
          <Markdown value={markdown} />
        </div>
        <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
          <Checkbox className="mt-0.5" checked={checked} onCheckedChange={(next) => onCheckedChange(next === true)} />
          {t("terms.acceptLabel")}
        </label>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("terms.acceptCancel")}
          </Button>
          <Button type="button" disabled={!checked} onClick={onAccept}>
            {t("terms.acceptContinue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
