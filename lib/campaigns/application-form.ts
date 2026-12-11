// The application form a Campaign uses (architecture#49, flow 2): one of the
// Brand's published forms, or none, which means the Brand's default form.
// The front does not check the form belongs to the Brand: identity falls back
// to the default when it does not. Pure, for `node --test`.
import type { ApplicationForm } from "../mock-data/forms"

export const DEFAULT_FORM_LABEL = "Padrão da Marca"

export function campaignFormOptions(forms: ApplicationForm[], organizationId: string) {
  return forms.filter((form) => form.organizationId === organizationId && form.status === "publicado")
}

export function formChoiceLabel(formId: string | undefined, options: Pick<ApplicationForm, "id" | "title">[]) {
  if (!formId) return DEFAULT_FORM_LABEL
  // Saved earlier but no longer listed here (unpublished, or not loaded yet).
  return options.find((form) => form.id === formId)?.title || "Formulário escolhido"
}
