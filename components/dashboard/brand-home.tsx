"use client"

import { useMemo, type CSSProperties } from "react"
import Link from "next/link"
import {
  ArrowUpRight,
  BadgeCheck,
  Clapperboard,
  Mail,
  Send,
  UserRoundPlus,
  UserRoundX,
  type LucideIcon,
} from "lucide-react"
import { PlatformBanner } from "@/components/dashboard/platform-banner"
import { useDashboardData } from "@/components/dashboard/dashboard-data"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "cn"
import { useI18n } from "@/lib/i18n"
import { isSocialNetwork, SOCIAL_NETWORK_LABEL } from "@/lib/mock-data/campaigns"
import { catalogFor, defaultConfig, postsFor } from "@/lib/mock-data/tracking"
import {
  formatNotificationTime,
  notificationsForUser,
  type NotificationKind,
} from "@/lib/notifications"
import { useAuthStore } from "@/lib/stores/auth"
import { useCampaignStore } from "@/lib/stores/campaigns"
import { localeToLang } from "@/lib/stores/preferences"

const ACTIVITY_ICONS: Record<NotificationKind, LucideIcon> = {
  application: UserRoundPlus,
  delivered: Clapperboard,
  invite: Mail,
  selected: BadgeCheck,
  declined: UserRoundX,
  submitted: Send,
  approved: BadgeCheck,
}

function compact(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(value)
}

function money(value: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "BRL",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value)
}

export function BrandHome() {
  const { t, locale } = useI18n()
  const lang = localeToLang(locale)
  const user = useAuthStore((state) => state.user)
  const campaigns = useCampaignStore((state) => state.campaigns)
  const data = useDashboardData()

  const posts = useMemo(() => {
    if (!user?.organizationId) return []
    const catalog = catalogFor(user.organizationId)
    return postsFor([catalog.own.id], defaultConfig(user.organizationId)).slice(0, 4)
  }, [user?.organizationId])

  const activity = useMemo(
    () => (user ? notificationsForUser(user, campaigns).slice(0, 6) : []),
    [campaigns, user],
  )

  const ranking = useMemo(
    () => [...data.ranking].sort((a, b) => b.revenue - a.revenue).slice(0, 3),
    [data.ranking],
  )
  const topRevenue = ranking[0]?.revenue ?? 0

  // KPIs secundários empilhados — divisores de 1px no lugar de cartões iguais.
  const secondaryKpis = [
    {
      label: t("dashboard.activeCampaigns"),
      value: String(data.activeCampaigns.length),
      hint: t("dashboard.totalCount", { count: data.orgCampaigns.length }),
      href: "/campaigns",
      live: data.activeCampaigns.length > 0,
    },
    {
      label: t("dashboard.creatorsInBase"),
      value: compact(data.creatorsCount, lang),
      hint: t("home.creatorsHint"),
      href: "/crm",
      live: false,
    },
    {
      label: t("dashboard.totalReach"),
      value: compact(data.totalReach, lang),
      hint: t("home.reachHint"),
      href: "/monitoring",
      live: false,
    },
  ]

  return (
    <div className="flex flex-col gap-6 p-6">
      <PlatformBanner />

      {/* Faixa-herói assimétrica: receita em destaque (acento) + KPIs empilhados. */}
      <section className="grid items-stretch gap-4 lg:grid-cols-5">
        <div
          className="podium-card relative flex flex-col justify-between gap-6 overflow-hidden rounded-xl bg-primary p-6 text-primary-foreground lg:col-span-3"
          style={{ "--podium-delay": "0ms" } as CSSProperties}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-primary-foreground/60">
                {t("dashboard.revenueGenerated")}
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold tracking-tighter tabular-nums sm:text-5xl">
                {money(data.totalRevenue, lang)}
              </p>
            </div>
            {data.roi !== undefined ? (
              <span className="shrink-0 rounded-full bg-primary-foreground/10 px-2.5 py-1 text-xs font-medium tabular-nums">
                {t("home.roiHint", { value: data.roi })}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <p className="max-w-[28ch] text-sm text-primary-foreground/70">
              {t("home.revenueHint")}
              {" · "}
              <span className="font-mono tabular-nums">{money(data.totalSpend, lang)}</span>{" "}
              {t("dashboard.totalInvestment").toLowerCase()}
            </p>
            <Button type="button" variant="secondary" size="sm" render={<Link href="/financial" />}>
              {t("dashboard.seeAll")}
              <ArrowUpRight data-icon="inline-end" />
            </Button>
          </div>
        </div>

        <ul
          className="podium-card flex flex-col divide-y divide-foreground/10 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 lg:col-span-2"
          style={{ "--podium-delay": "90ms" } as CSSProperties}
        >
          {secondaryKpis.map((kpi) => (
            <li key={kpi.label}>
              <Link
                href={kpi.href}
                className="group flex items-center justify-between gap-3 px-4 py-4 outline-none transition-colors hover:bg-muted focus-visible:bg-muted"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {kpi.label}
                    </p>
                    {kpi.live ? (
                      <span className="live-dot inline-block size-1.5 rounded-full bg-emerald-500" aria-hidden />
                    ) : null}
                  </div>
                  <p className="mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums">{kpi.value}</p>
                </div>
                <div className="flex items-center gap-2">
                  <p className="hidden max-w-[12ch] text-right text-xs text-muted-foreground sm:block">{kpi.hint}</p>
                  <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <Card
          className="podium-card lg:col-span-3"
          style={{ "--podium-delay": "160ms" } as CSSProperties}
        >
          <CardHeader>
            <CardTitle>{t("home.posts")}</CardTitle>
            <CardDescription>{t("home.postsHelp")}</CardDescription>
          </CardHeader>
          <CardContent>
            {posts.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("home.postsEmpty")}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {posts.map((post) => (
                  <article
                    key={post.id}
                    className="site-lift overflow-hidden rounded-lg ring-1 ring-foreground/10"
                  >
                    <img src={post.image} alt="" className="aspect-[4/3] w-full object-cover" />
                    <div className="flex flex-col gap-2 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium">{post.creatorName}</p>
                        <Badge variant="outline">
                          {isSocialNetwork(post.network) ? SOCIAL_NETWORK_LABEL[post.network] : post.network}
                        </Badge>
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{post.caption}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatNotificationTime(post.publishedAt, lang)}
                        {" · "}
                        <span className="font-mono tabular-nums">
                          {t("home.reachValue", { value: compact(post.reach, lang) })}
                        </span>
                        {post.sponsored ? ` · ${t("home.sponsored")}` : ""}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
            <div className="mt-4 flex justify-end">
              <Button type="button" variant="outline" size="sm" render={<Link href="/monitoring" />}>
                {t("home.seeMonitoring")}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card
          className="podium-card lg:col-span-2"
          style={{ "--podium-delay": "230ms" } as CSSProperties}
        >
          <CardHeader>
            <CardTitle>{t("home.activity")}</CardTitle>
            <CardDescription>{t("home.activityHelp")}</CardDescription>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("home.activityEmpty")}</p>
            ) : (
              <ul className="flex flex-col">
                {activity.map((item) => {
                  const Icon = ACTIVITY_ICONS[item.kind]
                  return (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        className="flex gap-3 rounded-lg px-2 py-2.5 outline-none hover:bg-muted focus-visible:bg-muted"
                      >
                        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-3">
                            <span className="truncate text-sm font-medium">{t(item.titleKey)}</span>
                            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                              {formatNotificationTime(item.createdAt, lang)}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{t(item.bodyKey, item.vars)}</span>
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Ranking real — pódio com brilho perpétuo e barras de score animadas. */}
      {ranking.length > 0 ? (
        <Card className="podium-card" style={{ "--podium-delay": "300ms" } as CSSProperties}>
          <CardHeader>
            <CardTitle>{t("dashboard.rankingTitle")}</CardTitle>
            <CardDescription>{t("dashboard.rankingSub")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y divide-foreground/10">
              {ranking.map((influencer, index) => {
                const pct = topRevenue > 0 ? Math.max(6, Math.round((influencer.revenue / topRevenue) * 100)) : 0
                const medal = index === 0 ? "medal-1" : index === 1 ? "medal-2" : index === 2 ? "medal-3" : ""
                return (
                  <li
                    key={influencer.id}
                    className="rank-row flex items-center gap-3 py-3"
                    style={{ "--rank-delay": `${index * 90}ms` } as CSSProperties}
                  >
                    <span className={cn("w-5 shrink-0 text-center font-mono text-sm font-bold tabular-nums", medal)}>
                      {index + 1}
                    </span>
                    <div className="relative size-9 shrink-0">
                      <div className="flex size-9 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                        {influencer.avatar}
                      </div>
                      {influencer.photo ? (
                        <img
                          src={influencer.photo}
                          alt=""
                          className="absolute inset-0 size-9 rounded-full object-cover"
                          onError={(event) => {
                            event.currentTarget.style.display = "none"
                          }}
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="flex min-w-0 items-center gap-1 text-sm font-medium">
                          <span className="truncate">{influencer.name}</span>
                          {influencer.instagramVerified ? (
                            <BadgeCheck className="size-3.5 shrink-0 text-muted-foreground" />
                          ) : null}
                        </p>
                        <p className="shrink-0 font-mono text-sm font-semibold tabular-nums">
                          {money(influencer.revenue, lang)}
                        </p>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className="score-bar h-full rounded-full bg-foreground/80"
                            style={{ "--bar-target": `${pct}%`, "--rank-delay": `${index * 90}ms` } as CSSProperties}
                          />
                        </div>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                          {influencer.coupon ?? t("dashboard.noCoupon")}
                        </span>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
            <div className="mt-4 flex justify-end">
              <Button type="button" variant="outline" size="sm" render={<Link href="/crm" />}>
                {t("dashboard.seeAll")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
