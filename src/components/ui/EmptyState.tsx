"use client"

import type { ReactNode } from "react"

type Props = {
  title: string
  description?: string
  icon?: ReactNode
  action?: ReactNode
  className?: string
}

const EmptyState = ({
  title,
  description,
  icon,
  action,
  className = "",
}: Props) => {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center px-6 py-14 sm:py-16 ${className}`}
      role="status"
    >
      {icon ? (
        <div
          className="mb-4 text-primary-muted [&_svg]:w-8 [&_svg]:h-8"
          aria-hidden="true"
        >
          {icon}
        </div>
      ) : null}
      <h3 className="text-base sm:text-lg font-semibold text-primary">{title}</h3>
      {description ? (
        <p className="mt-2 max-w-md text-sm text-primary-secondary leading-relaxed">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  )
}

export default EmptyState
