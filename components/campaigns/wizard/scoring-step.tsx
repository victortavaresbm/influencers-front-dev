"use client"

import { useEffect, useState } from "react"
import { QuestionTitle, Token } from "@/components/campaigns/wizard/wizard-chrome"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { apiErrorMessage } from "@/lib/api/errors"
import { listBrandScoringRules, type BrandScoringRule } from "@/lib/api/scoring"
import { useApi } from "@/lib/api/use-api"
import { everyOneViolation, modeOptions, newRule, ruleText, ruleValid, scoringRows, setRule, type ScoringRuleMode, type ScoringStepRow } from "@/lib/campaigns/scoring-step"
import { useI18n } from "@/lib/i18n"
import type { WizardDraft } from "@/lib/stores/campaigns"

const MODE_LABEL: Record<ScoringRuleMode, string> = { unidade: "Por unidade", fatia: "Por fatia" }

interface Loaded {
  marcaId: string | null
  table: BrandScoringRule[]
  error: unknown
}

function whole(value: string) {
  return value.trim() === "" ? Number.NaN : Number(value)
}

// A cleared field is NaN in memory and null after the draft is persisted.
function shown(value: number | undefined) {
  return typeof value === "number" && !Number.isNaN(value) ? value : ""
}

// The Pontuação step. The Tipos de fato come from the Marca's table at the
// time of the GET; reloading the page brings a newer one. The Regras save with
// the rest of the Campaign, so they share its version lock.
export function ScoringStep({ draft, onChange }: { draft: WizardDraft; onChange: (patch: WizardDraft) => void }) {
  const { t } = useI18n()
  const { signedIn, marcaId, request } = useApi()
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    listBrandScoringRules(request).then(
      (table) => {
        if (!cancelled) setLoaded({ marcaId, table, error: null })
      },
      (error: unknown) => {
        if (!cancelled) setLoaded({ marcaId, table: [], error })
      }
    )
    return () => {
      cancelled = true
    }
  }, [signedIn, marcaId, request])

  const current = loaded?.marcaId === marcaId ? loaded : null
  const change = (row: ScoringStepRow, rule: ScoringStepRow["rule"]) => onChange({ scoringRules: setRule(draft.scoringRules, row.key, rule) })

  let body: React.ReactNode
  if (!signedIn) {
    body = <p className="text-sm text-zinc-500">Entre com a conta da Marca para definir a pontuação desta Campanha.</p>
  } else if (!current) {
    body = <p className="text-sm text-zinc-500">Carregando a tabela de pontuação da Marca…</p>
  } else if (current.error !== null) {
    body = <p className="text-sm text-red-600">{apiErrorMessage(t, current.error)}</p>
  } else {
    body = (
      <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
        {scoringRows(current.table, draft.scoringRules).map((row) => (
          <li key={row.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <label className="flex min-w-56 flex-1 items-center gap-3 text-sm text-zinc-900">
              <Checkbox checked={Boolean(row.rule)} onCheckedChange={(checked) => change(row, checked === true ? newRule(row) : undefined)} />
              {row.name}
            </label>
            {row.rule ? (
              <RuleEditor row={row} onChange={(rule) => change(row, rule)} />
            ) : (
              <span className="text-sm text-zinc-500">{ruleText(row)}</span>
            )}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="space-y-5">
      <QuestionTitle>O que pontua nesta Campanha?</QuestionTitle>
      <p className="text-sm text-zinc-500">
        Marque um Tipo de fato para dar a ele uma Regra própria. Sem marcar, vale a tabela da Marca.
      </p>
      {body}
    </div>
  )
}

function RuleEditor({ row, onChange }: { row: ScoringStepRow; onChange: (rule: NonNullable<ScoringStepRow["rule"]>) => void }) {
  const rule = row.rule!
  return (
    <div className="flex flex-wrap items-center gap-2">
      {modeOptions(row).map((mode) => (
        <Token key={mode} selected={rule.mode === mode} onClick={() => rule.mode !== mode && onChange({ ...newRule(row, mode), points: rule.points })}>
          {MODE_LABEL[mode]}
        </Token>
      ))}
      <Input
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        aria-label={`Pontos — ${row.name}`}
        className="w-20 text-right tabular-nums"
        value={shown(rule.points)}
        onChange={(event) => onChange({ ...rule, points: whole(event.target.value) })}
      />
      {rule.mode === "fatia" ? (
        <>
          <span className="text-sm text-zinc-600">a cada</span>
          <Input
            type="number"
            min={1}
            max={row.everyOneOnly ? 1 : undefined}
            step={1}
            disabled={row.everyOneOnly}
            inputMode="numeric"
            aria-label={`Tamanho da fatia — ${row.name}`}
            className="w-24 text-right tabular-nums"
            value={shown(rule.every)}
            onChange={(event) => onChange({ ...rule, every: whole(event.target.value) })}
          />
        </>
      ) : (
        <span className="text-sm text-zinc-600">por unidade</span>
      )}
      {everyOneViolation(row) ? (
        <span className="flex w-full flex-wrap items-center gap-2 text-xs text-amber-700">
          Entrega personalizada só pontua a cada 1. Esta Regra tem fatia {shown(rule.every) || "vazia"}: ajuste para continuar pontuando.
          <button type="button" className="font-medium underline" onClick={() => onChange({ ...rule, every: 1 })}>
            Ajustar para 1
          </button>
        </span>
      ) : null}
      {!ruleValid(rule) ? <span className="w-full text-xs text-red-600">Use pontos inteiros de 0 para cima e uma fatia maior que 0.</span> : null}
    </div>
  )
}
