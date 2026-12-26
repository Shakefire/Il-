"use client"

import type { ReactNode } from "react"

type Props = {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
  className?: string
}

const PageHeader = ({
  eyebrow,
  title,
  description,
  actions,
  className = "",
}: Props) => {
  return (
    <header
      className={`flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between ${className}`}
    >
      <div className="space-y-1.5 min-w-0">
        {eyebrow ? (
          <p className="text-xs uppercase tracking-wider text-primary-muted font-semibold">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl text-primary font-normal tracking-tight">
          {title}
        </h1>
        {description ? (
          <p className="text-sm sm:text-base text-primary-secondary max-w-2xl leading-relaxed">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-3 shrink-0">{actions}</div>
      ) : null}
    </header>
  )
}

export default PageHeader
