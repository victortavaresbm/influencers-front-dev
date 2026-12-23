"use client"

import { useEffect, useRef, useState } from "react"
import { Paperclip, Upload, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  MATERIAL_ACCEPT,
  MATERIAL_MAX_FILES,
  deleteMaterial,
  listMaterials,
  materialError,
  uploadMaterial,
  type CampaignMaterial,
} from "@/lib/api/campaign-materials"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { fileSize } from "@/lib/file-size"
import { useI18n } from "@/lib/i18n"

// Files the Creator downloads with the briefing. They belong to a saved
// Campaign, so the first one saves the draft.
export function MaterialsField({ campaignId, onNeedCampaign }: { campaignId?: string; onNeedCampaign: () => Promise<string | null> }) {
  const { request } = useApi()
  const { t } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const [items, setItems] = useState<CampaignMaterial[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!campaignId) return
    let cancelled = false
    listMaterials(request, campaignId).then(
      (next) => {
        // The first upload saves the draft, which starts this load: keep what it already added.
        if (!cancelled) setItems((current) => [...next, ...current.filter((item) => !next.some((row) => row.id === item.id))])
      },
      (err: unknown) => {
        if (!cancelled) setError(apiErrorMessage(t, err))
      }
    )
    return () => {
      cancelled = true
    }
  }, [request, campaignId, t])

  const add = async (files: File[]) => {
    if (files.length === 0) return
    if (items.length + files.length > MATERIAL_MAX_FILES) return setError(`Cada campanha aceita até ${MATERIAL_MAX_FILES} arquivos.`)
    const wrong = files.map(materialError).find((problem) => problem !== null)
    if (wrong) return setError(wrong)
    setError(null)
    setBusy(true)
    try {
      const id = campaignId ?? (await onNeedCampaign())
      // The draft did not save: the wizard already says why.
      if (!id) return
      for (const file of files) {
        const saved = await uploadMaterial(request, id, file)
        setItems((current) => [...current.filter((item) => item.id !== saved.id), saved])
      }
    } catch (err) {
      setError(apiErrorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (item: CampaignMaterial) => {
    if (!campaignId) return
    setBusy(true)
    setError(null)
    try {
      await deleteMaterial(request, campaignId, item.id)
      setItems((current) => current.filter((row) => row.id !== item.id))
    } catch (err) {
      setError(apiErrorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-medium text-zinc-900">
          Materiais de apoio <span className="font-normal text-zinc-500">Opcional</span>
        </p>
        <p className="text-xs leading-relaxed text-zinc-500">
          Logo, roteiro, referências. Só o creator que participa da campanha vê. PDF, DOCX, XLS, XLSX, TXT, imagem ou áudio, até 10 MB cada. Vídeo ainda não.
        </p>
      </div>
      {items.length > 0 ? (
        <ul className="space-y-1.5">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm">
              <Paperclip className="size-4 shrink-0 text-zinc-500" />
              <a href={item.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">{item.fileName}</a>
              <span className="text-xs text-zinc-500">{fileSize(item.sizeBytes)}</span>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover ${item.fileName}`} disabled={busy} onClick={() => void remove(item)}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        ref={input}
        type="file"
        multiple
        accept={MATERIAL_ACCEPT}
        className="sr-only"
        aria-label="Materiais de apoio"
        disabled={busy}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ""
          void add(files)
        }}
      />
      <Button type="button" variant="outline" size="sm" disabled={busy || items.length >= MATERIAL_MAX_FILES} onClick={() => input.current?.click()}>
        <Upload />
        {busy ? "Enviando…" : "Enviar arquivo"}
      </Button>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
    </div>
  )
}
