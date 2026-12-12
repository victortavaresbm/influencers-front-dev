"use client"

import { Suspense, use } from "react"
import { PublicLanding } from "@/components/forms/public-landing"
import { useI18n } from "@/lib/i18n"

// The form a Campaign uses: its chosen one when published, else the Brand's
// default. Public, like /lp/<id>; only identity knows which form it is.
export default function CampaignLandingPage({ params }: { params: Promise<{ campaignId: string }> }) {
  return (
    <Suspense fallback={null}>
      <CampaignLanding params={params} />
    </Suspense>
  )
}

function CampaignLanding({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = use(params)
  const { t } = useI18n()
  if (!process.env.NEXT_PUBLIC_API_URL) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50">
        <p className="text-sm text-zinc-500">{t("forms.unavailable")}</p>
      </div>
    )
  }
  return <PublicLanding formRef={{ campaignId }} />
}
