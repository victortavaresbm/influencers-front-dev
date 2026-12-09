"use client"
import { useCallback, useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import { adminErrorMessage } from "@/lib/admin/errors"
import { listAdminBrands, type LeadStatus } from "@/lib/api/admin"
import type { ApiContext } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"
import { useAdminRegistry } from "@/lib/stores/admin"

export function useAdminError() {
  const { t } = useI18n()
  return useCallback((err: unknown) => adminErrorMessage(err) ?? apiErrorMessage(t, err), [t])
}

// Runs one admin call with a busy flag and a toast for the outcome. The call
// gets a global context (no Marca); a marca route sets its own.
export function useAdminAction() {
  const api = useApi()
  const errorMessage = useAdminError()
  const [busy, setBusy] = useState<string | null>(null)

  const run = useCallback(
    async <T,>(key: string, call: (ctx: ApiContext) => Promise<T>, success?: string): Promise<T | undefined> => {
      setBusy(key)
      try {
        const ctx = { baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "", token: await api.getToken(), marcaId: null }
        const result = await call(ctx)
        if (success) toast.add({ type: "success", title: success })
        return result
      } catch (err) {
        toast.add({ type: "error", title: errorMessage(err) })
        return undefined
      } finally {
        setBusy(null)
      }
    },
    [api, errorMessage]
  )

  return { run, busy, getToken: api.getToken }
}

export function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  )
}

export function Field({
  label,
  hint,
  invalid,
  className,
  ...input
}: React.ComponentProps<typeof Input> & { label: string; hint?: string; invalid?: boolean }) {
  return (
    <div className={className ? `space-y-1.5 ${className}` : "space-y-1.5"}>
      <Label htmlFor={input.id ?? input.name}>{label}</Label>
      <Input id={input.id ?? input.name} aria-invalid={invalid || undefined} {...input} />
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
    </div>
  )
}

type BrandOption = { id: string; label: string }

// Picks a Marca: the leads the gateway lists for the Admin plus the ones the
// registry holds (created here or added by id; those are not leads). A lead
// picked enters the registry with its id and name only, so the panels can
// patch it after each action.
export function BrandSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const registry = useAdminRegistry((s) => s.brands)
  const saveBrand = useAdminRegistry((s) => s.saveBrand)
  const { run } = useAdminAction()
  const [leads, setLeads] = useState<Awaited<ReturnType<typeof listAdminBrands>>>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let current = true
    void run("brands", (ctx) => listAdminBrands(ctx)).then((list) => {
      if (!current) return
      if (list) setLeads(list)
      setLoading(false)
    })
    return () => {
      current = false
    }
  }, [run])

  const known = new Set(registry.map((b) => b.id))
  const options: BrandOption[] = [
    ...registry.map((b) => ({ id: b.id, label: b.address ? `${b.name} (${b.address})` : b.name })),
    ...leads.filter((l) => !known.has(l.id)).map((l) => ({ id: l.id, label: `${l.name} (${LEAD_STATUS_LABELS[l.status]})` })),
  ]

  const pick = (id: string) => {
    const lead = leads.find((l) => l.id === id)
    if (lead && !known.has(id)) saveBrand({ id, name: lead.name, address: "", ownerEmail: "", plan: "", modules: [], suspended: false })
    onChange(id)
  }

  const placeholder = loading ? "Carregando Marcas…" : options.length ? "Escolha a Marca" : "Nenhuma Marca encontrada"

  return (
    <div className="space-y-1.5">
      <Label>Marca</Label>
      <Select value={value} onValueChange={(next) => pick(typeof next === "string" ? next : "")}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={placeholder}>{(id) => options.find((o) => o.id === id)?.label ?? placeholder}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  lead: "Lead",
  demo_requested: "Demo pedida",
  released: "Liberada",
  not_released: "Não liberada",
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
}
