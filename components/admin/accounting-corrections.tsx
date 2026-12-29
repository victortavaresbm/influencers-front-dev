"use client"
import { useEffect, useState } from "react"
import { Ban, FilePenLine, Undo2 } from "lucide-react"
import { ActionsMenu, type ActionMenuItem } from "@/components/ui/actions-menu"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { formatDate, useAdminError } from "@/components/admin/admin-ui"
import { Failure, useWrite, type ClosingActionProps } from "@/components/admin/accounting-actions"
import {
  canCorrect,
  canReturn,
  cancelCharge,
  cancelErrorMessage,
  cancellableCharge,
  correctionForm,
  listCorrections,
  reasonInput,
  recordCorrection,
  returnClosing,
  SUBSCRIPTION_TARGET,
  withCharge,
  type Correction,
  type CorrectionForm,
  type CorrectionRequest,
} from "@/lib/api/admin-billing"
import { monthLabel } from "@/lib/api/billing"
import { ApiError, meContext } from "@/lib/api/client"
import { useApi } from "@/lib/api/use-api"
import { beginCorrection, browserStore, forgetCorrection, pendingCorrection, refusedForGood, stillPending } from "@/lib/api/pending-correction"
import { formatDateBR } from "@/lib/dates"
import { formatCents } from "@/lib/sales/sales"

type Kind = "cancel" | "return" | "correct"

const targetOf = (item: { creatorId?: string } | object, name: (creatorId: string) => string) =>
  "creatorId" in item && typeof item.creatorId === "string" ? name(item.creatorId) : "Assinatura"

type Props = ClosingActionProps & { name: (creatorId: string) => string; corrections: Corrections }

const EMPTY: CorrectionForm = { target: "", direction: "add", amount: "", reason: "" }

const INVALID = {
  target: "Escolha um Creator ou a Assinatura.",
  amount: "Informe um valor maior que zero, como 1.234,56.",
  reason: "Informe o motivo, com até 500 caracteres.",
}

const UNKNOWN: Record<Kind, string> = {
  cancel: "Confira a situação da cobrança: repetir o cancelamento é seguro.",
  return: "Confira a situação do Fechamento antes de tentar de novo.",
  correct: "Confira as diferenças registradas acima: reenviar um envio sem resposta não registra duas vezes.",
}

type Corrections = ReturnType<typeof useCorrections>

// What the API has recorded for a paid Fechamento, and the send still without an answer.
function useCorrections(props: ClosingActionProps) {
  const { closing, busy } = props
  const { getToken } = useApi()
  const errorMessage = useAdminError()
  const { run } = useWrite(props, UNKNOWN.correct)
  const [list, setList] = useState<Correction[] | null>(null)
  const [unlisted, setUnlisted] = useState("")
  const [pending, setPending] = useState<CorrectionRequest | null>(null)
  const [reads, setReads] = useState(0)
  const reload = () => setReads((current) => current + 1)
  const forget = (key: string) => {
    forgetCorrection(browserStore, closing.id, key)
    // Another tab may have left a different one.
    setPending(pendingCorrection(browserStore, closing.id))
    reload()
  }

  // Another tab may have written meanwhile. Not during a send of this one.
  useEffect(() => {
    if (busy) return
    window.addEventListener("focus", reload)
    return () => window.removeEventListener("focus", reload)
  }, [busy])

  // Also read again whenever the Fechamento is.
  useEffect(() => {
    if (!canCorrect(closing)) return
    let current = true
    meContext(getToken)
      .then((ctx) => listCorrections(ctx, closing.id))
      .then((answer) => {
        if (!current) return
        setList(answer)
        setUnlisted("")
        const waiting = pendingCorrection(browserStore, closing.id)
        if (!waiting || !answer.some((item) => item.idempotencyKey === waiting.idempotencyKey)) return setPending(waiting)
        forgetCorrection(browserStore, closing.id, waiting.idempotencyKey)
        setPending(null)
        toast.add({ type: "info", title: "O envio que ficou sem resposta foi registrado." })
      })
      .catch((err: unknown) => {
        if (!current) return
        setUnlisted(errorMessage(err))
        setPending(pendingCorrection(browserStore, closing.id))
      })
    return () => {
      current = false
    }
  }, [closing, reads, getToken, errorMessage])

  const send = (request: CorrectionRequest, onFailure: (err: unknown, message: string) => void, onDone?: () => void) =>
    run(
      async () => {
        setPending(request)
        const recorded = await recordCorrection(await meContext(getToken), closing.id, request)
        forget(request.idempotencyKey)
        setList((current) => [...(current ?? []).filter((item) => item.id !== recorded.id), recorded])
        reload()
        toast.add({ type: "success", title: "Diferença registrada." })
        onDone?.()
      },
      false,
      (err, message) => {
        if (refusedForGood(err)) forget(request.idempotencyKey)
        reload()
        onFailure(err, message)
      }
    )

  const resend = (request: CorrectionRequest, onFailure: (err: unknown, message: string) => void) => {
    if (stillPending(browserStore, closing.id, request.idempotencyKey)) return void send(request, onFailure)
    reload()
    toast.add({ type: "info", title: "Esse envio mudou em outra aba: nada foi enviado. Confira as diferenças registradas." })
  }

  // Only with the list read is it known what was already recorded.
  return { list, unlisted, pending, ready: list !== null && !unlisted, reload, send, resend, forget }
}

// What the accounting does to correct a Fechamento: only what its situation allows.
export function ClosingCorrections(props: ClosingActionProps & { name: (creatorId: string) => string }) {
  const { closing, busy, unread, name } = props
  const corrections = useCorrections(props)
  const { list, unlisted, pending, ready } = corrections
  const [kind, setKind] = useState<Kind | null>(null)
  // Kept while the dialog animates out.
  const [shown, setShown] = useState<Kind>("cancel")
  // A failure outlives the dialog: the action may be gone after the new read.
  const [failure, setFailure] = useState("")
  const charge = cancellableCharge(closing)

  const open = (next: Kind) => {
    setFailure("")
    if (next === "correct") corrections.reload()
    setShown(next)
    setKind(next)
  }
  const off = busy || unread
  const items: ActionMenuItem[] = [
    ...(charge
      ? [{ label: charge.state === "cancelling" ? "Repetir cancelamento" : "Cancelar cobrança", icon: Ban, destructive: true, disabled: off, onSelect: () => open("cancel") }]
      : []),
    ...(canReturn(closing) ? [{ label: "Devolver ao Dono", icon: Undo2, disabled: off, onSelect: () => open("return") }] : []),
    ...(canCorrect(closing) ? [{ label: "Registrar diferença", icon: FilePenLine, disabled: off || !ready || pending !== null, onSelect: () => open("correct") }] : []),
  ]

  return (
    <section className="space-y-2">
      {closing.state === "open" && (
        <p className="text-sm text-zinc-600">Aguardando o Dono aprovar até {formatDateBR(closing.approvalDueOn)}.</p>
      )}
      {canCorrect(closing) && (
        <>
          {list && list.length > 0 && (
            <>
              <h3 className="text-sm font-medium">Diferenças registradas</h3>
              <ul className="space-y-1 text-sm">
                {list.map((correction) => (
                  <li key={correction.id}>
                    {formatCents(correction.amountCents)} · {targetOf(correction, name)}
                    {correction.createdAt && ` · ${formatDate(correction.createdAt)}`}
                    <span className="block text-xs text-zinc-500">motivo: {correction.reason}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-zinc-500">A origem é {monthLabel(closing.referenceMonth, "pt-BR")}; entram no próximo Fechamento montado da Marca.</p>
            </>
          )}
          {!list && !unlisted && <p className="text-sm text-zinc-500">Carregando diferenças registradas…</p>}
          {unlisted && (
            <div role="alert" className="space-y-1 text-sm text-destructive">
              <p>Não deu para ler as diferenças registradas, então não dá para registrar outra agora. {unlisted}</p>
              <Button variant="outline" size="sm" onClick={corrections.reload}>
                Tentar de novo
              </Button>
            </div>
          )}
          {pending && !busy && (
            <div role="alert" className="space-y-1.5 text-sm text-amber-700">
              <p>
                Um envio ficou sem resposta: {formatCents(pending.amountCents)} ({targetOf(pending, name)}), motivo: {pending.reason}. Reenviar não registra duas vezes.
                Para registrar outra diferença, reenvie ou descarte esta antes.
              </p>
              <p>Antes de descartar, confira as diferenças registradas: o primeiro envio ainda pode ser registrado, e um novo duplicaria.</p>
              <div className="flex gap-2">
                <Button size="sm" disabled={off || !ready} onClick={() => corrections.resend(pending, (_, message) => setFailure(message))}>
                  Reenviar
                </Button>
                <Button variant="outline" size="sm" disabled={off || !ready} onClick={() => corrections.forget(pending.idempotencyKey)}>
                  Descartar
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      <ActionsMenu items={items} />
      <Failure message={failure} />
      <CorrectionDialog {...props} corrections={corrections} kind={shown} open={kind !== null} onClose={() => setKind(null)} onFailure={setFailure} />
    </section>
  )
}

function CorrectionDialog(props: Props & { kind: Kind; open: boolean; onClose: () => void; onFailure: (message: string) => void }) {
  const { closing, kind, open, busy, unread, name, corrections, onClose, onFailure, onChange } = props
  const { getToken } = useApi()
  const { run } = useWrite(props, UNKNOWN[kind], kind === "cancel" ? cancelErrorMessage : undefined)
  const [form, setForm] = useState<CorrectionForm>(EMPTY)
  const [problem, setProblem] = useState("")
  const creators = [...new Set(closing.lines.flatMap((line) => line.creatorId ?? []))]
  const targetName = (target: string) => (target === SUBSCRIPTION_TARGET ? "Assinatura" : target ? name(target) : "Creator ou Assinatura")

  const change = (patch: Partial<CorrectionForm>) => {
    setForm((current) => ({ ...current, ...patch }))
    setProblem("")
  }
  const close = () => {
    setForm(EMPTY)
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

  const correct = (input: NonNullable<ReturnType<typeof correctionForm>["input"]>) => {
    let request: CorrectionRequest | null
    try {
      request = beginCorrection(browserStore, closing.id, input)
    } catch {
      return setProblem("O navegador não deixou guardar o envio, então nada foi enviado. Libere o armazenamento do site e tente de novo.")
    }
    // Another tab left one without an answer: it is shown first.
    if (!request) {
      corrections.reload()
      return close()
    }
    void corrections.send(
      request,
      (err, message) => {
        // A refused field: fix it here.
        if (err instanceof ApiError && err.status === 400) return setProblem(message)
        onFailure(message)
        close()
      },
      close
    )
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (kind === "correct") {
      const { input, invalid } = correctionForm(form)
      return input ? correct(input) : setProblem(INVALID[invalid!])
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
  const locked = busy || unread || (kind === "correct" && (!corrections.ready || corrections.pending !== null))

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
