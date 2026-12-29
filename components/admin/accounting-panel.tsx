"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { ClosingSheet, DisputeSeal } from "@/components/admin/accounting-detail"
import { AccountingDossier } from "@/components/admin/accounting-dossier"
import { Section, useAdminAction, useAdminError } from "@/components/admin/admin-ui"
import { CLOSING_FILTERS, closingStateParam, listAdminClosings, mergePage, rereadClosing, type AdminClosing, type ClosingFilter, type Correction } from "@/lib/api/admin-billing"
import { formatCnpj, monthLabel } from "@/lib/api/billing"
import { meContext } from "@/lib/api/client"
import { formatCents } from "@/lib/sales/sales"

const FILTER_LABELS: Record<ClosingFilter, string> = {
  approved: "Aprovados",
  open: "Aguardando o Dono",
  settled_empty: "Sem valor a cobrar",
  paid: "Pagos",
  disputed: "Contestadas",
}

// The accounting's Fechamentos of every Marca. The rows hold CNPJ and billing
// e-mail, so they live in this component's state only.
export function AccountingPanel() {
  const { getToken } = useAdminAction()
  const errorMessage = useAdminError()
  const [state, setState] = useState<ClosingFilter>("approved")
  const [rows, setRows] = useState<AdminClosing[]>([])
  const [nextCursor, setNextCursor] = useState<string>()
  const [loading, setLoading] = useState(true)
  // The last page asked for did not come: an empty table says nothing.
  const [failed, setFailed] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  // The dossier of the open Fechamento takes the place of the list, so that it
  // prints as a page and the state of this panel stays.
  const [dossier, setDossier] = useState(false)
  // A call of the open Fechamento is running: closing it would allow a second one.
  const [busy, setBusy] = useState(false)
  // Fechamentos whose read after a write failed.
  const [unread, setUnread] = useState<string[]>([])
  // Differences sent from here, and the Fechamentos where one got no answer.
  // Neither is read back from the API, so a new page does not clear them.
  const [recorded, setRecorded] = useState<Correction[]>([])
  const [doubted, setDoubted] = useState<string[]>([])
  // Only the latest request lands: a slow page never overwrites a newer filter.
  const latest = useRef(0)

  // null when the page failed (toasted).
  const fetchPage = useCallback(
    async (wanted: ClosingFilter, cursor?: string) => {
      try {
        return await listAdminClosings(await meContext(getToken), { state: wanted, cursor })
      } catch (err) {
        toast.add({ type: "error", title: errorMessage(err) })
        return null
      }
    },
    [errorMessage, getToken]
  )

  const land = useCallback((request: number, append: boolean, page: Awaited<ReturnType<typeof fetchPage>>) => {
    if (request !== latest.current) return
    setLoading(false)
    setFailed(!page)
    if (!page) return
    if (!append) setUnread([])
    setRows((current) => (append ? mergePage(current, page.closings) : page.closings))
    setNextCursor(page.nextCursor)
  }, [])

  useEffect(() => {
    const request = ++latest.current
    void fetchPage("approved").then((page) => land(request, false, page))
  }, [fetchPage, land])

  const load = (wanted: ClosingFilter, cursor?: string) => {
    const request = ++latest.current
    setLoading(true)
    void fetchPage(wanted, cursor).then((page) => land(request, cursor !== undefined, page))
  }

  const changeState = (wanted: ClosingFilter) => {
    setState(wanted)
    setRows([])
    setNextCursor(undefined)
    load(wanted)
  }

  const opened = rows.find((row) => row.id === openId)
  // A reload may land without the open row: forget it, and its dossier with it.
  if (openId && !opened) {
    setOpenId(null)
    setDossier(false)
  }

  const change = (closingId: string, update: (closing: AdminClosing) => AdminClosing) =>
    setRows((current) => current.map((row) => (row.id === closingId ? update(row) : row)))

  // A page asked for before a write would put the old Fechamento back: drop it.
  const hold = (writing: boolean) => {
    if (writing) {
      latest.current++
      setLoading(false)
    }
    setBusy(writing)
  }

  // Reads the Fechamento again after a call whose effect the screen does not know.
  const reread = async (closingId: string) => {
    const result = await rereadClosing(() => meContext(getToken), state, closingId)
    setUnread((current) => [...current.filter((id) => id !== closingId), ...(result.status === "failed" ? [closingId] : [])])
    if (result.status === "found") return change(closingId, () => result.closing)
    if (result.status === "failed") {
      toast.add({ type: "error", title: errorMessage(result.error) })
      return
    }
    toast.add({ type: "info", title: "O Fechamento mudou de situação: troque o filtro para vê-lo." })
    setRows((current) => current.filter((row) => row.id !== closingId))
    setOpenId(null)
  }

  if (dossier && opened) return <AccountingDossier closing={opened} onBack={() => setDossier(false)} />

  return (
    <Section title="Contabilidade" description="Fechamentos de todas as Marcas, do mês mais recente para o mais antigo.">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={state} onValueChange={(next) => changeState(closingStateParam(next))}>
          <SelectTrigger className="w-52">
            <SelectValue>{(value: ClosingFilter) => FILTER_LABELS[value]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {CLOSING_FILTERS.map((item) => (
              <SelectItem key={item} value={item}>
                {FILTER_LABELS[item]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" disabled={loading} onClick={() => load(state)}>
          Recarregar
        </Button>
      </div>

      {loading && rows.length === 0 ? (
        <p className="text-sm text-zinc-500">Carregando…</p>
      ) : rows.length === 0 && failed ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-destructive">Não foi possível carregar os Fechamentos.</p>
          <Button variant="outline" size="sm" onClick={() => load(state)}>
            Tentar de novo
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-zinc-500">Nenhum Fechamento nesta situação.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Marca</TableHead>
              <TableHead>Mês</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead />
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  <div className="font-medium">{row.legalName ?? "Sem dados de cobrança"}</div>
                  <div className="text-xs text-zinc-500">{row.cnpj ? formatCnpj(row.cnpj) : row.marcaId}</div>
                </TableCell>
                <TableCell>{monthLabel(row.referenceMonth, "pt-BR")}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCents(row.totalCents)}</TableCell>
                <TableCell>
                  <div className="flex flex-col items-start gap-1">
                    {row.charges.some((charge) => charge.needsAttention) && <Badge variant="destructive">Precisa de atenção</Badge>}
                    {row.charges.map((charge) => charge.dispute && <DisputeSeal key={charge.id} dispute={charge.dispute} />)}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="outline" size="sm" onClick={() => setOpenId(row.id)}>
                    Ver
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {nextCursor && (
        <Button variant="outline" disabled={loading} onClick={() => load(state, nextCursor)}>
          Carregar mais
        </Button>
      )}

      <Sheet open={opened !== undefined} onOpenChange={(open) => !open && !busy && setOpenId(null)}>
        <SheetContent className="overflow-y-auto">
          {opened && (
            <ClosingSheet
              key={opened.id}
              closing={opened}
              busy={busy}
              unread={unread.includes(opened.id)}
              onBusy={hold}
              onChange={(update) => change(opened.id, update)}
              onStale={() => reread(opened.id)}
              onDossier={() => setDossier(true)}
              recorded={recorded.filter((correction) => correction.closingId === opened.id)}
              doubted={doubted.includes(opened.id)}
              onRecorded={(correction) => setRecorded((current) => [...current, correction])}
              onDoubt={(doubt) => setDoubted((current) => [...current.filter((id) => id !== opened.id), ...(doubt ? [opened.id] : [])])}
            />
          )}
        </SheetContent>
      </Sheet>
    </Section>
  )
}
