import { useEffect, useId } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

const SIZE_CLASSES = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-3xl',
}

function Modal({
  title,
  description,
  onClose,
  children,
  wide = false,
  size,
  portal = false,
  closeOnBackdrop = true,
  closeDisabled = false,
}) {
  const titleId = useId()
  const resolvedSize = size ? SIZE_CLASSES[size] || SIZE_CLASSES.md : (wide ? SIZE_CLASSES.lg : SIZE_CLASSES.md)

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !closeDisabled) {
        onClose?.()
      }
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose, closeDisabled])

  const content = (
    <div
      className={`fixed inset-0 ${portal ? 'z-[70]' : 'z-[60]'} flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px] sm:p-6`}
      onMouseDown={(event) => {
        if (closeOnBackdrop && !closeDisabled && event.target === event.currentTarget) {
          onClose?.()
        }
      }}
    >
      <section
        className={`modal-panel max-h-[calc(100dvh-1.5rem)] w-full overscroll-contain overflow-y-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-15px_rgba(15,23,42,0.28),0_4px_12px_rgba(15,23,42,0.08)] sm:max-h-[90vh] ${resolvedSize}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-100 bg-white/95 px-4 py-3.5 backdrop-blur-xs sm:px-5 sm:py-4">
          <div className="min-w-0 pr-1">
            <h2 id={titleId} className="text-[15px] font-bold leading-snug tracking-tight text-slate-900 sm:text-base">
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (!closeDisabled) onClose?.()
            }}
            disabled={closeDisabled}
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Tutup dialog"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-4 sm:p-5">{children}</div>
      </section>
    </div>
  )

  return portal ? createPortal(content, document.body) : content
}

export default Modal
