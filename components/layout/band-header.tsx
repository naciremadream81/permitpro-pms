'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useTheme } from 'next-themes'
import { Menu, Moon, Sun, X, LogOut } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  adminNav,
  isAdminRole,
  isAdminSectionActive,
  isNavItemActive,
  mainNav,
} from '@/lib/nav-config'
import { useNav } from './nav-context'

function initials(name: string | null | undefined): string {
  if (!name) return '—'
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('')
}

export function BandHeader() {
  const pathname = usePathname()
  const { data: session } = useSession()
  const { theme, setTheme } = useTheme()
  const { mobileOpen, toggleMobile } = useNav()
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  const role = session?.user?.role ?? 'coordinator'
  const isAdmin = isAdminRole(role)
  const settingsItem = adminNav.find(item => item.href === '/settings')

  return (
    <header className="flex-shrink-0 bg-band text-band-foreground">
      {/* Top row: wordmark + meta + controls */}
      <div className="flex h-14 items-center justify-between gap-4 border-b border-[var(--band-rule)] px-4 md:px-8">
        <Link
          href="/dashboard"
          className="font-heading text-[20px] font-semibold leading-none tracking-[-0.015em] text-band-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]"
        >
          PermitPro
        </Link>

        <div className="flex items-center gap-1 md:gap-2">
          {/* Session info — desktop only */}
          <div className="mr-2 hidden text-right text-[12px] text-band-dim sm:block">
            {mounted && (
              <span suppressHydrationWarning>
                {new Date().toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
                {' · '}
              </span>
            )}
            <span className="font-medium text-band-foreground">
              {session?.user?.name ?? '—'}
            </span>
            <span className="ml-1 capitalize opacity-60">{role}</span>
          </div>

          {/* Industry avatar: square hairline frame with initials */}
          <span
            aria-hidden
            className="hidden h-9 w-9 items-center justify-center border border-accent text-[12px] font-bold text-steel-800 sm:flex"
          >
            {initials(session?.user?.name)}
          </span>

          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle dark mode"
            className="flex h-[34px] w-[34px] items-center justify-center border border-[var(--band-rule)] text-band-dim transition-colors hover:bg-[var(--band-hover)] hover:text-band-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            {!mounted ? (
              <span className="block h-4 w-4" />
            ) : theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden />
            ) : (
              <Moon className="h-4 w-4" aria-hidden />
            )}
          </button>

          <Link
            href="/api/auth/signout"
            aria-label="Sign out"
            className="rounded p-1.5 text-band-dim transition-colors hover:bg-[var(--band-hover)] hover:text-band-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <LogOut className="h-4 w-4" aria-hidden />
          </Link>

          <button
            type="button"
            onClick={toggleMobile}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
            aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
            className="rounded p-1.5 text-band-foreground transition-colors hover:bg-[var(--band-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
          </button>
        </div>
      </div>

      {/* Nav row — desktop only */}
      <nav
        className="hidden items-center gap-1 overflow-x-auto border-b border-[var(--band-rule)] px-4 md:flex md:px-8"
        aria-label="Main"
        style={{ height: '40px' }}
      >
        {mainNav.map(item => (
          <Link
            key={item.href}
            href={item.href}
            className={cn('pp-band-link px-3', isNavItemActive(pathname, item.href) && 'active')}
            aria-current={isNavItemActive(pathname, item.href) ? 'page' : undefined}
          >
            {item.name}
          </Link>
        ))}
        {isAdmin && (
          <>
            <Link
              href="/admin/counties"
              className={cn(
                'pp-band-link px-3',
                isAdminSectionActive(pathname) && !isNavItemActive(pathname, '/settings') && 'active'
              )}
            >
              Admin
            </Link>
            {settingsItem && (
              <Link
                href={settingsItem.href}
                className={cn('pp-band-link px-3', isNavItemActive(pathname, settingsItem.href) && 'active')}
                aria-current={isNavItemActive(pathname, settingsItem.href) ? 'page' : undefined}
              >
                {settingsItem.name}
              </Link>
            )}
          </>
        )}
      </nav>
    </header>
  )
}
