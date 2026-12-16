"use client"

import { toast } from "@/components/ui/toast"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { duplicateApplicationForm, setDefaultApplicationForm } from "@/lib/api/application-forms"
import { archiveForm, formErrorText, fromView } from "@/lib/forms/form-api"
import type { useI18n } from "@/lib/i18n"
import type { ApplicationForm } from "@/lib/mock-data/forms"

type Translate = ReturnType<typeof useI18n>["t"]
type Request = Parameters<typeof archiveForm>[0]

// The copy's id, or null after telling the Member why it failed.
export async function duplicateRemote(request: Request, form: ApplicationForm, putForm: (form: ApplicationForm) => void, t: Translate) {
  try {
    const copy = fromView(await duplicateApplicationForm(request, form.id), form)
    putForm(copy)
    return copy.id
  } catch (err) {
    toast.add({ type: "error", title: apiErrorMessage(t, err) })
    return null
  }
}

// identity refuses the default form and a form a Campaign still uses; the
// toast names those Campaigns so the Member knows which ones to change.
export async function archiveRemote(request: Request, form: ApplicationForm, putForm: (form: ApplicationForm) => void, t: Translate) {
  try {
    const result = await archiveForm(request, form.id)
    if (result.status === "archived") {
      putForm({ ...form, status: "arquivado" })
      return true
    }
    if (result.status === "is_default") {
      toast.add({ type: "error", title: formErrorText("application_form_is_default") ?? "" })
      return false
    }
    const names = result.campaigns.map((campaign) => campaign.name ?? "Campanha sem acesso").join(", ")
    toast.add({ type: "error", title: "Formulário em uso", description: `Troque o formulário destas Campanhas antes de arquivar: ${names}.` })
  } catch (err) {
    toast.add({ type: "error", title: apiErrorMessage(t, err) })
  }
  return false
}

// The list only changes after identity answers.
export async function setDefaultRemote(request: Request, form: ApplicationForm, markDefault: (id: string) => void, t: Translate) {
  try {
    await setDefaultApplicationForm(request, form.id)
    markDefault(form.id)
    toast.add({ type: "success", title: t("forms.setDefaultDone", { title: form.title }) })
    return true
  } catch (err) {
    toast.add({ type: "error", title: formErrorText(apiErrorCode(err)) ?? apiErrorMessage(t, err) })
    return false
  }
}
