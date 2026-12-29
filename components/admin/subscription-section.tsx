"use client"
import { useEffect, useState } from "react"
import { Ban, Pencil } from "lucide-react"
import { ActionsMenu } from "@/components/ui/actions-menu"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import { Field, Section, useAdminAction, useAdminError } from "@/components/admin/admin-ui"
import {
  adminApi,
  billingErrorFields,
  centsToReais,
  parseSubscriptionForm,
  rateToPercent,
  subscriptionFromSetup,
  type BillingField,
  type SubscriptionSnapshot,
  type SubscriptionValues,
} from "@/lib/api/admin"
import { ApiError, meContext } from "@/lib/api/client"
import { formatDateBR } from "@/lib/dates"

const STATE_LABEL = { configured: "Configurada", active: "Ativa", ended: "Encerrada" }

const reais = (cents: number) => `R$ ${centsToReais(cents)}`
const percent = (rate: number) => `${rateToPercent(rate)}%`

// The Assinatura of a Marca: what it pays, and the Admin's change or end of it.
export function SubscriptionSection({ brandId }: { brandId: string }) {
  const { getToken } = useAdminAction()
  const errorMessage = useAdminError()
  // undefined while reading; null when the Marca has none.
  const [subscription, setSubscription] = useState<SubscriptionSnapshot | null>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [action, setAction] = useState<"change" | "end" | null>(null)

  useEffect(() => {
    let current = true
    const load = async () => {
      try {
        const setup = await adminApi.getBillingSetup(await meContext(getToken), brandId)
        // A later read (a new token getter) never drops what a change answered.
        if (current) setSubscription((known) => known ?? subscriptionFromSetup(setup))
      } catch (err) {
        if (!current) return
        setFailed(true)
        toast.add({ type: "error", title: errorMessage(err) })
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [brandId, attempt, getToken, errorMessage])

  const retry = () => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }

  return (
    <Section title="Assinatura" description="Valor mensal e Taxa da Plataforma cobrados da Marca.">
      {subscription ? (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-zinc-500">Valor mensal</dt>
            <dd>{reais(subscription.amountCents)}</dd>
            <dt className="text-zinc-500">Taxa da Plataforma</dt>
            <dd>{percent(subscription.platformFeeRate)}</dd>
            <dt className="text-zinc-500">Início da cobrança</dt>
            <dd>{formatDateBR(subscription.billingStartsOn)}</dd>
            <dt className="text-zinc-500">Situação</dt>
            <dd>
              <Badge variant="outline">{subscription.state ? STATE_LABEL[subscription.state] : "Não informada"}</Badge>
              {subscription.endedOn && <span className="ml-2">último dia cobrado em {formatDateBR(subscription.endedOn)}</span>}
            </dd>
          </dl>
          {subscription.state === "configured" && (
            <p className="text-xs text-zinc-500">A cobrança começa quando a Marca é liberada. Até lá não há o que alterar nem encerrar aqui.</p>
          )}
          {(!subscription.state || subscription.state === "active") && (
            <ActionsMenu
              items={[
                { label: "Alterar valores", icon: Pencil, onSelect: () => setAction("change") },
                { label: "Encerrar Assinatura", icon: Ban, onSelect: () => setAction("end"), destructive: true },
              ]}
            />
          )}
          {action === "change" && (
            <ChangeDialog brandId={brandId} subscription={subscription} onClose={() => setAction(null)} onSaved={setSubscription} />
          )}
          {action === "end" && <EndDialog brandId={brandId} onClose={() => setAction(null)} onSaved={setSubscription} />}
        </>
      ) : subscription === null ? (
        <p className="text-sm text-zinc-500">
          Esta Marca não tem Assinatura. O painel só configura a cobrança ao liberar um lead: para uma Marca já liberada ainda não há como
          configurar por aqui.
        </p>
      ) : failed ? (
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          Não deu para ler a Assinatura.
          <Button variant="outline" size="sm" onClick={retry}>
            Tentar de novo
          </Button>
        </div>
      ) : (
        <p className="text-sm text-zinc-500">Carregando a Assinatura…</p>
      )}
    </Section>
  )
}

type DialogProps = { brandId: string; onClose: () => void; onSaved: (subscription: SubscriptionSnapshot) => void }

function ChangeDialog({ brandId, subscription, onClose, onSaved }: DialogProps & { subscription: SubscriptionSnapshot }) {
  const { run, busy } = useAdminAction()
  const [amount, setAmount] = useState(centsToReais(subscription.amountCents))
  const [feePercent, setFeePercent] = useState(rateToPercent(subscription.platformFeeRate))
  const [invalid, setInvalid] = useState<BillingField[]>([])
  // Set while the Admin confirms.
  const [values, setValues] = useState<SubscriptionValues | null>(null)

  const edit = (field: BillingField, set: (value: string) => void, value: string) => {
    set(value)
    setInvalid((current) => current.filter((f) => f !== field))
  }

  const review = () => {
    const parsed = parseSubscriptionForm({ amount, feePercent })
    setInvalid(parsed.invalid)
    setValues(parsed.input ?? null)
  }

  const save = async (input: SubscriptionValues) => {
    const changed = await run(
      "change",
      async (ctx) => {
        try {
          return await adminApi.changeSubscription(ctx, brandId, input)
        } catch (err) {
          setInvalid(billingErrorFields(err))
          setValues(null)
          throw err
        }
      },
      "Assinatura alterada."
    )
    if (!changed) return
    onSaved(changed)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{values ? "Confirmar a alteração" : "Alterar a Assinatura"}</DialogTitle>
          <DialogDescription>Os novos valores valem para o mês inteiro ainda não fechado.</DialogDescription>
        </DialogHeader>
        {values ? (
          <p>
            Valor mensal: <strong>{reais(values.amountCents)}</strong>. Taxa da Plataforma: <strong>{percent(values.platformFeeRate)}</strong>.
          </p>
        ) : (
          <div className="space-y-3">
            <Field id="subscription-amount" label="Assinatura mensal (R$)" inputMode="decimal" value={amount} invalid={invalid.includes("amountCents")} onChange={(e) => edit("amountCents", setAmount, e.target.value)} />
            <Field id="subscription-fee" label="Taxa da Plataforma (%)" inputMode="decimal" value={feePercent} invalid={invalid.includes("platformFeeRate")} onChange={(e) => edit("platformFeeRate", setFeePercent, e.target.value)} />
            {invalid.length > 0 && <p className="text-xs text-destructive">Preencha ou corrija os campos marcados.</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy !== null} onClick={values ? () => setValues(null) : onClose}>
            {values ? "Voltar" : "Cancelar"}
          </Button>
          <Button disabled={busy !== null} onClick={values ? () => void save(values) : review}>
            {values ? "Confirmar" : "Continuar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EndDialog({ brandId, onClose, onSaved }: DialogProps) {
  const { run, busy } = useAdminAction()
  const errorMessage = useAdminError()
  const [endedOn, setEndedOn] = useState("")
  const [confirming, setConfirming] = useState(false)
  // The finance's refusal of the date, shown by the field.
  const [dateError, setDateError] = useState("")

  const end = async () => {
    const ended = await run(
      "end",
      async (ctx) => {
        try {
          return await adminApi.endSubscription(ctx, brandId, endedOn)
        } catch (err) {
          if (err instanceof ApiError && (err.code === "invalid_end_date" || err.field === "endedOn")) {
            setDateError(errorMessage(err))
            setConfirming(false)
          }
          throw err
        }
      },
      "Assinatura encerrada."
    )
    if (!ended) return
    onSaved(ended)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{confirming ? `Encerrar em ${formatDateBR(endedOn)}?` : "Encerrar a Assinatura"}</DialogTitle>
          <DialogDescription>
            {confirming
              ? "A Marca recebe uma cobrança final, proporcional até essa data. Encerrar não desliga os Módulos."
              : "Informe o último dia cobrado."}
          </DialogDescription>
        </DialogHeader>
        {!confirming && (
          <div className="space-y-1.5">
            <Field
              id="subscription-end"
              label="Último dia cobrado"
              type="date"
              min="2000-01-01"
              max="2100-12-31"
              value={endedOn}
              invalid={dateError !== ""}
              onChange={(e) => {
                setEndedOn(e.target.value)
                setDateError("")
              }}
            />
            {dateError && <p className="text-xs text-destructive">{dateError}</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy !== null} onClick={confirming ? () => setConfirming(false) : onClose}>
            {confirming ? "Voltar" : "Cancelar"}
          </Button>
          {confirming ? (
            <Button variant="destructive" disabled={busy !== null} onClick={() => void end()}>
              Encerrar Assinatura
            </Button>
          ) : (
            <Button disabled={!endedOn || dateError !== ""} onClick={() => setConfirming(true)}>
              Continuar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
