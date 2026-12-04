import { auth } from "@clerk/nextjs/server"
import type { SessionReader } from "./require-session"

// Without the Clerk keys there is no login, so there is never a session.
export const currentUserId: SessionReader = async () => {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return null
  const { userId } = await auth()
  return userId
}
