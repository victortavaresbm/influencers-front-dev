"use client"

import { ExternalLink, UserRound } from "lucide-react"
import { useClerk } from "@clerk/nextjs"
import { TopBar } from "@/components/layout/top-bar"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useI18n } from "@/lib/i18n"
import { clerkEnabled } from "@/lib/api/clerk"
import { nameInitials } from "@/lib/mock-data/users"
import { useAuthStore } from "@/lib/stores/auth"

// Rendered only when Clerk is configured: useClerk needs ClerkProvider.
function ManageAccountButton() {
  const { t } = useI18n()
  const { openUserProfile } = useClerk()
  return (
    <Button type="button" variant="outline" onClick={() => openUserProfile()}>
      <ExternalLink />
      {t("profile.manage")}
    </Button>
  )
}

// The account's name, email and photo belong to the login service: the
// Platform only shows them, and the button opens Clerk to change them.
export default function AccountProfilePage() {
  const { t } = useI18n()
  const user = useAuthStore((state) => state.user)
  const name = user?.name ?? ""

  return (
    <div className="flex flex-1 flex-col">
      <TopBar title={t("profile.title")} subtitle={t("profile.subtitle")} />
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4 p-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserRound className="size-4 text-muted-foreground" />
              {t("profile.account")}
            </CardTitle>
            <CardDescription>{t("profile.accountHelp")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="flex items-center gap-4">
              <Avatar className="size-16">
                {user?.photo ? <AvatarImage src={user.photo} alt="" /> : null}
                <AvatarFallback className="text-base">{nameInitials(name)}</AvatarFallback>
              </Avatar>
              <p className="text-sm font-medium">{t("profile.photo")}</p>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="profile-name">{t("profile.name")}</Label>
              <Input id="profile-name" value={name} readOnly />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="profile-email">{t("profile.email")}</Label>
              <Input id="profile-email" type="email" value={user?.email ?? ""} readOnly />
            </div>

            {clerkEnabled ? (
              <div className="flex justify-end">
                <ManageAccountButton />
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
