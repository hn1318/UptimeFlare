import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

/**
 * Expose the Instatus-compatible status feed at the domain root:
 *   GET /summary.json  ->  /api/summary
 *
 * Authentication is handled inside the individual routes/pages: the status page
 * password and the admin sessions live in D1, which is not reachable from
 * middleware, so this middleware only rewrites the URL.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname === '/summary.json' || pathname === '/summary') {
    const url = request.nextUrl.clone()
    url.pathname = '/api/summary'
    return NextResponse.rewrite(url)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/summary.json', '/summary'],
}
