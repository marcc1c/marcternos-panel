import { PANEL_VERSION } from "@marcternos/shared"
import { BrandLogo } from "@/components/brand-logo"

export function PanelFooter() {
  return (
    <footer className="sticky bottom-0 z-20 mt-auto border-t border-border/30 bg-background/35 px-4 py-3 backdrop-blur-md sm:px-6">
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-2 opacity-80 sm:flex-row sm:gap-3">
        <BrandLogo href={false} size="sm" className="opacity-70" />
        <p className="text-xs text-muted">v{PANEL_VERSION}</p>
      </div>
    </footer>
  )
}
