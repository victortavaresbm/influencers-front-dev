"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { useAdminError } from "@/components/admin/admin-ui"
import {
  attachInvoice,
  canAttachInvoice,
  chargeDueOn,
  chargeErrorMessage,
  chargeStep,
  fileRefused,
  launchCharge,
  mayHaveWritten,
  singleFlight,
  withCharge,
  withInvoice,
  type AdminClosing,
} from "@/lib/api/admin-billing"
import { meContext } from "@/lib/api/client"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { formatCents } from "@/lib/sales/sales"

export interface ClosingActionProps {
  closing: AdminClosing
  busy: boolean
  // The last read of this Fechamento failed: what was written may be missing.
  unread: boolean
  onBusy: (busy: boolean) => void
  onChange: (update: (closing: AdminClosing) => AdminClosing) => void
  onStale: () => Promise<void>
}

// Runs one call that writes: once at a time, holding the sheet open, and
// reading the Fechamento again when it fails, unless the file was refused.
export function useWrite({ onBusy, onStale }: ClosingActionProps, unknownOutcome: string, explain?: (err: unknown) => string | undefined) {
  const errorMessage = useAdminError()
  const [failure, setFailure] = useState("")
  const [once] = useState(() => singleFlight(async (write: () => Promise<void>) => write()))

  // onFailure also hears of it: the sheet may close when it is read again.
  const run = (write: () => Promise<void>, repeating = false, onFailure?: (err: unknown, message: string) => void) =>
    once(async () => {
      onBusy(true)
      setFailure("")
      try {
        await write()
      } catch (err) {
        const message = (explain ? explain(err) : chargeErrorMessage(err, repeating)) ?? errorMessage(err)
        const shown = mayHaveWritten(err) ? `${message} ${unknownOutcome}` : message
        setFailure(shown)
        onFailure?.(err, shown)
        if (!fileRefused(err)) await onStale()
      } finally {
        onBusy(false)
      }
    })

  return { run, failure }
}

export const Failure = ({ message }: { message: string }) =>
  message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null

// Also for a write that lands after the screen gave up on it.
export function RereadList({ busy, unread, onBusy, onStale }: ClosingActionProps) {
  const reread = async () => {
    onBusy(true)
    try {
      await onStale()
    } finally {
      onBusy(false)
    }
  }

  return (
    <div className="space-y-1.5">
      <Failure message={unread ? "A lista NÃO foi atualizada. Atualize antes de enviar ou registrar de novo." : ""} />
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void reread()}>
        Atualizar lista
      </Button>
    </div>
  )
}

export function AttachInvoice(props: ClosingActionProps) {
  const { closing, busy, unread, onChange } = props
  const { getToken } = useApi()
  const { run, failure } = useWrite(props, "Confira a lista antes de enviar de novo.")

  if (!canAttachInvoice(closing)) return null

  const attach = (file: File) =>
    run(async () => {
      const invoice = await attachInvoice(await meContext(getToken), closing.id, file)
      onChange((current) => withInvoice(current, invoice))
      toast.add({ type: "success", title: "Nota anexada." })
    })

  return (
    <div className="space-y-1.5">
      <Label htmlFor="closing-invoice">Anexar nota (PDF ou XML, até 10 MB)</Label>
      <Input
        id="closing-invoice"
        type="file"
        accept=".pdf,.xml,application/pdf,application/xml,text/xml"
        disabled={busy || unread}
        onChange={(e) => {
          const file = e.target.files?.[0]
          // Cleared so choosing the same file again sends it again.
          e.target.value = ""
          if (file) void attach(file)
        }}
      />
      <Failure message={failure} />
    </div>
  )
}

export function ChargeAction(props: ClosingActionProps) {
  const { closing, busy, onChange } = props
  const { getToken } = useApi()
  const { run, failure } = useWrite(props, "Repetir é seguro: a Marca não é cobrada duas vezes.")
  const [confirming, setConfirming] = useState(false)
  // Set on opening and kept while the dialog animates out.
  const [dueOn, setDueOn] = useState("")
  const step = chargeStep(closing)
  const repeating = step?.action === "repeat"

  const launch = () =>
    run(async () => {
      try {
        const charge = await launchCharge(await meContext(getToken), closing.id)
        onChange((current) => withCharge(current, charge))
        toast.add(
          charge.state === "pending_confirmation"
            ? { type: "info", title: "Aguardando o Asaas confirmar a cobrança." }
            : { type: "success", title: `Cobrança lançada, vence em ${formatDateBR(charge.dueOn)}.` }
        )
      } finally {
        setConfirming(false)
      }
    }, repeating)

  return (
    <div className="space-y-1.5">
      {step?.action === "repeat" && (
        <>
          <p className="text-sm text-amber-700">Aguardando o Asaas: a cobrança ainda não foi confirmada. Se continuar assim, repita depois de um minuto.</p>
          <Button variant="outline" disabled={busy} onClick={() => void launch()}>
            {busy ? "Consultando…" : "Repetir"}
          </Button>
        </>
      )}
      {step?.action === "launch" && (
        <>
          <Button
            disabled={busy || Boolean(step.blocked)}
            onClick={() => {
              setDueOn(chargeDueOn())
              setConfirming(true)
            }}
          >
            Lançar cobrança
          </Button>
          {step.blocked && <p className="text-sm text-zinc-500">{step.blocked}</p>}
        </>
      )}
      <Failure message={failure} />

      <Dialog open={confirming} onOpenChange={(open) => !open && !busy && setConfirming(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lançar a cobrança?</DialogTitle>
            <DialogDescription>
              {formatCents(closing.totalCents)} com vencimento em {dueOn && formatDateBR(dueOn)}. A cobrança é criada no Asaas para a Marca pagar.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfirming(false)}>
              Voltar
            </Button>
            <Button disabled={busy} onClick={() => void launch()}>
              {busy ? "Lançando…" : "Lançar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
