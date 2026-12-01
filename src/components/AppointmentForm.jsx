import { useRef, useState } from 'react'
import Modal from './Modal'
import { runWithSavingGuard } from './appointmentSaveGuard'

const initialValue = {
  customerId: '',
  date: new Date().toLocaleDateString('en-CA'),
  time: '09:00',
  purpose: 'Penagihan',
  priority: 'Normal',
}

function AppointmentForm({ customers, appointment, date, onClose, onSubmit }) {
  const [form, setForm] = useState(appointment || { ...initialValue, date: date || initialValue.date })
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const savingRef = useRef(false)
  const requestIdRef = useRef(null)

  const update = (event) => {
    requestIdRef.current = null
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const submit = async (event) => {
    event.preventDefault()
    if (savingRef.current) return
    setError('')
    if (!customers.length) {
      setError('Tambahkan data nasabah terlebih dahulu sebelum membuat jadwal.')
      return
    }

    try {
      await runWithSavingGuard(savingRef, setIsSaving, async () => {
        const requestId = appointment
          ? null
          : (requestIdRef.current ||= `sched-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)
        await onSubmit({
          ...form,
          id: appointment?.id,
          ...(requestId ? { requestId } : {}),
          status: appointment?.status || 'Terjadwal',
          notes: appointment?.notes || '',
        })
      })
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Jadwal gagal disimpan.')
    }
  }

  return (
    <Modal
      title={appointment ? 'Edit Jadwal Kunjungan' : 'Buat Jadwal Kunjungan'}
      description="Rencanakan tanggal, waktu, dan tujuan kunjungan nasabah."
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">{error}</p>}
        <label className="form-label">
          Pilih Nasabah
          <select name="customerId" value={form.customerId} onChange={update} required className="form-control">
            <option value="">Pilih nasabah tujuan</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}{customer.picName ? ` · PIC: ${customer.picName}` : ''} · {customer.phone}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="form-label">
            Tanggal Kunjungan
            <input type="date" name="date" value={form.date} onChange={update} required className="form-control" />
          </label>
          <label className="form-label">
            Waktu Kunjungan
            <input type="time" name="time" value={form.time} onChange={update} required className="form-control" />
          </label>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="form-label">
            Tujuan Kunjungan
            <select name="purpose" value={form.purpose} onChange={update} className="form-control">
              <option>Penagihan</option>
              <option>Penawaran Top-Up</option>
              <option>Survei Jaminan</option>
              <option>Kunjungan Prospek</option>
              <option>Follow-up</option>
              <option>Lainnya</option>
            </select>
          </label>
          <label className="form-label">
            Prioritas Rute
            <select name="priority" value={form.priority} onChange={update} className="form-control">
              <option>Normal</option>
              <option>Tinggi</option>
            </select>
          </label>
        </div>
        <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-100 pt-4 sm:flex-row">
          <button type="button" onClick={onClose} className="button-secondary !min-h-[44px] w-full sm:w-auto">Batal</button>
          <button type="submit" disabled={isSaving} className="button-orange !min-h-[44px] w-full sm:w-auto">
            {isSaving ? 'Menyimpan...' : appointment ? 'Simpan Perubahan' : 'Simpan Jadwal'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default AppointmentForm
