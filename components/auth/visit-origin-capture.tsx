"use client"
import { useEffect } from "react"
import { isPublicPath } from "@/lib/auth/public-routes"
import { keepVisitOrigin } from "@/lib/auth/visit-origin"

// Keeps where the visit came from on its first public page (the sign-up or a
// landing page), so the Brand sign-up can send it after Clerk.
export function VisitOriginCapture() {
  useEffect(() => {
    const { pathname, search } = window.location
    if (!isPublicPath(pathname)) return
    try {
      keepVisitOrigin({ referrer: document.referrer, pathname, search }, window.sessionStorage)
    } catch {
      // Storage blocked: the sign-up goes without the origin.
    }
  }, [])
  return null
}
