import Image from "next/image"
import Link from "next/link"
import { cn } from "@/lib/utils"

interface BrandLogoProps {
  /** Pass `false` to render a non-link mark (footer / login hero). */
  href?: string | false
  size?: "sm" | "md" | "lg"
  className?: string
  priority?: boolean
}

const sizeMap = {
  sm: { width: 140, height: 36, className: "h-8 w-auto" },
  md: { width: 180, height: 46, className: "h-10 w-auto" },
  lg: { width: 240, height: 62, className: "h-14 w-auto sm:h-16" }
} as const

export function BrandLogo({
  href = "/",
  size = "md",
  className,
  priority = false
}: BrandLogoProps) {
  const dims = sizeMap[size]

  const image = (
    <Image
      src="/brand/ui_logo_marcternos_full.png"
      alt="marcternos"
      width={dims.width}
      height={dims.height}
      className={cn(
        dims.className,
        "rounded-md object-contain object-left",
        className
      )}
      priority={priority}
    />
  )

  if (href === false) {
    return <span className="inline-flex items-center">{image}</span>
  }

  return (
    <Link
      href={href}
      className="inline-flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
      aria-label="marcternos — inicio"
      tabIndex={0}
    >
      {image}
    </Link>
  )
}
