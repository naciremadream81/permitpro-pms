/**
 * NextAuth Type Definitions
 * 
 * Extends NextAuth types to include user ID in the session.
 */

import 'next-auth'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      email: string
      name: string
      role: string
      tokenVersion: number
    }
  }

  interface User {
    id: string
    email: string
    name: string
    role: string
    tokenVersion?: number
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    email: string
    name: string
    role: string
    tokenVersion?: number
  }
}

