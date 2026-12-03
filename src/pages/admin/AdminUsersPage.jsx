import { useEffect, useState, useMemo, useCallback } from 'react'
import {
  Briefcase,
  Calendar,
  Check,
  Eye,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react'
import Modal from '../../components/Modal'
import ConfirmDialog from '../../components/ConfirmDialog'
import { supabase } from '../../services/supabase'
import { useAuth } from '../../context/useAuth'
import { AUDIT_ACTIONS, ENTITY_TYPES, recordAuditEvent } from '../../services/auditLog'

const JENIS_RM_DESC = {
  RMFT: 'RMFT (Funding & Transaction)',
  RMSME: 'RMSME (Small Medium Enterprise)',
}

function formatRegistrationDate(iso) {
  if (!iso) return '-'
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

const STATUS_LABEL = {
  approved: 'Aktif',
  rejected: 'Ditolak',
  pending: 'Menunggu',
}

const STATUS_STYLE = {
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
}

function RoleBadge({ role }) {
  const isAdminRole = role === 'admin'
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${isAdminRole
        ? 'border-amber-200 bg-amber-50 text-amber-700'
        : 'border-blue-200 bg-blue-50 text-[#00529b]'
        }`}
    >
      {isAdminRole ? 'Administrator' : 'RM'}
    </span>
  )
}

function JenisRmBadge({ role, jenisRm }) {
  if (role === 'admin') {
    return <span className="text-[11px] text-slate-400 font-mono">-</span>
  }

  if (jenisRm === 'RMFT') {
    return (
      <span
        className="inline-flex items-center rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold tracking-wide text-sky-700"
        title="Relationship Manager Funding & Transaction"
      >
        RMFT
      </span>
    )
  }

  if (jenisRm === 'RMSME') {
    return (
      <span
        className="inline-flex items-center rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold tracking-wide text-indigo-700"
        title="Relationship Manager Small Medium Enterprise"
      >
        RMSME
      </span>
    )
  }

  return (
    <span
      className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500"
      title="Belum Ditentukan"
    >
      Belum Ditentukan
    </span>
  )
}

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[status] || STATUS_STYLE.pending
        }`}
    >
      {STATUS_LABEL[status] || 'Menunggu'}
    </span>
  )
}

function AdminUsersPage({ onNotify, isAdmin, onNavigate }) {
  const { role, user, profile } = useAuth()
  const isUserAdmin = isAdmin ?? (role === 'admin')
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(() => Boolean(supabase))
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState('pending') // 'pending' | 'approved' | 'rejected'
  const [searchQuery, setSearchQuery] = useState('')
  const [updatingId, setUpdatingId] = useState(null)
  const [detailUser, setDetailUser] = useState(null)
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [confirmAction, setConfirmAction] = useState(null)

  const fetchUsers = useCallback(async () => {
    if (!supabase) return
    setLoading(true)
    setError('')
    try {
      const { data, error: fetchErr } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })

      if (fetchErr) throw fetchErr
      setUsers(data || [])
    } catch (err) {
      console.error('Gagal mengambil daftar pengguna:', err)
      setError(err.message || 'Gagal mengambil data pengguna.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!supabase) return undefined
    let isActive = true
    supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data, error: fetchErr }) => {
        if (!isActive) return
        if (fetchErr) setError(fetchErr.message)
        else setUsers(data || [])
        setLoading(false)
      })
    return () => { isActive = false }
  }, [])

  const handleUpdateStatus = async (userId, targetRole, targetStatus, reason = '') => {
    if (!isUserAdmin) {
      onNotify?.({
        type: 'error',
        message: 'Hanya Administrator yang berwenang mengubah status persetujuan akun.',
      })
      return
    }
    setUpdatingId(userId)
    try {
      const { error: rpcErr } = await supabase.rpc('admin_approve_user', {
        p_user_id: userId,
        p_role: targetRole,
        p_status: targetStatus,
      })

      if (rpcErr) {
        const { error: directErr } = await supabase
          .from('profiles')
          .update({
            role: targetRole,
            status: targetStatus,
            ...(targetRole === 'admin' ? { jenis_rm: null } : {}),
            approved_at: targetStatus === 'approved' ? new Date().toISOString() : null,
          })
          .eq('id', userId)

        if (directErr) throw directErr
      } else if (targetRole === 'admin') {
        const { error: cleanErr } = await supabase
          .from('profiles')
          .update({ jenis_rm: null })
          .eq('id', userId)

        if (cleanErr) {
          console.warn('Peringatan reset jenis_rm:', cleanErr.message)
        }
      }

      const nowIso = new Date().toISOString()
      setUsers((current) => current.map((u) => u.id === userId ? {
        ...u,
        role: targetRole,
        status: targetStatus,
        jenis_rm: targetRole === 'admin' ? null : u.jenis_rm,
        approved_at: targetStatus === 'approved' ? nowIso : null,
      } : u))

      const action = targetStatus === 'approved'
        ? AUDIT_ACTIONS.APPROVE_USER
        : targetStatus === 'rejected'
          ? AUDIT_ACTIONS.REJECT_USER
          : AUDIT_ACTIONS.UPDATE_ROLE
      const cleanReason = reason.trim()
      void recordAuditEvent({
        action,
        entityType: ENTITY_TYPES.PROFILE,
        entityId: userId,
        actor: { id: user?.id, email: user?.email, nama: profile?.nama, role: profile?.role || 'admin' },
        details: {
          targetRole,
          targetStatus,
          ...(cleanReason ? { rejectionReason: cleanReason } : {}),
        },
      })

      onNotify?.(`Pengguna berhasil diperbarui (${targetRole.toUpperCase()} · ${targetStatus})`)
    } catch (err) {
      console.error('Gagal memperbarui pengguna:', err)
      onNotify?.({
        type: 'error',
        message: err.message || 'Gagal mengubah status pengguna.',
      })
    } finally {
      setUpdatingId(null)
    }
  }

  const requestUserAction = (userItem, targetRole, targetStatus) => {
    const displayName = userItem.nama || userItem.email
    if (targetStatus === 'rejected') {
      setConfirmAction({
        user: userItem,
        targetRole,
        targetStatus,
        variant: 'danger',
        title: 'Nonaktifkan Akun Pengguna',
        description: 'Pengguna tidak akan dapat mengakses aplikasi sampai disetujui kembali.',
        message: `Nonaktifkan / tolak akun ${displayName}?`,
        detail: `${userItem.email} · Peran saat ini: ${(userItem.role || 'rm').toUpperCase()}`,
        confirmLabel: 'Ya, Nonaktifkan',
        confirmIcon: UserX,
      })
      return
    }

    if (userItem.status === 'rejected' && targetStatus === 'approved') {
      setConfirmAction({
        user: userItem,
        targetRole,
        targetStatus,
        variant: 'primary',
        title: 'Setujui Ulang Akun',
        description: 'Akses operasional pengguna akan diaktifkan kembali.',
        message: `Setujui ulang akun ${displayName}?`,
        detail: `${userItem.email} · Peran: ${(targetRole || 'rm').toUpperCase()}`,
        confirmLabel: 'Ya, Setujui Ulang',
        confirmIcon: UserCheck,
      })
      return
    }

    if (targetRole === 'admin') {
      setConfirmAction({
        user: userItem,
        targetRole,
        targetStatus,
        variant: 'primary',
        title: 'Ubah Peran ke Administrator',
        description: 'Administrator memiliki akses penuh ke manajemen pengguna dan seluruh data cabang.',
        message: `Angkat ${displayName} menjadi Administrator?`,
        detail: `${userItem.email}`,
        confirmLabel: 'Ya, Jadikan Admin',
        confirmIcon: UserCheck,
      })
      return
    }

    setConfirmAction({
      user: userItem,
      targetRole,
      targetStatus,
      variant: 'primary',
      title: 'Ubah Peran ke RM',
      description: 'Pengguna akan menggunakan hak akses Relationship Manager.',
      message: `Ubah peran ${displayName} menjadi RM?`,
      detail: `${userItem.email}`,
      confirmLabel: 'Ya, Ubah ke RM',
      confirmIcon: UserCheck,
    })
  }

  const executeConfirmAction = async () => {
    if (!confirmAction) return
    await handleUpdateStatus(
      confirmAction.user.id,
      confirmAction.targetRole,
      confirmAction.targetStatus
    )
    setConfirmAction(null)
  }

  const openRejectModal = (targetUser) => {
    setRejectTarget(targetUser)
    setRejectionReason('')
  }

  const confirmReject = async (e) => {
    e.preventDefault()
    if (!rejectTarget) return
    await handleUpdateStatus(rejectTarget.id, rejectTarget.role || 'rm', 'rejected', rejectionReason)
    setRejectTarget(null)
    setRejectionReason('')
  }

  // Counts for each tab badge
  const pendingCount = useMemo(() => users.filter((u) => u.status === 'pending').length, [users])
  const approvedCount = useMemo(() => users.filter((u) => u.status === 'approved').length, [users])
  const rejectedCount = useMemo(() => users.filter((u) => u.status === 'rejected').length, [users])

  const tabs = [
    {
      id: 'pending',
      label: 'Pengajuan Akun RM',
      icon: UserCheck,
      count: pendingCount,
      countBadgeClass: pendingCount > 0 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600',
    },
    {
      id: 'approved',
      label: 'Pengguna Terdaftar',
      icon: Users,
      count: approvedCount,
      countBadgeClass: 'bg-emerald-100 text-emerald-800',
    },
    {
      id: 'rejected',
      label: 'Pengajuan Ditolak',
      icon: UserX,
      count: rejectedCount,
      countBadgeClass: rejectedCount > 0 ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600',
    },
  ]

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchesTab = u.status === activeTab
      if (!matchesTab) return false

      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      return (
        u.nama?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.jenis_rm?.toLowerCase().includes(q)
      )
    })
  }, [users, activeTab, searchQuery])

  if (!isUserAdmin) {
    return (
      <div className="mx-auto max-w-md overflow-hidden rounded-xl border border-rose-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="p-8 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full border border-rose-200/70 bg-rose-50 text-rose-600">
            <ShieldAlert size={24} strokeWidth={2.2} />
          </div>
          <h2 className="mt-4 text-base font-bold tracking-tight text-slate-900">Akses Dibatasi</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
            Halaman Kelola Pengguna hanya dapat diakses oleh Administrator.
          </p>
          <button
            type="button"
            onClick={() => onNavigate?.('dashboard')}
            className="mx-auto mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#00529b] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_1px_1px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.14)] transition hover:bg-[#00447f] active:translate-y-px"
          >
            Kembali ke Dashboard
          </button>
        </div>
      </div>
    )
  }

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
              Kelola Pengguna
            </h2>
            <span className="inline-flex items-center rounded-full border border-[#00529b]/20 bg-[#eaf3fb] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#00529b]">
              {users.length} Akun
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Persetujuan pendaftaran dan pengaturan peran akses pengguna
          </p>
        </div>
        <button
          type="button"
          onClick={fetchUsers}
          disabled={loading}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition hover:border-[#00529b]/30 hover:bg-[#f7fbff] hover:text-[#00529b] disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Segarkan Data</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700" role="alert">
          {error}
        </div>
      )}

      {/* ── Clean 3-Tab Navigation ──────────────────────────────────── */}
      <div className="border-b border-slate-200">
        <nav className="-mb-px flex space-x-2 sm:space-x-4 overflow-x-auto pb-1" aria-label="Tabs Pengguna">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id
            const Icon = tab.icon
            return (
              <button
                type="button"
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id)
                  setSearchQuery('')
                }}
                className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
                  isActive
                    ? 'border-[#00529b] text-[#00529b]'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
                }`}
              >
                <Icon size={15} />
                <span>{tab.label}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${tab.countBadgeClass}`}>
                  {tab.count}
                </span>
              </button>
            )
          })}
        </nav>
      </div>

      {/* ── Search Bar ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Cari di ${tabs.find((t) => t.id === activeTab)?.label}...`}
            className="form-control pl-9 text-xs"
          />
        </div>
        <p className="text-xs text-slate-500">
          Menampilkan <strong className="font-semibold text-slate-700">{filteredUsers.length}</strong> akun
        </p>
      </div>

      {/* ── Desktop Table View ──────────────────────────────────────── */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500">
                <th className="px-5 py-2.5">Nama Pengguna</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Jenis RM</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Wilayah</th>
                <th className="px-5 py-2.5 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredUsers.map((u) => {
                const isBusy = updatingId === u.id
                return (
                  <tr key={u.id} className="group transition-colors hover:bg-[#f9fbfe]">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-[#00529b]/15 bg-[#eaf3fb] text-[10px] font-bold text-[#00529b]">
                          {(u.nama || u.email || 'N').slice(0, 2).toUpperCase()}
                        </span>
                        <span className="text-[12.5px] font-semibold text-slate-900">{u.nama || '-'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      {u.email}
                    </td>
                    <td className="px-4 py-3">
                      <RoleBadge role={u.role} />
                    </td>
                    <td className="px-4 py-3">
                      <JenisRmBadge role={u.role} jenisRm={u.jenis_rm} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">
                      {u.assigned_area || 'KCP Iskandar Palembang'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Tab 1: Pengajuan Akun RM (pending) */}
                        {activeTab === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setDetailUser(u)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-[#00529b]/30 hover:bg-[#f7fbff] hover:text-[#00529b]"
                            >
                              <Eye size={13} /> Lihat Detail
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUpdateStatus(u.id, u.role || 'rm', 'approved')}
                              className="inline-flex items-center gap-1 rounded-md bg-[#00529b] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#00447f] disabled:opacity-50"
                            >
                              <Check size={13} /> Setujui
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openRejectModal(u)}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 shadow-2xs transition hover:bg-rose-50 disabled:opacity-50"
                            >
                              <X size={13} /> Tolak
                            </button>
                          </>
                        )}

                        {/* Tab 2: Pengguna Terdaftar (approved) */}
                        {activeTab === 'approved' && (
                          <>
                            {u.role !== 'admin' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => requestUserAction(u, 'admin', 'approved')}
                                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-[#00529b]/30 hover:bg-[#f7fbff] hover:text-[#00529b] disabled:opacity-50"
                              >
                                Jadikan Admin
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => requestUserAction(u, 'rm', 'approved')}
                                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-[#00529b]/30 hover:bg-[#f7fbff] hover:text-[#00529b] disabled:opacity-50"
                              >
                                Ubah ke RM
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => requestUserAction(u, u.role, 'rejected')}
                              title="Tolak / Nonaktifkan"
                              className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                              aria-label="Tolak akun"
                            >
                              <X size={14} />
                            </button>
                          </>
                        )}

                        {/* Tab 3: Pengajuan Ditolak (rejected) */}
                        {activeTab === 'rejected' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => requestUserAction(u, u.role || 'rm', 'approved')}
                            className="inline-flex items-center gap-1 rounded-md bg-[#00529b] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#00447f] disabled:opacity-50"
                          >
                            <Check size={13} /> Setujui Ulang
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}

              {!filteredUsers.length && !loading && (
                <tr>
                  <td colSpan="7" className="py-12 text-center">
                    <ShieldAlert className="mx-auto mb-1.5 size-8 text-slate-300" />
                    <p className="text-xs text-slate-400">
                      {activeTab === 'pending'
                        ? 'Tidak ada pengajuan akun RM yang menunggu persetujuan.'
                        : activeTab === 'approved'
                          ? 'Belum ada pengguna terdaftar.'
                          : 'Tidak ada pengajuan yang ditolak.'}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Mobile Card List View ───────────────────────────────────── */}
      <div className="block space-y-3 xl:hidden">
        {filteredUsers.length > 0 ? (
          filteredUsers.map((u) => {
            const isBusy = updatingId === u.id
            return (
              <div
                key={u.id}
                className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-slate-300/80"
              >
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-[#00529b]/15 bg-[#eaf3fb] text-[10px] font-bold text-[#00529b]">
                        {(u.nama || u.email || 'N').slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-slate-900">{u.nama || '-'}</p>
                        <p className="truncate font-mono text-[10.5px] text-slate-400">{u.email}</p>
                      </div>
                    </div>
                    <RoleBadge role={u.role} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                    <StatusBadge status={u.status} />
                    {u.role === 'rm' && (
                      <>
                        <span className="text-slate-300">•</span>
                        <JenisRmBadge role={u.role} jenisRm={u.jenis_rm} />
                      </>
                    )}
                    <span className="text-slate-300">•</span>
                    <span>{u.assigned_area || 'KCP Iskandar Palembang'}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 bg-slate-50/60 px-3 py-2">
                  {/* Tab 1: Pengajuan Akun RM */}
                  {activeTab === 'pending' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDetailUser(u)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-[#00529b]/30 hover:bg-[#f7fbff] hover:text-[#00529b]"
                      >
                        <Eye size={13} /> Lihat Detail
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUpdateStatus(u.id, u.role || 'rm', 'approved')}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#00529b] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#00447f] disabled:opacity-50"
                      >
                        <Check size={13} /> Setujui
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openRejectModal(u)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 shadow-2xs transition hover:bg-rose-50 disabled:opacity-50"
                      >
                        <X size={13} /> Tolak
                      </button>
                    </>
                  )}

                  {/* Tab 2: Pengguna Terdaftar */}
                  {activeTab === 'approved' && (
                    <>
                      {u.role !== 'admin' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => requestUserAction(u, 'admin', 'approved')}
                          className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-[#00529b]/30 hover:bg-[#f7fbff] hover:text-[#00529b] disabled:opacity-50"
                        >
                          Jadikan Admin
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => requestUserAction(u, 'rm', 'approved')}
                          className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-[#00529b]/30 hover:bg-[#f7fbff] hover:text-[#00529b] disabled:opacity-50"
                        >
                          Ubah ke RM
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => requestUserAction(u, u.role, 'rejected')}
                        className="flex size-9.5 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                        aria-label="Tolak akun"
                      >
                        <X size={14} />
                      </button>
                    </>
                  )}

                  {/* Tab 3: Pengajuan Ditolak */}
                  {activeTab === 'rejected' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => requestUserAction(u, u.role || 'rm', 'approved')}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#00529b] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#00447f] disabled:opacity-50"
                    >
                      <Check size={13} /> Setujui Ulang
                    </button>
                  )}
                </div>
              </div>
            )
          })
        ) : !loading ? (
          <div className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white p-8 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <ShieldAlert size={20} className="text-slate-300" />
            <p className="text-[11.5px] text-slate-400">
              {activeTab === 'pending'
                ? 'Tidak ada pengajuan akun RM yang menunggu persetujuan.'
                : activeTab === 'approved'
                  ? 'Belum ada pengguna terdaftar.'
                  : 'Tidak ada pengajuan yang ditolak.'}
            </p>
          </div>
        ) : null}
      </div>

      {/* ── Modal Detail Pendaftar (Read-Only, Tidak Mengubah Status) ─── */}
      {detailUser && (
        <Modal
          title="Detail Pendaftaran Akun"
          description="Tinjau data pendaftar sebelum melakukan persetujuan atau penolakan. Membuka detail ini tidak mengubah status akun."
          onClose={() => setDetailUser(null)}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#00529b]/20 bg-[#eaf3fb] text-xs font-bold text-[#00529b]">
                  {(detailUser.nama || detailUser.email || 'RM').slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">{detailUser.nama || '-'}</p>
                  <p className="truncate font-mono text-xs text-slate-500">{detailUser.email || '-'}</p>
                </div>
              </div>
              <StatusBadge status={detailUser.status} />
            </div>

            <dl className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                <dt className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                  <Mail size={12} /> Email Terdaftar
                </dt>
                <dd className="mt-1 break-all font-medium text-slate-800">{detailUser.email || '-'}</dd>
              </div>

              {(detailUser.no_hp || detailUser.phone) && (
                <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                  <dt className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    <Phone size={12} /> Nomor Telepon
                  </dt>
                  <dd className="mt-1 font-medium text-slate-800">{detailUser.no_hp || detailUser.phone}</dd>
                </div>
              )}

              <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                <dt className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                  <Briefcase size={12} /> Jenis RM &amp; Peran
                </dt>
                <dd className="mt-1 flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                  <RoleBadge role={detailUser.role} />
                  {detailUser.role !== 'admin' && (
                    <span className="text-slate-700">
                      {JENIS_RM_DESC[detailUser.jenis_rm] || 'Belum Ditentukan'}
                    </span>
                  )}
                </dd>
              </div>

              <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                <dt className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                  <MapPin size={12} /> Wilayah Tugas
                </dt>
                <dd className="mt-1 font-medium text-slate-800">
                  {detailUser.assigned_area || 'KCP Iskandar Palembang'}
                </dd>
              </div>

              <div className="rounded-lg border border-slate-200/80 bg-white p-3 sm:col-span-2">
                <dt className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                  <Calendar size={12} /> Tanggal Pendaftaran
                </dt>
                <dd className="mt-1 font-medium text-slate-800">
                  {formatRegistrationDate(detailUser.created_at)}
                </dd>
                {detailUser.approved_at && (
                  <p className="mt-1 text-[11px] text-emerald-700">
                    Disetujui pada: {formatRegistrationDate(detailUser.approved_at)}
                  </p>
                )}
              </div>
            </dl>

            <div className="flex justify-end border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setDetailUser(null)}
                className="button-secondary !min-h-[40px]"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Modal Konfirmasi Penolakan dengan Alasan Penolakan ──────── */}
      {rejectTarget && (
        <Modal
          title="Tolak Pengajuan Akun RM"
          description={`Konfirmasi penolakan akun untuk ${rejectTarget.nama || rejectTarget.email}.`}
          onClose={() => setRejectTarget(null)}
        >
          <form onSubmit={confirmReject} className="space-y-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-900">
              <p className="font-semibold">{rejectTarget.nama || '-'}</p>
              <p className="mt-0.5 font-mono text-[11px] text-rose-700">
                {rejectTarget.email} · {JENIS_RM_DESC[rejectTarget.jenis_rm] || 'RM'}
              </p>
            </div>

            <label className="form-label">
              Alasan Penolakan (Opsional — tercatat di Audit Log)
              <textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Contoh: Email bukan pegawai KCP Iskandar Palembang atau data spesialisasi belum sesuai..."
                className="form-control mt-1 text-xs"
              />
            </label>

            <div className="flex flex-col-reverse justify-end gap-2.5 border-t border-slate-100 pt-3.5 sm:flex-row">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                disabled={updatingId === rejectTarget.id}
                className="button-secondary !min-h-[42px] w-full sm:w-auto"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updatingId === rejectTarget.id}
                className="button-danger-solid !min-h-[42px] w-full sm:w-auto disabled:opacity-50"
              >
                <X size={15} /> Konfirmasi Penolakan
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirmAction && (
        <ConfirmDialog
          isOpen={Boolean(confirmAction)}
          title={confirmAction.title}
          description={confirmAction.description}
          message={confirmAction.message}
          detail={confirmAction.detail}
          variant={confirmAction.variant}
          confirmLabel={confirmAction.confirmLabel}
          cancelLabel="Batal"
          confirmIcon={confirmAction.confirmIcon}
          loading={updatingId === confirmAction.user.id}
          loadingLabel="Memproses..."
          onConfirm={executeConfirmAction}
          onClose={() => {
            if (updatingId !== confirmAction.user.id) {
              setConfirmAction(null)
            }
          }}
        />
      )}
    </div>
  )
}

export default AdminUsersPage
