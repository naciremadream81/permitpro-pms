/**
 * Next.js Proxy (formerly middleware.ts; renamed for the Next.js 16 convention)
 *
 * Protects page routes by verifying the JWT session cookie (no Prisma).
 * API routes handle their own authentication; public paths are excluded.
 */

import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'

const PUBLIC_PREFIXES = [
  '/login',
  '/api/auth',
  '/privacy',
  '/terms',
  '/cookies',
  '/refund',
]

export async function proxy(request: NextRequest) {
  const { nextUrl } = request
  const pathname = nextUrl.pathname

  const isPublic = PUBLIC_PREFIXES.some((route) => pathname.startsWith(route))
  if (isPublic) {
    return NextResponse.next()
  }

  // API routes enforce auth in their handlers
  if (pathname.startsWith('/api')) {
    return NextResponse.next()
  }

  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET
  // Match Auth.js cookie naming on HTTPS, including TLS terminated by App Hosting.
  const secureCookie = nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto') === 'https'
  const token = await getToken({ req: request, secret, secureCookie })

  if (!token) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('callbackUrl', pathname)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
}
