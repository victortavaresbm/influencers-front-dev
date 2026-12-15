"use client"
import { Suspense, use } from "react"
import { InvitationAnswer } from "@/components/invitations/invitation-answer"

// The link of the Brand's invitation e-mail. Needs a session: without one the
// proxy sends the visitor to the login, which brings them back here.
export default function InvitePage({ params }: { params: Promise<{ invitationId: string }> }) {
  return (
    <Suspense fallback={null}>
      <Invitation params={params} />
    </Suspense>
  )
}

function Invitation({ params }: { params: Promise<{ invitationId: string }> }) {
  const { invitationId } = use(params)
  return <InvitationAnswer invitationId={invitationId} />
}
