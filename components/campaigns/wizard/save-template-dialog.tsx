"use client"

import { useState } from "react"
import { BookmarkPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { createCampaignTemplate } from "@/lib/api/campaign-templates"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { toApi } from "@/lib/campaigns/api-mapping"
import { reusableContent } from "@/lib/campaigns/reuse"
import { useI18n } from "@/lib/i18n"
import type { WizardDraft } from "@/lib/stores/campaigns"

export function SaveTemplateDialog({ draft }: { draft: WizardDraft }) {
  const { request } = useApi()
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await createCampaignTemplate(request, name.trim(), toApi(reusableContent(draft)))
      toast.add({ type: "success", title: "Modelo salvo", description: "Ele aparece no primeiro passo de uma nova campanha." })
      setOpen(false)
    } catch (err) {
      setError(apiErrorMessage(t, err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="lg"
        onClick={() => {
          setName(draft.name ?? "")
          setError(null)
          setOpen(true)
        }}
      >
        <BookmarkPlus />
        Salvar como modelo
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Salvar como modelo</DialogTitle>
            <DialogDescription>Guarda as escolhas desta campanha para começar outras. Datas, capa e convites ficam de fora.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="template-name">Nome do modelo</Label>
            <Input id="template-name" maxLength={90} value={name} onChange={(event) => setName(event.target.value)} />
            {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Voltar</Button>
            <Button type="button" disabled={saving || !name.trim()} onClick={() => void save()}>Salvar modelo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
