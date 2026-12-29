"use client"
import { useCallback, useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import { adminErrorMessage } from "@/lib/admin/errors"
import { ADMIN_BRAND_SEARCH_MAX, adminApi, type AdminBrandItem, type AdminBrandPage, type BrandStatus } from "@/lib/api/admin"
import { meContext, type ApiContext } from "@/lib/api/client"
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

// Waits for the Admin to stop typing before asking the gateway.
const SEARCH_DELAY_MS = 300
const BRAND_PAGE = 50

function brandLabel(brand: Pick<AdminBrandItem, "name" | "address" | "leadStatus">) {
  const details = [brand.address, brand.leadStatus && LEAD_STATUS_LABELS[brand.leadStatus]].filter(Boolean).join(" · ")
  return details ? `${brand.name} (${details})` : brand.name
}

// Picks any Marca on the platform: searches GET /v1/identity/admin/brands by
// name or address. The Marca picked enters the registry with its Plan,
// Modules and suspension, so the panels act on it and patch it after each
// action.
export function BrandSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { getToken } = useAdminAction()
  const errorMessage = useAdminError()
  const registry = useAdminRegistry((s) => s.brands)
  const saveBrand = useAdminRegistry((s) => s.saveBrand)
  const [query, setQuery] = useState("")
  const [page, setPage] = useState<AdminBrandPage>({ brands: [] })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let current = true
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const ctx = await meContext(getToken)
        const next = await adminApi.listBrands(ctx, { q: query, limit: BRAND_PAGE })
        if (current) setPage(next)
      } catch (err) {
        if (current) toast.add({ type: "error", title: errorMessage(err) })
      } finally {
        if (current) setLoading(false)
      }
    }, SEARCH_DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query, getToken, errorMessage])

  const pick = (id: string) => {
    const brand = page.brands.find((b) => b.id === id)
    if (brand) {
      const { name, address, plan, modules, suspended, leadStatus } = brand
      saveBrand({ id, name, address, plan, modules, suspended, leadStatus, ownerEmail: registry.find((b) => b.id === id)?.ownerEmail ?? "" })
    }
    onChange(id)
  }

  // The Marca picked may fall out of a later search: the registry names it.
  const selected = page.brands.find((b) => b.id === value) ?? registry.find((b) => b.id === value)
  const placeholder = loading ? "Buscando Marcas…" : page.brands.length ? "Escolha a Marca" : "Nenhuma Marca encontrada"

  return (
    <div className="space-y-1.5">
      <Label htmlFor="brand-search">Marca</Label>
      <Input
        id="brand-search"
        type="search"
        placeholder="Buscar por nome ou endereço"
        maxLength={ADMIN_BRAND_SEARCH_MAX}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <Select value={value} onValueChange={(next) => pick(typeof next === "string" ? next : "")}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={placeholder}>{() => (selected ? brandLabel(selected) : placeholder)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {page.brands.map((brand) => (
            <SelectItem key={brand.id} value={brand.id}>
              {brandLabel(brand)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {page.nextCursor && <p className="text-xs text-zinc-500">Mostrando as {BRAND_PAGE} mais recentes. Refine a busca para achar outras.</p>}
    </div>
  )
}

export const LEAD_STATUS_LABELS: Record<BrandStatus, string> = {
  lead: "Lead",
  demo_requested: "Demo pedida",
  released: "Liberada",
  not_released: "Não liberada",
  awaiting_release: "Aguardando liberação",
}

// "11222333000181" → "11.222.333/0001-81"
export function formatCnpj(cnpj: string) {
  return cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
}
