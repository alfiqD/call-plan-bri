import { useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import Modal from './Modal'
import FormAlert from './FormAlert'
import ModalFormFooter from './ModalFormFooter'

function CompleteFollowUpModal({ followUp, customer, linkedAppointment = null, onClose, onSubmit }) {
  const [resultNotes, setResultNotes] = useState('')
  const [finishCustomerProcess, setFinishCustomerProcess] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const canCompleteLinkedVisit = Boolean(
    followUp?.appointmentId && (!linkedAppointment || linkedAppointment.status !== 'Selesai')
  )

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setIsSubmitting(true)
    try {
      await onSubmit(followUp.id, resultNotes.trim(), finishCustomerProcess)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyelesaikan follow-up.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      title="Selesaikan Tindak Lanjut"
      description="Konfirmasi penyelesaian tindak lanjut nasabah."
      onClose={onClose}
      closeDisabled={isSubmitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormAlert message={error} />

        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs">
          <p className="font-bold text-slate-900">{customer?.name || followUp.customerName || 'Nasabah'}</p>
          <p className="mt-0.5 text-slate-500">
            {followUp.type} · {followUp.date} {followUp.time}
          </p>
          {followUp.notes && (
            <p className="mt-2 text-slate-700 italic border-l-2 border-[#00529b] pl-2.5">
              "{followUp.notes}"
            </p>
          )}
        </div>

        <label className="form-label">
          Catatan Hasil Tindak Lanjut
          <textarea
            value={resultNotes}
            onChange={(e) => setResultNotes(e.target.value)}
            rows={3}
            placeholder="Catatan hasil komunikasi atau kesepakatan dengan nasabah..."
            className="form-control resize-y"
          />
        </label>

        {canCompleteLinkedVisit && (
          <label className="flex items-start gap-2.5 rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-2.5 text-xs text-slate-700 cursor-pointer hover:bg-emerald-50/70">
            <input
              type="checkbox"
              checked={finishCustomerProcess}
              onChange={(e) => setFinishCustomerProcess(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
            />
            <div>
              <span className="font-semibold text-slate-900 block">Seluruh proses nasabah telah selesai</span>
              <span className="text-slate-600 text-[11px] block">
                Tandai jadwal kunjungan terkait sebagai Selesai, tutup agenda follow-up terkait tanpa menghapus riwayat, dan masukkan ke Rekapitulasi Kunjungan.
              </span>
            </div>
          </label>
        )}

        <ModalFormFooter
          onCancel={onClose}
          loading={isSubmitting}
          submitVariant="primary"
          submitLabel="Selesaikan Follow-up"
          submitIcon={CheckCircle2}
        />
      </form>
    </Modal>
  )
}

export default CompleteFollowUpModal
