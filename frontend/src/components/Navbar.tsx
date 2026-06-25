import { Link } from 'react-router-dom'

interface NavbarProps {
  title: string
  subtitle?: string
  backTo?: string
  right?: React.ReactNode
}

export function Navbar({ title, subtitle, backTo, right }: NavbarProps) {
  const isBack = Boolean(backTo)

  return (
    <header
      className="navbar-bar sticky top-0 z-10 bg-card py-3 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[max(0.75rem,env(safe-area-inset-top))] animate-in fade-in slide-in-from-top-2 duration-300"
      role="banner"
    >
      <nav
        className="mx-auto flex max-w-lg items-center gap-3 px-4"
        aria-label="Main"
      >
        {isBack ? (
          <>
            <Link
              to={backTo!}
              className="text-muted-foreground hover:bg-muted hover:text-foreground active:bg-muted/80 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[1.25rem] leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              aria-label="Back"
            >
              ←
            </Link>
            <div className="min-w-0 flex-1 py-1">
              <h1 className="truncate text-[1.2rem] font-bold tracking-tight text-foreground">
                {title}
              </h1>
              {subtitle ? (
                <p className="truncate text-muted-foreground mt-0.5 text-[0.8125rem]">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <div className="min-w-0 flex-1 py-1">
              <h1 className="text-[1.35rem] font-bold tracking-tight text-foreground">
                {title}
              </h1>
              {subtitle ? (
                <p className="text-muted-foreground mt-0.5 text-[0.8125rem]">
                  {subtitle}
                </p>
              ) : null}
            </div>
            {right ? <div className="shrink-0">{right}</div> : null}
          </>
        )}
      </nav>
    </header>
  )
}
