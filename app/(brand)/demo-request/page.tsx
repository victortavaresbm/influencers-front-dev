"use client"
import { useState } from "react"
import Link from "next/link"
import { CheckCircle2 } from "lucide-react"
import { TopBar } from "@/components/layout/top-bar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { meContext } from "@/lib/api/client"
import {
  CREATORS_RANGES,
  DEMO_RANGES,
  DEMO_TEXT_MAX,
  SALES_CHANNELS,
  START_WITHIN,
  YES_NO,
  demoRequestFieldError,
  demoRequestMissing,
  demoRequestView,
  emptyDemoRequestForm,
  requestDemo,
  toDemoRequest,
  type DemoRangeField,
  type DemoRequestField,
  type DemoRequestForm,
  type DemoTextField,
} from "@/lib/api/demo-request"
import { apiErrorMessage } from "@/lib/api/errors"
import { useActiveBrand, useMarcaLead, useMarcaLeadPending, useMarcaStore } from "@/lib/api/marca"
import { useApi } from "@/lib/api/use-api"
import { LEAD_HOME_HREF } from "@/lib/brand-access"
import { useI18n, type MessageKey } from "@/lib/i18n"

type ChoiceField = Exclude<DemoRequestField, DemoTextField | "salesChannelOther">

const RANGE_FIELDS = Object.keys(DEMO_RANGES) as DemoRangeField[]
// Number ranges show as the identity names them; the rest get a label.
const NUMBER_RANGES = new Set<ChoiceField>(["creatorsRange", "revenueRange", "ordersRange", "averageTicketRange", "creatorBudgetRange"])

// The lead's demo request: the Owner answers once, then the home shows
// "request sent". A Manager sees who can ask instead of the form.
export default function DemoRequestPage() {
  const { t } = useI18n()
  const { getToken, marcaId } = useApi()
  const brand = useActiveBrand()
  const lead = useMarcaLead()
  const pending = useMarcaLeadPending()
  const [form, setForm] = useState<DemoRequestForm>(emptyDemoRequestForm)
  const [invalid, setInvalid] = useState<DemoRequestField[]>([])
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)

  const view = demoRequestView(brand?.role, lead, submitError)
  const set = (patch: Partial<DemoRequestForm>) => setForm((current) => ({ ...current, ...patch }))

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const missing = demoRequestMissing(form)
    setInvalid(missing)
    setSubmitError(null)
    if (missing.length > 0 || !marcaId) return
    setSaving(true)
    try {
      const status = await requestDemo({ ...(await meContext(getToken)), marcaId }, toDemoRequest(form))
      useMarcaStore.getState().leadLoaded({ brandId: marcaId, status })
    } catch (err) {
      const field = demoRequestFieldError(err)
      if (field) setInvalid([field])
      setSubmitError(err)
    } finally {
      setSaving(false)
    }
  }

  const fieldError = (field: DemoRequestField, message: MessageKey) =>
    invalid.includes(field) ? <p className="text-xs text-red-600">{t(message)}</p> : null

  const text = (field: DemoTextField | "salesChannelOther", long = false) => {
    const Control = long ? Textarea : Input
    return (
      <div key={field} className="space-y-2">
        <Label htmlFor={field}>{t(`demo.${field}`)}</Label>
        <Control
          id={field}
          value={form[field]}
          maxLength={DEMO_TEXT_MAX}
          aria-invalid={invalid.includes(field)}
          onChange={(e) => set({ [field]: e.target.value })}
        />
        {fieldError(field, "demo.required")}
      </div>
    )
  }

  const optionLabel = (field: ChoiceField, value: string) =>
    NUMBER_RANGES.has(field) && value !== "undisclosed" ? value.replace("-", "–") : t(`demo.option.${value}` as MessageKey)

  const choice = (field: ChoiceField, options: readonly string[]) => (
    <div key={field} className="space-y-2">
      <Label>{t(`demo.${field}`)}</Label>
      <Select value={form[field] || null} onValueChange={(value) => value && set({ [field]: value })}>
        <SelectTrigger className="w-full" aria-invalid={invalid.includes(field)}>
          <SelectValue placeholder={t("demo.pick")}>{(value: string | null) => (value ? optionLabel(field, value) : t("demo.pick"))}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((value) => (
            <SelectItem key={value} value={value}>
              {optionLabel(field, value)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {fieldError(field, "demo.pickRequired")}
    </div>
  )

  const notice = (message: string, done = false) => (
    <Card className="flex max-w-xl flex-col items-start gap-4 p-6">
      <p className={done ? "flex items-center gap-2 text-sm text-emerald-700" : "text-sm text-zinc-600"}>
        {done && <CheckCircle2 className="size-4" />} {message}
      </p>
      <Button variant="outline" render={<Link href={LEAD_HOME_HREF} />}>
        {t("demo.back")}
      </Button>
    </Card>
  )

  return (
    <>
      <TopBar title={t("lead.demo.title")} subtitle={t("demo.subtitle")} />
      <div className="p-6">
        {pending ? null : view === "sent" ? (
          notice(t("lead.demo.sent"), true)
        ) : view === "owner_required" ? (
          notice(t("demo.ownerRequired"))
        ) : view === "closed" ? (
          notice(t("demo.closed"))
        ) : (
          <Card className="max-w-xl p-6">
            <form className="space-y-5" onSubmit={submit} noValidate>
              {text("role")}
              {text("segment")}
              {choice("salesChannel", SALES_CHANNELS)}
              {form.salesChannel === "other" && text("salesChannelOther")}
              {choice("worksWithCreators", YES_NO)}
              {form.worksWithCreators === "yes" && choice("creatorsRange", CREATORS_RANGES)}
              {text("currentManagement", true)}
              {text("mainChallenge", true)}
              {text("goal", true)}
              {choice("startWithin", START_WITHIN)}
              <p className="border-t pt-5 text-sm text-zinc-500">{t("demo.optional")}</p>
              {RANGE_FIELDS.map((field) => choice(field, DEMO_RANGES[field]))}

              {submitError && !demoRequestFieldError(submitError) ? (
                <p className="text-xs text-red-600">{apiErrorMessage(t, submitError)}</p>
              ) : null}
              <Button type="submit" className="w-full" disabled={saving}>
                {saving ? t("demo.sending") : t("lead.demo.request")}
              </Button>
            </form>
          </Card>
        )}
      </div>
    </>
  )
}
