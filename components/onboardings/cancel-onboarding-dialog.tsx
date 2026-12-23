"use client"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

// Asks before a cancellation, which is for good. The Brand's sheet and the
// Creator's entry page share it, each with its own texts.
export function CancelOnboardingDialog({
  open,
  busy,
  title,
  help,
  confirm,
  back,
  onClose,
  onConfirm,
}: {
  open: boolean
  busy: boolean
  title: string
  help: string
  confirm: string
  back: string
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{help}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{back}</Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={onConfirm}>{confirm}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
