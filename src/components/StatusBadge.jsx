const STATUS_MAP = {
  // Visit statuses
  terjadwal: {
    label: 'Terjadwal',
    style: 'bg-blue-50 text-[#00529b] border-blue-200/90',
    dot: 'bg-[#00529b]',
  },
  pending: {
    label: 'Terjadwal',
    style: 'bg-blue-50 text-[#00529b] border-blue-200/90',
    dot: 'bg-[#00529b]',
  },
  'belum dikunjungi': {
    label: 'Belum Dikunjungi',
    style: 'bg-blue-50 text-[#00529b] border-blue-200/90',
    dot: 'bg-[#00529b]',
  },
  'belum ada jadwal': {
    label: 'Belum Ada Jadwal',
    style: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },
  'follow up': {
    label: 'Follow Up',
    style: 'bg-sky-50 text-sky-700 border-sky-200/90',
    dot: 'bg-sky-500',
  },
  follow_up: {
    label: 'Follow Up',
    style: 'bg-sky-50 text-sky-700 border-sky-200/90',
    dot: 'bg-sky-500',
  },
  execute: {
    label: 'Execute',
    style: 'bg-indigo-50 text-indigo-700 border-indigo-200/90',
    dot: 'bg-indigo-500',
  },
  selesai: {
    label: 'Selesai',
    style: 'bg-emerald-50 text-emerald-700 border-emerald-200/90',
    dot: 'bg-emerald-500',
  },
  reschedule: {
    label: 'Reschedule',
    style: 'bg-amber-50 text-amber-800 border-amber-200/90',
    dot: 'bg-amber-500',
  },
  'tidak ditemui': {
    label: 'Tidak Ditemui',
    style: 'bg-rose-50 text-rose-700 border-rose-200/90',
    dot: 'bg-rose-500',
  },
  tidak_ditemui: {
    label: 'Tidak Ditemui',
    style: 'bg-rose-50 text-rose-700 border-rose-200/90',
    dot: 'bg-rose-500',
  },
  batal: {
    label: 'Batal',
    style: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },
  dibatalkan: {
    label: 'Dibatalkan',
    style: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },

  // Follow-up statuses
  'belum dilakukan': {
    label: 'Belum Dilakukan',
    style: 'bg-blue-50 text-[#00529b] border-blue-200/90',
    dot: 'bg-[#00529b]',
  },
  terlambat: {
    label: 'Terlambat',
    style: 'bg-rose-50 text-rose-700 border-rose-200/90',
    dot: 'bg-rose-500',
  },
  'hari ini': {
    label: 'Hari Ini',
    style: 'bg-amber-50 text-amber-800 border-amber-200/90',
    dot: 'bg-amber-500',
  },
  mendatang: {
    label: 'Mendatang',
    style: 'bg-sky-50 text-sky-700 border-sky-200/90',
    dot: 'bg-sky-500',
  },

  // Loan statuses
  aktif: {
    label: 'Aktif',
    style: 'bg-emerald-50 text-emerald-700 border-emerald-200/90',
    dot: 'bg-emerald-500',
  },
  lunas: {
    label: 'Lunas',
    style: 'bg-emerald-50 text-emerald-700 border-emerald-200/90',
    dot: 'bg-emerald-500',
  },
  'dalam pengajuan': {
    label: 'Dalam Pengajuan',
    style: 'bg-amber-50 text-amber-800 border-amber-200/90',
    dot: 'bg-amber-500',
  },
  'perlu tindak lanjut': {
    label: 'Perlu Tindak Lanjut',
    style: 'bg-orange-50 text-orange-800 border-orange-200/90',
    dot: 'bg-[#f37021]',
  },
  'belum ada pinjaman': {
    label: 'Belum Ada Pinjaman',
    style: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },

  // User approval statuses
  approved: {
    label: 'Aktif',
    style: 'bg-emerald-50 text-emerald-700 border-emerald-200/90',
    dot: 'bg-emerald-500',
  },
  rejected: {
    label: 'Ditolak',
    style: 'bg-rose-50 text-rose-700 border-rose-200/90',
    dot: 'bg-rose-500',
  },
}

function StatusBadge({ status }) {
  const key = String(status || '').trim().toLowerCase()
  const config = STATUS_MAP[key] || {
    label: status || '-',
    style: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-tight ${config.style}`}
    >
      <span className={`size-1.5 shrink-0 rounded-full ${config.dot}`} aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  )
}

export default StatusBadge
