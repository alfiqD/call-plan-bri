import { useState } from 'react'
import { LogOut, Shield, User } from 'lucide-react'
import ConfirmDialog from './ConfirmDialog'

export function LogoutConfirmationModal({ isOpen, onClose, onConfirm, user, profile, role }) {
  const [loading, setLoading] = useState(false)

  if (!isOpen) return null

  const displayName = profile?.nama || user?.user_metadata?.full_name || 'Petugas RM'
  const displayEmail = profile?.email || user?.email || 'pegawai@bri.co.id'
  const isAdmin = role === 'admin'
  const roleLabel = isAdmin
    ? 'Administrator'
    : profile?.jenis_rm
      ? `Relationship Manager · ${profile.jenis_rm}`
      : 'Relationship Manager'
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'RM'

  const handleConfirm = async () => {
    setLoading(true)
    try {
      await onConfirm()
    } finally {
      setLoading(false)
      onClose()
    }
  }

  return (
    <ConfirmDialog
      isOpen={isOpen}
      title="Keluar dari e-VisitBRI?"
      description="Sesi kerja Anda saat ini akan diakhiri."
      variant="primary"
      confirmLabel="Keluar"
      cancelLabel="Batal"
      confirmIcon={LogOut}
      loading={loading}
      loadingLabel="Mengeluarkan..."
      onConfirm={handleConfirm}
      onClose={onClose}
    >
      {/* Active User Summary */}
      <div className="flex items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3.5">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#00529b]/15 bg-[#eaf3fb] text-xs font-bold text-[#00529b]">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-slate-900">{displayName}</p>
          <p className="truncate font-mono text-[11px] text-slate-500">{displayEmail}</p>
          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
            {isAdmin ? (
              <Shield size={12} className="text-[#f37021]" />
            ) : (
              <User size={12} className="text-[#00529b]" />
            )}
            <span>{roleLabel}</span>
          </div>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-slate-500">
        Pastikan seluruh pembaruan jadwal kunjungan dan tindak lanjut telah tersimpan sebelum keluar.
      </p>
    </ConfirmDialog>
  )
}

export default LogoutConfirmationModal
