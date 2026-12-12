"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { TopBar } from "@/components/layout/top-bar"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { createForm } from "@/lib/forms/form-api"
import { useAuthStore } from "@/lib/stores/auth"
import { useFormStore } from "@/lib/stores/forms"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { questionsFromTemplate, type FormQuestion, type FormTemplate } from "@/lib/mock-data/forms"
import { DEFAULT_FORM_COLOR, defaultSite, type FormSite } from "@/lib/mock-data/form-site"
import { MARKET_NAMES, MARKET_TEMPLATES, type MarketVariation } from "@/lib/mock-data/form-markets"
import { SITE_TEMPLATES } from "@/lib/mock-data/form-templates"

const VARIATION_KEY: Record<MarketVariation, MessageKey> = {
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

  // With a real account the form is created in identity; demo logins keep it local.
  const start = async (title: string, starter: { questions: FormQuestion[]; site: FormSite }) => {
    if (!user) return
    const owner = { organizationId: user.organizationId, organizationName: user.organizationName }
    if (!api.signedIn) {
      const form = createLocal({ ...owner, template: "blank", title, ...starter })
      router.push(`/forms/${form.id}`)
      return
    }
    if (creating) return
    setCreating(true)
    try {
      const form = await createForm(api.request, owner, title, starter)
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

  const startFromMarket = (templateId: string) => {
    const template = MARKET_TEMPLATES.find((item) => item.id === templateId)
    if (!template) return
    const built = template.build()
    void start(`${template.market} · ${t(VARIATION_KEY[template.variation])}`, { site: built.site, questions: built.questions })
  }

  const startFromTemplate = (templateId: string) => {
    const template = SITE_TEMPLATES.find((item) => item.id === templateId)
    if (!template) return
    void start(template.name, { site: template.build(), questions: [] })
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

        <section className="space-y-5">
          <h2 className="text-sm font-semibold text-zinc-900">{t("forms.templateMarkets")}</h2>
          {MARKET_NAMES.map((market) => (
            <div key={market} className="space-y-2">
              <h3 className="text-xs font-medium text-zinc-500">{market}</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                {MARKET_TEMPLATES.filter((template) => template.market === market).map((template) => (
                  <Button
                    key={template.id}
                    type="button"
                    variant="outline"
                    className="h-auto items-start justify-start whitespace-normal px-4 py-4 text-left"
                    onClick={() => startFromMarket(template.id)}
                  >
                    <span>
                      <span className="flex items-center gap-2">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: template.accent }} />
                        <span className="text-sm font-semibold text-zinc-900">{t(VARIATION_KEY[template.variation])}</span>
                      </span>
                      <span className="mt-1 block text-xs font-normal text-zinc-500">{template.tagline}</span>
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-900">{t("forms.templateStyles")}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SITE_TEMPLATES.map((template) => (
              <Button
                key={template.id}
                type="button"
                variant="outline"
                className="h-auto items-start justify-start whitespace-normal px-4 py-4 text-left"
                onClick={() => startFromTemplate(template.id)}
              >
                <span>
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: template.accent }} />
                    <span className="text-sm font-semibold text-zinc-900">{template.name}</span>
                  </span>
                  <span className="mt-1 block text-xs font-normal text-zinc-500">{template.tagline}</span>
                </span>
              </Button>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
