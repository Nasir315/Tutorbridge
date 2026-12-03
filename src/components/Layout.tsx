import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-extrabold text-xl no-underline text-ink" aria-label="TutorBridge home">
      <span aria-hidden className="grid h-9 w-9 place-items-center rounded-md border-[3px] border-ink bg-sun text-base shadow-[3px_3px_0_#111]">
        TB
      </span>
      TutorBridge
    </Link>
  )
}

export function Footer() {
  return (
    <footer className="border-t-[3px] border-ink bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm">
        <p className="font-bold">Built by A Mohammad Nasir ©</p>
        <nav className="flex flex-wrap gap-x-5">
          <Link className="inline-flex min-h-11 items-center font-semibold underline" to="/how-it-works">How it works</Link>
          <Link className="inline-flex min-h-11 items-center font-semibold underline" to="/privacy">Privacy</Link>
          <Link className="inline-flex min-h-11 items-center font-semibold underline" to="/demo">Demo</Link>
        </nav>
      </div>
    </footer>
  )
}

export function Page({ children, right, wide = true }: { children: ReactNode; right?: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b-[3px] border-ink bg-paper">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Logo />
          <div className="flex items-center gap-2">{right}</div>
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 px-4 py-6 lg:py-10 ${wide ? 'max-w-6xl' : 'max-w-xl'}`}>{children}</main>
      <Footer />
    </div>
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'error'; children: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`box-flat p-3 font-semibold ${tone === 'error' ? 'bg-ember-soft' : 'bg-sun-soft'}`}>
      {children}
    </div>
  )
}
