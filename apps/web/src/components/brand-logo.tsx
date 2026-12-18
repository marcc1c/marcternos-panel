import Image from "next/image"
import Link from "next/link"
import { cn } from "@/lib/utils"

interface BrandLogoProps {
  /** Pass `false` to render a non-link mark (footer / login hero). */
  href?: string | false
  size?: "xs" | "sm" | "md" | "lg" | "xl"
  className?: string
  priority?: boolean
}

const sizeMap = {
  xs: { width: 96, height: 24, className: "h-4 w-auto", pad: "px-1.5 py-0.5" },
  sm: { width: 140, height: 36, className: "h-7 w-auto", pad: "px-2.5 py-1.5" },
  md: { width: 180, height: 46, className: "h-9 w-auto", pad: "px-3 py-2" },
  lg: {
    width: 240,
    height: 62,
    className: "h-12 w-auto sm:h-14",
    pad: "px-4 py-3"
  },
  xl: {
    width: 196,
    height: 50,
    className: "h-11 w-auto",
    pad: "px-3 py-2"
  }
} as const

export function BrandLogo({
  href = "/",
  size = "md",
  className,
  priority = false
}: BrandLogoProps) {
  const dims = sizeMap[size]

  // Logo asset is white artwork — always sit it on a dark plate so it reads in both themes.
  const image = (
    <span
      className={cn(
        "inline-flex items-center rounded-xl bg-logo-plate shadow-sm ring-1 ring-logo-ring",
        dims.pad
      )}
    >
      <Image
        src="/brand/ui_logo_marcternos_full.png"
        alt="marcternos"
        width={dims.width}
        height={dims.height}
        className={cn(dims.className, "object-contain object-left", className)}
        priority={priority}
      />
    </span>
  )

  if (href === false) {
    return <span className="inline-flex items-center">{image}</span>
  }

  return (
    <Link
      href={href}
      className="inline-flex items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      aria-label="marcternos — inicio"
      tabIndex={0}
    >
      {image}
    </Link>
  )
}
