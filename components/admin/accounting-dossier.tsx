"use client"
import { useEffect, useState } from "react"
import { ArrowLeft, Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CHARGE_STATE_LABELS, DisputeSeal, invoiceType } from "@/components/admin/accounting-detail"
import { formatDate, useAdminError } from "@/components/admin/admin-ui"
import { LineDescription, useCreatorNames } from "@/components/financial/closing-detail"
import {
  actorName,
  disputeOf,
  DOSSIER_EVENT_LABELS,
  getDossier,
  splitEvents,
  splitLines,
  type AdminClosing,
  type Dossier,
  type DossierCharge,
  type DossierEvent,
  type DossierLine,
  type DossierRevision,
} from "@/lib/api/admin-billing"
import { formatCnpj, monthLabel, type ClosingState } from "@/lib/api/billing"
import { meContext } from "@/lib/api/client"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { fileSize } from "@/lib/file-size"
import { formatCents } from "@/lib/sales/sales"

const STATE_LABELS: Record<ClosingState, string> = {
  open: "Aguardando o Dono",
  approved: "Aprovado",
  settled_empty: "Sem valor a cobrar",
  paid: "Pago",
}

// Everything that supports the charges of a Fechamento, laid out to be printed.
// Fiscal data: it lives in this component's state only.
export function AccountingDossier({ closing, onBack }: { closing: AdminClosing; onBack: () => void }) {
  const { getToken } = useApi()
  const errorMessage = useAdminError()
  const [dossier, setDossier] = useState<Dossier | null>(null)
  const [error, setError] = useState("")
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    meContext(getToken)
      .then((ctx) => getDossier(ctx, closing.id))
      .then((answer) => current && setDossier(answer))
      .catch((err: unknown) => current && setError(errorMessage(err)))
    return () => {
      current = false
    }
  }, [closing.id, getToken, errorMessage, attempt])

  return (
    <article className="dossier space-y-6 rounded-xl bg-white p-6 text-sm break-words ring-1 ring-zinc-200 print:p-0 print:ring-0">
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft />
          Voltar
        </Button>
        <Button size="sm" disabled={!dossier} onClick={() => window.print()}>
          <Printer />
          Imprimir
        </Button>
      </div>

      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Dossiê da cobrança · {monthLabel(closing.referenceMonth, "pt-BR")}</h2>
        {/* The finance overwrites the profile in place: there is no snapshot of the time of the charge. */}
        <p className="text-xs text-zinc-500">Cadastro atual da Marca (pode diferir do da época da cobrança)</p>
        <p>
          {closing.legalName ?? "Marca sem dados de cobrança"}
          {closing.cnpj && ` · CNPJ ${formatCnpj(closing.cnpj)}`}
          {closing.billingEmail && ` · ${closing.billingEmail}`}
        </p>
        <p className="text-xs text-zinc-500">
          Marca {closing.marcaId} · Fechamento {closing.id}
        </p>
        {dossier && (
          <p>
            {STATE_LABELS[dossier.state] ?? dossier.state} · revisão atual {dossier.revision}
          </p>
        )}
      </header>

      {!dossier && !error && <p className="text-zinc-500">Carregando…</p>}
      {!dossier && error && (
        <div role="alert" className="space-y-2">
          <p className="text-destructive">{error}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setError("")
              setAttempt((current) => current + 1)
            }}
          >
            Tentar de novo
          </Button>
        </div>
      )}
      {dossier && <DossierBody dossier={dossier} />}
    </article>
  )
}

function DossierBody({ dossier }: { dossier: Dossier }) {
  const { revisions, charges, invoices } = dossier
  // One line per Creator, to ask each name once.
  const lineCreators = new Map(revisions.flatMap((item) => item.lines).map((line) => [line.creatorId, line]))
  // A correction may name a Creator that is in no line.
  const corrected = (dossier.corrections ?? []).flatMap(({ creatorId }) =>
    creatorId && !lineCreators.has(creatorId) ? [{ type: "correction", originMonth: dossier.referenceMonth, amountCents: 0, creatorId }] : []
  )
  const name = useCreatorNames([...lineCreators.values(), ...corrected], dossier.marcaId)

  const lines = (part: "composition" | "adjustments") =>
    revisions.map((item) => (
      <Revision key={item.revision} item={item}>
        <Lines lines={splitLines(item.lines)[part]} referenceMonth={dossier.referenceMonth} name={name} />
      </Revision>
    ))

  return (
    <>
      {charges.map((charge) => {
        const dispute = disputeOf(charge.events)
        return (
          dispute && (
            <p key={charge.id} className="flex flex-wrap items-center gap-2">
              <span>Cobrança de {formatCents(charge.amountCents)}</span>
              <DisputeSeal dispute={dispute} />
            </p>
          )
        )
      })}

      <Part title="Composição">{lines("composition")}</Part>
      <Part title="Ajustes">{lines("adjustments")}</Part>

      {dossier.corrections && (
        <Part title="Diferenças registradas">
          {dossier.corrections.length === 0 && <p className="text-zinc-500">Nenhuma.</p>}
          <ul className="space-y-1.5">
            {dossier.corrections.map((correction) => (
              <li key={correction.id} className="break-inside-avoid">
                <p>
                  {correction.createdAt && `${formatDate(correction.createdAt)} · `}
                  {formatCents(correction.amountCents)} · {correction.creatorId ? name(correction.creatorId) : "Assinatura"}
                  {correction.authorUserId && ` · por ${correction.authorUserId}`}
                </p>
                <p className="text-xs text-zinc-500">motivo: {correction.reason}</p>
              </li>
            ))}
          </ul>
        </Part>
      )}

      <Part title="Aprovações">
        {revisions.map((item) => (
          <Revision key={item.revision} item={item}>
            <Approval item={item} />
          </Revision>
        ))}
      </Part>

      <Part title="Lançamento">
        {charges.length === 0 && <p className="text-zinc-500">Nenhuma cobrança lançada.</p>}
        {charges.map((charge) => (
          <Charge key={charge.id} charge={charge}>
            <Events events={splitEvents(charge.events).launch} />
          </Charge>
        ))}
      </Part>

      <Part title="Notas">
        {invoices.length === 0 && <p className="text-zinc-500">Nenhuma nota anexada.</p>}
        <ul className="space-y-2">
          {invoices.map((invoice) => (
            <li key={invoice.id} className="break-inside-avoid">
              <p>
                {invoiceType(invoice)} · {fileSize(invoice.sizeBytes)} · revisão {invoice.revision} · anexada em {formatDate(invoice.attachedAt)} por{" "}
                {invoice.authorUserId}
              </p>
              <p className="text-xs break-all text-zinc-500">
                Nota {invoice.id} · SHA-256 {invoice.sha256} · {invoice.chargeId ? `cobrança ${invoice.chargeId}` : "sem cobrança"}
              </p>
            </li>
          ))}
        </ul>
      </Part>

      <Part title="Pagamento">
        {charges.length === 0 && <p className="text-zinc-500">Nenhuma cobrança lançada.</p>}
        {charges.map((charge) => (
          <Charge key={charge.id} charge={charge}>
            <Events events={splitEvents(charge.events).after} empty="Sem pagamento, cancelamento ou contestação." />
          </Charge>
        ))}
      </Part>

      <Part title="Avisos">
        {charges.every((charge) => charge.reminders.length === 0) && <p className="text-zinc-500">Nenhum aviso pedido.</p>}
        {charges
          .filter((charge) => charge.reminders.length > 0)
          .map((charge) => (
            <Charge key={charge.id} charge={charge}>
              <ul className="space-y-1">
                {charge.reminders.map((reminder) => (
                  <li key={`${reminder.dueOn}-${reminder.daysOverdue}`}>
                    Aviso pedido em {formatDate(reminder.requestedAt)} · {reminder.daysOverdue} dia(s) de atraso sobre o vencimento de{" "}
                    {formatDateBR(reminder.dueOn)}
                  </li>
                ))}
              </ul>
            </Charge>
          ))}
      </Part>
    </>
  )
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="break-after-avoid border-b border-zinc-200 pb-1 text-base font-medium">{title}</h3>
      {children}
    </section>
  )
}

function Revision({ item, children }: { item: DossierRevision; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <h4 className="break-after-avoid font-medium">Revisão {item.revision}</h4>
      {children}
    </div>
  )
}

function Lines({ lines, referenceMonth, name }: { lines: DossierLine[]; referenceMonth: string; name: (creatorId: string) => string }) {
  if (lines.length === 0) return <p className="text-zinc-500">Nenhum.</p>
  return (
    <ul className="divide-y divide-zinc-100">
      {lines.map((line, index) => (
        <li key={index} className="flex break-inside-avoid justify-between gap-4 py-1.5">
          <div className="min-w-0">
            {line.creatorId && <p className="font-medium">{name(line.creatorId)}</p>}
            <LineDescription line={line} referenceMonth={referenceMonth} />
            {line.campaignId && <p className="text-xs text-zinc-500">Campanha {line.campaignId}</p>}
            {line.authorUserId && <p className="text-xs text-zinc-500">por {line.authorUserId}</p>}
          </div>
          <span className="shrink-0 tabular-nums">{formatCents(line.amountCents)}</span>
        </li>
      ))}
    </ul>
  )
}

function Approval({ item: { approval, returned } }: { item: DossierRevision }) {
  return (
    <>
      {!approval && <p className="text-zinc-500">Sem aprovação.</p>}
      {approval && (
        <div className="break-inside-avoid">
          <p>
            {approval.mode === "automatic"
              ? `Aprovação automática · versão dos termos ${approval.termsVersion ?? "não informada"}`
              : `Aprovada pelo Dono (${approval.approvedBy ?? "não informado"})`}{" "}
            · {formatDate(approval.approvedAt)}
          </p>
          <p className="text-zinc-600">
            Creators {formatCents(approval.creatorsCents)} · Taxa {formatCents(approval.platformFeeCents)} · Assinatura{" "}
            {formatCents(approval.subscriptionCents)} · Total {formatCents(approval.totalCents)}
          </p>
        </div>
      )}
      {returned && (
        <p className="break-inside-avoid">
          Devolvida pela contabilidade em {formatDate(returned.returnedAt)} por {returned.authorUserId}: {returned.reason}
        </p>
      )}
    </>
  )
}

function Charge({ charge, children }: { charge: DossierCharge; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <h4 className="break-after-avoid font-medium">
        {formatCents(charge.amountCents)} · vence em {formatDateBR(charge.dueOn)} · revisão {charge.revision} ·{" "}
        {CHARGE_STATE_LABELS[charge.state] ?? charge.state}
        {charge.needsAttention && " · precisa de atenção"}
      </h4>
      <p className="break-after-avoid text-xs text-zinc-500">
        Cobrança {charge.id} · criada em {formatDate(charge.createdAt)}
      </p>
      {children}
    </div>
  )
}

// What an event tells besides who, when, how much and due on.
function eventDetails(event: DossierEvent) {
  return [
    event.paidCents !== undefined && `pago ${formatCents(event.paidCents)}`,
    event.billingType && `forma ${event.billingType}`,
    event.confirmedDate && `confirmado em ${formatDateBR(event.confirmedDate)}`,
    event.paymentDate && `entrou em ${formatDateBR(event.paymentDate)}`,
    event.disputeDeadline && `defesa até ${formatDateBR(event.disputeDeadline)}`,
    event.reason && `motivo: ${event.reason}`,
    event.asaasPaymentId && `Asaas ${event.asaasPaymentId}`,
  ]
    .filter(Boolean)
    .join(" · ")
}

function Events({ events, empty = "Nenhum registro." }: { events: DossierEvent[]; empty?: string }) {
  if (events.length === 0) return <p className="text-zinc-500">{empty}</p>
  return (
    <ul className="space-y-1.5">
      {events.map((event, index) => (
        <li key={index} className="break-inside-avoid">
          <p>
            {formatDate(event.at)} · {DOSSIER_EVENT_LABELS[event.type] ?? event.type} · {formatCents(event.amountCents)} · vencimento{" "}
            {formatDateBR(event.dueOn)} · por {actorName(event.userId)}
          </p>
          {eventDetails(event) && <p className="text-xs text-zinc-500">{eventDetails(event)}</p>}
        </li>
      ))}
    </ul>
  )
}
