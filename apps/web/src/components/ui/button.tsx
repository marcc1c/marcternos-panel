import { cn } from "@/lib/utils"

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost"
  size?: "sm" | "md"
}

const variantClasses = {
  primary:
    "bg-accent text-accent-contrast hover:bg-accent-deep focus-visible:ring-accent/40",
  secondary:
    "bg-surface text-foreground ring-1 ring-border hover:bg-surface-muted focus-visible:ring-accent/40",
  danger:
    "bg-danger text-white hover:bg-danger-deep focus-visible:ring-danger/40",
  ghost:
    "bg-transparent text-muted hover:bg-surface-muted hover:text-foreground focus-visible:ring-accent/40"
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
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    />
  )
}
