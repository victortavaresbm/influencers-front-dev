"use client"
import { Fragment, useState } from "react"
import { Download, FileText } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { AttachInvoice, ChargeAction, RereadList, type ClosingActionProps } from "@/components/admin/accounting-actions"
import { ClosingCorrections, type CorrectionProps } from "@/components/admin/accounting-corrections"
import { formatDate, useAdminError } from "@/components/admin/admin-ui"
import { LineDescription, lineSections, useCreatorNames } from "@/components/financial/closing-detail"
import { DISPUTE_STAGE_LABELS, downloadInvoice, type AdminChargeDispute, type AdminChargeState, type AdminInvoice } from "@/lib/api/admin-billing"
import { formatCnpj, invoiceFileName, monthLabel } from "@/lib/api/billing"
import { meContext } from "@/lib/api/client"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { fileSize } from "@/lib/file-size"
import { useI18n } from "@/lib/i18n"
import { formatCents } from "@/lib/sales/sales"
import { saveFile } from "@/lib/save-file"

export const CHARGE_STATE_LABELS: Record<AdminChargeState | "rejected", string> = {
  pending_confirmation: "Aguardando o Asaas",
  open: "Aguardando pagamento",
  rejected: "Recusada pelo Asaas",
  paid: "Paga",
  cancelling: "Cancelamento em curso",
  cancelled: "Cancelada",
}

export const invoiceType = (invoice: AdminInvoice) => (invoice.contentType === "application/xml" ? "XML" : "PDF")

// The seal of a contested charge, with its stage and the deadline of the defence.
export function DisputeSeal({ dispute }: { dispute: AdminChargeDispute }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge variant="destructive">Contestada</Badge>
      <span className="text-xs text-zinc-600">
        {DISPUTE_STAGE_LABELS[dispute.state]} · {dispute.deadline ? `defesa até ${formatDateBR(dispute.deadline)}` : "prazo da defesa não informado"}
      </span>
    </span>
  )
}

// One Fechamento with the fiscal data, lines, invoices and charges.
export function ClosingSheet(props: ClosingActionProps & CorrectionProps & { onDossier: () => void }) {
  const { closing, busy, onDossier } = props
  const { t } = useI18n()
  const { getToken } = useApi()
  const errorMessage = useAdminError()
  const name = useCreatorNames(closing.lines, closing.marcaId)
  const [downloading, setDownloading] = useState<string | null>(null)

  const save = async (invoice: AdminInvoice) => {
    setDownloading(invoice.id)
    try {
      const file = await downloadInvoice(await meContext(getToken), closing.id, invoice.id)
      saveFile(file.blob, invoiceFileName(invoice, file.fileName))
    } catch (err) {
      toast.add({ type: "error", title: errorMessage(err) })
    } finally {
      setDownloading(null)
    }
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle>{closing.legalName ?? "Marca sem dados de cobrança"}</SheetTitle>
        <SheetDescription>
          {monthLabel(closing.referenceMonth, "pt-BR")} · {formatCents(closing.totalCents)} · revisão {closing.revision}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-6 px-4 pb-6">
        <Button variant="outline" size="sm" disabled={busy} onClick={onDossier}>
          <FileText />
          Ver dossiê
        </Button>

        <section className="space-y-2">
          <h3 className="font-medium">Dados fiscais</h3>
          <dl className="grid grid-cols-[140px_1fr] gap-x-2 gap-y-1.5 text-sm">
            <dt className="text-zinc-500">Razão social</dt>
            <dd className="break-words">{closing.legalName ?? "—"}</dd>
            <dt className="text-zinc-500">CNPJ</dt>
            <dd>{closing.cnpj ? formatCnpj(closing.cnpj) : "—"}</dd>
            <dt className="text-zinc-500">E-mail de cobrança</dt>
            <dd className="break-all">{closing.billingEmail ?? "—"}</dd>
          </dl>
        </section>

        <section className="space-y-2">
          <h3 className="font-medium">Linhas</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Creator</TableHead>
                <TableHead>Lançamento</TableHead>
                <TableHead className="text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lineSections(closing.lines).map((section) => (
                <Fragment key={section.title}>
                  <TableRow className="bg-zinc-50">
                    <TableCell colSpan={3} className="text-xs font-medium text-zinc-500">{t(section.title)}</TableCell>
                  </TableRow>
                  {section.rows.map((line, index) => (
                    <TableRow key={index}>
                      <TableCell>{line.creatorId ? name(line.creatorId) : "—"}</TableCell>
                      <TableCell className="whitespace-normal">
                        <LineDescription line={line} referenceMonth={closing.referenceMonth} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatCents(line.amountCents)}</TableCell>
                    </TableRow>
                  ))}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </section>

        <section className="space-y-2">
          <h3 className="font-medium">Nota fiscal</h3>
          {closing.invoices.length === 0 && <p className="text-sm text-zinc-500">Nenhuma nota anexada.</p>}
          <ul className="space-y-1.5">
            {closing.invoices.map((invoice) => (
              <li key={invoice.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {invoiceType(invoice)} · {fileSize(invoice.sizeBytes)} · revisão {invoice.revision} · {formatDate(invoice.attachedAt)}
                </span>
                <Button size="sm" variant="outline" disabled={downloading === invoice.id} onClick={() => void save(invoice)}>
                  <Download />
                  Baixar
                </Button>
              </li>
            ))}
          </ul>
          <RereadList {...props} />
          <AttachInvoice {...props} />
        </section>

        <section className="space-y-2">
          <h3 className="font-medium">Cobranças</h3>
          {closing.charges.length === 0 && <p className="text-sm text-zinc-500">Nenhuma cobrança lançada.</p>}
          <ul className="space-y-1.5">
            {closing.charges.map((charge) => (
              <li key={charge.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="tabular-nums">{formatCents(charge.amountCents)}</span>
                <span className="text-zinc-500">vence em {formatDateBR(charge.dueOn)}</span>
                <Badge variant="outline">{CHARGE_STATE_LABELS[charge.state]}</Badge>
                {charge.needsAttention && <Badge variant="destructive">Precisa de atenção</Badge>}
                {charge.dispute && <DisputeSeal dispute={charge.dispute} />}
              </li>
            ))}
          </ul>
          <ChargeAction {...props} />
        </section>

        <ClosingCorrections {...props} name={name} />
      </div>
    </>
  )
}
