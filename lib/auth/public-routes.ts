// Paths open without a session: the login and the sign-up (and Clerk's
// returns to them) and the public form page. Everything else, API included,
// needs a real session.
const PUBLIC_PATHS = [/^\/login(\/.*)?$/, /^\/signup(\/.*)?$/, /^\/lp\/[^/]+(\/.*)?$/]

export function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((pattern) => pattern.test(pathname))
}

export function isApiPath(pathname: string) {
  return pathname === "/api" || pathname.startsWith("/api/") || pathname.startsWith("/trpc")
}

// Where an anonymous page request goes: the login, carrying the page back.
export function loginRedirect(pathname: string, search: string) {
  const target = pathname + search
  return target === "/" ? "/login" : `/login?return=${encodeURIComponent(target)}`
}
