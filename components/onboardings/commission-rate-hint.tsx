"use client"

import Link from "next/link"
import { useI18n } from "@/lib/i18n"

// Where the Brand resolves the missing rate. It reaches the identity by event,
// so the item may stay listed for a few seconds after saving.
export function CommissionRateHint() {
  const { t } = useI18n()
  return (
    <p className="text-xs text-zinc-600">
      <Link href="/financial?tab=commission" className="font-medium underline underline-offset-2">
        {t("onboarding.commission.define")}
      </Link>{" "}
      {t("onboarding.commission.wait")}
    </p>
  )
}
