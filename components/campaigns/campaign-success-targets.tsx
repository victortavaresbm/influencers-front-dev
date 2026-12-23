"use client"

import { useState } from "react"
import type { LucideIcon } from "lucide-react"
import {
  Bookmark,
  CircleCheck,
  ClipboardList,
  Clock,
  Download,
  Eye,
  Heart,
  Link,
  Link2,
  ListPlus,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  MousePointerClick,
  Phone,
  Play,
  Repeat2,
  Reply,
  Share2,
  ShoppingBag,
  SkipForward,
  SquareMousePointer,
  SquareUser,
  Ticket,
  Timer,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react"
import { SiInstagram, SiTiktok, SiYoutube } from "react-icons/si"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { NumberInput } from "@/components/ui/number-input"
import { Label } from "@/components/ui/label"
import type { CampaignType, SocialNetwork } from "@/lib/mock-data/campaigns"
import { SOCIAL_NETWORK_LABEL } from "@/lib/mock-data/campaigns"
import { campaignTypeByValue } from "@/lib/campaign-types"
import { estimateMetric, targetPosition, type EstimateInput } from "@/lib/campaigns/benchmarks"
import {
  SUCCESS_METRIC_GROUPS,
  formatSuccessTarget,
  metricsForNetworks,
  readSuccessTargets,
  suggestSuccessTargets,
  unitCaption,
  type CampaignSuccessTarget,
  type SuccessMetric,
  type SuccessMetricGroup,
  type SuccessMetricId,
} from "@/lib/success-metrics"
import { cn } from "@/lib/utils"

const GROUP_ICONS: Record<SuccessMetricGroup, LucideIcon> = {
  alcance: Eye,
  interacao: Heart,
  perfil: UserRound,
  conversao: MousePointerClick,
  vendas: ShoppingBag,
}

const METRIC_ICONS: Record<SuccessMetricId, LucideIcon> = {
  views: Eye,
  reach: Users,
  engaged_views: Play,
  crossposted_views: Share2,
  watch_time: Clock,
  avg_watch: Timer,
  completion: CircleCheck,
  skip_rate: SkipForward,
  likes: Heart,
  comments: MessageCircle,
  saves: Bookmark,
  shares: Share2,
  reposts: Repeat2,
  replies: Reply,
  interactions: MousePointerClick,
  playlist_adds: ListPlus,
  card_clicks: SquareMousePointer,
  follows: UserPlus,
  profile_visits: SquareUser,
  bio_link_clicks: Link,
  story_link_clicks: Link2,
  call_clicks: Phone,
  direction_clicks: MapPin,
  email_clicks: Mail,
  text_clicks: MessageSquare,
  app_download_clicks: Download,
  leads: ClipboardList,
  tracked_link_clicks: Link2,
  coupon_uses: Ticket,
  orders: ShoppingBag,
  revenue: ShoppingBag,
}

function metricNetworks(metric: SuccessMetric, networks: SocialNetwork[]) {
  const selected = networks.length === 0 ? null : new Set(networks)
  return metric.sources
    .map((source) => source.network)
    .filter((network, index, list) => list.indexOf(network) === index)
    .filter((network) => !selected || selected.has(network))
}

function NetworkMark({ network }: { network: SocialNetwork }) {
  if (network === "instagram") return <SiInstagram className="size-3" aria-hidden />
  if (network === "tiktok") return <SiTiktok className="size-3" aria-hidden />
  return <SiYoutube className="size-3" aria-hidden />
}

const MISSING_TEXT = {
  tiers: "Escolha o porte dos creators para ver a faixa esperada.",
  creators: "Informe quantos creators você espera para ver a faixa esperada.",
  ticket: "Informe o ticket médio para ver a faixa esperada.",
}

function TargetReference({ metric, target, input }: { metric: SuccessMetric; target: number; input: EstimateInput }) {
  const estimate = estimateMetric(metric.id, input)
  if (estimate.status === "none") return null
  if (estimate.status === "missing") return <p className="text-xs text-zinc-500">{MISSING_TEXT[estimate.missing]}</p>
  const { low, high } = estimate.range
  const position = target > 0 ? targetPosition(target, estimate.range) : "inside"
  const range = `${formatSuccessTarget(metric, low) === "A definir" ? "0" : formatSuccessTarget(metric, low)} e ${formatSuccessTarget(metric, high)}`
  return (
    <div className="space-y-1 text-xs leading-relaxed">
      <p className="text-zinc-600">
        Com a configuração atual, o esperado fica entre <span className="font-semibold text-zinc-900">{range}</span>
        {estimate.basis === "assumption" ? " (estimativa aproximada)" : ""}.
      </p>
      {position === "above" && metric.direction === "min" ? (
        <p role="status" className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-950">
          Meta acima do que esta configuração costuma entregar. Para chegar lá, aumente creators ou posts, ou reduza a meta.
        </p>
      ) : null}
      {position === "below" && metric.direction === "min" ? <p className="text-zinc-500">Meta abaixo do esperado: dá para pedir mais.</p> : null}
    </div>
  )
}

export function CampaignSuccessTargets({
  networks,
  type,
  value,
  onChange,
  showHeading = true,
  groups,
  config,
}: {
  networks: SocialNetwork[]
  type?: CampaignType
  value?: { metric: string; target: number }[]
  onChange: (value: CampaignSuccessTarget[]) => void
  showHeading?: boolean
  groups?: SuccessMetricGroup[]
  /** With it, each chosen metric shows the range the Campaign may expect. */
  config?: { tiers: string[]; creators?: number; posts: { min: number; max: number } }
}) {
  // Only feeds the estimate: neither is part of the Campaign.
  const [creators, setCreators] = useState(config?.creators)
  const [averageTicket, setAverageTicket] = useState<number>()
  const selected = new Map(readSuccessTargets(value).map((item) => [item.metric, item.target]))
  const visible = metricsForNetworks(networks)
  const typeLabel = type ? campaignTypeByValue(type)?.label : undefined

  const write = (next: Map<SuccessMetricId, number>) => {
    const hidden = readSuccessTargets(value).filter((item) => !visible.some((metric) => metric.id === item.metric))
    onChange([
      ...hidden,
      ...visible.flatMap((metric) => {
        if (!next.has(metric.id)) return []
        return [{ metric: metric.id, target: next.get(metric.id) ?? 0 }]
      }),
    ])
  }

  const toggle = (id: SuccessMetricId, checked: boolean) => {
    const next = new Map(selected)
    if (checked) next.set(id, next.get(id) ?? 0)
    else next.delete(id)
    write(next)
  }

  const setTarget = (id: SuccessMetricId, target: number | undefined) => {
    const next = new Map(selected)
    next.set(id, target ?? 0)
    write(next)
  }

  const applySuggestion = () => {
    if (!type) return
    const next = new Map(selected)
    for (const item of suggestSuccessTargets(type, networks)) {
      if (!next.has(item.metric)) next.set(item.metric, 0)
    }
    write(next)
  }

  return (
    <div>
      <div className={cn("flex flex-wrap items-center gap-2", showHeading ? "mb-1 justify-between" : "mb-3 justify-end")}>
        {showHeading && <Label>Metas de sucesso</Label>}
        {typeLabel && (
          <Button type="button" variant="outline" size="sm" onClick={applySuggestion}>
            Usar sugestão de {typeLabel}
          </Button>
        )}
      </div>
      {showHeading && (
        <p className="mb-3 text-xs leading-relaxed text-zinc-500">
          Marque os eventos oficiais de Instagram, TikTok e YouTube e coloque o número da campanha.
        </p>
      )}
      {networks.length === 0 && (
        <p className="mb-3 text-xs leading-relaxed text-zinc-500">
          Escolha as redes no formato para ver só o que elas medem.
        </p>
      )}
      {config ? (
        <div className="mb-4 space-y-3 rounded-xl border border-zinc-200 bg-white p-3">
          <div>
            <p className="text-sm font-medium text-zinc-900">Quanto dá para esperar</p>
            <p className="text-xs leading-relaxed text-zinc-500">
              Marque uma meta para ver a faixa esperada pelo porte, pelas redes, pela quantidade de posts e de creators.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="estimate-creators">Creators esperados</Label>
              <NumberInput id="estimate-creators" className="w-36" placeholder="Ex.: 10" value={creators} onValue={setCreators} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="estimate-ticket">Ticket médio (R$)</Label>
              <NumberInput id="estimate-ticket" className="w-36" placeholder="Ex.: 150" value={averageTicket} onValue={setAverageTicket} />
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-400">
            Referência de mercado, não promessa nem histórico das suas campanhas. Curtidas:{" "}
            <a href="https://iqfluence.io/public/industry-reports/influencer-engagement-rate-benchmarks-2026-what-good-looks-like-across-different-creators" target="_blank" rel="noreferrer" className="underline">IQFluence</a>
            . Alcance:{" "}
            <a href="https://www.socialinsider.io/blog/instagram-reels-statistics/" target="_blank" rel="noreferrer" className="underline">Socialinsider</a>
            , taxa do Instagram aplicada também às outras redes. Cliques (1% a 2,5% do alcance) e pedidos (1% a 3% dos cliques) são suposições.
          </p>
        </div>
      ) : null}
      <div className="space-y-5">
        {SUCCESS_METRIC_GROUPS.filter((group) => !groups || groups.includes(group.id)).map((group) => {
          const metrics = visible.filter((metric) => metric.group === group.id)
          if (metrics.length === 0) return null
          const GroupIcon = GROUP_ICONS[group.id]
          return (
            <div key={group.id}>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-zinc-500">
                <GroupIcon className="size-3.5" />
                {group.label}
              </p>
              <div className="space-y-2">
                {metrics.map((metric) => {
                  const checked = selected.has(metric.id)
                  const target = selected.get(metric.id) ?? 0
                  const Icon = METRIC_ICONS[metric.id]
                  const shownNetworks = metricNetworks(metric, networks)
                  return (
                    <div
                      key={metric.id}
                      data-ai-option={metric.id}
                      className={cn(
                        "rounded-xl border p-3",
                        checked ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 bg-white",
                      )}
                    >
                      <div className="flex items-start gap-3">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                        <Checkbox
                          className="mt-2"
                          checked={checked}
                          onCheckedChange={(next) => toggle(metric.id, next === true)}
                          aria-label={metric.label}
                        />
                        <span
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-lg",
                            checked ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-500",
                          )}
                        >
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-sm font-semibold text-zinc-900">{metric.label}</span>
                            <span className="inline-flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                              {shownNetworks.length === 0 ? (
                                <span>Medido pela Plataforma</span>
                              ) : (
                                shownNetworks.map((network) => (
                                  <span key={network} className="inline-flex items-center gap-1">
                                    <NetworkMark network={network} />
                                    {SOCIAL_NETWORK_LABEL[network]}
                                  </span>
                                ))
                              )}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-zinc-500">{metric.description}</span>
                        </span>
                      </label>
                      {checked && (
                        <span className="w-28 shrink-0">
                          <NumberInput
                            value={target || undefined}
                            placeholder="0"
                            aria-label={`${unitCaption(metric)} de ${metric.label}`}
                            onValue={(next) => setTarget(metric.id, next !== undefined && metric.unit === "percent" ? Math.min(100, next) : next)}
                          />
                          <span className="mt-1 block text-[11px] text-zinc-400">{unitCaption(metric)}</span>
                        </span>
                      )}
                      </div>
                      {checked && config ? (
                        <div className="mt-2 pl-7">
                          <TargetReference
                            metric={metric}
                            target={target}
                            input={{ tiers: config.tiers, networks, creators, posts: config.posts, averageTicket }}
                          />
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
