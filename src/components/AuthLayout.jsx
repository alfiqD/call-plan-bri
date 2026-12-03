import BrandWordmark from './BrandWordmark'

function AuthLayout({
  title,
  subtitle,
  maxWidth = 'max-w-[430px]',
  showHeader = true,
  children,
  footer,
}) {
  return (
    <div className="auth-page flex min-h-dvh flex-col items-center justify-center px-3 py-6 sm:px-6 sm:py-10">
      <div className={`w-full ${maxWidth}`}>
        <div className="auth-card overflow-hidden">
          {/* Subtle BRI brand accent bar */}
          <div className="h-1 w-full bg-[linear-gradient(90deg,#00529b_0%,#00529b_74%,#f37021_74%,#f37021_100%)]" />

          <div className="p-4 min-[360px]:p-5 sm:p-8">
            {showHeader && (
              <header className="border-b border-slate-100 pb-5 text-center">
                <div className="flex flex-col items-center">
                  <BrandWordmark className="text-[24px] tracking-tight sm:text-[26px]" />
                  <p className="mt-1 text-[11px] font-medium tracking-wide text-slate-500">
                    Bank BRI KCP Iskandar Palembang
                  </p>
                </div>

                {title && (
                  <h1 className="mt-4 text-lg font-bold tracking-tight text-slate-900 sm:text-[19px]">
                    {title}
                  </h1>
                )}
                {subtitle && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    {subtitle}
                  </p>
                )}
              </header>
            )}

            <div className={showHeader ? 'mt-5' : ''}>{children}</div>

            {footer && (
              <div className="mt-6 border-t border-slate-100 pt-4 text-center">
                {footer}
              </div>
            )}
          </div>
        </div>

        <p className="mt-4 text-center text-[11px] text-slate-400">
          © {new Date().getFullYear()} e-VisitBRI · Bank BRI KCP Iskandar Palembang
        </p>
      </div>
    </div>
  )
}

export default AuthLayout
