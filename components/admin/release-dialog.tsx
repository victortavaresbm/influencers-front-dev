"use client"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { Field, useAdminAction, useAdminError } from "@/components/admin/admin-ui"
import { BillingSetupFields, useBillingSetup } from "@/components/admin/billing-setup-fields"
import { MODULE_LABEL } from "@/components/admin/permissions-panel"
import {
  MODULE_KEYS,
  adminApi,
  billingErrorFields,
  parseBillingForm,
  releaseAttempt,
  releasePending,
  type AdminBrandRecord,
  type BillingField,
  type BillingSetupInput,
  type ModuleKey,
  type ReleaseOptions,
  type SavedParts,
} from "@/lib/api/admin"
import { meContext, type ApiContext } from "@/lib/api/client"
import { useAdminRegistry } from "@/lib/stores/admin"

// Releases a Marca, lead or created by the Admin: billing setup, CNPJ, Plan
// and Modules in one action. The CNPJ is read here and stays in this state.
export function ReleaseDialog<T>({
  brandId,
  name,
  release,
  onClose,
  onReleased,
}: {
  brandId: string
  name: string
  release: (ctx: ApiContext, billing: BillingSetupInput, options: ReleaseOptions) => Promise<T>
  onClose: () => void
  onReleased: (result: T) => void
}) {
  const { getToken } = useAdminAction()
  const errorMessage = useAdminError()
  const patchBrand = useAdminRegistry((s) => s.patchBrand)
  const [record, setRecord] = useState<AdminBrandRecord | null>(null)
  const [recordFailed, setRecordFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // null: as the identity holds it.
  const [typedCnpj, setTypedCnpj] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedParts>()
  const [failure, setFailure] = useState("")
  const [busy, setBusy] = useState(false)
  const [plan, setPlan] = useState("")
  // null: the Plan's Modules. A list, even empty: exactly these.
  const [modules, setModules] = useState<ModuleKey[] | null>(null)
  const billing = useBillingSetup(brandId)
  const [invalid, setInvalid] = useState<BillingField[]>([])

  useEffect(() => {
    let current = true
    const load = async () => {
      try {
        const next = await adminApi.getBrandRecord(await meContext(getToken), brandId)
        if (!current) return
        // Saving its billing again would replace what the finance has.
        if (next.status === "released") patchBrand(brandId, { leadStatus: "released" })
        setRecord((loaded) => loaded ?? next)
      } catch (err) {
        if (!current) return
        setRecordFailed(true)
        toast.add({ type: "error", title: errorMessage(err) })
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [brandId, attempt, getToken, errorMessage, patchBrand])

  const released = record?.status === "released"
  const cnpj = typedCnpj ?? record?.cnpj ?? ""

  const toggle = (module: ModuleKey, on: boolean) =>
    setModules((current) => (on ? [...(current ?? []), module] : (current ?? []).filter((m) => m !== module)))

  const modulesHint =
    modules === null
      ? plan.trim()
        ? `Liga os Módulos do Plano ${plan.trim()}.`
        : "Sem Plano: nenhum Módulo é ligado."
      : modules.length === 0
        ? "Nenhum Módulo é ligado."
        : "Liga só os Módulos marcados, como ajuste manual."

  const submit = async () => {
    if (!billing.form || !record) return
    const parsed = parseBillingForm(billing.form, cnpj)
    setInvalid(parsed.invalid)
    if (!parsed.input) return
    setBusy(true)
    setFailure("")
    const { saved: done, onSaved } = releaseAttempt(saved, parsed.input.cnpj, record.cnpj)
    try {
      const result = await release(await meContext(getToken), parsed.input, {
        plan,
        ...(modules && { modules }),
        savedCnpj: record.cnpj,
        onSaved,
      })
      patchBrand(brandId, { leadStatus: "released" })
      toast.add({ type: "success", title: `${name} liberada.` })
      onReleased(result)
    } catch (err) {
      const message = releasePending(done, errorMessage(err))
      setFailure(message)
      toast.add({ type: "error", title: message })
      setInvalid(billingErrorFields(err))
      // Remembered even when this attempt sent another CNPJ.
      setSaved({ ...done, cnpj: done.cnpj || Boolean(saved?.cnpj) })
      // The release may have gone through even so, and the CNPJ may have
      // changed: read the record again before any retry.
      try {
        const next = await adminApi.getBrandRecord(await meContext(getToken), brandId)
        if (next.status === "released") patchBrand(brandId, { leadStatus: "released" })
        setRecord(next)
      } catch {
        setRecord(null)
        setRecordFailed(true)
      }
    } finally {
      setBusy(false)
    }
  }

  // While the calls run, closing would hide a release that still happens.
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Liberar {name}</DialogTitle>
          <DialogDescription>Salva a cobrança, define o Plano e os Módulos e libera o acesso de todos os Membros.</DialogDescription>
        </DialogHeader>

        {released ? (
          <p className="text-sm text-zinc-500">Essa Marca já está liberada.</p>
        ) : !record ? (
          recordFailed ? (
            <div className="flex items-center gap-2 text-sm text-zinc-500">
              Não deu para ler o cadastro.
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setRecordFailed(false)
                  setAttempt((n) => n + 1)
                }}
              >
                Tentar de novo
              </Button>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Carregando o cadastro…</p>
          )
        ) : (
          <div className="space-y-3">
            {!record.cnpj && <p className="text-sm text-amber-700">A Marca não tem CNPJ: informe para configurar a cobrança.</p>}
            <BillingSetupFields
              billing={billing}
              cnpj={cnpj}
              invalid={invalid}
              onCnpjChange={(value) => {
                setTypedCnpj(value)
                setInvalid((current) => current.filter((f) => f !== "cnpj"))
              }}
              onChange={(field, value, marked) => {
                billing.change(field, value)
                setInvalid((current) => current.filter((f) => f !== marked))
              }}
            />
            <Field label="Chave do Plano" hint="Vazio para nenhum Plano." value={plan} maxLength={100} onChange={(e) => setPlan(e.target.value)} />
            <Label className="flex items-center gap-2">
              <Checkbox checked={modules !== null} onCheckedChange={(on) => setModules(on === true ? [] : null)} />
              Escolher os Módulos à mão
            </Label>
            {modules !== null && (
              <ul className="space-y-2 pl-6">
                {MODULE_KEYS.map((module) => (
                  <li key={module}>
                    <Label className="flex items-center gap-2">
                      <Checkbox checked={modules.includes(module)} onCheckedChange={(on) => toggle(module, on === true)} />
                      {MODULE_LABEL[module]}
                    </Label>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-zinc-500">{modulesHint}</p>
            {failure && <p className="text-sm text-destructive">{failure}</p>}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {released ? "Fechar" : "Cancelar"}
          </Button>
          {!released && (
            <Button disabled={busy || !record || !billing.form} onClick={() => void submit()}>
              {busy ? "Liberando…" : "Liberar"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
