import React from 'react'
import { cn, formatStatus, getStatusColor } from '@/lib/utils'

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'outline'
}

export function Badge({
  className,
  variant = 'default',
  children,
  ...props
}: BadgeProps) {
  const baseStyles =
    'inline-flex items-center px-2.5 py-[3px] text-[11px] font-medium leading-[1.3] tracking-[0.02em] whitespace-nowrap'

  const variants = {
    default: 'bg-status-neutral text-status-neutral-foreground',
    outline: 'border border-accent text-accent',
  }

  return (
    <span
      className={cn(baseStyles, variants[variant], className)}
      {...props}
    >
      {children}
    </span>
  )
}

export function StatusBadge({
  status,
  className,
  ...props
}: { status: string } & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <Badge className={cn(getStatusColor(status), className)} {...props}>
      {formatStatus(status)}
    </Badge>
  )
}
