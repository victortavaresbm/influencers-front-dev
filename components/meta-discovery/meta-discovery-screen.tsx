"use client"
import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { BadgeCheck, Coins, Loader2, RefreshCw, Search } from "lucide-react"
import { DemoCall } from "@/components/brand/lead-access"
import { ChannelAvatar } from "@/components/meta-discovery/channel-avatar"
import { TopBar } from "@/components/layout/top-bar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useApi } from "@/lib/api/use-api"
import {
  AGE_BUCKETS,
  DEMO_INVITE,
  PERIODS,
  SL,
  balanceLabel,
  balanceOf,
  describeError,
  fetchFreeQuota,
  isFreeQuotaExhausted,
  formatDateTime,
  formatNumber,
  type AgeBucket,
  type Balance,
  type CreatorFilters,
  type CreatorInsights,
  type CreatorSummary,
  type InstagramConnection,
  type InsightsPeriod,
  type InsightsResponse,
  type ProfileResponse,
  type SearchResponse,
  type Share,
} from "@/lib/meta-discovery/api"
import {
  NETWORKS,
  NOTICE_TEXT,
  filtersFor,
  searchCost,
  discoveryTitle,
  searchBody,
  searchProblem,
  switchNetwork,
  youtubeNotices,
  type SearchNetwork,
} from "@/lib/meta-discovery/network"
import { FOLLOWER_TIERS, GENDERS, INTERESTS, MAX_INTERESTS, stateCodes, toggleInterest } from "@/lib/meta-discovery/filters"
import { YouTubeProfilePanel } from "@/components/meta-discovery/youtube-profile-panel"
import { TikTokSearch } from "@/components/tiktok-discovery/tiktok-search"
import type { YouTubeConnection } from "@/lib/meta-discovery/youtube"
import { youtubeCardView } from "@/lib/meta-discovery/youtube-profile"

const PRICES_PATH = "/v1/finance/marca/coin-prices"

type Err = { code: string; detail: string; action?: "settings" } | null

interface Form {
  text: string
  countries: string
  states: string
  minFollowers: string
  maxFollowers: string
  interests: string[]
  gender: string
  ageBucket: string
  audienceCountries: string
  audienceAgeBucket: string
  audienceGender: string
  verifiedOnly: boolean
  minAvgViews: string
  minEngagement: string
  language: string
}

const EMPTY: Form = {
  text: "",
  countries: "BR",
  states: "",
  minFollowers: "",
  maxFollowers: "",
  interests: [],
  gender: "",
  ageBucket: "",
  audienceCountries: "",
  audienceAgeBucket: "",
  audienceGender: "",
  verifiedOnly: false,
  minAvgViews: "",
  minEngagement: "",
  language: "",
}

// Form fields only one network has; switching drops the other network's.
const META_ONLY_FIELDS: (keyof Form)[] = ["states", "gender", "ageBucket", "audienceCountries", "audienceAgeBucket", "audienceGender", "verifiedOnly"]
const YOUTUBE_ONLY_FIELDS: (keyof Form)[] = ["minAvgViews", "minEngagement", "language"]

const list = (s: string) =>
  s
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)

function toFilters(f: Form): CreatorFilters {
  const out: CreatorFilters = {}
  if (f.text.trim()) out.text = f.text.trim()
  if (list(f.countries).length) out.countries = list(f.countries).map((c) => c.toUpperCase())
  if (list(f.states).length) out.states = stateCodes(list(f.states), list(f.countries))
  if (f.minFollowers) out.minFollowers = Number(f.minFollowers)
  if (f.maxFollowers) out.maxFollowers = Number(f.maxFollowers)
  if (f.interests.length) out.interests = f.interests
  if (f.gender) out.gender = f.gender
  if (f.ageBucket) out.ageBucket = f.ageBucket as AgeBucket
  if (list(f.audienceCountries).length) out.audienceCountries = list(f.audienceCountries).map((c) => c.toUpperCase())
  if (f.audienceAgeBucket) out.audienceAgeBucket = f.audienceAgeBucket as AgeBucket
  if (f.audienceGender) out.audienceGender = f.audienceGender
  if (f.verifiedOnly) out.verifiedOnly = true
  if (f.minAvgViews) out.minAvgViews = Number(f.minAvgViews)
  // The form takes a percentage; the API takes a fraction (0.03 is 3%).
  if (f.minEngagement) out.minEngagement = Number(f.minEngagement) / 100
  if (f.language.trim()) out.language = f.language.trim().toLowerCase()
  return out
}

const selectClass = "h-8 w-full rounded-lg border border-input bg-background px-2 text-sm"

// Spike: real search on Meta's Creator Marketplace through social-listening.
// Every page, profile and period change is a paid action: coins, or the free
// quota while the Marca is a lead.
export function MetaDiscoveryScreen({ initialTikTok = false }: { initialTikTok?: boolean } = {}) {
  const { signedIn, marcaId, request } = useApi()
  // TikTok (TikTok One) has its own filters, results and profile: a tab apart.
  const [tiktok, setTikTok] = useState(initialTikTok)
  const [network, setNetwork] = useState<SearchNetwork>("instagram")
  const [conn, setConn] = useState<InstagramConnection | null>(null)
  const [ytConn, setYtConn] = useState<YouTubeConnection | null>(null)
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [connErr, setConnErr] = useState<Err>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [sent, setSent] = useState<CreatorFilters | null>(null)
  const [pages, setPages] = useState<SearchResponse[]>([])
  const [searching, setSearching] = useState(false)
  const [err, setErr] = useState<Err>(null)
  const [balance, setBalance] = useState<Balance | null>(null)
  const [open, setOpen] = useState<CreatorSummary | null>(null)

  useEffect(() => {
    if (!signedIn || !marcaId) return
    request<InstagramConnection>("GET", `${SL}/instagram/connection`).then(
      (c) => {
        setConn(c)
        setConnErr(null)
      },
      (e) => setConnErr(describeError(e))
    )
    request<YouTubeConnection>("GET", `${SL}/youtube/connection`).then(setYtConn, () => {})
    request<{ prices: { action: string; priceCoins: number }[] }>("GET", PRICES_PATH).then(
      (res) => setPrices(Object.fromEntries((res.prices ?? []).map((p) => [p.action, p.priceCoins]))),
      () => {}
    )
    // Only a Marca lead has a free quota; anything else waits for the first paid call.
    fetchFreeQuota(request).then(
      (q) => q && setBalance((b) => b ?? q),
      () => {}
    )
  }, [signedIn, marcaId, request])

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }))

  const pick = (to: SearchNetwork) => {
    setTikTok(false)
    if (to === network) return
    const next = switchNetwork({ network, filters: toFilters(form), creators: pages }, to)
    const drop = to === "youtube" ? META_ONLY_FIELDS : YOUTUBE_ONLY_FIELDS
    setForm((f) => ({ ...f, ...Object.fromEntries(drop.map((k) => [k, EMPTY[k]])) }))
    setNetwork(next.network)
    setPages([])
    setSent(null)
    setErr(null)
  }

  const run = async (filters: CreatorFilters, cursor?: string) => {
    setSearching(true)
    setErr(null)
    try {
      const page = await request<SearchResponse>("POST", `${SL}/creators/search`, searchBody(network, filters, cursor))
      setPages((prev) => (cursor ? [...prev, page] : [page]))
      setBalance(balanceOf(page))
      setSent(filters)
    } catch (e) {
      const problem = searchProblem(e)
      setErr(problem ? { code: describeError(e).code, detail: problem.message, action: problem.action } : describeError(e))
      // The server says no searches are left; mirror it so the search locks.
      if (isFreeQuotaExhausted(e)) setBalance((b) => (b?.kind === "quota" ? { ...b, searchesLeft: 0 } : b))
    } finally {
      setSearching(false)
    }
  }

  const onQuota = balance?.kind === "quota"
  const quotaOut = onQuota && balance.searchesLeft === 0
  const cost = searchCost(balance, prices, network)
  const isYouTube = network === "youtube"
  const notices = isYouTube ? youtubeNotices(filtersFor("youtube", toFilters(form))) : []
  const creators = pages.flatMap((p) => p.creators)
  const last = pages.at(-1)
  const blocked = !signedIn
    ? "Entre com conta real (Clerk) para usar a busca real."
    : !marcaId
      ? "Defina a Marca ativa em Configurações → Integrações."
      : null

  if (tiktok) {
    return (
      <div className="flex min-h-screen flex-1 flex-col">
        <TopBar title="Descoberta · TikTok (real)" subtitle="TikTok One Creator Marketplace via social-listening" />
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white px-6 py-2">
          <NetworkTabs active="tiktok" onPick={pick} onTikTok={() => setTikTok(true)} />
          {balance !== null && (
            <span className="ml-auto flex items-center gap-1 text-xs font-medium text-zinc-900">
              <Coins size={14} /> {balanceLabel(balance)}
            </span>
          )}
        </div>
        <TikTokSearch prices={prices} balance={balance} onBalance={setBalance} />
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-1 flex-col">
      <TopBar title={discoveryTitle(network)} subtitle={network === "youtube" ? "Busca de canais via social-listening" : "Creator Marketplace via social-listening"} />
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white px-6 py-2 text-xs text-zinc-600">
        {isYouTube ? (
          <span>YouTube: {ytConn?.status === "connected" ? (ytConn.username ?? "conectado") : "não conectado"}</span>
        ) : conn ? (
          <>
            <span>Instagram: {conn.username ? `@${conn.username}` : "não conectado"}</span>
            <Badge variant={conn.discovery.status === "available" ? "secondary" : "destructive"}>
              discovery: {conn.discovery.status}
            </Badge>
          </>
        ) : (
          <span>{blocked ?? (connErr ? `${connErr.code}: ${connErr.detail}` : "Carregando conexão…")}</span>
        )}
        {balance !== null && (
          <span className="ml-auto flex items-center gap-1 font-medium text-zinc-900">
            <Coins size={14} /> {balanceLabel(balance)}
          </span>
        )}
        <Link href="/settings" className="underline">
          Integrações
        </Link>
      </div>
      {quotaOut && (
        <div className="flex flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
          <p>{DEMO_INVITE}</p>
          <DemoCall size="sm" />
        </div>
      )}
      {!isYouTube && conn?.discovery.instruction && (
        <p className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">{conn.discovery.instruction}</p>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <form
          className="w-full shrink-0 space-y-3 border-b border-zinc-200 bg-white p-4 lg:w-[320px] lg:border-r lg:border-b-0"
          onSubmit={(e) => {
            e.preventDefault()
            void run(toFilters(form))
          }}
        >
          <NetworkTabs active={network} onPick={pick} onTikTok={() => setTikTok(true)} />
          <Field label="Texto livre">
            <Input value={form.text} onChange={(e) => set("text", e.target.value)} placeholder="moda, skincare…" />
          </Field>
          <Field label={`Países do creator (ISO, vírgula)${notices.includes("countries") ? ` · ${NOTICE_TEXT}` : ""}`}>
            <Input value={form.countries} onChange={(e) => set("countries", e.target.value)} placeholder="BR,PT" />
          </Field>
          {!isYouTube && (
            <Field label="Estados (sigla, exige 1 país)">
              <Input value={form.states} onChange={(e) => set("states", e.target.value)} placeholder="SP,RJ" />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Field label={isYouTube ? "Inscritos mín." : "Seguidores mín."}>
              <select className={selectClass} value={form.minFollowers} onChange={(e) => set("minFollowers", e.target.value)}>
                <option value="">—</option>
                {FOLLOWER_TIERS.map((n) => (
                  <option key={n} value={n}>
                    {formatNumber(n)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={isYouTube ? "Inscritos máx." : "Seguidores máx."}>
              <select className={selectClass} value={form.maxFollowers} onChange={(e) => set("maxFollowers", e.target.value)}>
                <option value="">—</option>
                {FOLLOWER_TIERS.slice(1).map((n) => (
                  <option key={n} value={n}>
                    {formatNumber(n)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {notices.includes("followers") && <p className="text-xs text-amber-700">Inscritos: {NOTICE_TEXT}.</p>}
          <InterestPicker
            label={`Interesses (até ${MAX_INTERESTS})${notices.includes("interests") ? ` · ${NOTICE_TEXT}` : ""}`}
            value={form.interests}
            onChange={(v) => set("interests", v)}
          />
          {isYouTube && (
            <>
              <Field label="Views médios mín.">
                <Input type="number" min={0} value={form.minAvgViews} onChange={(e) => set("minAvgViews", e.target.value)} placeholder="10000" />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Engajamento mín. (%)">
                  <Input type="number" min={0} step="0.1" value={form.minEngagement} onChange={(e) => set("minEngagement", e.target.value)} placeholder="3" />
                </Field>
                <Field label="Idioma (ISO 639-1)">
                  <Input value={form.language} onChange={(e) => set("language", e.target.value)} placeholder="pt" />
                </Field>
              </div>
            </>
          )}
          {!isYouTube && (<>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Gênero">
              <GenderSelect value={form.gender} onChange={(v) => set("gender", v)} />
            </Field>
            <Field label="Idade">
              <AgeSelect value={form.ageBucket} onChange={(v) => set("ageBucket", v)} />
            </Field>
          </div>
          <p className="pt-1 text-xs font-medium text-zinc-500">Audiência</p>
          <Field label="Países da audiência">
            <Input value={form.audienceCountries} onChange={(e) => set("audienceCountries", e.target.value)} placeholder="BR" />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Gênero">
              <GenderSelect value={form.audienceGender} onChange={(v) => set("audienceGender", v)} />
            </Field>
            <Field label="Idade">
              <AgeSelect value={form.audienceAgeBucket} onChange={(v) => set("audienceAgeBucket", v)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-zinc-700">
            <input type="checkbox" checked={form.verifiedOnly} onChange={(e) => set("verifiedOnly", e.target.checked)} />
            Só verificados
          </label>
          </>)}
          <div className="flex gap-2 pt-1">
            <Button type="submit" className="flex-1" disabled={!!blocked || searching || quotaOut}>
              {searching ? <Loader2 className="animate-spin" /> : <Search />}
              Buscar ({cost})
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setForm(EMPTY)
                setPages([])
                setSent(null)
                setErr(null)
              }}
            >
              Limpar
            </Button>
          </div>
        </form>

        <div className="min-w-0 flex-1 space-y-3 p-4">
          {err && <ErrorBox err={err} />}
          {last && (
            <p className="text-xs text-zinc-500">
              {creators.length} {isYouTube ? "canais" : "creators"} em {pages.length} página(s) · última página gerada {isYouTube ? "pelo YouTube" : "pela Meta"} em{" "}
              {formatDateTime(last.fetchedAt)}
            </p>
          )}
          {!pages.length && !err && !searching && (
            <p className="text-sm text-zinc-500">Preencha os filtros e busque. Cada página entregue {cost}, mesmo do cache.</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {creators.map((c) =>
              c.network === "youtube" ? (
                <YouTubeCard key={c.id} c={c} onOpen={() => setOpen(c)} />
              ) : (
                <Card key={`${c.id}-${c.username}`} className="cursor-pointer p-4 transition-colors hover:bg-zinc-50" onClick={() => setOpen(c)}>
                  <div className="flex items-center gap-3">
                    <Image src={c.pictureUrl} alt="" width={48} height={48} className="size-12 shrink-0 rounded-full bg-zinc-200 object-cover" />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-sm font-semibold text-zinc-900">
                        @{c.username} {c.verified && <BadgeCheck size={14} className="text-sky-500" />}
                      </p>
                      <p className="truncate text-xs text-zinc-500">
                        {formatNumber(c.followers)} seguidores · {c.country || "—"} · {c.category || "—"}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    <Badge variant={c.onboarded ? "secondary" : "outline"}>{c.onboarded ? "No Marketplace" : "Fora do Marketplace"}</Badge>
                    {c.badges.map((b) => (
                      <Badge key={b} variant="outline">
                        {b}
                      </Badge>
                    ))}
                  </div>
                </Card>
              )
            )}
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
          {open?.network === "youtube" && <YouTubeProfilePanel key={open.id} summary={open} onQuota={onQuota} prices={prices} onBalance={setBalance} />}
          {open && open.network !== "youtube" && <CreatorPanel key={open.username} summary={open} onQuota={onQuota} onBalance={setBalance} />}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function CreatorPanel({
  summary,
  onQuota,
  onBalance,
}: {
  summary: CreatorSummary
  onQuota: boolean
  onBalance: (b: Balance) => void
}) {
  const { request } = useApi()
  const [profile, setProfile] = useState<ProfileResponse | null>(null)
  const [insights, setInsights] = useState<{ data: CreatorInsights; fetchedAt: string } | null>(null)
  const [err, setErr] = useState<Err>(null)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)

  const openProfile = async () => {
    setLoading(true)
    setErr(null)
    try {
      const res = await request<ProfileResponse>("GET", `${SL}/creators/${encodeURIComponent(summary.username)}`)
      setProfile(res)
      setInsights({ data: res.insights, fetchedAt: res.fetchedAt })
      onBalance(balanceOf(res))
      setLoaded(true)
    } catch (e) {
      setErr(describeError(e))
    } finally {
      setLoading(false)
    }
  }

  const changePeriod = async (period: InsightsPeriod) => {
    setLoading(true)
    setErr(null)
    try {
      const res = await request<InsightsResponse>(
        "GET",
        `${SL}/creators/${encodeURIComponent(summary.username)}/insights?period=${period}`
      )
      setInsights({ data: res.insights, fetchedAt: res.fetchedAt })
      onBalance(balanceOf(res))
    } catch (e) {
      setErr(describeError(e))
    } finally {
      setLoading(false)
    }
  }

  const p = profile?.creator

  return (
    <div className="space-y-4 p-4">
      <SheetHeader className="p-0">
        <SheetTitle className="flex items-center gap-3">
          <Image src={summary.pictureUrl} alt="" width={48} height={48} className="size-12 rounded-full bg-zinc-200 object-cover" />
          <span>
            @{summary.username}
            <span className="block text-xs font-normal text-zinc-500">
              {formatNumber(summary.followers)} seguidores · {summary.category || "—"}
            </span>
          </span>
        </SheetTitle>
      </SheetHeader>

      {!loaded && (
        <Button onClick={openProfile} disabled={loading}>
          {loading && <Loader2 className="animate-spin" />}
          Abrir perfil com insights ({onQuota ? "gasta 1 perfil grátis" : "cobra coins"})
        </Button>
      )}
      {err && <ErrorBox err={err} />}

      {p && (
        <>
          {p.bio && <p className="text-sm whitespace-pre-line text-zinc-700">{p.bio}</p>}
          <div className="grid grid-cols-2 gap-2 text-sm">
            <Stat label="Engajamento (Reels 90d)" value={`${(p.engagementRate * 100).toFixed(2)}%`} />
            <Stat label="Hook rate (Reels 90d)" value={`${(p.reelsHookRate * 100).toFixed(2)}%`} />
            {p.gender && <Stat label="Gênero" value={p.gender} />}
            {p.ageBucket && <Stat label="Idade" value={p.ageBucket} />}
            {p.email && <Stat label="E-mail" value={p.email} />}
            {p.portfolioUrl && (
              <Stat
                label="Portfólio"
                value={
                  <a href={p.portfolioUrl} target="_blank" rel="noreferrer" className="underline">
                    abrir
                  </a>
                }
              />
            )}
          </div>
          {p.hasPartnerships && (
            <p className="text-xs text-zinc-600">
              Parcerias anteriores: {p.partnerBrands.length ? p.partnerBrands.join(", ") : "sim"}
            </p>
          )}
        </>
      )}

      {insights && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-1">
            {PERIODS.map((period) => (
              <Button
                key={period.id}
                size="sm"
                variant={insights.data.period === period.id ? "default" : "outline"}
                disabled={loading || insights.data.period === period.id}
                onClick={() => changePeriod(period.id)}
              >
                {period.label}
              </Button>
            ))}
            {loading && <Loader2 size={14} className="animate-spin text-zinc-400" />}
          </div>
          <p className="text-xs text-zinc-500">
            {onQuota ? "Trocar período não gasta cota" : "Trocar período cobra coins"} · dados gerados pela Meta em {formatDateTime(insights.fetchedAt)}
          </p>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <Stat label="Contas engajadas" value={formatNumber(insights.data.engagedAccounts)} />
            <Stat label="Alcance" value={formatNumber(insights.data.reach)} />
            <Stat label="Visualizações" value={formatNumber(insights.data.views)} />
            <Stat label="Interações" value={formatNumber(insights.data.interactions)} />
          </div>
          <Shares title="Idade" shares={insights.data.engagedByAge} />
          <Shares title="Gênero" shares={insights.data.engagedByGender} />
          <Shares title="Países" shares={insights.data.engagedByCountry} />
          <Shares title="Cidades" shares={insights.data.engagedByCity} />
        </section>
      )}

      {p && (p.recentMedia.length > 0 || p.brandedContent.length > 0) && (
        <section className="space-y-2">
          <Media title="Posts recentes" items={p.recentMedia} />
          <Media title="Conteúdo de marca" items={p.brandedContent} />
        </section>
      )}
    </div>
  )
}

function NetworkTabs({ active, onPick, onTikTok }: { active: SearchNetwork | "tiktok"; onPick: (n: SearchNetwork) => void; onTikTok: () => void }) {
  return (
    <div role="group" aria-label="Rede" className="flex gap-1">
      {NETWORKS.map((n) => (
        <Button key={n.id} type="button" size="sm" variant={active === n.id ? "default" : "outline"} aria-pressed={active === n.id} onClick={() => onPick(n.id)}>
          {n.label}
        </Button>
      ))}
      <Button type="button" size="sm" variant={active === "tiktok" ? "default" : "outline"} aria-pressed={active === "tiktok"} onClick={onTikTok}>
        TikTok
      </Button>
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

function GenderSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      {GENDERS.map((g) => (
        <option key={g.id} value={g.id}>
          {g.label}
        </option>
      ))}
    </select>
  )
}

function InterestPicker({ label, value, onChange }: { label: string; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs text-zinc-500">{label}</legend>
      <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-input p-2">
        {INTERESTS.map((i) => {
          const checked = value.includes(i.id)
          return (
            <label key={i.id} className="flex items-center gap-2 text-sm text-zinc-700">
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && value.length >= MAX_INTERESTS}
                onChange={() => onChange(toggleInterest(value, i.id))}
              />
              {i.label}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function AgeSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      {AGE_BUCKETS.map((b) => (
        <option key={b} value={b}>
          {b}
        </option>
      ))}
    </select>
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

function Shares({ title, shares }: { title: string; shares: Share[] }) {
  if (!shares.length) return null
  const total = shares.reduce((sum, s) => sum + s.accounts, 0) || 1
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-zinc-600">{title}</p>
      <div className="space-y-1">
        {shares.slice(0, 8).map((s) => (
          <div key={s.key} className="flex items-center gap-2 text-xs">
            <span className="w-24 shrink-0 truncate text-zinc-600">{s.key}</span>
            <span className="h-2 flex-1 overflow-hidden rounded bg-zinc-100">
              <span className="block h-full bg-zinc-800" style={{ width: `${(s.accounts / total) * 100}%` }} />
            </span>
            <span className="w-12 shrink-0 text-right text-zinc-500">{Math.round((s.accounts / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Media({ title, items }: { title: string; items: { id: string; permalink: string; thumbnailUrl?: string }[] }) {
  if (!items.length) return null
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-zinc-600">{title}</p>
      <div className="grid grid-cols-4 gap-1">
        {items.map((m) => (
          <a key={m.id} href={m.permalink} target="_blank" rel="noreferrer" className="relative block aspect-square overflow-hidden rounded bg-zinc-100">
            {m.thumbnailUrl && <Image src={m.thumbnailUrl} alt="" fill sizes="120px" className="object-cover" />}
          </a>
        ))}
      </div>
    </div>
  )
}

function YouTubeCard({ c, onOpen }: { c: CreatorSummary; onOpen: () => void }) {
  const v = youtubeCardView(c)
  return (
    <Card className="cursor-pointer p-4 transition-colors hover:bg-zinc-50" onClick={onOpen}>
      <div className="flex items-center gap-3">
        <ChannelAvatar url={v.pictureUrl} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-900">{v.name}</p>
          {v.handle && <p className="truncate text-xs text-zinc-500">{v.handle}</p>}
          <p className="truncate text-xs text-zinc-500">
            {v.subscribers} · {c.country || "—"}
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Views" value={v.views} />
        <Stat label="Vídeos" value={v.videoCount} />
        <Stat label="Engajamento" value={v.engagement} />
      </div>
      {v.avgViews !== null && <p className="mt-2 text-xs text-zinc-500">Views médios: {v.avgViews} · engajamento calculado pela Plataforma</p>}
      {!!c.topics?.length && (
        <div className="mt-2 flex flex-wrap gap-1">
          {c.topics.map((t) => (
            <Badge key={t} variant="outline">
              {t}
            </Badge>
          ))}
        </div>
      )}
    </Card>
  )
}

function ErrorBox({ err }: { err: NonNullable<Err> }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      <span className="font-mono text-xs">{err.code}</span>
      <p>{err.detail}</p>
      {err.action === "settings" && (
        <Link href="/settings" className="mt-1 inline-block underline">
          Ir para Configurações
        </Link>
      )}
    </div>
  )
}
