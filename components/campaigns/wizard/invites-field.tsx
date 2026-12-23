"use client"

import { useEffect, useState } from "react"
import { ListPlus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { creatorHandle, creatorLabel, listBrandCreators, type BrandCreator } from "@/lib/api/brand-creators"
import { MAX_INVITES, addInvites, createCreatorList, deleteCreatorList, listCreatorLists, type CreatorList } from "@/lib/api/creator-lists"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"

// The Brand's own Creators and its saved lists. The choice goes with the
// Campaign; nothing is sent to the Creators from here.
export function InvitesField({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { request } = useApi()
  const { t } = useI18n()
  const [creators, setCreators] = useState<BrandCreator[] | null>(null)
  const [complete, setComplete] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")

  useEffect(() => {
    let cancelled = false
    listBrandCreators(request).then(
      (all) => {
        if (cancelled) return
        setCreators(all.creators)
        setComplete(all.complete)
      },
      (err: unknown) => {
        if (!cancelled) setError(apiErrorMessage(t, err))
      }
    )
    return () => {
      cancelled = true
    }
  }, [request, t])

  const needle = query.trim().toLowerCase()
  const visible = (creators ?? []).filter((creator) => `${creator.name} ${Object.values(creator.handles ?? {}).join(" ")}`.toLowerCase().includes(needle))
  const allVisible = visible.length > 0 && visible.every((creator) => value.includes(creator.id))

  const toggleVisible = () => {
    const ids = visible.map((creator) => creator.id)
    onChange(allVisible ? value.filter((id) => !ids.includes(id)) : addInvites(value, ids))
  }

  return (
    <div className="space-y-6">
      <SavedLists value={value} onPull={(ids) => onChange(addInvites(value, ids))} />
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input placeholder="Buscar por nome ou @" aria-label="Buscar creator" value={query} onChange={(event) => setQuery(event.target.value)} className="max-w-xs" />
          {visible.length > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={toggleVisible}>
              {allVisible ? "Desmarcar" : "Marcar"} {needle ? "encontrados" : "todos"}
            </Button>
          ) : null}
          <span role="status" className="text-sm text-muted-foreground">
            {value.length} selecionado{value.length === 1 ? "" : "s"}
          </span>
          {value.length > 0 ? <Button type="button" variant="ghost" size="sm" onClick={() => onChange([])}>Limpar</Button> : null}
        </div>
        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        {creators === null && !error ? <p className="text-sm text-muted-foreground">Carregando…</p> : null}
        {creators !== null && visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {creators.length === 0 ? "Sua marca ainda não tem creators. Eles aparecem aqui depois que se candidatam." : "Nenhum creator encontrado."}
          </p>
        ) : null}
        {visible.length > 0 ? (
          <ul className="max-h-96 divide-y overflow-y-auto rounded-md border">
            {visible.map((creator) => (
              <li key={creator.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50">
                  <Checkbox
                    checked={value.includes(creator.id)}
                    disabled={value.length >= MAX_INVITES && !value.includes(creator.id)}
                    onCheckedChange={(checked) => onChange(checked ? addInvites(value, [creator.id]) : value.filter((id) => id !== creator.id))}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{creatorLabel(creator)}</span>
                  <span className="truncate text-sm text-muted-foreground">{creatorHandle(creator)}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : null}
        {!complete ? <p className="text-xs text-muted-foreground">Mostrando os 1.000 creators mais recentes.</p> : null}
        {value.length >= MAX_INVITES ? <p className="text-xs text-muted-foreground">Limite de {MAX_INVITES} por campanha.</p> : null}
      </div>
    </div>
  )
}

function SavedLists({ value, onPull }: { value: string[]; onPull: (ids: string[]) => void }) {
  const { request } = useApi()
  const { t } = useI18n()
  const [lists, setLists] = useState<CreatorList[]>([])
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Asks once more, in the row itself, before deleting.
  const [confirming, setConfirming] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    listCreatorLists(request).then(
      (next) => {
        if (!cancelled) setLists(next)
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

  const save = () =>
    run(async () => {
      const saved = await createCreatorList(request, name.trim(), value)
      setLists((current) => [saved, ...current])
      setName("")
    })

  const remove = (id: string) =>
    run(async () => {
      await deleteCreatorList(request, id)
      setLists((current) => current.filter((item) => item.id !== id))
      setConfirming(null)
    })

  return (
    <section aria-label="Listas salvas" className="space-y-3">
      <h3 className="text-sm font-medium">Listas salvas</h3>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      {lists.length > 0 ? (
        <ul className="max-h-56 divide-y overflow-y-auto rounded-md border">
          {lists.map((item) => (
            <li key={item.id} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <p className="text-xs text-muted-foreground">{item.creatorIds.length} creator{item.creatorIds.length === 1 ? "" : "s"}</p>
              </div>
              {confirming === item.id ? (
                <>
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirming(null)}>Manter</Button>
                  <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void remove(item.id)}>Excluir</Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Excluir lista ${item.name}`} disabled={busy} onClick={() => setConfirming(item.id)}>
                    <Trash2 />
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => onPull(item.creatorIds)}>
                    <ListPlus />
                    Puxar
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Selecione creators abaixo e salve a seleção como lista para usar em outras campanhas.</p>
      )}
      {value.length > 0 ? (
        <div className="flex max-w-md items-center gap-2">
          <Input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Nome da nova lista" aria-label="Nome da nova lista" />
          <Button type="button" variant="outline" disabled={busy || !name.trim()} onClick={() => void save()}>Salvar seleção</Button>
        </div>
      ) : null}
    </section>
  )
}
