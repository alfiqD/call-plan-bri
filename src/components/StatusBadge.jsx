function StatusBadge({ status }) {
  const styles = {
    // Visit statuses
    Terjadwal: 'bg-blue-50 text-[#00529b] border-blue-200',
    'Belum Dikunjungi': 'bg-blue-50 text-[#00529b] border-blue-200',
    Execute: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    execute: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Selesai: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    selesai: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Follow Up': 'bg-sky-50 text-sky-700 border-sky-200',
    follow_up: 'bg-sky-50 text-sky-700 border-sky-200',
    'follow up': 'bg-sky-50 text-sky-700 border-sky-200',
    Reschedule: 'bg-amber-50 text-amber-700 border-amber-200',
    reschedule: 'bg-amber-50 text-amber-700 border-amber-200',
    'Tidak Ditemui': 'bg-rose-50 text-rose-700 border-rose-200',
    'Tidak ditemui': 'bg-rose-50 text-rose-700 border-rose-200',
    tidak_ditemui: 'bg-rose-50 text-rose-700 border-rose-200',
    Dibatalkan: 'bg-slate-100 text-slate-600 border-slate-200',
    Batal: 'bg-slate-100 text-slate-600 border-slate-200',
    batal: 'bg-slate-100 text-slate-600 border-slate-200',

    // Follow-up statuses
    'Belum Dilakukan': 'bg-blue-50 text-[#00529b] border-blue-200',
    Terlambat: 'bg-rose-50 text-rose-700 border-rose-200',
    'Hari Ini': 'bg-amber-50 text-amber-700 border-amber-200',
    Mendatang: 'bg-blue-50 text-[#00529b] border-blue-200',

    // Loan statuses
    Aktif: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Dalam pengajuan': 'bg-amber-50 text-amber-700 border-amber-200',
    'Perlu tindak lanjut': 'bg-amber-50 text-amber-700 border-amber-200',
    'Belum ada pinjaman': 'bg-slate-100 text-slate-600 border-slate-200',

    // User approval statuses
    approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  }

  const activeStyle = styles[status] || 'bg-slate-100 text-slate-600 border-slate-200'

  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold border ${activeStyle}`}>
      {status}
    </span>
  )
}

export default StatusBadge
