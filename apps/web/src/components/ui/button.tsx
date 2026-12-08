import { cn } from "@/lib/utils"

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost"
  size?: "sm" | "md"
}

const variantClasses = {
  primary:
    "bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-600/40",
  secondary:
    "bg-white text-stone-800 ring-1 ring-stone-300 hover:bg-stone-50 focus-visible:ring-emerald-600/40",
  danger:
    "bg-rose-700 text-white hover:bg-rose-800 focus-visible:ring-rose-600/40",
  ghost:
    "bg-transparent text-stone-700 hover:bg-stone-100 focus-visible:ring-emerald-600/40"
} as const

const sizeClasses = {
  sm: "px-2.5 py-1.5 text-xs",
  md: "px-3.5 py-2 text-sm"
} as const

export function Button({
  className,
  variant = "primary",
  size = "md",
  type = "button",
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    />
  )
}
