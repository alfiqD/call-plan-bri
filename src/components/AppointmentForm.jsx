import { useRef, useState } from 'react'
import Modal from './Modal'
import FormAlert from './FormAlert'
import ModalFormFooter from './ModalFormFooter'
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
      closeDisabled={isSaving}
    >
      <form onSubmit={submit} className="space-y-4">
        <FormAlert message={error} />
        <fieldset disabled={isSaving} className="space-y-4">
          <label className="form-label">
            <span>Pilih Nasabah <span className="text-rose-500">*</span></span>
            <select name="customerId" value={form.customerId} onChange={update} required className="form-control !min-h-[42px]">
              <option value="">Pilih nasabah tujuan</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}{customer.picName ? ` · PIC: ${customer.picName}` : ''} · {customer.phone}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="form-label">
              <span>Tanggal Kunjungan <span className="text-rose-500">*</span></span>
              <input type="date" name="date" value={form.date} onChange={update} required className="form-control !min-h-[42px]" />
            </label>
            <label className="form-label">
              <span>Waktu Kunjungan <span className="text-rose-500">*</span></span>
              <input type="time" name="time" value={form.time} onChange={update} required className="form-control !min-h-[42px]" />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="form-label">
              Tujuan Kunjungan
              <select name="purpose" value={form.purpose} onChange={update} className="form-control !min-h-[42px]">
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
              <select name="priority" value={form.priority} onChange={update} className="form-control !min-h-[42px]">
                <option>Normal</option>
                <option>Tinggi</option>
              </select>
            </label>
          </div>
        </fieldset>
        <ModalFormFooter
          onCancel={onClose}
          loading={isSaving}
          submitVariant={appointment ? 'primary' : 'orange'}
          submitLabel={appointment ? 'Simpan Perubahan' : 'Simpan Jadwal'}
        />
      </form>
    </Modal>
  )
}

export default AppointmentForm
