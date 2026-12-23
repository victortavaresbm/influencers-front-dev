import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { engagementRows, engagementWarnings, suggestedMinimum } from "@/lib/campaigns/benchmarks"
import { ENGAGEMENT_MIN_OPTIONS } from "@/lib/campaigns/shape"
import { SOCIAL_NETWORK_LABEL, type SocialNetwork } from "@/lib/mock-data/campaigns"

const percent = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`

// Bigger profiles engage less: without this the Marca always picks the maximum.
export function EngagementHint({
  minimum,
  tiers,
  networks,
  onPick,
}: {
  minimum?: number
  tiers: string[]
  networks: SocialNetwork[]
  onPick: (value: number) => void
}) {
  const rows = engagementRows(tiers, networks)
  if (rows.length === 0) {
    return <p className="text-xs text-zinc-500">Escolha a rede e o porte para ver o engajamento normal desses perfis.</p>
  }
  const warnings = engagementWarnings(minimum, tiers, networks)
  const suggested = suggestedMinimum(ENGAGEMENT_MIN_OPTIONS.map((option) => option.value), tiers, networks)
  return (
    <div className="max-w-xl space-y-3 rounded-xl border border-zinc-200 bg-white p-3 text-sm">
      <div>
        <p className="font-medium text-zinc-900">Quanto esses perfis costumam engajar</p>
        <p className="text-xs text-zinc-500">Quanto maior o perfil, menor o engajamento. Um mínimo alto demais deixa a campanha sem creators.</p>
      </div>
      <ul className="space-y-1.5">
        {rows.map((row) => (
          <li key={`${row.tier}-${row.network}`} className="flex flex-wrap items-baseline justify-between gap-x-4 text-zinc-700">
            <span>{row.tierLabel} no {SOCIAL_NETWORK_LABEL[row.network]}</span>
            <span className="tabular-nums">
              de {percent(row.low)} a {percent(row.high)} <span className="text-xs text-zinc-500">(metade passa de {percent(row.median)})</span>
            </span>
          </li>
        ))}
      </ul>
      {warnings.length > 0 ? (
        <div role="status" className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Com mínimo de {percent(minimum ?? 0)}, mais de {warnings[0].outOfTen} em cada 10 perfis {warnings[0].tierLabel} no {SOCIAL_NETWORK_LABEL[warnings[0].network]} ficam de fora
            {warnings.length > 1 ? ", e outras combinações também" : ""}.
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-zinc-400">
          Referência de mercado:{" "}
          <a
            href="https://iqfluence.io/public/industry-reports/influencer-engagement-rate-benchmarks-2026-what-good-looks-like-across-different-creators"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            IQFluence, set. 2026
          </a>
          . Curtidas e comentários por seguidor.
        </p>
        {suggested !== null && suggested !== minimum ? (
          <Button type="button" variant="outline" size="sm" onClick={() => onPick(suggested)}>
            Usar {percent(suggested)}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
