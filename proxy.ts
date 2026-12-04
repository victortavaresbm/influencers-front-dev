import { clerkMiddleware } from "@clerk/nextjs/server"
import { NextResponse, type NextRequest } from "next/server"
import { isApiPath, isPublicPath, loginRedirect } from "@/lib/auth/public-routes"
import { UNAUTHORIZED_MESSAGE } from "@/lib/auth/require-session"

// Every page and API route needs a real session, except the login and the
// public form page. Without the Clerk keys nobody can sign in, so only those
// stay open.
function refuse(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  if (isApiPath(pathname)) return NextResponse.json({ error: UNAUTHORIZED_MESSAGE }, { status: 401 })
  return NextResponse.redirect(new URL(loginRedirect(pathname, search), request.url))
}

export default process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  ? clerkMiddleware(async (auth, request) => {
      if (isPublicPath(request.nextUrl.pathname)) return
      const { userId } = await auth()
      if (!userId) return refuse(request)
    })
  : (request: NextRequest) => (isPublicPath(request.nextUrl.pathname) ? NextResponse.next() : refuse(request))

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
}
