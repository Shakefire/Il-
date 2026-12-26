"use client"

type Props = {
  className?: string
  rounded?: "sm" | "md" | "lg" | "full"
}

const ROUNDED = {
  sm: "rounded-md",
  md: "rounded-lg",
  lg: "rounded-xl",
  full: "rounded-full",
} as const

const Skeleton = ({ className = "", rounded = "md" }: Props) => {
  return (
    <div
      className={`ile-skeleton ${ROUNDED[rounded]} ${className}`}
      aria-hidden="true"
    />
  )
}

export const PropertyCardSkeleton = () => {
  return (
    <div className="space-y-3" aria-hidden="true">
      <Skeleton className="aspect-[4/3] w-full" rounded="lg" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
      <Skeleton className="h-4 w-1/3" />
    </div>
  )
}

export default Skeleton
