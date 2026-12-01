import { useState, useMemo } from 'react'
import {
  Calendar,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  User,
  XCircle,
} from 'lucide-react'
import Modal from './Modal'
import StatusBadge from './StatusBadge'
import { formatDate } from '../data/workspace'
import { getMeetingOutcome } from '../services/visitMetrics'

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

const PROCESS_STATUS_LABEL = {
  aktif: { label: 'Rangkaian Aktif', cls: 'border-blue-200 bg-blue-50 text-[#00529b]' },
  execute: { label: 'Rangkaian Execute', cls: 'border-indigo-200 bg-indigo-50 text-indigo-700' },
  selesai: { label: 'Rangkaian Selesai', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  batal: { label: 'Rangkaian Dibatalkan', cls: 'border-slate-200 bg-slate-100 text-slate-600' },
}

function CustomerActivityTimelineModal({
  customer,
  appointments = [],
  followUps = [],
  processes = [],
  onClose,
  onNewAppointment,
  onNewFollowUp,
  onOpenMeeting,
}) {
  const [activeTab, setActiveTab] = useState('Kunjungan') // 'Kunjungan' | 'Follow-up'

  const customerProcesses = useMemo(() => {
    if (!customer?.id) return []
    return (processes || []).filter((p) => String(p.customerId) === String(customer.id))
  }, [customer, processes])

  const processById = useMemo(() => {
    const map = new Map()
    for (const p of customerProcesses) {
      map.set(String(p.id), p)
    }
    return map
  }, [customerProcesses])

  const customerAppointments = useMemo(() => {
    if (!customer?.id) return []
    return (appointments || [])
      .filter((a) => String(a.customerId) === String(customer.id))
      .sort((a, b) => {
        const seqDiff = (Number(a.meetingSequence) || 0) - (Number(b.meetingSequence) || 0)
        if (a.processId && a.processId === b.processId && seqDiff !== 0) return seqDiff
        return `${a.date || ''}T${a.time || ''}`.localeCompare(`${b.date || ''}T${b.time || ''}`)
      })
  }, [customer, appointments])

  const appointmentById = useMemo(() => {
    const map = new Map()
    for (const a of customerAppointments) {
      map.set(String(a.id), a)
    }
    return map
  }, [customerAppointments])

  const customerFollowUps = useMemo(() => {
    if (!customer?.id) return []
    return (followUps || [])
      .filter((f) => String(f.customerId) === String(customer.id))
      .sort((a, b) => `${b.date || ''}T${b.time || ''}`.localeCompare(`${a.date || ''}T${a.time || ''}`))
  }, [customer, followUps])

  // Group Riwayat Kunjungan by processId; keep historical rows with processId=null separate (never fabricate grouping!)
  const groupedVisits = useMemo(() => {
    const groups = new Map()
    const legacy = []

    for (const apt of customerAppointments) {
      if (apt.processId) {
        const pid = String(apt.processId)
        if (!groups.has(pid)) {
          const proc = processById.get(pid)
          groups.set(pid, {
            id: pid,
            title: proc?.title || apt.purpose || 'Rangkaian Kunjungan',
            status: proc?.status || (apt.status === 'Selesai' ? 'selesai' : apt.status === 'Execute' ? 'execute' : 'aktif'),
            startedAt: proc?.startedAt || apt.date,
            completedAt: proc?.completedAt || null,
            rmName: proc?.rmName || apt.rmName || '',
            meetings: [],
          })
        }
        groups.get(pid).meetings.push(apt)
      } else {
        legacy.push(apt)
      }
    }

    const list = Array.from(groups.values()).map((g) => ({
      ...g,
      meetings: g.meetings.sort(
        (a, b) => (Number(a.meetingSequence) || 0) - (Number(b.meetingSequence) || 0) || `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)
      ),
    }))

    // Sort newest process first
    list.sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))

    return { processGroups: list, legacyMeetings: legacy }
  }, [customerAppointments, processById])

  const getOutcomeIcon = (outcome) => {
    switch (outcome) {
      case 'Selesai':
        return { Icon: CalendarCheck2, ring: 'border-emerald-500 text-emerald-600' }
      case 'Execute':
        return { Icon: CheckCircle2, ring: 'border-indigo-500 text-indigo-600' }
      case 'Follow Up':
        return { Icon: CalendarClock, ring: 'border-sky-500 text-sky-600' }
      case 'Reschedule':
        return { Icon: RotateCcw, ring: 'border-amber-500 text-amber-600' }
      case 'Tidak ditemui':
      case 'Batal':
        return { Icon: XCircle, ring: 'border-rose-500 text-rose-600' }
      default:
        return { Icon: Calendar, ring: 'border-[#00529b] text-[#00529b]' }
    }
  }

  return (
    <Modal
      title={`Riwayat Aktivitas: ${customer.name}`}
      description="Riwayat Kunjungan per rangkaian pertemuan dan Riwayat Follow Up disimpan terpisah secara permanen."
      onClose={onClose}
      wide
    >
      <div className="space-y-4">
        {/* Customer Header */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-900">{customer.name}</span>
              <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#00529b] border border-blue-200">
                {customer.loanStatus}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              <Phone size={12} className="inline mr-1 text-slate-400" />
              {customer.phone || '-'} · <MapPin size={12} className="inline mr-1 text-slate-400" />
              {customer.address}
            </p>
            {(customer.picName || customer.customerKind || customer.businessType) && (
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                {customer.picName && <span>PIC: <strong className="font-semibold text-slate-700">{customer.picName}</strong></span>}
                {customer.customerKind && <span>Jenis: {customer.customerKind}</span>}
                {customer.businessType && <span>Usaha: {customer.businessType}</span>}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onNewFollowUp && (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onNewFollowUp(customer)
                }}
                className="button-secondary text-xs py-1.5"
              >
                <Plus size={13} /> Follow-up
              </button>
            )}
            {onNewAppointment && (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onNewAppointment(customer)
                }}
                className="button-orange text-xs py-1.5"
              >
                <Plus size={13} /> Jadwal Baru
              </button>
            )}
          </div>
        </div>

        {/* Separated History Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('Kunjungan')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'Kunjungan'
                  ? 'bg-[#eaf3fb] text-[#00529b] border border-blue-200'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Riwayat Kunjungan ({customerAppointments.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('Follow-up')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'Follow-up'
                  ? 'bg-[#eaf3fb] text-[#00529b] border border-blue-200'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Riwayat Follow Up ({customerFollowUps.length})
            </button>
          </div>
          <span className="text-[11px] text-slate-400">
            {groupedVisits.processGroups.length} rangkaian proses
          </span>
        </div>

        {/* TAB 1: RIWAYAT KUNJUNGAN */}
        {activeTab === 'Kunjungan' && (
          <div className="max-h-[440px] space-y-4 overflow-y-auto pr-1">
            {groupedVisits.processGroups.length > 0 && groupedVisits.processGroups.map((group) => {
              const badge = PROCESS_STATUS_LABEL[group.status] || PROCESS_STATUS_LABEL.aktif
              return (
                <section key={group.id} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-lg bg-[#eaf3fb] text-[#00529b] border border-blue-200/70">
                        <Layers size={14} />
                      </span>
                      <div>
                        <p className="text-xs font-bold text-slate-900">{group.title}</p>
                        <p className="text-[10.5px] text-slate-500">
                          {group.meetings.length} pertemuan tercatat
                          {group.completedAt && ` · Selesai ${formatDateTime(group.completedAt)}`}
                        </p>
                      </div>
                    </div>
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>

                  <div className="relative border-l-2 border-slate-200 ml-3.5 space-y-3 py-1">
                    {group.meetings.map((meeting, idx) => {
                      const outcome = getMeetingOutcome(meeting)
                      const { Icon, ring } = getOutcomeIcon(outcome)
                      const cleanNote = (meeting.notes || '').replace(/^\[Follow Up\]\s*/i, '').trim()

                      return (
                        <div key={meeting.id} className="relative pl-6">
                          <div className={`absolute -left-[15px] top-1 flex size-7 items-center justify-center rounded-full border-2 bg-white shadow-xs ${ring}`}>
                            <Icon size={13} />
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-[#eaf3fb] px-1.5 py-0.5 text-[10px] font-bold text-[#00529b]">
                                  Pertemuan #{meeting.meetingSequence || idx + 1}
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-slate-700">
                                  {formatDate(meeting.date)} · {meeting.time}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <StatusBadge status={outcome} />
                                {onOpenMeeting && meeting.status === 'Terjadwal' && group.status !== 'selesai' && group.status !== 'batal' && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenMeeting(meeting)}
                                    className="rounded-md bg-[#00529b] px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-[#00447f]"
                                  >
                                    Update Hasil
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                              <span className="inline-flex items-center gap-1">
                                <User size={11} className="text-slate-400" />
                                {meeting.rmName || (meeting.rmId ? `RM #${String(meeting.rmId).slice(0, 6)}` : 'RM')}
                              </span>
                              {meeting.nextVisitDate && (
                                <span className="inline-flex items-center gap-1 text-[#00529b] font-medium">
                                  <CalendarClock size={11} />
                                  Tindak lanjut: {formatDate(meeting.nextVisitDate)}
                                </span>
                              )}
                              {meeting.executedAt && (
                                <span className="inline-flex items-center gap-1 text-indigo-700">
                                  <Clock size={11} />
                                  Execute: {formatDateTime(meeting.executedAt)}
                                </span>
                              )}
                              {meeting.completedAt && (
                                <span className="inline-flex items-center gap-1 text-emerald-700">
                                  <CheckCircle2 size={11} />
                                  Tercatat: {formatDateTime(meeting.completedAt)}
                                </span>
                              )}
                            </div>

                            {cleanNote ? (
                              <p className="mt-2 border-l-2 border-slate-300 pl-2 text-xs italic text-slate-700">
                                "{cleanNote}"
                              </p>
                            ) : (
                              <p className="mt-1.5 text-[11px] text-slate-400">Belum ada catatan hasil pertemuan.</p>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )
            })}

            {/* Legacy ungrouped visits (never fabricate process_id!) */}
            {groupedVisits.legacyMeetings.length > 0 && (
              <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-2.5">
                <p className="text-xs font-bold text-slate-700">Kunjungan Historis (Data Sebelum Rangkaian Proses)</p>
                {groupedVisits.legacyMeetings.map((meeting) => {
                  const outcome = getMeetingOutcome(meeting)
                  const cleanNote = (meeting.notes || '').replace(/^\[Follow Up\]\s*/i, '').trim()
                  return (
                    <div key={meeting.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {formatDate(meeting.date)} · {meeting.time} · {meeting.purpose}
                        </span>
                        <StatusBadge status={outcome} />
                      </div>
                      {cleanNote && <p className="mt-1.5 text-slate-600 italic">"{cleanNote}"</p>}
                      {meeting.completedAt && (
                        <p className="mt-1 text-[10.5px] text-emerald-700">Selesai: {formatDateTime(meeting.completedAt)}</p>
                      )}
                    </div>
                  )
                })}
              </section>
            )}

            {customerAppointments.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-slate-400">
                <Calendar className="mx-auto size-8 text-slate-300 mb-1" />
                <p className="text-xs font-semibold text-slate-700">Belum ada riwayat kunjungan</p>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: RIWAYAT FOLLOW UP (TERPISAH) */}
        {activeTab === 'Follow-up' && (
          <div className="max-h-[440px] space-y-2.5 overflow-y-auto pr-1">
            {customerFollowUps.length > 0 ? (
              customerFollowUps.map((fu) => {
                const linkedApt = fu.appointmentId ? appointmentById.get(String(fu.appointmentId)) : null
                const linkedProc = fu.processId ? processById.get(String(fu.processId)) : null
                return (
                  <div key={fu.id} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">{fu.type}</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {formatDate(fu.date)} · {fu.time}
                        </span>
                      </div>
                      <StatusBadge status={fu.status} />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500">
                      {linkedProc && (
                        <span className="rounded border border-blue-100 bg-blue-50/70 px-1.5 py-0.5 font-semibold text-[#00529b]">
                          Rangkaian: {linkedProc.title} ({linkedProc.status})
                        </span>
                      )}
                      {linkedApt && (
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-700">
                          Pertemuan #{linkedApt.meetingSequence || 1} · {formatDate(linkedApt.date)}
                        </span>
                      )}
                      {fu.completedAt && (
                        <span className="text-emerald-700 font-medium">
                          Diselesaikan: {formatDateTime(fu.completedAt)}
                        </span>
                      )}
                    </div>

                    {fu.notes && (
                      <p className="mt-2 text-slate-700">
                        <span className="font-semibold text-slate-500">Agenda:</span> {fu.notes}
                      </p>
                    )}
                    {fu.resultNotes && (
                      <p className="mt-1 font-medium text-emerald-700">
                        Hasil: "{fu.resultNotes}"
                      </p>
                    )}
                  </div>
                )
              })
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-slate-400">
                <CalendarClock className="mx-auto size-8 text-slate-300 mb-1" />
                <p className="text-xs font-semibold text-slate-700">Belum ada riwayat Follow Up</p>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end border-t border-slate-100 pt-3">
          <button type="button" onClick={onClose} className="button-secondary !min-h-[44px] w-full sm:w-auto">
            Tutup
          </button>
        </div>
      </div>
    </Modal>
  )
}

export default CustomerActivityTimelineModal
