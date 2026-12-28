"use client"
import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { Copy, ExternalLink, Loader2, RefreshCw, Search, UserRound } from "lucide-react"
import { SiTiktok } from "react-icons/si"
import { toast } from "@/components/ui/toast"
import { DemoCall } from "@/components/brand/lead-access"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useApi } from "@/lib/api/use-api"
import { DEMO_INVITE, SL, balanceOf, formatDateTime, isFreeQuotaExhausted, type Balance } from "@/lib/meta-discovery/api"
import type { TikTokConnection } from "@/lib/tiktok-discovery/connection"
import {
  EMPTY_TIKTOK_FORM,
  TIKTOK_AUDIENCE_COUNTRIES,
  TIKTOK_COUNTRIES,
  TIKTOK_CREATOR_LABELS,
  TIKTOK_FOLLOWER_AGES,
  TIKTOK_GENDER_RATIOS,
  TIKTOK_LABELS_PATH,
  TIKTOK_LANGUAGES,
  TIKTOK_SORTS,
  formatCompact,
  formatPercent,
  imageUsable,
  shareRows,
  tiktokFormError,
  tiktokProblem,
  tiktokProfileCost,
  tiktokProfilePath,
  tiktokSearchBody,
  tiktokSearchCost,
  toTikTokFilters,
  type AudienceShare,
  type TikTokCreator,
  type TikTokFilters,
  type TikTokForm,
  type TikTokLabels,
  type TikTokProblem,
  type TikTokProfileResponse,
  type TikTokSearchResponse,
} from "@/lib/tiktok-discovery/search"

const selectClass = "h-8 w-full rounded-lg border border-input bg-background px-2 text-sm"

// The TikTok tab of the Creators Search: TikTok One Creator Marketplace
// through social-listening. Every delivered page and profile is a paid
// action, charged by the server only when delivered.
export function TikTokSearch({
  prices,
  balance,
  onBalance,
}: {
  prices: Record<string, number>
  balance: Balance | null
  onBalance: (b: Balance | ((prev: Balance | null) => Balance | null)) => void
}) {
  const { signedIn, marcaId, request } = useApi()
  const [conn, setConn] = useState<TikTokConnection | null>(null)
  const [connFailed, setConnFailed] = useState(false)
  const [labels, setLabels] = useState<TikTokLabels | null>(null)
  const [form, setForm] = useState<TikTokForm>(EMPTY_TIKTOK_FORM)
  const [sent, setSent] = useState<TikTokFilters | null>(null)
  const [pages, setPages] = useState<TikTokSearchResponse[]>([])
  const [searching, setSearching] = useState(false)
  const [err, setErr] = useState<TikTokProblem | null>(null)
  const [open, setOpen] = useState<{ handle: string; summary?: TikTokCreator } | null>(null)
  const [handle, setHandle] = useState("")

  useEffect(() => {
    if (!signedIn || !marcaId) return
    request<TikTokConnection>("GET", `${SL}/tiktok/connection`).then(
      (c) => {
        setConn(c)
        setConnFailed(false)
      },
      () => setConnFailed(true)
    )
  }, [signedIn, marcaId, request])

  const connected = conn?.status === "connected"

  useEffect(() => {
    if (!connected) return
    request<TikTokLabels>("GET", TIKTOK_LABELS_PATH).then(setLabels, () => setLabels({ contentLabels: [], industryLabels: [] }))
  }, [connected, request])

  const set = <K extends keyof TikTokForm>(key: K, value: TikTokForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  const onQuota = balance?.kind === "quota"
  const quotaOut = onQuota && balance.searchesLeft === 0
  const cost = tiktokSearchCost(onQuota, prices)
  const formError = tiktokFormError(form)

  const run = async (filters: TikTokFilters, cursor?: string) => {
    setSearching(true)
    setErr(null)
    try {
      const page = await request<TikTokSearchResponse>("POST", `${SL}/creators/search`, tiktokSearchBody(filters, cursor))
      setPages((prev) => (cursor ? [...prev, page] : [page]))
      onBalance(balanceOf(page))
      setSent(filters)
    } catch (e) {
      setErr(tiktokProblem(e))
      if (isFreeQuotaExhausted(e)) onBalance((b) => (b?.kind === "quota" ? { ...b, searchesLeft: 0 } : b))
      if (e && typeof e === "object" && "code" in e && e.code === "tiktok_reconnect_required") setConn((c) => (c ? { ...c, status: "disconnected" } : c))
    } finally {
      setSearching(false)
    }
  }

  if (!signedIn || !marcaId) {
    return <p className="p-6 text-sm text-zinc-500">{!signedIn ? "Entre com conta real para usar a busca no TikTok." : "Defina a Marca ativa em Configurações → Integrações."}</p>
  }
  if (!conn && !connFailed) {
    return (
      <div className="space-y-3 p-6">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  if (connFailed || !connected) {
    return <NotConnected failed={connFailed} />
  }

  const creators = pages.flatMap((p) => p.creators)
  const last = pages.at(-1)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white px-6 py-2 text-xs text-zinc-600">
        <SiTiktok size={12} aria-hidden />
        <span>TikTok One: {conn.username ?? "conectado"}</span>
        <Badge variant="secondary">dados públicos do TikTok One</Badge>
      </div>
      {quotaOut && (
        <div className="flex flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
          <p>{DEMO_INVITE}</p>
          <DemoCall size="sm" />
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <form
          className="w-full shrink-0 space-y-3 border-b border-zinc-200 bg-white p-4 lg:w-[320px] lg:border-r lg:border-b-0"
          onSubmit={(e) => {
            e.preventDefault()
            if (!formError) void run(toTikTokFilters(form))
          }}
        >
          <Field label="Texto livre (nome, nicho, palavra-chave)">
            <Input value={form.text} maxLength={100} onChange={(e) => set("text", e.target.value)} placeholder="fitness, receitas…" />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="País do creator">
              <select className={selectClass} value={form.country} onChange={(e) => set("country", e.target.value)}>
                {TIKTOK_COUNTRIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Idioma">
              <select className={selectClass} value={form.language} onChange={(e) => set("language", e.target.value)}>
                <option value="">Todos</option>
                {TIKTOK_LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Seguidores mín.">
              <Input type="number" min={0} inputMode="numeric" value={form.minFollowers} onChange={(e) => set("minFollowers", e.target.value)} placeholder="10000" />
            </Field>
            <Field label="Seguidores máx.">
              <Input type="number" min={0} inputMode="numeric" value={form.maxFollowers} onChange={(e) => set("maxFollowers", e.target.value)} placeholder="500000" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Views médios mín.">
              <Input type="number" min={0} inputMode="numeric" value={form.minAvgViews} onChange={(e) => set("minAvgViews", e.target.value)} />
            </Field>
            <Field label="Engajamento mín. (%)">
              <Input type="number" min={0} max={100} step="0.1" value={form.minEngagement} onChange={(e) => set("minEngagement", e.target.value)} placeholder="3" />
            </Field>
          </div>
          <LabelPicker labels={labels} value={form.contentLabelIds} onChange={(v) => set("contentLabelIds", v)} />
          <p className="pt-1 text-xs font-medium text-zinc-500">Seguidores do creator</p>
          <div className="grid grid-cols-2 gap-2">
            <Field label="País">
              <select className={selectClass} value={form.audienceCountry} onChange={(e) => set("audienceCountry", e.target.value)}>
                <option value="">Todos</option>
                {TIKTOK_AUDIENCE_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {TIKTOK_COUNTRIES.find((x) => x.id === c)?.label ?? c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Faixa etária">
              <select className={selectClass} value={form.followerAge} onChange={(e) => set("followerAge", e.target.value)}>
                <option value="">Todas</option>
                {TIKTOK_FOLLOWER_AGES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Gênero">
            <select className={selectClass} value={form.followerGenderRatio} onChange={(e) => set("followerGenderRatio", e.target.value)}>
              <option value="">Qualquer</option>
              {TIKTOK_GENDER_RATIOS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </Field>
          <fieldset className="space-y-1">
            <legend className="text-xs text-zinc-500">Perfil do creator</legend>
            <Check label="Responde rápido a convites" checked={form.highlyResponsive} onChange={(v) => set("highlyResponsive", v)} />
            <Check label="Muito ativo no TikTok One" checked={form.highlyActive} onChange={(v) => set("highlyActive", v)} />
            <Check label="Potencial de vendas" checked={form.highSalesPotential} onChange={(v) => set("highSalesPotential", v)} />
            <Check label="Conteúdo de qualidade (fora da Europa)" checked={form.highQualityContent} onChange={(v) => set("highQualityContent", v)} />
          </fieldset>
          <Field label="Ordenar por">
            <select className={selectClass} value={form.sortField} onChange={(e) => set("sortField", e.target.value)}>
              <option value="">Relevância</option>
              {TIKTOK_SORTS.slice(1).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          {formError && <p className="text-xs text-red-600">{formError}</p>}
          <div className="flex gap-2 pt-1">
            <Button type="submit" className="flex-1" disabled={searching || quotaOut || !!formError}>
              {searching ? <Loader2 className="animate-spin" /> : <Search />}
              Buscar ({cost})
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setForm(EMPTY_TIKTOK_FORM)
                setPages([])
                setSent(null)
                setErr(null)
              }}
            >
              Limpar
            </Button>
          </div>
          <div className="space-y-1 border-t border-zinc-100 pt-3">
            <p className="text-xs text-zinc-500">Já sabe o @? Abra o perfil direto</p>
            <div className="flex gap-2">
              <Input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@creator" aria-label="@ do creator no TikTok" />
              <Button
                type="button"
                variant="outline"
                disabled={!handle.trim().replace(/^@/, "")}
                onClick={() => setOpen({ handle: handle.trim().replace(/^@/, "") })}
              >
                Abrir
              </Button>
            </div>
          </div>
        </form>

        <div className="min-w-0 flex-1 space-y-3 p-4" aria-live="polite">
          {err && <ProblemBox problem={err} />}
          {last && (
            <p className="text-xs text-zinc-500">
              {creators.length} de {last.total !== undefined ? formatCompact(last.total) : "?"} creators · página {pages.length}
              {last.totalPages ? ` de ${last.totalPages}` : ""} · gerada pelo TikTok em {formatDateTime(last.fetchedAt)}
            </p>
          )}
          {searching && !pages.length && (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-36" />
              ))}
            </div>
          )}
          {!pages.length && !err && !searching && (
            <p className="text-sm text-zinc-500">Preencha os filtros e busque. Cada página entregue (até 50 creators) {cost}, mesmo do cache.</p>
          )}
          {last && !creators.length && <p className="text-sm text-zinc-500">Nenhum creator do TikTok One com esses filtros. Afrouxe algum filtro e busque de novo.</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {creators.map((c) => (
              <CreatorCard key={c.id} c={c} onOpen={() => setOpen({ handle: c.username, summary: c })} />
            ))}
          </div>
          {last?.nextCursor && sent && (
            <Button variant="outline" disabled={searching || quotaOut} onClick={() => run(sent, last.nextCursor)}>
              {searching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              Próxima página ({cost})
            </Button>
          )}
        </div>
      </div>

      <Sheet open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {open && <TikTokProfilePanel key={open.handle} handle={open.handle} summary={open.summary} onQuota={onQuota} prices={prices} onBalance={onBalance} />}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function NotConnected({ failed }: { failed: boolean }) {
  return (
    <div className="p-6">
      <Card className="max-w-lg space-y-3 p-5">
        <p className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
          <SiTiktok aria-hidden /> TikTok One não conectado
        </p>
        <p className="text-sm text-zinc-600">
          {failed
            ? "Não foi possível ler a conexão do TikTok agora. Tente de novo em alguns minutos."
            : "Conecte a conta TikTok One (Creator Marketplace) da Marca para buscar creators no TikTok. Sem a conexão não mostramos dados."}
        </p>
        <Button size="sm" nativeButton={false} render={<Link href="/settings" />}>
          Ir para Integrações
        </Button>
      </Card>
    </div>
  )
}

function Avatar({ url, size = 48 }: { url?: string; size?: number }) {
  const cls = "shrink-0 rounded-full bg-zinc-200"
  if (!imageUsable(url)) {
    return (
      <span className={`${cls} flex items-center justify-center text-zinc-500`} style={{ width: size, height: size }} aria-hidden>
        <UserRound size={size / 2} />
      </span>
    )
  }
  // Signed TikTok CDN URL: loaded by the browser as is, never through the
  // Next image cache, so it is not stored.
  return <Image src={url!} alt="" width={size} height={size} unoptimized className={`${cls} object-cover`} />
}

function CreatorCard({ c, onOpen }: { c: TikTokCreator; onOpen: () => void }) {
  return (
    <Card
      role="button"
      tabIndex={0}
      className="cursor-pointer p-4 transition-colors hover:bg-zinc-50 focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:outline-none"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      <div className="flex items-center gap-3">
        <Avatar url={c.pictureUrl} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-900">{c.displayName || c.username}</p>
          <p className="truncate text-xs text-zinc-500">@{c.username}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Seguidores" value={formatCompact(c.followers)} />
        <Stat label="Curtidas" value={formatCompact(c.likes)} />
        <Stat label="Vídeos" value={formatCompact(c.videoCount)} />
      </div>
    </Card>
  )
}

function TikTokProfilePanel({
  handle,
  summary,
  onQuota,
  prices,
  onBalance,
}: {
  handle: string
  summary?: TikTokCreator
  onQuota: boolean
  prices: Record<string, number>
  onBalance: (b: Balance) => void
}) {
  const { request } = useApi()
  const [res, setRes] = useState<TikTokProfileResponse | null>(null)
  const [err, setErr] = useState<TikTokProblem | null>(null)
  const [loading, setLoading] = useState(false)

  const openProfile = async () => {
    setLoading(true)
    setErr(null)
    try {
      const r = await request<TikTokProfileResponse>("GET", tiktokProfilePath(handle))
      setRes(r)
      onBalance(balanceOf(r))
    } catch (e) {
      setErr(tiktokProblem(e))
    } finally {
      setLoading(false)
    }
  }

  const p = res?.creator
  const name = p?.displayName || summary?.displayName || handle

  return (
    <div className="space-y-4 p-4">
      <SheetHeader className="p-0">
        <SheetTitle className="flex items-center gap-3">
          <Avatar url={p?.pictureUrl ?? summary?.pictureUrl} />
          <span className="min-w-0">
            <span className="block truncate">{name}</span>
            <a href={`https://www.tiktok.com/@${encodeURIComponent(handle)}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-normal text-zinc-500 underline">
              @{handle} <ExternalLink size={12} aria-hidden />
            </a>
          </span>
        </SheetTitle>
      </SheetHeader>

      {!res && (
        <Button onClick={openProfile} disabled={loading}>
          {loading && <Loader2 className="animate-spin" />}
          Abrir perfil ({tiktokProfileCost(onQuota, prices)})
        </Button>
      )}
      {err && <ProblemBox problem={err} handle={handle} />}
      {loading && !res && <Skeleton className="h-48 w-full" />}

      {p && res && (
        <>
          <p className="text-xs text-zinc-500">
            Fonte: dados públicos do TikTok One · gerados pelo TikTok em {formatDateTime(res.fetchedAt)}
          </p>
          {p.bio && <p className="text-sm whitespace-pre-line text-zinc-700">{p.bio}</p>}
          {!!p.creatorLabels.length && (
            <div className="flex flex-wrap gap-1">
              {p.creatorLabels.map((l) => (
                <Badge key={l} variant="secondary">
                  {TIKTOK_CREATOR_LABELS[l] ?? l}
                </Badge>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 text-sm">
            <Stat label="Seguidores" value={formatCompact(p.followers)} />
            <Stat label="Curtidas" value={formatCompact(p.likes)} />
            <Stat label="Vídeos" value={formatCompact(p.videoCount)} />
            <Stat label="Mediana de views" value={formatCompact(p.medianViews)} />
            <Stat label="Engajamento" value={formatPercent(p.engagementRate)} />
            <Stat label="Preço inicial" value={p.creatorPrice ? `${p.currency ?? ""} ${formatCompact(p.creatorPrice)}`.trim() : "—"} />
          </div>
          <p className="text-xs text-zinc-500">Mediana e engajamento dos últimos 30 vídeos, calculados pelo TikTok.</p>
          {(!!p.contentLabels.length || !!p.industryLabels.length) && (
            <div className="flex flex-wrap gap-1">
              {[...p.contentLabels, ...p.industryLabels].map((l) => (
                <Badge key={l.id} variant="outline">
                  {l.name}
                </Badge>
              ))}
            </div>
          )}
          <Audience title="Seguidores" a={p.followerAudience} />
          <Audience title="Quem viu (30 dias)" a={p.reachedAudience} />
          <Audience title="Quem interagiu (30 dias)" a={p.engagedAudience} />
          <section className="space-y-2">
            <p className="text-xs font-medium text-zinc-600">Vídeos recentes</p>
            {!p.videosShown && <p className="text-xs text-amber-700">O TikTok não entregou os vídeos agora. Abra o perfil de novo mais tarde para vê-los.</p>}
            {p.videosShown && !p.recentVideos.length && <p className="text-xs text-zinc-500">Nenhum vídeo público recente.</p>}
            <div className="grid grid-cols-2 gap-2">
              {p.recentVideos.map((v) => (
                <a
                  key={v.id}
                  href={`https://www.tiktok.com/@${encodeURIComponent(p.handle)}/video/${encodeURIComponent(v.id)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block overflow-hidden rounded-lg border border-zinc-200 hover:bg-zinc-50"
                >
                  <div className="relative aspect-[9/16] max-h-48 w-full bg-zinc-100">
                    {imageUsable(v.thumbnailUrl) && <Image src={v.thumbnailUrl!} alt="" fill unoptimized sizes="200px" className="object-cover" />}
                  </div>
                  <div className="space-y-1 p-2 text-xs">
                    <p className="line-clamp-2 text-zinc-700">{v.caption || "Sem legenda"}</p>
                    <p className="text-zinc-500">
                      {formatCompact(v.views)} views · {formatCompact(v.likes)} curtidas · {formatCompact(v.comments)} coment.
                    </p>
                    {v.collaborationStatus && <Badge variant="outline">Publi</Badge>}
                  </div>
                </a>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function Audience({ title, a }: { title: string; a: TikTokProfileResponse["creator"]["followerAudience"] }) {
  const parts: [string, AudienceShare[] | undefined][] = [
    ["Gênero", a.genders],
    ["Idade", a.ages],
    ["Países", a.countries],
    ["Seguem o creator", a.followers],
    ["Atividade", a.usages],
  ]
  const shown = parts.filter(([, s]) => s?.length)
  if (!shown.length) return null
  return (
    <section className="space-y-2">
      <p className="text-xs font-medium text-zinc-600">{title}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {shown.map(([label, shares]) => (
          <div key={label}>
            <p className="mb-1 text-xs text-zinc-500">{label}</p>
            <div className="space-y-1">
              {shareRows(shares).map((r) => (
                <div key={r.key} className="flex items-center gap-2 text-xs">
                  <span className="w-24 shrink-0 truncate text-zinc-600">{r.label}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded bg-zinc-100">
                    <span className="block h-full bg-zinc-800" style={{ width: `${Math.min(r.percent, 100)}%` }} />
                  </span>
                  <span className="w-12 shrink-0 text-right text-zinc-500">{r.percent.toLocaleString("pt-BR")}%</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function LabelPicker({ labels, value, onChange }: { labels: TikTokLabels | null; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs text-zinc-500">Nichos de conteúdo (nomes do TikTok)</legend>
      {!labels ? (
        <Skeleton className="h-24 w-full" />
      ) : !labels.contentLabels.length ? (
        <p className="text-xs text-zinc-400">Nichos indisponíveis agora.</p>
      ) : (
        <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-input p-2">
          {labels.contentLabels.map((l) => (
            <Check
              key={l.id}
              label={l.name}
              checked={value.includes(l.id)}
              onChange={(on) => onChange(on ? [...value, l.id].slice(0, 100) : value.filter((x) => x !== l.id))}
            />
          ))}
        </div>
      )}
    </fieldset>
  )
}

function inviteText(handle: string) {
  return `Olá, @${handle}! Gostaríamos de trabalhar com você em uma campanha no TikTok. Para receber a proposta, crie seu perfil no TikTok One Creator Marketplace (https://www.tiktok.com/tiktokone) e nos avise.`
}

function ProblemBox({ problem, handle }: { problem: TikTokProblem; handle?: string }) {
  return (
    <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      <p>{problem.message}</p>
      {problem.action === "settings" && (
        <Link href="/settings" className="inline-block underline">
          Ir para Configurações → Integrações
        </Link>
      )}
      {problem.invite && handle && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              navigator.clipboard.writeText(inviteText(handle)).then(
                () => toast.add({ type: "success", title: "Convite copiado. Envie ao creator pelo TikTok ou e-mail." }),
                () => toast.add({ type: "error", title: "Não foi possível copiar o convite." })
              )
            }
          >
            <Copy /> Copiar convite para o TikTok One
          </Button>
          <Button size="sm" variant="ghost" nativeButton={false} render={<a href={`https://www.tiktok.com/@${encodeURIComponent(handle)}`} target="_blank" rel="noreferrer" />}>
            <ExternalLink /> Ver perfil no TikTok
          </Button>
        </div>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-zinc-500">{label}</span>
      {children}
    </label>
  )
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-zinc-700">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-200 p-2">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="font-medium break-words text-zinc-900">{value}</p>
    </div>
  )
}
