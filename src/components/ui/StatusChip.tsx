"use client"

type StatusTone = "success" | "warning" | "info" | "critical" | "neutral"

type Props = {
  label: string
  tone?: StatusTone
  className?: string
}

const TONE_CLASSES: Record<StatusTone, string> = {
  success:
    "bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]",
  warning:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]",
  info:
    "bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)]",
  critical:
    "bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]",
  neutral: "bg-surface-muted text-primary-secondary border-border",
}

const StatusChip = ({ label, tone = "neutral", className = "" }: Props) => {
  return (
    <span
      className={`inline-flex items-center min-h-[28px] px-2.5 py-0.5 text-xs font-semibold border rounded-md ${TONE_CLASSES[tone]} ${className}`}
    >
      {label}
    </span>
  )
}

export default StatusChip
