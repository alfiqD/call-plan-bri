import { AlertTriangle, HelpCircle, Info, LoaderCircle, ShieldAlert } from 'lucide-react'
import Modal from './Modal'

const VARIANT_CONFIG = {
  primary: {
    icon: HelpCircle,
    iconBox: 'border-[#00529b]/15 bg-[#eaf3fb] text-[#00529b]',
    noticeBox: 'border-blue-100 bg-blue-50/60 text-slate-700',
    confirmClass: 'button-primary',
  },
  warning: {
    icon: AlertTriangle,
    iconBox: 'border-amber-200 bg-amber-50 text-amber-700',
    noticeBox: 'border-amber-200/80 bg-amber-50/80 text-amber-950',
    confirmClass: 'button-orange',
  },
  danger: {
    icon: AlertTriangle,
    iconBox: 'border-rose-200 bg-rose-50 text-rose-600',
    noticeBox: 'border-rose-200/80 bg-rose-50/80 text-rose-950',
    confirmClass: 'button-danger-solid',
  },
  info: {
    icon: Info,
    iconBox: 'border-slate-200 bg-slate-100 text-slate-700',
    noticeBox: 'border-slate-200 bg-slate-50 text-slate-700',
    confirmClass: 'button-primary',
  },
}

function ConfirmDialog({
  isOpen = true,
  title,
  description,
  message,
  detail,
  variant = 'primary',
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  confirmIcon: ConfirmIcon = null,
  loading = false,
  loadingLabel = 'Memproses...',
  error = '',
  onConfirm,
  onClose,
  portal = true,
  children,
}) {
  if (!isOpen) return null

  const style = VARIANT_CONFIG[variant] || VARIANT_CONFIG.primary
  const HeaderIcon = style.icon

  return (
    <Modal
      title={title}
      description={description}
      onClose={onClose}
      size="sm"
      portal={portal}
      closeDisabled={loading}
    >
      <div className="space-y-4">
        {(message || detail) && (
          <div className={`flex items-start gap-3 rounded-xl border p-3.5 ${style.noticeBox}`}>
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg border ${style.iconBox}`}>
              <HeaderIcon size={18} />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              {message && (
                <p className="text-[13px] font-medium leading-relaxed text-slate-800">
                  {message}
                </p>
              )}
              {detail && (
                <p className="text-xs leading-relaxed text-slate-600">
                  {detail}
                </p>
              )}
            </div>
          </div>
        )}

        {children}

        {error && (
          <div
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
            role="alert"
          >
            <ShieldAlert size={15} className="mt-0.5 shrink-0 text-rose-600" />
            <p className="leading-relaxed">{error}</p>
          </div>
        )}

        <div className="flex flex-col-reverse justify-end gap-2.5 border-t border-slate-100 pt-3.5 sm:flex-row">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="button-secondary !min-h-[42px] w-full sm:w-auto"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`${style.confirmClass} !min-h-[42px] w-full sm:w-auto disabled:cursor-not-allowed disabled:opacity-60`}
          >
            {loading ? (
              <>
                <LoaderCircle size={15} className="animate-spin" />
                <span>{loadingLabel}</span>
              </>
            ) : (
              <>
                {ConfirmIcon && <ConfirmIcon size={15} />}
                <span>{confirmLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  )
}

export default ConfirmDialog
