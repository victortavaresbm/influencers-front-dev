"use client"

import type { ComponentProps } from "react"
import { Input } from "@/components/ui/input"

// Whole numbers with the thousands separator: 800000 reads as 800.000.
export function NumberInput({
  value,
  onValue,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & { value?: number; onValue: (value: number | undefined) => void }) {
  return (
    <Input
      {...props}
      type="text"
      inputMode="numeric"
      value={value === undefined ? "" : value.toLocaleString("pt-BR")}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "").slice(0, 12)
        onValue(digits ? Number(digits) : undefined)
      }}
    />
  )
}
