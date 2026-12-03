import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'

const TOAST_STYLES = {
  success: {
    icon: CheckCircle2,
    container: 'border-emerald-200/90 bg-white text-slate-800',
    accent: 'bg-emerald-500',
    iconWrap: 'bg-emerald-50 text-emerald-600',
    role: 'status',
  },
  error: {
    icon: XCircle,
    container: 'border-rose-200/90 bg-white text-slate-800',
    accent: 'bg-rose-600',
    iconWrap: 'bg-rose-50 text-rose-600',
    role: 'alert',
  },
  warning: {
    icon: AlertTriangle,
    container: 'border-amber-200/90 bg-white text-slate-800',
    accent: 'bg-amber-500',
    iconWrap: 'bg-amber-50 text-amber-600',
    role: 'status',
  },
  info: {
    icon: Info,
    container: 'border-blue-200/90 bg-white text-slate-800',
    accent: 'bg-[#00529b]',
    iconWrap: 'bg-[#eaf3fb] text-[#00529b]',
    role: 'status',
  },
}

function normalizeToastPayload(input) {
  if (!input) return null
  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) return null
    const lower = trimmed.toLowerCase()
    let type = 'success'
    if (
      lower.includes('gagal') ||
      lower.includes('ditolak') ||
      lower.includes('error') ||
      lower.includes('tidak berwenang')
    ) {
      type = 'error'
    } else if (
      lower.includes('peringatan') ||
      lower.includes('perhatian') ||
      lower.includes('dibatalkan')
    ) {
      type = 'warning'
    }
    return { type, message: trimmed }
  }
  if (typeof input === 'object' && input.message) {
    return {
      type: TOAST_STYLES[input.type] ? input.type : 'success',
      message: String(input.message),
    }
  }
  return null
}

function ToastNotification({ toast, onDismiss }) {
  const normalized = normalizeToastPayload(toast)
  if (!normalized) return null

  const config = TOAST_STYLES[normalized.type] || TOAST_STYLES.success
  const Icon = config.icon

  return (
    <div
      className={`toast-message overflow-hidden ${config.container}`}
      role={config.role}
      aria-live={normalized.type === 'error' ? 'assertive' : 'polite'}
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${config.accent}`} aria-hidden="true" />
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${config.iconWrap}`}>
        <Icon size={17} />
      </span>
      <p className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-slate-800">
        {normalized.message}
      </p>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          aria-label="Tutup notifikasi"
        >
          <X size={15} />
        </button>
      )}
    </div>
  )
}

export default ToastNotification
