const TONES = {
  blue: {
    bar: 'bg-[#00529b]',
    iconWrap: 'border-[#00529b]/15 bg-[#eaf3fb] text-[#00529b]',
    value: 'text-slate-900',
    ring: 'border-[#00529b]/35 ring-1 ring-[#00529b]/20',
  },
  orange: {
    bar: 'bg-[#f37021]',
    iconWrap: 'border-orange-200/80 bg-orange-50 text-[#f37021]',
    value: 'text-slate-900',
    ring: 'border-orange-300 ring-1 ring-orange-200/70',
  },
  emerald: {
    bar: 'bg-emerald-500',
    iconWrap: 'border-emerald-200/80 bg-emerald-50 text-emerald-600',
    value: 'text-emerald-700',
    ring: 'border-emerald-300 ring-1 ring-emerald-200/70',
  },
  sky: {
    bar: 'bg-sky-500',
    iconWrap: 'border-sky-200/80 bg-sky-50 text-sky-600',
    value: 'text-sky-700',
    ring: 'border-sky-300 ring-1 ring-sky-200/70',
  },
  amber: {
    bar: 'bg-amber-500',
    iconWrap: 'border-amber-200/80 bg-amber-50 text-amber-600',
    value: 'text-amber-700',
    ring: 'border-amber-300 ring-1 ring-amber-200/70',
  },
  rose: {
    bar: 'bg-rose-500',
    iconWrap: 'border-rose-200/80 bg-rose-50 text-rose-600',
    value: 'text-rose-700',
    ring: 'border-rose-300 ring-1 ring-rose-200/70',
  },
  slate: {
    bar: 'bg-slate-400',
    iconWrap: 'border-slate-200 bg-slate-100 text-slate-600',
    value: 'text-slate-800',
    ring: 'border-slate-300 ring-1 ring-slate-200',
  },
}

function StatCard({
  label,
  value,
  helper,
  icon: Icon,
  tone = 'blue',
  featured = false,
  active = false,
  onClick,
}) {
  const t = TONES[tone] || TONES.blue
  const isInteractive = typeof onClick === 'function'
  const Tag = isInteractive ? 'button' : 'div'

  const surfaceClass = active
    ? `${t.ring} bg-white shadow-[0_6px_20px_-12px_rgba(0,82,155,0.28)]`
    : featured
      ? 'border-[#00529b]/25 bg-[linear-gradient(180deg,#ffffff_0%,#f7fbff_100%)] shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-14px_rgba(0,82,155,0.25)]'
      : 'border-slate-200/85 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300/90 hover:shadow-[0_6px_18px_-14px_rgba(15,23,42,0.2)]'

  return (
    <Tag
      type={isInteractive ? 'button' : undefined}
      onClick={onClick}
      className={`group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border p-3.5 text-left transition-all duration-200 sm:p-4 ${surfaceClass} ${isInteractive ? 'cursor-pointer hover:-translate-y-0.5' : ''}`}
    >
      {/* Subtle top semantic bar for featured or active card */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[2.5px] transition-opacity duration-200 ${t.bar} ${featured || active ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'}`}
      />

      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold leading-tight text-slate-500">
          {label}
        </span>
        {Icon && (
          <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg border ${t.iconWrap}`}>
            <Icon size={15} strokeWidth={2.1} />
          </span>
        )}
      </div>

      <div className="mt-2.5">
        <p className={`text-[24px] leading-none font-bold tabular-nums tracking-tight sm:text-[26px] ${t.value}`}>
          {value}
        </p>
        {helper && (
          <p className="mt-1.5 truncate text-[11px] font-medium text-slate-400" title={helper}>
            {helper}
          </p>
        )}
      </div>
    </Tag>
  )
}

export default StatCard
