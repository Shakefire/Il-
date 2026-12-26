"use client"

import type { ButtonHTMLAttributes, ReactNode } from "react"
import { Loader2 } from "lucide-react"

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger"
type ButtonSize = "sm" | "md" | "lg"

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
  isLoading?: boolean
  loadingText?: string
  children: ReactNode
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "ile-btn-primary",
  secondary: "ile-btn-secondary",
  ghost:
    "h-11 px-4 rounded-lg text-sm font-medium text-primary-secondary hover:text-primary hover:bg-surface-muted inline-flex items-center justify-center gap-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/25 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
  danger:
    "h-11 px-5 rounded-lg bg-[var(--status-critical-text)] hover:bg-[#991B1B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-[background-color,transform] duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/25 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "!h-9 !px-3.5 text-xs",
  md: "",
  lg: "!h-12 !px-7 text-[15px]",
}

const Button = ({
  variant = "primary",
  size = "md",
  isLoading = false,
  loadingText,
  children,
  className = "",
  disabled,
  type = "button",
  ...props
}: Props) => {
  return (
    <button
      type={type}
      disabled={isLoading || disabled}
      className={`${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {isLoading ? (
        <>
          <Loader2 size={18} className="animate-spin opacity-80" aria-hidden="true" />
          <span>{loadingText || "Please wait..."}</span>
        </>
      ) : (
        children
      )}
    </button>
  )
}

export default Button
