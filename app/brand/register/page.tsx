"use client"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { REGISTER_HOME } from "@/lib/auth/creator-routing"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

// Entry of the Brand registration, after the Brand sign-up or the "Create
// Brand" action of the Creator app. The proxy already demands the session, so
// the page waits for ClerkBridge. The form itself comes next; an active
// Creator keeps a way back to its app (REGISTER_HOME reopens it as Creator).
export default function BrandRegisterPage() {
  const { t } = useI18n()
  const user = useAuthStore((s) => s.user)
  const activeCreator = useAuthStore((s) => s.creatorRegistration?.status === "active")
  const logout = useAuthStore((s) => s.logout)

  if (!user) return null

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-lg font-semibold text-zinc-900">{t("brandRegister.title")}</h1>
        <p className="mt-2 text-sm text-zinc-500">{t("brandRegister.soon")}</p>
        <div className="mt-6 flex gap-2">
          {activeCreator && (
            <Button variant="outline" size="sm" render={<Link href={REGISTER_HOME} />}>
              {t("brandRegister.backToCreator")}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={logout}>
            {t("nav.logout")}
          </Button>
        </div>
      </Card>
    </div>
  )
}
