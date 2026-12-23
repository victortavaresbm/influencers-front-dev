"use client"

import { useState, type ReactNode } from "react"
import { Checkbox } from "@/components/ui/checkbox"
import { NumberInput } from "@/components/ui/number-input"
import { isFree, isInverted, quantityRange } from "@/lib/campaigns/format-quantity"
import type { FormatQuantity } from "@/lib/mock-data/campaigns"

const MAX = 50
const upTo = (value: number | undefined) => (value === undefined ? undefined : Math.min(MAX, value))

export function FormatQuantityRow({
  item,
  label,
  icon,
  onChange,
}: {
  item: FormatQuantity
  label: string
  icon: ReactNode
  onChange: (item: FormatQuantity) => void
}) {
  const range = quantityRange(item)
  // Emptying a field to type another number must not turn the format free.
  const [typing, setTyping] = useState(false)
  const free = isFree(range) && !typing
  const set = (min: number | undefined, max: number | undefined) => onChange({ format: item.format, minQuantity: min, maxQuantity: max })
  const type = (min: number | undefined, max: number | undefined) => {
    setTyping(true)
    set(min, max)
  }
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        {icon}
        <span className="w-24">{label}</span>
        {free ? (
          <span className="text-zinc-500">O creator decide quantos posts faz</span>
        ) : (
          <>
            <span className="text-zinc-500">de</span>
            <NumberInput aria-label={`Mínimo de ${label}`} placeholder="mín." className="h-8 w-20 rounded-full text-center" value={range.min} onValue={(min) => type(upTo(min), range.max)} />
            <span className="text-zinc-500">a</span>
            <NumberInput aria-label={`Máximo de ${label}`} placeholder="máx." className="h-8 w-20 rounded-full text-center" value={range.max} onValue={(max) => type(range.min, upTo(max))} />
          </>
        )}
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-zinc-700">
          <Checkbox checked={free} onCheckedChange={(checked) => {
            setTyping(false)
            if (checked === true) set(undefined, undefined)
            else set(1, 1)
          }} />
          Livre
        </label>
      </div>
      {isInverted(range) ? <p role="alert" className="text-xs text-red-600">O mínimo é maior que o máximo.</p> : null}
    </div>
  )
}
