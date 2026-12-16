/**
 * Industry primitives (design handoff _ds/industry): blueprint frames with
 * + registration marks, square tags and outlined requirement marks.
 */

import React from 'react'
import { cn } from '@/lib/utils'
import type { TagTone } from '@/lib/permit-workspace'

export function Corners() {
  return (
    <>
      <i aria-hidden className="pp-corner pp-corner-tl" />
      <i aria-hidden className="pp-corner pp-corner-tr" />
      <i aria-hidden className="pp-corner pp-corner-bl" />
      <i aria-hidden className="pp-corner pp-corner-br" />
    </>
  )
}

type FrameProps<T extends React.ElementType> = {
  as?: T
  className?: string
  children?: React.ReactNode
} & Omit<React.ComponentPropsWithoutRef<T>, 'as' | 'className' | 'children'>

/** Hairline frame with corner marks. Square, transparent, no shadow. */
export function BlueprintFrame<T extends React.ElementType = 'div'>({
  as,
  className,
  children,
  ...props
}: FrameProps<T>) {
  const Component = (as ?? 'div') as React.ElementType
  return (
    <Component className={cn('pp-blueprint', className)} {...props}>
      <Corners />
      {children}
    </Component>
  )
}

const TONE: Record<TagTone, string> = {
  neutral: 'pp-tag-neutral',
  accent: 'pp-tag-accent',
  outline: 'pp-tag-outline',
  solid: 'pp-tag-solid',
}

export function Tag({
  tone,
  className,
  children,
}: {
  tone: TagTone
  className?: string
  children: React.ReactNode
}) {
  return <span className={cn('pp-tag', TONE[tone], className)}>{children}</span>
}

export function Mark({ gate, children }: { gate?: boolean; children: React.ReactNode }) {
  return <span className={cn('pp-mark', gate && 'pp-mark-gate')}>{children}</span>
}

export function ProgressBar({ pct, label, className }: { pct: number; label: string; className?: string }) {
  const value = Math.max(0, Math.min(100, Math.round(pct)))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className={cn('pp-progress', className)}
    >
      <span style={{ width: `${value}%` }} />
    </div>
  )
}
