"use client"
import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { Field, formatCnpj, useAdminAction, useAdminError } from "@/components/admin/admin-ui"
import { LEGAL_NAME_MAX, adminApi, billingForm, type BillingField, type BillingForm } from "@/lib/api/admin"
import { meContext } from "@/lib/api/client"

// The billing setup of a Marca as a form, filled with what the finance already
// has. A null id reads nothing. The values stay in this state only.
export function useBillingSetup(brandId: string | null) {
  const { getToken } = useAdminAction()
  const errorMessage = useAdminError()
  const [form, setForm] = useState<BillingForm | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!brandId) return
    let current = true
    const load = async () => {
      try {
        const setup = await adminApi.getBillingSetup(await meContext(getToken), brandId)
        // A later run (a new token getter) never overwrites what was typed.
        if (current) setForm((typed) => typed ?? billingForm(setup))
      } catch (err) {
        if (!current) return
        setFailed(true)
        toast.add({ type: "error", title: errorMessage(err) })
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [brandId, attempt, getToken, errorMessage])

  const change = useCallback((field: keyof BillingForm, value: string) => {
    setForm((current) => current && { ...current, [field]: value })
  }, [])

  const retry = () => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }

  return { form, failed, change, retry }
}

export function BillingSetupFields({
  billing: { form, failed, retry },
  cnpj,
  invalid,
  onChange,
  onCnpjChange,
}: {
  billing: ReturnType<typeof useBillingSetup>
  cnpj: string
  invalid: BillingField[]
  onCnpjChange: (value: string) => void
  // `marked` is the request field this input answers for.
  onChange: (field: keyof BillingForm, value: string, marked: BillingField) => void
}) {
  if (!form) {
    return failed ? (
      <div className="flex items-center gap-2 text-sm text-zinc-500">
        Não deu para ler a cobrança.
        <Button variant="outline" size="sm" onClick={retry}>
          Tentar de novo
        </Button>
      </div>
    ) : (
      <p className="text-sm text-zinc-500">Carregando a cobrança…</p>
    )
  }

  const bind = (field: keyof BillingForm, marked: BillingField) => ({
    value: form[field],
    invalid: invalid.includes(marked),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(field, e.target.value, marked),
  })

  return (
    <div className="space-y-3">
      <Field id="billing-amount" label="Assinatura mensal (R$)" inputMode="decimal" placeholder="1.234,56" {...bind("amount", "amountCents")} />
      <Field id="billing-fee" label="Taxa da Plataforma (%)" inputMode="decimal" placeholder="10,5" {...bind("feePercent", "platformFeeRate")} />
      <Field id="billing-start" label="Início da cobrança" type="date" min="2000-01-01" max="2100-12-31" {...bind("billingStartsOn", "billingStartsOn")} />
      <Field
        id="billing-cnpj"
        label="CNPJ"
        hint="Vem do cadastro. Mudar aqui corrige o cadastro e a cobrança."
        maxLength={18}
        invalid={invalid.includes("cnpj")}
        value={formatCnpj(cnpj)}
        onChange={(e) => onCnpjChange(e.target.value)}
      />
      <Field id="billing-legal-name" label="Razão social" maxLength={LEGAL_NAME_MAX} {...bind("legalName", "legalName")} />
      <Field id="billing-email" label="E-mail de cobrança" type="email" {...bind("billingEmail", "billingEmail")} />
      {invalid.length > 0 && <p className="text-xs text-destructive">Preencha ou corrija os campos marcados.</p>}
    </div>
  )
}
