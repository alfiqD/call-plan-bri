import { useMemo, useState } from 'react'
import { Layers, Link2 } from 'lucide-react'
import Modal from './Modal'
import FormAlert from './FormAlert'
import ModalFormFooter from './ModalFormFooter'
import { FOLLOW_UP_PRIORITIES, FOLLOW_UP_TYPES } from '../services/followUp'
import { localDateKey } from '../data/workspace'

function FollowUpFormModal({
  customers = [],
  processes = [],
  appointments = [],
  followUp = null,
  preselectedCustomer = null,
  appointment = null,
  onClose,
  onSubmit,
}) {
  const isEditing = Boolean(followUp?.id)
  const defaultDate = followUp?.date || localDateKey()
  const defaultTime = followUp?.time || '09:00'
  const defaultCustomerId = followUp?.customerId || preselectedCustomer?.id || appointment?.customerId || ''

  const [form, setForm] = useState({
    customerId: defaultCustomerId,
    appointmentId: followUp?.appointmentId || appointment?.id || null,
    processId: followUp?.processId || appointment?.processId || '',
    processTitle: '',
    date: defaultDate,
    time: defaultTime,
    type: followUp?.type || 'Pertemuan/Kunjungan Ulang',
    priority: followUp?.priority || 'Normal',
    notes: followUp?.notes || '',
    status: followUp?.status || 'Belum Dilakukan',
    resultNotes: followUp?.resultNotes || '',
  })

  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const selectedCustomer = preselectedCustomer
    || customers.find((c) => String(c.id) === String(form.customerId))

  const activeCustomerProcesses = useMemo(() => {
    if (!form.customerId) return []
    return (processes || [])
      .filter(
        (p) =>
          String(p.customerId) === String(form.customerId) &&
          p.status !== 'selesai' &&
          p.status !== 'batal'
      )
      .map((p) => {
        const count = (appointments || []).filter((a) => String(a.processId) === String(p.id)).length
        return { ...p, meetingCount: count }
      })
  }, [processes, appointments, form.customerId])

  const update = (e) => {
    const { name, value } = e.target
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === 'customerId' ? { processId: '', appointmentId: null } : {}),
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!form.customerId) {
      setError('Pilih nasabah tujuan follow-up.')
      return
    }
    if (!form.date) {
      setError('Tanggal follow-up wajib ditentukan.')
      return
    }
    if (!form.notes.trim()) {
      setError('Catatan agenda tindak lanjut wajib diisi.')
      return
    }

    setIsSubmitting(true)
    try {
      const selectedProc = activeCustomerProcesses.find((p) => String(p.id) === String(form.processId))
      await onSubmit({
        ...(followUp || {}),
        ...form,
        processId: form.processId || null,
        processTitle: selectedProc?.title || form.processTitle.trim() || form.type,
        notes: form.notes.trim(),
        resultNotes: form.resultNotes.trim(),
        completedAt: form.status === 'Selesai' ? (followUp?.completedAt || new Date().toISOString()) : null,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan follow-up.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      title={isEditing ? 'Edit Agenda Follow-up' : 'Jadwalkan Follow-up'}
      description="Atur tanggal, waktu, dan rincian tindak lanjut nasabah."
      onClose={onClose}
      closeDisabled={isSubmitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormAlert message={error} />

        {/* Linked Visit Indicator */}
        {(form.appointmentId || appointment) && (
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900">
            <Link2 className="mt-0.5 size-4 shrink-0 text-blue-600" />
            <div>
              <p className="font-semibold">Terhubung dengan Kunjungan Lapangan</p>
              <p className="mt-0.5 text-[11px] text-blue-800">
                Tindak lanjut ini merupakan kelanjutan dari kunjungan ({appointment?.date || 'Jadwal'} · {appointment?.purpose || 'Kunjungan'}).
              </p>
            </div>
          </div>
        )}

        {/* Customer Selector */}
        {preselectedCustomer ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Target Nasabah</p>
            <p className="text-sm font-bold text-slate-900">{selectedCustomer.name}</p>
            {selectedCustomer.picName && <p className="text-xs text-slate-600">PIC: {selectedCustomer.picName}</p>}
            <p className="text-xs text-slate-500">{selectedCustomer.phone} · {selectedCustomer.address}</p>
          </div>
        ) : (
          <label className="form-label">
            Pilih Nasabah <span className="text-rose-500">*</span>
            <select
              name="customerId"
              value={form.customerId}
              onChange={update}
              required
              disabled={isEditing}
              className="form-control"
            >
              <option value="">Pilih nasabah</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.picName ? ` · PIC: ${c.picName}` : ''} — {c.phone}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Process Binding for New Follow-Up (Never Create Orphan Agenda) */}
        {!isEditing && !appointment && form.customerId && (
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#00529b]">
              <Layers size={14} />
              <span>Keterkaitan Rangkaian Proses &amp; Jadwal Pertemuan</span>
            </div>
            <label className="form-label">
              Hubungkan ke Rangkaian Proses
              <select
                name="processId"
                value={form.processId}
                onChange={update}
                className="form-control mt-1 text-xs bg-white"
              >
                <option value="">+ Buat Rangkaian Proses Baru (Pertemuan #1)</option>
                {activeCustomerProcesses.map((proc) => (
                  <option key={proc.id} value={proc.id}>
                    Lanjutkan: {proc.title} ({proc.status} · {proc.meetingCount} pertemuan)
                  </option>
                ))}
              </select>
            </label>
            {!form.processId && (
              <label className="form-label">
                Judul Rangkaian / Tujuan Kunjungan
                <input
                  type="text"
                  name="processTitle"
                  value={form.processTitle}
                  onChange={update}
                  placeholder="Contoh: Penawaran KUR Mikro / Kelengkapan Berkas Kredit"
                  className="form-control mt-1 text-xs bg-white"
                />
              </label>
            )}
            <p className="text-[10.5px] text-slate-600">
              Agenda Follow Up akan otomatis dihubungkan ke rangkaian proses dan jadwal pertemuan pada kalender agar seluruh riwayat tetap terpantau.
            </p>
          </div>
        )}

        {/* Date & Time */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="form-label">
            Tanggal Follow-up <span className="text-rose-500">*</span>
            <input
              type="date"
              name="date"
              value={form.date}
              onChange={update}
              required
              className="form-control"
            />
          </label>
          <label className="form-label">
            Waktu Pengingat
            <input
              type="time"
              name="time"
              value={form.time}
              onChange={update}
              className="form-control"
            />
          </label>
        </div>

        {/* Action Type */}
        <label className="form-label">
          Jenis Tindak Lanjut <span className="text-rose-500">*</span>
          <select
            name="type"
            value={form.type}
            onChange={update}
            className="form-control"
          >
            {FOLLOW_UP_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        {/* Priority */}
        <fieldset>
          <legend className="mb-2 text-xs font-semibold text-slate-700">Tingkat Prioritas</legend>
          <div className="grid grid-cols-3 gap-2">
            {FOLLOW_UP_PRIORITIES.map((p) => (
              <button
                type="button"
                key={p}
                onClick={() => setForm((c) => ({ ...c, priority: p }))}
                className={`rounded-lg border py-2 text-xs font-semibold transition ${
                  form.priority === p
                    ? p === 'Tinggi'
                      ? 'border-rose-400 bg-rose-50 text-rose-700 ring-1 ring-rose-300'
                      : p === 'Normal'
                        ? 'border-[#00529b] bg-[#eaf3fb] text-[#00529b] ring-1 ring-blue-200'
                        : 'border-slate-400 bg-slate-100 text-slate-800 ring-1 ring-slate-300'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </fieldset>

        {/* Notes */}
        <label className="form-label">
          Catatan Tindak Lanjut <span className="text-rose-500">*</span>
          <textarea
            name="notes"
            value={form.notes}
            onChange={update}
            rows={3}
            placeholder="Rincian agenda atau instruksi tindak lanjut nasabah..."
            required
            className="form-control resize-y"
          />
        </label>

        {/* Status for Editing */}
        {isEditing && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
            <label className="form-label">
              Status Tindak Lanjut
              <select
                name="status"
                value={form.status}
                onChange={update}
                className="form-control"
              >
                <option value="Belum Dilakukan">Belum Dilakukan</option>
                <option value="Selesai">Selesai</option>
                <option value="Dibatalkan">Dibatalkan</option>
              </select>
            </label>

            {form.status === 'Selesai' && (
              <label className="form-label">
                Catatan Hasil Penyelesaian
                <textarea
                  name="resultNotes"
                  value={form.resultNotes}
                  onChange={update}
                  rows={2}
                  placeholder="Catatan hasil tindak lanjut..."
                  className="form-control resize-y bg-white"
                />
              </label>
            )}
          </div>
        )}

        <ModalFormFooter
          onCancel={onClose}
          loading={isSubmitting}
          submitVariant={isEditing ? 'primary' : 'orange'}
          submitLabel={isEditing ? 'Simpan Perubahan' : 'Buat Follow-up'}
        />
      </form>
    </Modal>
  )
}

export default FollowUpFormModal
