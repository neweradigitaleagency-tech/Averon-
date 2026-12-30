import * as React from 'react'
import { cn } from '@/lib/utils'

export type AveronButtonVariant = 'primary' | 'solid' | 'secondary' | 'ghost' | 'danger'
export type AveronButtonSize = 'sm' | 'md' | 'lg'

export type AveronButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: AveronButtonVariant
  size?: AveronButtonSize
}

const variantClass: Record<AveronButtonVariant, string> = {
  primary: 'btn-primary',
  solid: 'btn-solid',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
}

const sizeClass: Record<AveronButtonSize, string> = {
  sm: 'btn-sm',
  md: '',
  lg: 'btn-lg',
}

export function AveronButton({
  variant = 'solid',
  size = 'md',
  type = 'button',
  className,
  ...props
}: AveronButtonProps) {
  return (
    <button
      type={type}
      className={cn('btn', variantClass[variant], sizeClass[size], className)}
      {...props}
    />
  )
}

export type AveronIconButtonProps = Omit<AveronButtonProps, 'size'> & {
  /** Requis : le bouton n’affiche qu’une icône. */
  label: string
}

export function AveronIconButton({
  variant = 'secondary',
  label,
  className,
  ...props
}: AveronIconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn('btn btn-icon', variantClass[variant], className)}
      {...props}
    />
  )
}
