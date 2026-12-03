function SectionHeader({ icon: Icon, title, subtitle, trailing }) {
  return (
    <div className="flex flex-col gap-2 border-b border-slate-200/80 bg-[linear-gradient(180deg,#fbfdff_0%,#f8fafc_100%)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5">
      <div className="flex min-w-0 items-start gap-2.5">
        {Icon && (
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-[#00529b]/15 bg-[#eaf3fb] text-[#00529b]">
            <Icon size={14} strokeWidth={2.2} />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="truncate text-[13.5px] font-bold tracking-tight text-slate-900">{title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{subtitle}</p>
          )}
        </div>
      </div>
      {trailing && <div className="shrink-0 self-start sm:self-auto">{trailing}</div>}
    </div>
  )
}

export default SectionHeader
