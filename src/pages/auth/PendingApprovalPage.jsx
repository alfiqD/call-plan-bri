import { useState } from 'react'
import {
  Briefcase,
  Clock,
  Info,
  LogOut,
  Mail,
  MapPin,
  RefreshCw,
  ShieldAlert,
  User,
} from 'lucide-react'
import { useAuth } from '../../context/useAuth'
import AuthLayout from '../../components/AuthLayout'

const JENIS_RM_LABELS = {
  RMFT: 'RMFT · Funding & Transaction',
  RMSME: 'RMSME · Small Medium Enterprise',
}

function PendingApprovalPage() {
  const { user, profile, refreshProfile, signOut } = useAuth()
  const [checking, setChecking] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const isRejected = profile?.status === 'rejected'

  const displayName = profile?.nama || user?.user_metadata?.full_name || 'Pengguna RM'
  const displayEmail = profile?.email || user?.email || '-'
  const displayJenisRm = profile?.jenis_rm
    ? JENIS_RM_LABELS[profile.jenis_rm] || profile.jenis_rm
    : 'Relationship Manager'
  const displayArea = profile?.assigned_area || 'KCP Iskandar Palembang'

  const handleRefresh = async () => {
    setChecking(true)
    try {
      await refreshProfile()
    } finally {
      setChecking(false)
    }
  }

  const handleSignOut = async () => {
    setLoggingOut(true)
    try {
      await signOut()
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <AuthLayout maxWidth="max-w-[460px]">
      <div className="space-y-5">
        {/* Status Indicator */}
        <div className="text-center">
          <div
            className={`mx-auto flex size-14 items-center justify-center rounded-2xl border ${
              isRejected
                ? 'border-amber-200 bg-amber-50 text-amber-700'
                : 'border-[#00529b]/15 bg-[#eaf3fb] text-[#00529b]'
            }`}
          >
            {isRejected ? <ShieldAlert size={26} /> : <Clock size={26} />}
          </div>

          <div className="mt-3.5 flex justify-center">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                isRejected
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-blue-200 bg-blue-50 text-[#00529b]'
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  isRejected ? 'bg-amber-500' : 'bg-[#f37021]'
                }`}
              />
              {isRejected ? 'Pengajuan Belum Disetujui' : 'Status: Menunggu Verifikasi'}
            </span>
          </div>

          <h1 className="mt-3 text-lg font-bold tracking-tight text-slate-900">
            {isRejected ? 'Pengajuan Akun Ditolak' : 'Menunggu Persetujuan Admin'}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {isRejected
              ? 'Pengajuan akun Anda belum dapat diaktifkan saat ini. Silakan hubungi Administrator cabang untuk konfirmasi atau peninjauan ulang.'
              : 'Pendaftaran akun Anda telah diterima dan sedang menunggu pemeriksaan oleh Administrator sebelum akses operasional dibuka.'}
          </p>
        </div>

        {/* Account Summary Card */}
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-3.5">
          <p className="mb-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
            Ringkasan Akun Terdaftar
          </p>
          <dl className="space-y-2 text-xs">
            <div className="flex items-start gap-2.5">
              <User size={14} className="mt-0.5 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <dt className="sr-only">Nama</dt>
                <dd className="truncate font-semibold text-slate-800">{displayName}</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Mail size={14} className="mt-0.5 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <dt className="sr-only">Email</dt>
                <dd className="break-all font-mono text-[11.5px] text-slate-600">{displayEmail}</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Briefcase size={14} className="mt-0.5 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <dt className="sr-only">Spesialisasi</dt>
                <dd className="text-slate-700">{displayJenisRm}</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <MapPin size={14} className="mt-0.5 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <dt className="sr-only">Wilayah Tugas</dt>
                <dd className="text-slate-700">{displayArea}</dd>
              </div>
            </div>
          </dl>
        </div>

        {/* Helpful Guidance */}
        {!isRejected && (
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-[#f0f6fc]/70 px-3.5 py-2.5 text-xs text-slate-700">
            <Info size={15} className="mt-0.5 shrink-0 text-[#00529b]" />
            <p className="leading-relaxed">
              Setelah Admin menyetujui akun Anda, tekan tombol <strong className="text-[#003b70]">Periksa Status</strong> untuk langsung masuk ke dashboard.
            </p>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={checking || loggingOut}
            className="button-primary !min-h-[44px] w-full disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw size={15} className={checking ? 'animate-spin' : ''} />
            <span>{checking ? 'Memeriksa Status...' : 'Periksa Status'}</span>
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={loggingOut || checking}
            className="button-secondary !min-h-[44px] w-full disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogOut size={15} />
            <span>{loggingOut ? 'Mengeluarkan...' : 'Keluar'}</span>
          </button>
        </div>
      </div>
    </AuthLayout>
  )
}

export default PendingApprovalPage
