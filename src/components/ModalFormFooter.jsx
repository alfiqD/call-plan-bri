import { LoaderCircle } from 'lucide-react'

function ModalFormFooter({
  onCancel,
  cancelLabel = 'Batal',
  submitLabel = 'Simpan',
  loadingLabel = 'Menyimpan...',
  loading = false,
  submitDisabled = false,
  submitVariant = 'primary', // 'orange' | 'primary'
  submitIcon: SubmitIcon = null,
  hideSubmit = false,
}) {
  const submitClass = submitVariant === 'orange' ? 'button-orange' : 'button-primary'

  return (
    <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-col-reverse justify-end gap-2.5 border-t border-slate-100 bg-white/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3.5 backdrop-blur-xs sm:static sm:mx-0 sm:mb-0 sm:flex-row sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-4">
      <button
        type="button"
        onClick={onCancel}
        disabled={loading}
        className="button-secondary !min-h-[44px] w-full sm:w-auto"
      >
        {cancelLabel}
      </button>
      {!hideSubmit && (
        <button
          type="submit"
          disabled={loading || submitDisabled}
          className={`${submitClass} !min-h-[44px] w-full sm:w-auto`}
        >
          {loading ? (
            <>
              <LoaderCircle size={15} className="animate-spin" />
              <span>{loadingLabel}</span>
            </>
          ) : (
            <>
              {SubmitIcon && <SubmitIcon size={15} />}
              <span>{submitLabel}</span>
            </>
          )}
        </button>
      )}
    </div>
  )
}

export default ModalFormFooter
