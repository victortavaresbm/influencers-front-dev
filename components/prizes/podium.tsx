"use client"

import { Medal, Trophy } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { claimDay } from "@/lib/scoring/delivery-claims"
import { formatBrl } from "@/lib/format"
import { PRIZE_KIND_KEY, PRIZE_STATUS_KEY, type BrandPrizeItemView, type PodiumPositionView, type PrizeItemView } from "@/lib/campaigns/prizes"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

// What the Prêmio is: the money, or the text the Marca wrote.
export function prizeLabel(item: PrizeItemView) {
  return item.kind === "CASH" ? formatBrl((item.amountCents ?? 0) / 100, 2) : (item.description ?? "")
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
}

// One Pódio position with the Prêmios of that position, as the server gave
// them. `renderItem` lets the Marca add who won and the delivery button.
export function PodiumList<I extends PrizeItemView>({
  podium,
  renderItem,
}: {
  podium: PodiumPositionView<I>[]
  renderItem: (item: I) => React.ReactNode
}) {
  const { t } = useI18n()
  return (
    <ol className="space-y-3">
      {podium.map((entry) => (
        <li key={entry.position} className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-900">
            {entry.position === 1 ? <Trophy size={16} className="text-amber-500" aria-hidden /> : <Medal size={16} className="text-zinc-400" aria-hidden />}
            {t("prizes.position", { pos: entry.position })}
          </div>
          <ul className="divide-y divide-zinc-100">{entry.items.map((item) => <li key={item.id} className="py-2 first:pt-0 last:pb-0">{renderItem(item)}</li>)}</ul>
        </li>
      ))}
    </ol>
  )
}

export function PrizeInfo({ item }: { item: PrizeItemView }) {
  const { t } = useI18n()
  return (
    <div className="min-w-0">
      <p className="text-xs text-zinc-500">{t(PRIZE_KIND_KEY[item.kind])}</p>
      <p className="break-words text-sm font-medium text-zinc-900">{prizeLabel(item)}</p>
    </div>
  )
}

export function PrizeStatusBadge({ item }: { item: PrizeItemView }) {
  const { t } = useI18n()
  const date = item.status === "DELIVERED" ? claimDay(item.deliveredAt ?? "") : ""
  return (
    <span className="flex flex-col items-end gap-0.5 text-right">
      <span
        className={cn(
          "rounded-full px-2.5 py-1 text-xs font-medium",
          item.status === "DELIVERED" ? "bg-emerald-50 text-emerald-700" : "bg-zinc-100 text-zinc-600",
        )}
      >
        {t(PRIZE_STATUS_KEY[item.status])}
      </span>
      {date ? <span className="text-xs text-zinc-500">{t("prizes.deliveredAt", { date })}</span> : null}
    </span>
  )
}

export function WinnerCell({ item }: { item: BrandPrizeItemView }) {
  return (
    <div className="flex items-center gap-2">
      <Avatar size="sm">
        {item.photoUrl ? <AvatarImage src={item.photoUrl} alt="" /> : null}
        <AvatarFallback>{item.named ? initials(item.creatorName) : "?"}</AvatarFallback>
      </Avatar>
      <span className={cn("text-sm", item.named ? "text-zinc-900" : "italic text-zinc-500")}>{item.creatorName}</span>
    </div>
  )
}
