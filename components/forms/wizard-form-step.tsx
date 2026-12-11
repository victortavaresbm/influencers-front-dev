"use client"

import { ChoiceCards, QuestionTitle, Sentence, type ChoiceOption } from "@/components/campaigns/wizard/wizard-chrome"
import { DEFAULT_FORM_LABEL, campaignFormOptions, formChoiceLabel } from "@/lib/campaigns/application-form"
import { useFormStore } from "@/lib/stores/forms"

const DEFAULT_ID = "default"

// The Member picks one of the Brand's published application forms or keeps
// the default (architecture#49, flow 2). Whoever arrives through this Campaign
// sees the chosen form.
export function WizardFormStep({
  organizationId,
  formId,
  onFormId,
  pulse,
}: {
  organizationId: string
  formId?: string
  onFormId: (formId?: string) => void
  pulse?: boolean
}) {
  const forms = useFormStore((state) => state.forms)
  const published = campaignFormOptions(forms, organizationId)
  const options: ChoiceOption<string>[] = [
    { id: DEFAULT_ID, label: DEFAULT_FORM_LABEL, description: "Quem chegar por esta Campanha vê o formulário padrão da Marca." },
    ...published.map((form) => ({ id: form.id, label: form.title, description: form.description || undefined })),
  ]
  if (formId && !published.some((form) => form.id === formId)) {
    options.push({ id: formId, label: formChoiceLabel(formId, published), description: "Já salvo nesta Campanha." })
  }

  return (
    <div className="space-y-6">
      <QuestionTitle>Qual formulário de candidatura esta Campanha usa?</QuestionTitle>
      <Sentence pulse={pulse}>Quem chegar por esta Campanha responde ao formulário escolhido.</Sentence>
      <ChoiceCards
        columns={2}
        value={formId ?? DEFAULT_ID}
        options={options}
        onPick={(id) => onFormId(id === DEFAULT_ID ? undefined : id)}
        pulse={pulse}
      />
      {published.length === 0 ? (
        <p className="text-sm text-zinc-500">A Marca ainda não tem outro formulário publicado. Publique um em Formulários para escolher aqui.</p>
      ) : null}
    </div>
  )
}
