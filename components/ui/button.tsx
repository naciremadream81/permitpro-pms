import React from 'react'
import { cn } from '@/lib/utils'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'outline' | 'ghost' | 'destructive'
  size?: 'sm' | 'md' | 'lg'
}

export function Button({
  className,
  variant = 'default',
  size = 'md',
  ...props
}: ButtonProps) {
  // Industry buttons: Barlow Condensed 600, square, hairline frame
  const baseStyles =
    'inline-flex items-center justify-center border font-heading font-semibold leading-[1.2] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-45'

  const variants = {
    default: 'border-accent bg-accent text-accent-foreground hover:bg-steel-600 active:bg-steel-700',
    outline: 'border-border bg-transparent text-ink hover:bg-[var(--band-hover)]',
    ghost: 'border-transparent text-accent hover:bg-steel-100',
    destructive: 'border-destructive bg-destructive text-destructive-foreground hover:opacity-90',
  }

  const sizes = {
    sm: 'h-8 gap-1.5 px-3 text-[13px]',
    md: 'h-9 gap-2 px-4 text-[14px]',
    lg: 'h-[42px] gap-2 px-5 text-[15px]',
  }

  return (
    <button
      className={cn(baseStyles, variants[variant], sizes[size], className)}
      {...props}
    />
  )
}
