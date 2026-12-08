"use client"
import { useCallback, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import { ApiError, type ApiContext } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"
import { useAdminRegistry } from "@/lib/stores/admin"

// The panel is an internal tool: its copy is pt-BR only.
const ADMIN_ERRORS: Record<string, string> = {
  admin_required: "Sua conta não é Admin da plataforma.",
  second_factor_required: "Rotas de Admin exigem segundo fator. Ative um autenticador na sua conta e entre de novo.",
  brand_address_taken: "Esse endereço já é ou já foi de uma Marca.",
  invalid_brand_name: "Nome da Marca inválido.",
  invalid_brand_address: "Endereço inválido: 3 a 63 letras, números e hífens.",
  brand_not_found: "Marca não encontrada.",
  unknown_plan: "Esse Plano não existe no identity.",
  unknown_module: "Módulo fora do catálogo.",
  plan_change_requires_confirmation: "A troca de Plano apaga ajustes manuais. Confirme para seguir.",
  unknown_reason: "Motivo de suspensão inválido.",
  terms_version_exists: "Essa versão dos termos já foi publicada. Publique outra.",
  invalid_terms_version: "Versão vazia ou URL que não é https absoluta.",
  invalid_coin_offer: "Nome (1 a 80), preço e moedas (mínimo 1) obrigatórios.",
  invalid_coin_price: "O preço mínimo é 1 moeda.",
  invalid_coin_adjustment: "Ajuste inválido: crédito exige validade futura; débito não leva validade.",
  reason_required: "Informe o motivo.",
  invalid_cpf: "CPF inválido.",
  route_not_found: "O gateway não conhece essa rota neste ambiente.",
}

export function useAdminError() {
  const { t } = useI18n()
  return useCallback((err: unknown) => {
    const code = err instanceof ApiError ? err.code : ""
    return ADMIN_ERRORS[code] ?? apiErrorMessage(t, err)
  }, [t])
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

// Picks a Marca the panel knows. A Marca created elsewhere enters through
// "Adicionar por id" on the Marcas tab.
export function BrandSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const brands = useAdminRegistry((s) => s.brands)
  return (
    <div className="space-y-1.5">
      <Label>Marca</Label>
      <Select value={value} onValueChange={(next) => onChange(typeof next === "string" ? next : "")}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={brands.length ? "Escolha a Marca" : "Nenhuma Marca no registro"}>
            {(id) => {
              const brand = brands.find((b) => b.id === id)
              return brand ? `${brand.name} (${brand.address})` : "Escolha a Marca"
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {brands.map((brand) => (
            <SelectItem key={brand.id} value={brand.id}>
              {brand.name} ({brand.address})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
}
