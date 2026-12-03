import { useMemo, useState } from 'react'
import { CalendarCheck2, CalendarClock, CalendarDays, Layers, RotateCcw, Search, SlidersHorizontal, UsersRound, X } from 'lucide-react'
import StatusBadge from '../components/StatusBadge'
import StatCard from '../components/StatCard'
import SectionHeader from '../components/SectionHeader'
import { formatDate, getCustomer, localDateKey } from '../data/workspace'
import {
  calculateProcessMetrics,
  getMeetingOutcome,
  resolveVisitCompletionDate,
} from '../services/visitMetrics'

const monthStart = () => {
  const date = new Date()
  date.setDate(1)
  return localDateKey(date)
}

const monthEnd = () => {
  const date = new Date()
  date.setMonth(date.getMonth() + 1, 0)
  return localDateKey(date)
}

function formatDateTime(iso) {
  if (!iso) return null
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function ReportsPage({ customers = [], appointments = [], processes = [] }) {
  const defaultFrom = useMemo(() => monthStart(), [])
  const defaultTo = useMemo(() => monthEnd(), [])
  const [fromDate, setFromDate] = useState(defaultFrom)
  const [toDate, setToDate] = useState(defaultTo)
  const [statusFilter, setStatusFilter] = useState('Semua status')
  const [query, setQuery] = useState('')
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false)

  const hasCustomDates = fromDate !== defaultFrom || toDate !== defaultTo
  const activeFilterCount = (statusFilter !== 'Semua status' ? 1 : 0) + (hasCustomDates ? 1 : 0)
  const hasAnyFilter = Boolean(query.trim()) || activeFilterCount > 0

  const resetFilters = () => {
    setFromDate(defaultFrom)
    setToDate(defaultTo)
    setStatusFilter('Semua status')
    setQuery('')
  }

  const processById = useMemo(() => {
    const map = new Map()
    for (const proc of processes) {
      map.set(String(proc.id), proc)
    }
    return map
  }, [processes])

  const reportAppointments = useMemo(() => appointments
    .filter((appointment) => {
      const inScheduledRange = appointment.date >= fromDate && appointment.date <= toDate
      if (inScheduledRange) return true
      if (appointment.status === 'Selesai') {
        const completedDate = resolveVisitCompletionDate(appointment)
        return Boolean(completedDate && completedDate >= fromDate && completedDate <= toDate)
      }
      return false
    })
    .filter((appointment) => {
      if (statusFilter === 'Semua status') return true
      return getMeetingOutcome(appointment) === statusFilter
    })
    .filter((appointment) => {
      const customer = getCustomer(customers, appointment.customerId)
      const proc = appointment.processId ? processById.get(String(appointment.processId)) : null
      return `${customer?.name || ''} ${appointment.purpose} ${appointment.notes || ''} ${proc?.title || ''} ${customer?.address || ''}`
        .toLowerCase()
        .includes(query.toLowerCase())
    })
    .sort((first, second) => `${second.date}${second.time}`.localeCompare(`${first.date}${first.time}`)),
    [appointments, customers, fromDate, processById, query, statusFilter, toDate])

  const completedCount = reportAppointments.filter((appointment) => appointment.status === 'Selesai').length
  const followUpCount = reportAppointments.filter((appointment) => getMeetingOutcome(appointment) === 'Follow Up').length
  const rescheduledCount = reportAppointments.filter((appointment) => getMeetingOutcome(appointment) === 'Reschedule').length
  const executeCount = reportAppointments.filter((appointment) => appointment.status === 'Execute').length

  const processMetrics = useMemo(
    () => calculateProcessMetrics(processes, reportAppointments, { start: fromDate, end: toDate }),
    [processes, reportAppointments, fromDate, toDate]
  )

  return (
    <div className="space-y-5">
      {/* ── Page Header ─────────────────────────────────────────────── */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#00529b]/70">
            KCP Iskandar Palembang
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-[22px]">
              Status Kunjungan
            </h2>
            <span className="inline-flex items-center rounded-full border border-[#00529b]/20 bg-[#eaf3fb] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#00529b]">
              {reportAppointments.length} pertemuan
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Rekam jejak seluruh aktivitas pertemuan nasabah (Terjadwal, Follow Up, Execute, Selesai, Reschedule, Tidak Ditemui, dan Batal)
          </p>
        </div>
      </div>

      {/* ── Compact Filter Toolbar ──────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200/85 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          {/* Primary Search + Mobile Filter Toggle */}
          <div className="flex items-center gap-2 lg:flex-1">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari nasabah, tujuan, atau catatan..."
                className="form-control !min-h-[38px] pl-9 text-xs"
                aria-label="Cari riwayat kunjungan"
              />
            </div>

            <button
              type="button"
              onClick={() => setMobileFilterOpen((open) => !open)}
              aria-expanded={mobileFilterOpen}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition lg:hidden ${
                mobileFilterOpen || activeFilterCount > 0
                  ? 'border-[#00529b]/35 bg-[#eaf3fb] text-[#00529b]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal size={14} />
              <span>Filter</span>
              {activeFilterCount > 0 && (
                <span className="flex size-4.5 items-center justify-center rounded-full bg-[#00529b] text-[10px] font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Filter Controls: Always 1-row on lg+, Collapsible on Mobile */}
          <div className={`${mobileFilterOpen ? 'grid' : 'hidden'} grid-cols-1 gap-2 pt-1 sm:grid-cols-3 lg:flex lg:items-center lg:pt-0`}>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="form-control !min-h-[38px] text-xs lg:w-40"
              aria-label="Filter status pertemuan"
            >
              {['Semua status', 'Terjadwal', 'Follow Up', 'Execute', 'Selesai', 'Reschedule', 'Tidak ditemui', 'Batal'].map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>

            <div className="grid grid-cols-1 gap-2 min-[420px]:flex min-[420px]:items-center min-[420px]:gap-1.5 sm:col-span-2 lg:col-span-1">
              <input
                type="date"
                value={fromDate}
                max={toDate}
                onChange={(event) => setFromDate(event.target.value)}
                className="form-control !min-h-[38px] min-w-0 flex-1 text-xs lg:w-[136px] lg:flex-none"
                aria-label="Dari tanggal"
              />
              <span className="hidden shrink-0 text-xs text-slate-400 min-[420px]:inline">–</span>
              <input
                type="date"
                value={toDate}
                min={fromDate}
                onChange={(event) => setToDate(event.target.value)}
                className="form-control !min-h-[38px] min-w-0 flex-1 text-xs lg:w-[136px] lg:flex-none"
                aria-label="Sampai tanggal"
              />
            </div>

            {hasAnyFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-[#00529b] transition hover:border-[#00529b]/30 hover:bg-[#eaf3fb]"
              >
                <RotateCcw size={12} /> Reset
              </button>
            )}
          </div>
        </div>

        {/* Active Filter Summary Chips (Mobile & Compact Overview) */}
        {(statusFilter !== 'Semua status' || hasCustomDates) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 text-[11px]">
            <span className="text-slate-400">Filter aktif:</span>
            {statusFilter !== 'Semua status' && (
              <button
                type="button"
                onClick={() => setStatusFilter('Semua status')}
                className="inline-flex items-center gap-1 rounded-full border border-[#00529b]/20 bg-[#eaf3fb] px-2.5 py-0.5 font-semibold text-[#00529b] hover:bg-blue-100/70"
              >
                <span>Status: {statusFilter}</span>
                <X size={11} />
              </button>
            )}
            {hasCustomDates && (
              <button
                type="button"
                onClick={() => {
                  setFromDate(defaultFrom)
                  setToDate(defaultTo)
                }}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200/70"
              >
                <span>{formatDate(fromDate)} – {formatDate(toDate)}</span>
                <X size={11} />
              </button>
            )}
            <button
              type="button"
              onClick={resetFilters}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold text-[#00529b] transition hover:bg-[#eaf3fb] lg:hidden"
            >
              <RotateCcw size={11} /> Reset semua
            </button>
          </div>
        )}
      </section>

      {/* ── KPI Stat Cards ──────────────────────────────────────────── */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total Pertemuan"
          value={reportAppointments.length}
          helper={`${processMetrics.totalProcessCount} rangkaian · ${executeCount} Execute`}
          icon={CalendarDays}
          tone="blue"
          featured
        />
        <StatCard
          label="Pertemuan Selesai"
          value={completedCount}
          helper={`${processMetrics.completedProcessCount} rangkaian tuntas`}
          icon={CalendarCheck2}
          tone="emerald"
        />
        <StatCard
          label="Hasil Follow Up"
          value={followUpCount}
          helper="Pertemuan lanjutan"
          icon={CalendarClock}
          tone="sky"
        />
        <StatCard
          label="Reschedule"
          value={rescheduledCount}
          helper="Penjadwalan ulang"
          icon={UsersRound}
          tone="orange"
        />
      </section>

      {/* ── Mobile Visit Cards ──────────────────────────────────────── */}
      <div className="space-y-3 md:hidden">
        {reportAppointments.length > 0 ? reportAppointments.map((appointment) => {
          const customer = getCustomer(customers, appointment.customerId)
          const proc = appointment.processId ? processById.get(String(appointment.processId)) : null
          const outcome = getMeetingOutcome(appointment)
          const cleanNote = (appointment.notes || '').replace(/^\[Follow Up\]\s*/i, '').trim()

          return (
            <article
              key={appointment.id}
              className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-slate-300/80"
            >
              <div className="p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-[13px] font-semibold text-slate-900">
                        {customer?.name || 'Nasabah dihapus'}
                      </p>
                      {appointment.meetingSequence && (
                        <span className="rounded bg-[#eaf3fb] px-1.5 py-0.5 text-[9.5px] font-bold text-[#00529b]">
                          Pertemuan #{appointment.meetingSequence}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[10.5px] tabular-nums text-slate-400">
                      {formatDate(appointment.date)} · {appointment.time}
                      {appointment.rmName && ` · ${appointment.rmName}`}
                    </p>
                  </div>
                  <StatusBadge status={outcome} />
                </div>
                <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-600">
                  <p className="font-medium text-slate-800">{proc?.title || appointment.purpose}</p>
                  {cleanNote && <p className="text-[11px] italic text-slate-600">"{cleanNote}"</p>}
                  {appointment.nextVisitDate && (
                    <p className="text-[10.5px] font-medium text-[#00529b]">
                      Tindak lanjut: {formatDate(appointment.nextVisitDate)}
                    </p>
                  )}
                  {appointment.completedAt && (
                    <p className="text-[10.5px] text-emerald-700">
                      Selesai: {formatDateTime(appointment.completedAt)}
                    </p>
                  )}
                </div>
              </div>
            </article>
          )
        }) : (
          <div className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white p-8 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <CalendarDays size={20} className="text-slate-300" />
            <p className="text-[11.5px] text-slate-400">Belum ada riwayat pertemuan pada filter ini.</p>
          </div>
        )}
      </div>

      {/* ── Desktop Table Section ───────────────────────────────────── */}
      <section className="hidden overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:block">
        <SectionHeader
          icon={CalendarDays}
          title="Riwayat Seluruh Pertemuan"
          subtitle={`${reportAppointments.length} pertemuan ditemukan pada periode terpilih`}
        />

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500">
                <th className="px-5 py-2.5">Tanggal / Urutan</th>
                <th className="px-4 py-2.5">Nasabah &amp; RM</th>
                <th className="px-4 py-2.5">Rangkaian &amp; Catatan Pertemuan</th>
                <th className="px-4 py-2.5">Tindak Lanjut / Selesai</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {reportAppointments.length > 0 ? (
                reportAppointments.map((appointment) => {
                  const customer = getCustomer(customers, appointment.customerId)
                  const proc = appointment.processId ? processById.get(String(appointment.processId)) : null
                  const outcome = getMeetingOutcome(appointment)
                  const cleanNote = (appointment.notes || '').replace(/^\[Follow Up\]\s*/i, '').trim()

                  return (
                    <tr key={appointment.id} className="group transition-colors hover:bg-[#f9fbfe]">
                      <td className="whitespace-nowrap px-5 py-3">
                        <p className="text-[12.5px] font-semibold tabular-nums text-slate-800">
                          {formatDate(appointment.date)}
                        </p>
                        <p className="font-mono text-[10.5px] tabular-nums text-slate-400">{appointment.time}</p>
                        {appointment.meetingSequence && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded bg-[#eaf3fb] px-1.5 py-0.5 text-[9.5px] font-bold text-[#00529b]">
                            <Layers size={9} /> Pertemuan #{appointment.meetingSequence}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[12.5px] font-semibold text-slate-900">{customer?.name || 'Nasabah dihapus'}</p>
                        <p className="text-[10.5px] text-slate-500">
                          {appointment.rmName || (appointment.rmId ? `RM #${String(appointment.rmId).slice(0, 6)}` : '-')}
                        </p>
                      </td>
                      <td className="max-w-[300px] px-4 py-3">
                        <p className="text-[12px] font-medium text-slate-800">
                          {proc?.title || appointment.purpose}
                        </p>
                        {cleanNote ? (
                          <p className="mt-0.5 line-clamp-2 text-[11px] italic text-slate-600">"{cleanNote}"</p>
                        ) : (
                          <p className="mt-0.5 text-[10.5px] text-slate-400">Belum ada catatan hasil.</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[11px]">
                        {appointment.nextVisitDate && (
                          <p className="font-medium text-[#00529b]">
                            Lanjut: {formatDate(appointment.nextVisitDate)}
                          </p>
                        )}
                        {appointment.executedAt && (
                          <p className="text-indigo-700">
                            Execute: {formatDateTime(appointment.executedAt)}
                          </p>
                        )}
                        {appointment.completedAt && (
                          <p className="text-emerald-700">
                            Tercatat: {formatDateTime(appointment.completedAt)}
                          </p>
                        )}
                        {!appointment.nextVisitDate && !appointment.executedAt && !appointment.completedAt && (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge status={outcome} />
                      </td>
                    </tr>
                  )
                })
              ) : (
                <tr>
                  <td colSpan={5} className="py-12 text-center">
                    <CalendarDays className="mx-auto mb-1.5 size-8 text-slate-300" />
                    <p className="text-xs text-slate-400">Belum ada riwayat pertemuan pada filter ini.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

export default ReportsPage
