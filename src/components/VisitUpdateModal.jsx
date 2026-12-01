import { useState, useMemo, useRef } from 'react'
import {
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  Layers,
  LoaderCircle,
  Lock,
  MapPin,
  XCircle,
} from 'lucide-react'
import Modal from './Modal'
import StatusBadge from './StatusBadge'
import { recordVisitMeetingOutcome, validateAppointmentApiReady } from '../services/jadwalKunjungan'
import { getMeetingOutcome } from '../services/visitMetrics'
import { useAuth } from '../context/useAuth'

function formatTimestamp(iso) {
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

function defaultNextDate(baseDate, daysAhead = 7) {
  const base = baseDate ? new Date(`${baseDate}T12:00:00`) : new Date()
  if (Number.isNaN(base.getTime())) {
    const d = new Date()
    d.setDate(d.getDate() + daysAhead)
    return d.toISOString().split('T')[0]
  }
  base.setDate(base.getDate() + daysAhead)
  return base.toISOString().split('T')[0]
}

function VisitUpdateModal({
  appointment,
  customer,
  process = null,
  appointments = [],
  onClose,
  onSubmit,
}) {
  const { user, profile, role } = useAuth()
  const currentUser = useMemo(() => ({
    id: user?.id || null,
    email: user?.email || null,
    nama: profile?.nama || user?.email?.split('@')[0] || 'RM',
    role: role || 'rm',
    status: profile?.status || 'approved',
  }), [user?.id, user?.email, profile?.nama, profile?.status, role])

  const currentOutcome = getMeetingOutcome(appointment)

  // Check if this meeting already has a subsequent meeting in the same process
  const hasNextMeeting = useMemo(() => {
    if (!appointment?.processId) return false
    const currentSeq = Number(appointment.meetingSequence) || 1
    return appointments.some(
      (a) =>
        String(a.processId) === String(appointment.processId) &&
        String(a.id) !== String(appointment.id) &&
        (Number(a.meetingSequence) || 1) > currentSeq
    )
  }, [appointments, appointment])

  const isProcessClosed = process && (process.status === 'selesai' || process.status === 'batal')
  const isMeetingLocked =
    isProcessClosed ||
    ['Selesai', 'Batal', 'Follow Up', 'Tidak ditemui'].includes(currentOutcome) ||
    (currentOutcome === 'Reschedule' && hasNextMeeting) ||
    (currentOutcome === 'Execute' && hasNextMeeting)

  const outcomes = isMeetingLocked
    ? [currentOutcome]
    : ['Follow Up', 'Execute', 'Selesai', 'Reschedule', 'Tidak ditemui', 'Batal']

  const initialStatus = isMeetingLocked
    ? currentOutcome
    : currentOutcome === 'Execute'
      ? 'Selesai'
      : 'Follow Up'

  const [status, setStatus] = useState(initialStatus)
  const [notes, setNotes] = useState(
    (appointment.notes || '').replace(/^\[Follow Up\]\s*/i, '').trim()
  )
  const [nextDate, setNextDate] = useState(() => defaultNextDate(appointment.date, 7))
  const [nextTime, setNextTime] = useState(appointment.time || '09:00')
  const [followUpType, setFollowUpType] = useState('Pertemuan/Kunjungan Ulang')
  const [scheduleNextForExecute, setScheduleNextForExecute] = useState(true)
  const [scheduleNextForUnmet, setScheduleNextForUnmet] = useState(false)

  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  // Idempotency token per form attempt — regenerated only when user changes inputs
  const requestIdRef = useRef(null)
  const resetRequestId = () => {
    requestIdRef.current = null
  }

  const requiresNextDate = status === 'Follow Up' || status === 'Reschedule'
  const shouldIncludeNextDate =
    requiresNextDate ||
    (status === 'Execute' && scheduleNextForExecute) ||
    (status === 'Tidak ditemui' && scheduleNextForUnmet)

  const submit = async (event) => {
    event.preventDefault()
    if (isMeetingLocked) return
    setError('')

    if (shouldIncludeNextDate) {
      if (!nextDate) {
        setError('Tanggal pertemuan berikutnya wajib diisi.')
        return
      }
      if (!nextTime) {
        setError('Jam pertemuan berikutnya wajib diisi.')
        return
      }
    }

    if (!requestIdRef.current) {
      requestIdRef.current = `req-${appointment.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    }

    setIsSaving(true)

    try {
      validateAppointmentApiReady(appointment)

      const result = await recordVisitMeetingOutcome(
        appointment,
        {
          status,
          newDate: shouldIncludeNextDate ? nextDate : null,
          newTime: shouldIncludeNextDate ? nextTime : null,
          followUpType,
          notes: notes.trim(),
          requestId: requestIdRef.current,
        },
        currentUser
      )

      await onSubmit(result)
      onClose()
    } catch (submitError) {
      console.error('Gagal menyimpan hasil pertemuan:', submitError)
      // Reset idempotency key on validation error so user can fix input & retry
      resetRequestId()
      setError(submitError instanceof Error ? submitError.message : 'Gagal menyimpan hasil pertemuan.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      title={isMeetingLocked ? 'Detail Hasil Pertemuan' : 'Update Hasil Pertemuan'}
      description={
        isMeetingLocked
          ? 'Riwayat pertemuan tersimpan permanen dan tidak dapat ditimpa.'
          : 'Catat hasil pertemuan ini. Jadwal lanjutan akan dibuat sebagai pertemuan baru tanpa menimpa riwayat sebelumnya.'
      }
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {/* Customer & Meeting Context Header */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-sm font-bold text-slate-900 truncate">{customer?.name || 'Nasabah'}</p>
                {appointment.meetingSequence && (
                  <span className="inline-flex items-center gap-1 rounded border border-[#00529b]/20 bg-[#eaf3fb] px-1.5 py-0.5 text-[10px] font-bold text-[#00529b]">
                    <Layers size={10} /> Pertemuan #{appointment.meetingSequence}
                  </span>
                )}
              </div>
              {customer?.picName && <p className="mt-0.5 text-xs text-slate-600">PIC: {customer.picName}</p>}
              {customer?.phone && (
                <a href={`tel:${customer.phone.replace(/[^\d+]/g, '')}`} className="mt-0.5 inline-flex text-xs text-[#00529b] hover:underline">
                  No. Telepon: {customer.phone}
                </a>
              )}
              <p className="mt-0.5 text-xs text-slate-500">
                RM: {appointment.rmName || currentUser.nama} · {appointment.date} · {appointment.time}
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-700">{appointment.purpose}</p>
              {process && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Rangkaian: <strong className="text-slate-700">{process.title}</strong> ({process.status})
                </p>
              )}
              {customer?.address && (
                <p className="mt-1 flex items-start gap-1 text-xs text-slate-600 line-clamp-1">
                  <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
                  <span>{customer.address}</span>
                </p>
              )}
            </div>
            <StatusBadge status={currentOutcome} />
          </div>

          {isMeetingLocked && (
            <div className="mt-2.5 flex items-start gap-2 border-t border-slate-200 pt-2.5 text-xs text-slate-600">
              <Lock size={14} className="mt-0.5 shrink-0 text-slate-400" />
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-700">Pertemuan ini sudah tercatat permanen.</p>
                {appointment.executedAt && (
                  <p className="text-[11px] text-slate-500">Execute dicatat: {formatTimestamp(appointment.executedAt)}</p>
                )}
                {appointment.completedAt && (
                  <p className="text-[11px] text-slate-500">Selesai dicatat: {formatTimestamp(appointment.completedAt)}</p>
                )}
                {appointment.nextVisitDate && (
                  <p className="text-[11px] text-[#00529b]">
                    Jadwal pertemuan berikutnya: <strong>{appointment.nextVisitDate}</strong> — lakukan pembaruan pada pertemuan berikutnya tersebut.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Status Selection */}
        {!isMeetingLocked && (
          <fieldset>
            <legend className="mb-2 text-xs font-semibold text-slate-700">Pilih Hasil Pertemuan Ini</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {outcomes.map((outcome) => {
                const isSelected = status === outcome
                return (
                  <button
                    type="button"
                    key={outcome}
                    onClick={() => {
                      setStatus(outcome)
                      resetRequestId()
                    }}
                    className={`min-h-[44px] rounded-lg border px-2.5 py-2.5 text-xs font-semibold transition text-center ${
                      isSelected
                        ? 'border-[#00529b] bg-[#eaf3fb] text-[#00529b] ring-1 ring-blue-200 font-bold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {outcome}
                  </button>
                )
              })}
            </div>
          </fieldset>
        )}

        {/* Status Explanation Banners */}
        {!isMeetingLocked && status === 'Follow Up' && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 text-xs text-sky-950 flex items-start gap-2">
            <Calendar size={16} className="shrink-0 text-sky-600 mt-0.5" />
            <div>
              <p className="font-bold text-sky-900">Hasil: Pertemuan Terlaksana — Perlu Follow Up</p>
              <p className="mt-0.5 text-sky-800">
                Catatan pertemuan ini disimpan permanen. Sistem akan membuat jadwal pertemuan berikutnya sebagai record baru dan menambahkannya ke halaman Follow Up.
              </p>
            </div>
          </div>
        )}

        {!isMeetingLocked && status === 'Execute' && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-xs text-indigo-950 flex items-start gap-2">
            <CheckCircle2 size={16} className="shrink-0 text-indigo-600 mt-0.5" />
            <div>
              <p className="font-bold text-indigo-900">Hasil: Sepakat / Dalam Proses (Execute)</p>
              <p className="mt-0.5 text-indigo-800">
                Nasabah menyetujui penawaran tetapi rangkaian proses belum selesai. Anda dapat menjadwalkan pertemuan lanjutan agar catatan Execute tetap utuh dan tidak tertimpa saat penetapan Selesai nanti.
              </p>
            </div>
          </div>
        )}

        {!isMeetingLocked && status === 'Selesai' && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-950 flex items-start gap-2">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-600 mt-0.5" />
            <div>
              <p className="font-bold text-emerald-900">Hasil: Seluruh Rangkaian Proses Selesai</p>
              <p className="mt-0.5 text-emerald-800">
                Menutup rangkaian proses ini, menyimpan hasil pertemuan terakhir, mempertahankan seluruh riwayat pertemuan &amp; Follow Up, serta mengeluarkan agenda aktif rangkaian ini dari daftar aktif.
              </p>
            </div>
          </div>
        )}

        {!isMeetingLocked && status === 'Reschedule' && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-950 flex items-start gap-2">
            <Clock size={16} className="shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="font-bold text-amber-900">Hasil: Reschedule (Nasabah Berhalangan)</p>
              <p className="mt-0.5 text-amber-800">
                Jadwal ini dicatat sebagai Reschedule secara permanen dan pertemuan pengganti akan dibuat pada tanggal baru (terpisah dari Follow Up).
              </p>
            </div>
          </div>
        )}

        {!isMeetingLocked && status === 'Tidak ditemui' && (
          <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-xs text-rose-900 flex items-start gap-2">
            <Info size={15} className="shrink-0 text-rose-500 mt-0.5" />
            <span>
              Nasabah tidak berhasil ditemui pada pertemuan ini. Anda dapat mengaktifkan jadwal kunjungan ulang di bawah jika diperlukan.
            </span>
          </div>
        )}

        {!isMeetingLocked && status === 'Batal' && (
          <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-xs text-rose-800 flex items-start gap-2">
            <XCircle size={15} className="shrink-0 text-rose-500 mt-0.5" />
            <span>
              Pertemuan ini akan dibatalkan. Riwayat pertemuan sebelumnya tetap tersimpan dan rangkaian ditutup jika tidak ada agenda aktif lain.
            </span>
          </div>
        )}

        {/* Next Meeting Scheduler: Follow Up (Required) */}
        {!isMeetingLocked && status === 'Follow Up' && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-3">
            <div className="flex items-center gap-2 border-b border-blue-100 pb-2">
              <Calendar className="size-4 text-[#00529b]" />
              <span className="text-xs font-bold text-[#00529b]">Jadwal Pertemuan Berikutnya (Wajib)</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                Tanggal Pertemuan Berikutnya
                <input
                  type="date"
                  value={nextDate}
                  onChange={(e) => {
                    setNextDate(e.target.value)
                    resetRequestId()
                  }}
                  required
                  className="form-control mt-1 text-xs"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Jam Pertemuan
                <input
                  type="time"
                  value={nextTime}
                  onChange={(e) => {
                    setNextTime(e.target.value)
                    resetRequestId()
                  }}
                  required
                  className="form-control mt-1 text-xs"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                Jenis Tindak Lanjut
                <select
                  value={followUpType}
                  onChange={(e) => setFollowUpType(e.target.value)}
                  className="form-control mt-1 text-xs"
                >
                  <option>Pertemuan/Kunjungan Ulang</option>
                  <option>Melengkapi Dokumen</option>
                  <option>Telepon</option>
                  <option>WhatsApp</option>
                  <option>Penawaran Produk</option>
                  <option>Lainnya</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {/* Next Meeting Scheduler: Reschedule (Required) */}
        {!isMeetingLocked && status === 'Reschedule' && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 sm:grid-cols-2">
            <label className="form-label text-amber-950">
              <span className="flex items-center gap-1.5"><Calendar size={13} /> Tanggal Baru (Wajib)</span>
              <input
                type="date"
                value={nextDate}
                onChange={(e) => {
                  setNextDate(e.target.value)
                  resetRequestId()
                }}
                required
                className="form-control mt-1"
              />
            </label>
            <label className="form-label text-amber-950">
              <span className="flex items-center gap-1.5"><Clock size={13} /> Jam Baru (Wajib)</span>
              <input
                type="time"
                value={nextTime}
                onChange={(e) => {
                  setNextTime(e.target.value)
                  resetRequestId()
                }}
                required
                className="form-control mt-1"
              />
            </label>
          </div>
        )}

        {/* Optional Next Meeting Scheduler for Execute */}
        {!isMeetingLocked && status === 'Execute' && (
          <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-indigo-900">
              <input
                type="checkbox"
                checked={scheduleNextForExecute}
                onChange={(e) => {
                  setScheduleNextForExecute(e.target.checked)
                  resetRequestId()
                }}
                className="size-4 rounded text-[#00529b] focus:ring-[#00529b]"
              />
              <span>Jadwalkan pertemuan lanjutan untuk menyelesaikan proses Execute</span>
            </label>
            {scheduleNextForExecute && (
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 pt-2.5 border-t border-indigo-100">
                <label className="text-xs font-semibold text-slate-700">
                  Tanggal Pertemuan Lanjutan
                  <input
                    type="date"
                    value={nextDate}
                    onChange={(e) => {
                      setNextDate(e.target.value)
                      resetRequestId()
                    }}
                    required
                    className="form-control mt-1 text-xs"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Jam Pertemuan
                  <input
                    type="time"
                    value={nextTime}
                    onChange={(e) => {
                      setNextTime(e.target.value)
                      resetRequestId()
                    }}
                    required
                    className="form-control mt-1 text-xs"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Jenis Tindak Lanjut
                  <select
                    value={followUpType}
                    onChange={(e) => setFollowUpType(e.target.value)}
                    className="form-control mt-1 text-xs"
                  >
                    <option>Melengkapi Dokumen</option>
                    <option>Pertemuan/Kunjungan Ulang</option>
                    <option>Telepon</option>
                    <option>WhatsApp</option>
                    <option>Penawaran Produk</option>
                    <option>Lainnya</option>
                  </select>
                </label>
              </div>
            )}
          </div>
        )}

        {/* Optional Next Meeting Scheduler for Tidak Ditemui */}
        {!isMeetingLocked && status === 'Tidak ditemui' && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={scheduleNextForUnmet}
                onChange={(e) => {
                  setScheduleNextForUnmet(e.target.checked)
                  resetRequestId()
                }}
                className="size-4 rounded text-[#00529b] focus:ring-[#00529b]"
              />
              <span>Sekaligus jadwalkan kunjungan ulang berikutnya</span>
            </label>
            {scheduleNextForUnmet && (
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 pt-2.5 border-t border-slate-200">
                <label className="text-xs font-semibold text-slate-700">
                  Tanggal Kunjungan Ulang
                  <input
                    type="date"
                    value={nextDate}
                    onChange={(e) => setNextDate(e.target.value)}
                    required
                    className="form-control mt-1 text-xs"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Jam Kunjungan Ulang
                  <input
                    type="time"
                    value={nextTime}
                    onChange={(e) => setNextTime(e.target.value)}
                    required
                    className="form-control mt-1 text-xs"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {/* Notes Input */}
        <div>
          <label className="form-label">
            <span className="flex items-center gap-1 text-slate-700">
              <FileText size={13} /> Catatan Hasil Pertemuan
            </span>
            <textarea
              rows={3}
              value={notes}
              disabled={isMeetingLocked}
              onChange={(e) => {
                setNotes(e.target.value)
                resetRequestId()
              }}
              placeholder="Tuliskan ringkasan pembicaraan, respon nasabah, kesepakatan, atau hasil akhir pertemuan ini..."
              className="form-control mt-1 text-xs disabled:bg-slate-50 disabled:text-slate-600"
            />
          </label>
        </div>

        {error && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">
            {error}
          </p>
        )}

        {/* Footer Actions */}
        <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-col-reverse justify-end gap-2 border-t border-slate-100 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:static sm:mx-0 sm:mb-0 sm:flex-row sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="button-secondary !min-h-[44px] w-full disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {isMeetingLocked ? 'Tutup' : 'Batal'}
          </button>
          {!isMeetingLocked && (
            <button
              type="submit"
              disabled={isSaving}
              className="button-orange !min-h-[44px] w-full disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {isSaving ? (
                <>
                  <LoaderCircle size={14} className="animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <span>
                  {status === 'Selesai'
                    ? 'Tandai Rangkaian Selesai'
                    : status === 'Execute'
                      ? scheduleNextForExecute
                        ? 'Simpan Execute & Buat Jadwal Lanjutan'
                        : 'Simpan Hasil (Execute)'
                      : status === 'Follow Up'
                        ? 'Simpan & Buat Pertemuan Berikutnya'
                        : status === 'Reschedule'
                          ? 'Simpan & Jadwalkan Ulang'
                          : 'Simpan Hasil Pertemuan'}
                </span>
              )}
            </button>
          )}
        </div>
      </form>
    </Modal>
  )
}

export default VisitUpdateModal
