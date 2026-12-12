"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { TopBar } from "@/components/layout/top-bar"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { createForm, createFormFromTemplate, type FormTemplate as CatalogTemplate } from "@/lib/forms/form-api"
import { useFormTemplates } from "@/components/forms/use-form-catalog"
import { useAuthStore } from "@/lib/stores/auth"
import { useFormStore } from "@/lib/stores/forms"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { questionsFromTemplate, type FormQuestion, type FormTemplate } from "@/lib/mock-data/forms"
import { DEFAULT_FORM_COLOR, defaultSite, type FormSite } from "@/lib/mock-data/form-site"

const VARIATION_KEY: Record<CatalogTemplate["variation"], MessageKey> = {
  quiz: "forms.variation.quiz",
  application: "forms.variation.application",
}

const STARTERS: { id: FormTemplate; titleKey: MessageKey; helpKey: MessageKey }[] = [
  { id: "blank", titleKey: "forms.templateBlank", helpKey: "forms.templateBlankHelp" },
  { id: "creator", titleKey: "forms.templateCreator", helpKey: "forms.templateCreatorHelp" },
  { id: "affiliate", titleKey: "forms.templateAffiliate", helpKey: "forms.templateAffiliateHelp" },
]

export default function NewFunnelPage() {
  const { t } = useI18n()
  const router = useRouter()
  const user = useAuthStore((state) => state.user)
  const api = useApi()
  const createLocal = useFormStore((state) => state.createForm)
  const putForm = useFormStore((state) => state.putForm)
  const [creating, setCreating] = useState(false)
  // Demo logins have no catalog: identity serves it.
  const templates = useFormTemplates()
  const markets = [...new Set(templates.map((template) => template.market))]

  // With a real account the form is created in identity; demo logins keep it local.
  const start = async (title: string, starter: { questions: FormQuestion[]; site: FormSite } | CatalogTemplate) => {
    if (!user) return
    const owner = { organizationId: user.organizationId, organizationName: user.organizationName }
    if (!api.signedIn) {
      const form = createLocal({ ...owner, template: "blank", title, questions: starter.questions, site: starter.site })
      router.push(`/forms/${form.id}`)
      return
    }
    if (creating) return
    setCreating(true)
    try {
      // identity copies a catalog template into the new draft itself.
      const form = "id" in starter ? await createFormFromTemplate(api.request, owner, starter) : await createForm(api.request, owner, title, starter)
      putForm(form)
      router.push(`/forms/${form.id}`)
    } catch (err) {
      toast.add({ type: "error", title: apiErrorMessage(t, err) })
      setCreating(false)
    }
  }

  const startBlank = (template: FormTemplate) => {
    const questions = questionsFromTemplate(template)
    const site = defaultSite(DEFAULT_FORM_COLOR, questions.map((question) => question.id))
    void start(
      t(template === "creator" ? "forms.templateCreator" : template === "affiliate" ? "forms.templateAffiliate" : "forms.templateBlank"),
      { questions, site },
    )
  }

  return (
    <div className="flex flex-1 flex-col">
      <TopBar
        title={t("pages.newFunnel")}
        subtitle={t("forms.chooseTemplateHelp")}
        actions={
          <Button variant="outline" size="sm" type="button" render={<Link href="/forms" />}>
            {t("pages.cancel")}
          </Button>
        }
      />
      <div className="mx-auto w-full max-w-5xl space-y-8 p-6">
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-900">{t("forms.startFromScratch")}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {STARTERS.map((starter) => (
              <Button
                key={starter.id}
                type="button"
                variant="outline"
                className="h-auto items-start justify-start whitespace-normal px-4 py-4 text-left"
                onClick={() => startBlank(starter.id)}
              >
                <span>
                  <span className="block text-sm font-semibold text-zinc-900">{t(starter.titleKey)}</span>
                  <span className="mt-1 block text-xs font-normal text-zinc-500">{t(starter.helpKey)}</span>
                </span>
              </Button>
            ))}
          </div>
        </section>

        {templates.length > 0 ? (
          <section className="space-y-5">
            <h2 className="text-sm font-semibold text-zinc-900">{t("forms.templateMarkets")}</h2>
            {markets.map((market) => (
              <div key={market} className="space-y-2">
                <h3 className="text-xs font-medium text-zinc-500">{market || t("forms.templateAnyMarket")}</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {templates
                    .filter((template) => template.market === market)
                    .map((template) => (
                      <Button
                        key={template.id}
                        type="button"
                        variant="outline"
                        className="h-auto items-start justify-start whitespace-normal px-4 py-4 text-left"
                        onClick={() => void start(template.name, template)}
                      >
                        <span>
                          <span className="flex items-center gap-2">
                            <span className="size-2.5 shrink-0 rounded-full" style={{ background: template.accent }} />
                            <span className="text-sm font-semibold text-zinc-900">{market ? t(VARIATION_KEY[template.variation]) : template.name}</span>
                          </span>
                          <span className="mt-1 block text-xs font-normal text-zinc-500">{template.tagline}</span>
                        </span>
                      </Button>
                    ))}
                </div>
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </div>
  )
}
