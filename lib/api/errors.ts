"use client"
import { ApiError } from "./client"
import type { MessageKey } from "../i18n"
import { invitationErrorKey } from "../invitations/creator-invitations"
import { entryErrorKey } from "./brand-entry"
import { deliveryErrorKey } from "./custom-deliveries"
import { onboardingErrorKey } from "../onboardings/onboarding"

const KNOWN: Record<string, MessageKey> = {
  module_disabled: "api.error.moduleDisabled",
  brand_suspended: "api.error.brandSuspended",
  brand_access_denied: "api.error.brandAccessDenied",
  brand_required: "api.error.brandRequired",
  not_signed_in: "api.error.notSignedIn",
  api_not_configured: "api.error.apiNotConfigured",
  network_error: "api.error.network",
  authorization_unavailable: "api.error.authorizationUnavailable",
  token_invalid: "api.error.notSignedIn",
  hotmart_credentials_rejected: "api.error.hotmartCredentialsRejected",
  store_already_connected: "api.error.storeAlreadyConnected",
  hotmart_unavailable: "api.error.hotmartUnavailable",
  terms_version_outdated: "api.error.termsOutdated",
  terms_not_published: "api.error.termsNotPublished",
  terms_acceptance_required: "api.error.termsAcceptanceRequired",
  birth_date_required: "creatorRegister.consents.birthDateRequired",
  birth_date_invalid: "creatorRegister.consents.birthDateRequired",
  invalid_cnpj: "api.error.invalidCnpj",
  // Never names the other Marca nor its Owner: points to asking the Owner.
  cnpj_taken: "api.error.cnpjTaken",
  email_not_verified: "api.error.emailNotVerified",
  user_not_registered: "api.error.userNotRegistered",
  brand_address_taken: "api.error.brandAddressTaken",
  invalid_brand_name: "api.error.invalidBrandName",
  brand_already_released: "demo.closed",
  creator_not_found: "crm.block.error.creator_not_found",
  application_form_not_published: "forms.setDefaultNotPublished",
  block_reason_required: "crm.block.error.block_reason_required",
  campaign_template_limit_reached: "api.error.campaignTemplateLimit",
  campaign_template_not_found: "api.error.campaignTemplateNotFound",
  campaign_template_invalid: "api.error.campaignTemplateInvalid",
  creator_list_limit_reached: "api.error.creatorListLimit",
  creator_list_not_found: "api.error.creatorListNotFound",
  creator_list_invalid: "api.error.creatorListInvalid",
  material_too_large: "api.error.materialTooLarge",
  material_invalid_type: "api.error.materialInvalidType",
  material_limit_reached: "api.error.materialLimit",
  material_not_found: "api.error.materialNotFound",
  material_storage_unavailable: "api.error.materialStorage",
  campaign_read_only: "api.error.campaignReadOnly",
  prize_not_found: "api.error.prizeNotFound",
  prize_cash_not_deliverable: "api.error.prizeCashNotDeliverable",
  closing_not_found: "api.error.closingNotFound",
  closing_not_open: "api.error.closingNotOpen",
  closing_balance_carried: "api.error.closingBalanceCarried",
  adjustment_below_zero: "api.error.adjustmentBelowZero",
  charge_not_found: "api.error.chargeNotFound",
  invoice_not_found: "api.error.invoiceNotFound",
  invoice_storage_unavailable: "api.error.invoiceStorage",
  billing_profile_required: "api.error.billingProfileRequired",
  invalid_billing_profile: "api.error.invalidBillingProfile",
  billing_provider_rejected: "api.error.billingProviderRejected",
}

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

export function apiErrorCode(err: unknown) {
  return err instanceof ApiError ? err.code : "unknown"
}

export function apiErrorMessage(t: Translate, err: unknown) {
  const code = apiErrorCode(err)
  const key = KNOWN[code] ?? invitationErrorKey(code) ?? onboardingErrorKey(code) ?? entryErrorKey(code) ?? deliveryErrorKey(code)
  return key ? t(key) : t("api.error.generic", { code })
}
