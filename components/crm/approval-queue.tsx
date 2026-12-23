"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Check, X } from "lucide-react"
import { ActionsMenu, type ActionMenuItem } from "@/components/ui/actions-menu"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { toast } from "@/components/ui/toast"
import { decideApplication, listMarcaApplications } from "@/lib/api/application-forms"
import { brandCreatorsByIds } from "@/lib/api/brand-creators"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { approveParticipation, listPendingParticipations, rejectParticipation } from "@/lib/api/participations"
import { useApi } from "@/lib/api/use-api"
import {
  QUEUE_KIND_LABEL,
  approvalCampaignIds,
  buildQueue,
  keepAfterCampaignError,
  queueActions,
  reasonLabel,
  type QueueAction,
  type QueueRow,
} from "@/lib/crm/approval-queue"
import { useBrandAlerts } from "@/lib/stores/brand-alerts"
import { formatDateBR } from "@/lib/dates"
import { useI18n } from "@/lib/i18n"

// gamification records the approved Campaigns a few seconds after identity's event.
const CATCH_UP_MS = 4000

const ACTION_LABEL: Record<QueueAction, string> = {
  approve_both: "Aprovar na Marca e nas Campanhas marcadas",
  approve_entry: "Aprovar só na Marca",
  reject_entry: "Recusar",
  approve_campaign: "Aprovar na Campanha",
  reject_campaign: "Recusar na Campanha",
}

const CAMPAIGN_ERROR: Record<string, string> = {
  campaign_full: "Campanha lotada: o pedido continua pendente.",
  entry_not_approved: "Aprove antes a entrada na Marca.",
  campaign_read_only: "A Campanha terminou ou foi cancelada.",
  campaign_not_requested: "O Creator não pediu esta Campanha. Recarregue a fila.",
  application_not_pending: "Esta candidatura já foi decidida. Recarregue a fila.",
}

// Every pending request of the Marca: entries from identity, Campaigns from
// gamification. Names stay in this screen's state only: they are personal data.
export function ApprovalQueue({ onCount, onOnboarding }: { onCount: (count: number) => void; onOnboarding: (id: string) => void }) {
  const { t } = useI18n()
  const { signedIn, marcaId, request } = useApi()
  const [rows, setRows] = useState<QueueRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Unchecked Campaigns per row; every Campaign the Member sees starts checked.
  const [unchecked, setUnchecked] = useState<Record<string, string[]>>({})
  const [version, setVersion] = useState(0)
  const arrivals = useBrandAlerts((state) => state.arrivals)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    Promise.all([listMarcaApplications(request), listPendingParticipations(request)])
      .then(async ([applications, participations]) => {
        const shown = new Set(applications.filter((app) => app.status === "submitted").map((app) => app.id))
        const unnamed = participations.filter((item) => !item.applicationId || !shown.has(item.applicationId)).map((item) => item.creatorId)
        const creators = unnamed.length > 0 ? await brandCreatorsByIds(request, unnamed) : []
        if (cancelled) return
        setRows(buildQueue(applications, participations, creators))
        setError(null)
      })
      .catch((err: unknown) => !cancelled && setError(apiErrorMessage(t, err)))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcaId, request, version, arrivals])

  useEffect(() => {
    const count = rows?.filter((row) => !row.processing).length ?? 0
    onCount(count)
    if (rows) useBrandAlerts.getState().setPending(count)
  }, [rows, onCount])

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const reloadSoon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setVersion((current) => current + 1), CATCH_UP_MS)
  }, [])

  const patch = (id: string, change: (row: QueueRow) => QueueRow | null) =>
    setRows((current) => current && current.flatMap((row) => (row.id === id ? [change(row)].filter((next): next is QueueRow => next !== null) : [row])))

  const failed = (err: unknown) => {
    const code = apiErrorCode(err)
    toast.add({ type: "error", title: CAMPAIGN_ERROR[code] ?? apiErrorMessage(t, err) })
  }

  const run = async (row: QueueRow, action: QueueAction) => {
    if (busy) return
    setBusy(true)
    try {
      if (action === "approve_both" || action === "approve_entry" || action === "reject_entry") {
        const decision = action === "reject_entry" ? "reject" : "approve"
        const checked = new Set(row.campaigns.map((campaign) => campaign.campaignId).filter((id) => !(unchecked[row.id] ?? []).includes(id)))
        const campaignIds = decision === "approve" ? approvalCampaignIds(row, checked, action === "approve_both" ? "both" : "entry") : undefined
        const { onboardingId } = await decideApplication(request, row.applicationId ?? row.id, decision, campaignIds)
        // The Campaigns follow in gamification a few seconds later: "processing", never an error.
        patch(row.id, (current) => ({ ...current, processing: true }))
        reloadSoon()
        toast.add({ type: "success", title: decision === "approve" ? "Entrada aprovada" : "Candidatura recusada", description: row.name })
        if (decision === "approve" && onboardingId) onOnboarding(onboardingId)
        return
      }
      const participationId = row.campaigns[0]?.participationId ?? row.id
      if (action === "approve_campaign") await approveParticipation(request, participationId)
      else await rejectParticipation(request, participationId)
      patch(row.id, () => null)
      toast.add({ type: "success", title: action === "approve_campaign" ? "Aprovado na Campanha" : "Recusado na Campanha", description: row.campaigns[0]?.name })
    } catch (err) {
      setRows((current) => current && keepAfterCampaignError(current, row.id, apiErrorCode(err)))
      failed(err)
    } finally {
      setBusy(false)
    }
  }

  const toggle = (row: QueueRow, campaignId: string, on: boolean) =>
    setUnchecked((current) => {
      const off = (current[row.id] ?? []).filter((id) => id !== campaignId)
      return { ...current, [row.id]: on ? off : [...off, campaignId] }
    })

  const items = (row: QueueRow): ActionMenuItem[] =>
    queueActions(row).map((action) => ({
      label: ACTION_LABEL[action],
      icon: action.startsWith("reject") ? X : Check,
      destructive: action.startsWith("reject"),
      disabled: busy,
      onSelect: () => void run(row, action),
    }))

  if (!signedIn || !marcaId) return <p className="text-sm text-zinc-500">Entre com conta real para ver os pedidos de entrada.</p>
  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (rows === null) return <p className="text-sm text-zinc-500">Carregando pedidos…</p>

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-zinc-800">Aguardando aprovação ({rows.filter((row) => !row.processing).length})</h3>
      <div className="rounded-xl border border-zinc-200 overflow-x-auto bg-white">
        <table className="w-full text-left">
          <thead>
            <tr className="bg-zinc-50">
              {["Creator", "Pedido", "Campanhas", "Data"].map((h) => (
                <th key={h} className="py-2.5 px-4 text-xs font-medium text-zinc-500">{h}</th>
              ))}
              <th className="w-12 py-2.5 px-4">
                <span className="sr-only">{t("actions.menu")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-sm text-zinc-400">Nenhum pedido aguardando aprovação.</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="border-t border-zinc-100 align-top">
                  <td className="py-2.5 px-4">
                    <p className="text-sm font-medium text-zinc-900">{row.name || "Creator"}</p>
                    {row.handle ? <p className="text-xs text-zinc-400">{row.handle}</p> : null}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="outline">{QUEUE_KIND_LABEL[row.kind]}</Badge>
                      {row.processing ? <Badge variant="secondary">Processando</Badge> : null}
                    </div>
                  </td>
                  <td className="py-2.5 px-4">
                    {row.campaigns.length === 0 ? (
                      <span className="text-sm text-zinc-400">—</span>
                    ) : (
                      <ul className="space-y-1">
                        {row.campaigns.map((campaign) => (
                          <li key={campaign.participationId} className="flex items-center gap-2 text-sm text-zinc-700">
                            {row.kind === "entry_campaign" && !row.processing ? (
                              <Checkbox
                                aria-label={`Aprovar na Campanha ${campaign.name}`}
                                checked={!(unchecked[row.id] ?? []).includes(campaign.campaignId)}
                                onCheckedChange={(on) => toggle(row, campaign.campaignId, on === true)}
                              />
                            ) : null}
                            <span>{campaign.name}</span>
                            {campaign.reason ? <span className="text-xs text-red-600">{reasonLabel(campaign.reason)}</span> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap text-xs text-zinc-500">{formatDateBR(row.createdAt)}</td>
                  <td className="py-2.5 px-4">{items(row).length > 0 ? <ActionsMenu items={items(row)} /> : null}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
