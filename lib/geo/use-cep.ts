"use client"
import { useCallback, useRef, useState } from "react"
import { applyCep, cepDigits, isCep, type CepPlace, type CepResult } from "@/lib/geo/cep"
import type { MessageKey } from "@/lib/i18n"

type CepStatus = "idle" | "searching" | "notFound" | "failed"

const MESSAGES: Record<Exclude<CepStatus, "idle">, MessageKey> = {
  searching: "address.cep.searching",
  notFound: "address.cep.notFound",
  failed: "address.cep.failed",
}

// Looks the address up once the typed CEP is complete. `fill` receives a
// function over the current address, so what was typed meanwhile stays. The
// lookup only helps: when it fails, the address is typed by hand.
export function useCep(fill: (update: <A extends CepPlace>(address: A) => A) => void) {
  const [status, setStatus] = useState<CepStatus>("idle")
  const latest = useRef("")
  const filled = useRef<CepPlace | null>(null)

  const search = useCallback(
    async (value: string) => {
      const cep = isCep(value) ? cepDigits(value) : ""
      if (cep && cep === latest.current) return
      latest.current = cep
      if (!cep) return setStatus("idle")
      setStatus("searching")
      try {
        const response = await fetch(`/api/cep/${cep}`)
        if (!response.ok) throw new Error(`cep ${response.status}`)
        const result = (await response.json()) as CepResult
        // Another CEP was typed meanwhile.
        if (latest.current !== cep) return
        if (!result.found) return setStatus("notFound")
        const previous = filled.current
        filled.current = result.place
        fill((address) => applyCep(address, result.place, previous))
        setStatus("idle")
      } catch {
        if (latest.current === cep) setStatus("failed")
      }
    },
    [fill]
  )

  return { search, message: status === "idle" ? null : MESSAGES[status] }
}
