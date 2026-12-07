import { PANEL_VERSION } from "@marcternos/shared"

export default function Home() {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-16">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-emerald-700">
          marcternos
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-zinc-900">
          Panel de servidores Minecraft
        </h1>
        <p className="max-w-xl text-lg leading-8 text-zinc-600">
          Bootstrap del monorepo listo. El siguiente paso es autenticación,
          permisos granulares y arrancar la primera instancia Docker.
        </p>
        <ul className="list-disc space-y-2 pl-5 text-zinc-600">
          <li>Web: Next.js + TypeScript + Tailwind (shadcn en el próximo slice)</li>
          <li>API: Fastify + permisos compartidos</li>
          <li>Runtime: Docker por instancia en NAS Linux</li>
        </ul>
      </main>
      <footer className="border-t border-zinc-200 bg-white px-6 py-4 text-center text-sm text-zinc-500">
        marcternos v{PANEL_VERSION}
      </footer>
    </div>
  )
}
