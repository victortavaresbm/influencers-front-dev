"use client"

import { Plus, X } from "lucide-react"
import { QuestionTitle, Token } from "@/components/campaigns/wizard/wizard-chrome"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  MAX_DESCRIPTION,
  MAX_POSITIONS,
  MAX_PRIZES,
  PRIZE_KINDS,
  addPrize,
  changeKind,
  prizeValid,
  removePrize,
  resizePodium,
  setPrize,
  type PodiumPrize,
} from "@/lib/campaigns/podium-step"
import type { WizardDraft } from "@/lib/stores/campaigns"

// A cleared field is NaN-free: absent in memory, so the input shows empty.
function amountOf(value: string): number | undefined {
  if (value.trim() === "") return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

// The Pódio step: how many positions the Campaign awards and the Prêmios of
// each. The Pódio saves with the rest of the Campaign, so it shares its
// version lock; the step is read-only while RUNNING (the page disables it).
export function PodiumStep({ draft, onChange }: { draft: WizardDraft; onChange: (patch: WizardDraft) => void }) {
  const podium = draft.podium ?? []
  const noEnd = podium.length > 0 && (!draft.endDate || draft.endDateNotApplicable === true)
  const set = (next: typeof podium) => onChange({ podium: next })

  return (
    <div className="space-y-5">
      <QuestionTitle>Quem ganha no fim da Campanha?</QuestionTitle>
      <p className="text-sm text-zinc-500">
        Escolha quantas posições do Ranking recebem Prêmio e o que cada uma ganha. Sem posições, a Campanha não tem Pódio.
      </p>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Posições premiadas">
        {Array.from({ length: MAX_POSITIONS + 1 }, (_, count) => (
          <Token key={count} selected={podium.length === count} onClick={() => podium.length !== count && set(resizePodium(podium, count))}>
            {count === 0 ? "Sem Pódio" : `${count}`}
          </Token>
        ))}
      </div>
      {noEnd ? (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          O Ranking fecha na data de fim: defina uma na etapa Identificação para publicar a Campanha com Pódio.
        </p>
      ) : null}
      {podium.length > 0 ? (
        <p className="text-sm text-zinc-500">Cancelar a Campanha não premia ninguém.</p>
      ) : null}
      <ol className="space-y-4">
        {podium.map((item) => (
          <li key={item.position} className="space-y-3 rounded-xl border border-zinc-200 p-4">
            <p className="text-sm font-medium text-zinc-900">{item.position}º lugar</p>
            {item.prizes.map((prize, index) => (
              <PrizeRow
                key={index}
                label={`${item.position}º lugar, Prêmio ${index + 1}`}
                prize={prize}
                canRemove={item.prizes.length > 1}
                onChange={(next) => set(setPrize(podium, item.position, index, next))}
                onRemove={() => set(removePrize(podium, item.position, index))}
              />
            ))}
            {item.prizes.length < MAX_PRIZES ? (
              <Button type="button" variant="outline" size="sm" onClick={() => set(addPrize(podium, item.position))}>
                <Plus className="size-4" />
                Adicionar Prêmio
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  )
}

function PrizeRow({
  label,
  prize,
  canRemove,
  onChange,
  onRemove,
}: {
  label: string
  prize: PodiumPrize
  canRemove: boolean
  onChange: (prize: PodiumPrize) => void
  onRemove: () => void
}) {
  return (
    <div className="space-y-2 rounded-lg bg-zinc-50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        {PRIZE_KINDS.map((kind) => (
          <Token key={kind.id} selected={prize.kind === kind.id} onClick={() => onChange(changeKind(prize, kind.id))}>
            {kind.label}
          </Token>
        ))}
        {canRemove ? (
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover ${label}`} className="ml-auto" onClick={onRemove}>
            <X className="size-4" />
          </Button>
        ) : null}
      </div>
      {prize.kind === "dinheiro" ? (
        <div className="flex items-center gap-2">
          <span className="text-sm text-zinc-600">R$</span>
          <Input
            type="number"
            min={0}
            step={0.01}
            inputMode="decimal"
            aria-label={`Valor — ${label}`}
            className="w-32 text-right tabular-nums"
            value={prize.amount ?? ""}
            onChange={(event) => onChange({ kind: "dinheiro", amount: amountOf(event.target.value) })}
          />
        </div>
      ) : (
        <Input
          aria-label={`Descrição — ${label}`}
          maxLength={MAX_DESCRIPTION}
          placeholder={prize.kind === "fisico" ? "Ex.: Kit de produtos da marca" : "Ex.: 1 ano de assinatura do curso"}
          value={prize.description ?? ""}
          onChange={(event) => onChange({ kind: prize.kind, description: event.target.value })}
        />
      )}
      {!prizeValid(prize) ? (
        <p className="text-xs text-red-600">
          {prize.kind === "dinheiro" ? "Informe um valor maior que 0." : "Descreva o Prêmio (até 200 caracteres)."}
        </p>
      ) : null}
    </div>
  )
}
