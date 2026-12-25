"use client"
import { useAuth } from "@clerk/nextjs"
import { clerkEnabled } from "@/lib/api/clerk"

// True once Clerk has loaded and holds no session. Without the Clerk keys
// there is no ClerkProvider and no login to wait for (the proxy already
// refuses every page), so it stays false.
function useClerkSignedOut() {
  const { isLoaded, isSignedIn } = useAuth()
  return isLoaded && !isSignedIn
}

// clerkEnabled is fixed at build time, so the same hook always runs.
export const useSignedOut = clerkEnabled ? useClerkSignedOut : () => false
