"use client"

import { useEffect, useState } from "react"
import { Check, UserMinus, X } from "lucide-react"
import { ActionsMenu, type ActionMenuItem } from "@/components/ui/actions-menu"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import { brandCreatorsByIds } from "@/lib/api/brand-creators"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { approveParticipation, listCampaignParticipations, rejectParticipation, removeParticipation } from "@/lib/api/participations"
import { useApi } from "@/lib/api/use-api"
import {
  CREATOR_ACTION,
  applyStatus,
  buildCampaignCreators,
  creatorActions,
  seatsLabel,
  type CampaignCreatorRow,
  type CampaignCreators as CampaignCreatorsView,
  type CreatorAction,
} from "@/lib/campaigns/campaign-creators"
import { formatDateBR } from "@/lib/dates"
import { useI18n } from "@/lib/i18n"

const ACTION_ERROR: Record<string, string> = {
  campaign_full: "Campanha lotada: libere uma vaga antes de aprovar.",
  entry_not_approved: "Aprove antes a entrada na Marca, na fila do CRM.",
  campaign_read_only: "A Campanha terminou ou foi cancelada.",
  participation_invalid_transition: "A situação mudou. Recarregue a página.",
}

const ACTION_ICON = { approve: Check, reject: X, remove: UserMinus }

const run = { approve: approveParticipation, reject: rejectParticipation, remove: removeParticipation }

// The requests and participants of one server Campaign. Only what gamification
// and identity answer shows here: no reach, revenue nor ROI.
export function CampaignCreators({ campaignId, readOnly, onCount }: { campaignId: string; readOnly: boolean; onCount: (count: number) => void }) {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [view, setView] = useState<CampaignCreatorsView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<CampaignCreatorRow | null>(null)

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    listCampaignParticipations(request, campaignId)
      .then(async (loaded) => {
        const ids = loaded.items.map((item) => item.creatorId)
        const creators = ids.length > 0 ? await brandCreatorsByIds(request, ids) : []
        if (cancelled) return
        setView(buildCampaignCreators(campaignId, loaded, creators))
        setError(null)
      })
      .catch((err: unknown) => !cancelled && setError(apiErrorMessage(t, err)))
    return () => {
      cancelled = true
    }
    // t only formats the error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcaId, request, campaignId])

  useEffect(() => {
    onCount(view?.rows.length ?? 0)
  }, [view, onCount])

  const act = async (row: CampaignCreatorRow, action: CreatorAction) => {
    if (busy) return
    setBusy(true)
    try {
      const answer = await run[action](request, row.id)
      setView((current) => current && applyStatus(current, row.id, answer.status))
      toast.add({ type: "success", title: CREATOR_ACTION[action].label, description: row.name || undefined })
    } catch (err) {
      toast.add({ type: "error", title: ACTION_ERROR[apiErrorCode(err)] ?? apiErrorMessage(t, err) })
    } finally {
      setBusy(false)
      setRemoving(null)
    }
  }

  const items = (row: CampaignCreatorRow): ActionMenuItem[] =>
    creatorActions(row, { readOnly }).map((action) => ({
      label: CREATOR_ACTION[action].label,
      icon: ACTION_ICON[action],
      destructive: action !== "approve",
      disabled: busy,
      onSelect: () => (CREATOR_ACTION[action].confirm ? setRemoving(row) : void act(row, action)),
    }))

  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (view === null) return <p className="text-sm text-zinc-500">Carregando creators…</p>

  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-600">{seatsLabel(view.seats)}</p>
      <div className="rounded-xl border border-zinc-200 overflow-x-auto bg-white">
        <table className="w-full text-left">
          <thead>
            <tr className="bg-zinc-50">
              {["Creator", "Situação", "Atualizado em"].map((h) => (
                <th key={h} className="py-2.5 px-4 text-xs font-medium text-zinc-500">{h}</th>
              ))}
              <th className="w-12 py-2.5 px-4">
                <span className="sr-only">{t("actions.menu")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {view.rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-10 text-center text-sm text-zinc-400">Nenhum pedido nem participante nesta campanha.</td>
              </tr>
            ) : (
              view.rows.map((row) => (
                <tr key={row.id} className="border-t border-zinc-100">
                  <td className="py-2.5 px-4">
                    <p className="text-sm font-medium text-zinc-900">{row.name || "Creator"}</p>
                    {row.handle ? <p className="text-xs text-zinc-400">{row.handle}</p> : null}
                  </td>
                  <td className="py-2.5 px-4 text-sm text-zinc-700">{row.statusLabel}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap text-xs text-zinc-500">{formatDateBR(row.updatedAt)}</td>
                  <td className="py-2.5 px-4">{items(row).length > 0 ? <ActionsMenu items={items(row)} /> : null}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Dialog open={removing !== null} onOpenChange={(open) => (open ? null : setRemoving(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover da campanha?</DialogTitle>
            <DialogDescription>
              {removing?.name || "O creator"} sai desta campanha e a vaga fica livre. O Vínculo com a Marca continua.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>Voltar</Button>
            <Button variant="destructive" disabled={busy} onClick={() => removing && void act(removing, "remove")}>
              Remover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
