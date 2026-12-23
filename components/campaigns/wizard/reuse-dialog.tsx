"use client"

import { useEffect, useState } from "react"
import { Copy, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { deleteCampaignTemplate, getCampaignTemplate, listCampaignTemplates, type CampaignTemplate } from "@/lib/api/campaign-templates"
import { getCampaign, listCampaigns, type CampaignListItem } from "@/lib/api/campaigns"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { fromApi } from "@/lib/campaigns/api-mapping"
import { copyName } from "@/lib/campaigns/reuse"
import { formatDateBR } from "@/lib/dates"
import { useI18n } from "@/lib/i18n"
import type { WizardDraft } from "@/lib/stores/campaigns"

// Fills the wizard with a Campaign already made or a saved template.
export function ReuseDialog({ replaces, onUse }: { replaces: boolean; onUse: (source: WizardDraft, from: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Copy />
        Usar campanha ou modelo
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Começar de uma campanha ou modelo</DialogTitle>
            <DialogDescription>
              Copia tudo, menos datas, capa e convites.{replaces ? " Substitui o que já está preenchido." : ""}
            </DialogDescription>
          </DialogHeader>
          {open ? (
            <Tabs defaultValue="campaigns">
              <TabsList>
                <TabsTrigger value="campaigns">Campanhas</TabsTrigger>
                <TabsTrigger value="templates">Modelos salvos</TabsTrigger>
              </TabsList>
              <TabsContent value="campaigns">
                <CampaignsTab onUse={(source, from) => { onUse(source, from); setOpen(false) }} />
              </TabsContent>
              <TabsContent value="templates">
                <TemplatesTab onUse={(source, from) => { onUse(source, from); setOpen(false) }} />
              </TabsContent>
            </Tabs>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

type OnUse = (source: WizardDraft, from: string) => void

function CampaignsTab({ onUse }: { onUse: OnUse }) {
  const { request } = useApi()
  const { t } = useI18n()
  const [query, setQuery] = useState("")
  const [items, setItems] = useState<CampaignListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      listCampaigns(request, { q: query.trim(), size: 20 }).then(
        (page) => {
          if (cancelled) return
          setItems(page.items)
          setError(null)
        },
        (err: unknown) => {
          if (!cancelled) setError(apiErrorMessage(t, err))
        }
      )
    }, query ? 250 : 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [request, query, t])

  const use = async (item: CampaignListItem) => {
    setBusy(true)
    try {
      const { draft } = fromApi(await getCampaign(request, item.id))
      onUse({ ...draft, name: copyName(draft.name) }, item.name ?? "Campanha sem nome")
    } catch (err) {
      setError(apiErrorMessage(t, err))
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar campanha" aria-label="Buscar campanha" />
      <Rows
        error={error}
        loading={items === null}
        empty="Nenhuma campanha encontrada."
        rows={(items ?? []).map((item) => ({
          id: item.id,
          name: item.name?.trim() || "Campanha sem nome",
          detail: item.startDate ? `Início em ${formatDateBR(item.startDate)}` : "Sem data de início",
          action: <Button type="button" size="sm" disabled={busy} onClick={() => void use(item)}>Usar</Button>,
        }))}
      />
    </div>
  )
}

function TemplatesTab({ onUse }: { onUse: OnUse }) {
  const { request } = useApi()
  const { t } = useI18n()
  const [items, setItems] = useState<CampaignTemplate[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Asks once more, in the row itself, before deleting.
  const [confirming, setConfirming] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    listCampaignTemplates(request).then(
      (next) => {
        if (!cancelled) setItems(next)
      },
      (err: unknown) => {
        if (!cancelled) setError(apiErrorMessage(t, err))
      }
    )
    return () => {
      cancelled = true
    }
  }, [request, t])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(apiErrorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const use = (item: CampaignTemplate) =>
    run(async () => {
      const { content } = await getCampaignTemplate(request, item.id)
      onUse(fromApi({ ...content, id: "", status: "DRAFT", updatedAt: "", version: 0 }).draft, item.name)
    })

  const remove = (item: CampaignTemplate) =>
    run(async () => {
      await deleteCampaignTemplate(request, item.id)
      setItems((current) => current?.filter((row) => row.id !== item.id) ?? null)
      setConfirming(null)
    })

  return (
    <Rows
      error={error}
      loading={items === null}
      empty="Nenhum modelo salvo. Na revisão da campanha, use “Salvar como modelo”."
      rows={(items ?? []).map((item) => ({
        id: item.id,
        name: item.name,
        detail: `Salvo em ${formatDateBR(item.createdAt.slice(0, 10))}`,
        action: confirming === item.id ? (
          <>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirming(null)}>Manter</Button>
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void remove(item)}>Excluir</Button>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Excluir modelo ${item.name}`} disabled={busy} onClick={() => setConfirming(item.id)}>
              <Trash2 />
            </Button>
            <Button type="button" size="sm" disabled={busy} onClick={() => void use(item)}>Usar</Button>
          </>
        ),
      }))}
    />
  )
}

function Rows({ rows, loading, error, empty }: { rows: { id: string; name: string; detail: string; action: React.ReactNode }[]; loading: boolean; error: string | null; empty: string }) {
  if (loading && !error) return <p className="py-6 text-center text-sm text-muted-foreground">Carregando…</p>
  return (
    <div className="space-y-2">
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      {rows.length === 0 && !error ? <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p> : null}
      <ul className="max-h-80 divide-y overflow-y-auto">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{row.name}</p>
              <p className="text-xs text-muted-foreground">{row.detail}</p>
            </div>
            {row.action}
          </li>
        ))}
      </ul>
    </div>
  )
}
