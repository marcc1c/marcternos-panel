type ClassValue = string | false | null | undefined

/** Minimal className helper until shadcn installs clsx + tailwind-merge */
export function cn(...inputs: ClassValue[]) {
  return inputs.filter(Boolean).join(" ")
}
