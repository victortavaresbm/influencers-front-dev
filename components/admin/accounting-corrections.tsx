"use client"
import { useState } from "react"
import { Ban, FilePenLine, Undo2 } from "lucide-react"
import { ActionsMenu, type ActionMenuItem } from "@/components/ui/actions-menu"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { Failure, useWrite, type ClosingActionProps } from "@/components/admin/accounting-actions"
import {
  canCorrect,
  canReturn,
  cancelCharge,
  cancelErrorMessage,
  cancellableCharge,
  correctionForm,
  mayHaveWritten,
  reasonInput,
  recordCorrection,
  returnClosing,
  SUBSCRIPTION_TARGET,
  withCharge,
  type Correction,
  type CorrectionForm,
  type CorrectionInput,
} from "@/lib/api/admin-billing"
import { monthLabel } from "@/lib/api/billing"
import { ApiError, meContext } from "@/lib/api/client"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { formatCents } from "@/lib/sales/sales"

export interface CorrectionProps {
  // Differences recorded since the panel opened: the API has no read of them.
  recorded: Correction[]
  // A difference was sent and nobody knows whether it was recorded.
  doubted: boolean
  onRecorded: (correction: Correction) => void
  onDoubt: (doubted: boolean) => void
}

type Kind = "cancel" | "return" | "correct"

type Props = ClosingActionProps & CorrectionProps & { name: (creatorId: string) => string }

const EMPTY: CorrectionForm = { target: "", direction: "add", amount: "", reason: "" }

const INVALID = {
  target: "Escolha um Creator ou a Assinatura.",
  amount: "Informe um valor maior que zero, como 1.234,56.",
  reason: "Informe o motivo, com até 500 caracteres.",
}

const UNKNOWN: Record<Kind, string> = {
  cancel: "Confira a situação da cobrança: repetir o cancelamento é seguro.",
  return: "Confira a situação do Fechamento antes de tentar de novo.",
  correct: "Não dá para saber se a diferença foi registrada: não envie de novo sem confirmar.",
}

// What the accounting does to correct a Fechamento: only what its situation allows.
export function ClosingCorrections(props: Props) {
  const { closing, busy, unread, recorded, doubted, name } = props
  const [kind, setKind] = useState<Kind | null>(null)
  // Kept while the dialog animates out.
  const [shown, setShown] = useState<Kind>("cancel")
  // A failure outlives the dialog: the action may be gone after the new read.
  const [failure, setFailure] = useState("")
  const charge = cancellableCharge(closing)

  const open = (next: Kind) => {
    setFailure("")
    setShown(next)
    setKind(next)
  }
  const off = busy || unread
  const items: ActionMenuItem[] = [
    ...(charge
      ? [{ label: charge.state === "cancelling" ? "Repetir cancelamento" : "Cancelar cobrança", icon: Ban, destructive: true, disabled: off, onSelect: () => open("cancel") }]
      : []),
    ...(canReturn(closing) ? [{ label: "Devolver ao Dono", icon: Undo2, disabled: off, onSelect: () => open("return") }] : []),
    ...(canCorrect(closing) ? [{ label: "Registrar diferença", icon: FilePenLine, disabled: off, onSelect: () => open("correct") }] : []),
  ]

  return (
    <section className="space-y-2">
      {closing.state === "open" && (
        <p className="text-sm text-zinc-600">Aguardando o Dono aprovar até {formatDateBR(closing.approvalDueOn)}.</p>
      )}
      {recorded.map((correction) => (
        <p key={correction.id} className="text-sm text-emerald-700">
          Diferença registrada: {formatCents(correction.amountCents)} ({correction.creatorId ? name(correction.creatorId) : "Assinatura"}). A origem é{" "}
          {monthLabel(correction.originMonth, "pt-BR")}; entra no próximo Fechamento montado da Marca.
        </p>
      ))}
      {doubted && <p role="alert" className="text-sm text-amber-700">Uma diferença enviada daqui ficou sem resposta. {UNKNOWN.correct}</p>}
      <ActionsMenu items={items} />
      <Failure message={failure} />
      <CorrectionDialog {...props} kind={shown} open={kind !== null} onClose={() => setKind(null)} onFailure={setFailure} />
    </section>
  )
}

function CorrectionDialog(props: Props & { kind: Kind; open: boolean; onClose: () => void; onFailure: (message: string) => void }) {
  const { closing, kind, open, busy, unread, doubted, name, onClose, onFailure, onChange, onRecorded, onDoubt } = props
  const { getToken } = useApi()
  const { run } = useWrite(props, UNKNOWN[kind], kind === "cancel" ? cancelErrorMessage : undefined)
  const [form, setForm] = useState<CorrectionForm>(EMPTY)
  const [checked, setChecked] = useState(false)
  const [problem, setProblem] = useState("")
  const creators = [...new Set(closing.lines.flatMap((line) => line.creatorId ?? []))]
  const targetName = (target: string) => (target === SUBSCRIPTION_TARGET ? "Assinatura" : target ? name(target) : "Creator ou Assinatura")

  const change = (patch: Partial<CorrectionForm>) => {
    setForm((current) => ({ ...current, ...patch }))
    setProblem("")
  }
  const close = () => {
    setForm(EMPTY)
    setChecked(false)
    setProblem("")
    onClose()
  }

  // Never sent again by itself: a failure leaves the next try to a person.
  const send = (write: () => Promise<void>) =>
    run(
      async () => {
        await write()
        close()
      },
      false,
      (err, message) => {
        // A refused field: fix it here.
        if (err instanceof ApiError && err.status === 400) return setProblem(message)
        if (kind === "correct" && mayHaveWritten(err)) onDoubt(true)
        // The sheet may close with the new read: the payment must still be heard of.
        if (err instanceof ApiError && err.code === "charge_already_paid") toast.add({ type: "info", title: message })
        onFailure(message)
        close()
      }
    )

  const cancel = (reason: string) =>
    send(async () => {
      const charge = cancellableCharge(closing)
      if (!charge) return
      const answer = await cancelCharge(await meContext(getToken), charge.id, reason)
      onChange((current) => withCharge(current, answer))
      toast.add(
        answer.state === "cancelled"
          ? { type: "success", title: "Cobrança cancelada. Anexe uma nota nova para lançar outra." }
          : { type: "info", title: "Cancelamento em curso: a cobrança ainda pode ser paga até o Asaas confirmar." }
      )
    })

  const giveBack = (reason: string) =>
    send(async () => {
      const returned = await returnClosing(await meContext(getToken), closing.id, reason)
      onChange(() => returned)
      toast.add({ type: "success", title: `Devolvido ao Dono. Novo prazo para aprovar: ${formatDateBR(returned.approvalDueOn)}.` })
    })

  const correct = (input: CorrectionInput) =>
    send(async () => {
      onRecorded(await recordCorrection(await meContext(getToken), closing.id, input))
      onDoubt(false)
      toast.add({ type: "success", title: "Diferença registrada." })
    })

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (kind === "correct") {
      const { input, invalid } = correctionForm(form)
      return input ? void correct(input) : setProblem(INVALID[invalid!])
    }
    const { reason, invalid } = reasonInput(form.reason)
    if (!reason) return setProblem(invalid!)
    void (kind === "cancel" ? cancel(reason) : giveBack(reason))
  }

  const copy = {
    cancel: {
      title: "Cancelar a cobrança?",
      description: "A cobrança é removida do Asaas e a Marca deixa de poder pagá-la. Para cobrar de novo, será preciso uma nota nova.",
      reason: "O motivo fica registrado na Plataforma; o Dono e o Creator não o leem.",
      submit: "Cancelar cobrança",
    },
    return: {
      title: "Devolver ao Dono?",
      description: "O Fechamento reabre em uma nova revisão, com prazo novo para o Dono aprovar. A próxima cobrança pede nota nova.",
      reason: "O motivo fica registrado na Plataforma; o app não o mostra ao Dono: avise o que precisa mudar.",
      submit: "Devolver",
    },
    correct: {
      title: "Registrar diferença",
      description: `O Fechamento pago não muda. A diferença de ${monthLabel(closing.referenceMonth, "pt-BR")} entra no próximo Fechamento montado da Marca, para o Dono aprovar.`,
      reason: form.target === SUBSCRIPTION_TARGET ? "O Dono lê este motivo." : "O Dono e o Creator leem este motivo.",
      submit: "Registrar",
    },
  }[kind]
  const locked = busy || unread || (kind === "correct" && doubted && !checked)

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && close()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-3">
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.description}</DialogDescription>
          </DialogHeader>
          {kind === "correct" && (
            <>
              <div className="space-y-1">
                <Label htmlFor="correction-target">De quem</Label>
                <Select value={form.target} onValueChange={(target) => change({ target: typeof target === "string" ? target : "" })}>
                  <SelectTrigger id="correction-target" className="w-full">
                    <SelectValue>{(target: string) => targetName(target)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {[...creators, SUBSCRIPTION_TARGET].map((target) => (
                      <SelectItem key={target} value={target}>
                        {targetName(target)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="correction-amount">Valor (R$)</Label>
                <div className="flex gap-2">
                  <Select value={form.direction} onValueChange={(direction) => change({ direction: direction === "abate" ? "abate" : "add" })}>
                    <SelectTrigger className="w-32" aria-label="Somar ou abater">
                      <SelectValue>{(direction: string) => (direction === "abate" ? "Abater" : "Somar")}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="add">Somar</SelectItem>
                      <SelectItem value="abate">Abater</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input id="correction-amount" inputMode="decimal" placeholder="1.234,56" value={form.amount} onChange={(e) => change({ amount: e.target.value })} />
                </div>
              </div>
            </>
          )}
          <div className="space-y-1">
            <Label htmlFor="correction-reason">Motivo</Label>
            <Textarea id="correction-reason" maxLength={500} value={form.reason} onChange={(e) => change({ reason: e.target.value })} />
            <p className="text-xs text-zinc-500">{copy.reason}</p>
          </div>
          {kind === "correct" && doubted && (
            <Label className="items-start text-amber-700">
              <Checkbox checked={checked} onCheckedChange={(next) => setChecked(next === true)} />
              Confirmei que o envio sem resposta não foi registrado.
            </Label>
          )}
          <Failure message={problem} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              Voltar
            </Button>
            <Button type="submit" variant={kind === "cancel" ? "destructive" : "default"} disabled={locked}>
              {busy ? "Enviando…" : copy.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
