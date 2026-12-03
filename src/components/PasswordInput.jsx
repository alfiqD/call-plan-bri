import { useState } from 'react'
import { Eye, EyeOff, Lock } from 'lucide-react'

/**
 * Input kata sandi bersama dengan satu tombol tampil/sembunyikan yang konsisten.
 * Menonaktifkan ikon reveal bawaan browser (Edge/IE ::-ms-reveal) agar tidak pernah muncul dua ikon mata.
 */
function PasswordInput({
  value,
  onChange,
  placeholder = 'Masukkan kata sandi',
  required = true,
  autoComplete = 'current-password',
  disabled = false,
  name,
  id,
  showLabel = 'Tampilkan kata sandi',
  hideLabel = 'Sembunyikan kata sandi',
  className = '',
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="relative mt-1.5">
      <Lock
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
      />
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        autoComplete={autoComplete}
        disabled={disabled}
        className={`form-control password-input-field !min-h-[44px] pl-10 pr-11 ${className}`.trim()}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        disabled={disabled}
        className="absolute right-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#00529b] disabled:pointer-events-none disabled:opacity-40"
        aria-label={visible ? hideLabel : showLabel}
        aria-pressed={visible}
      >
        {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
      </button>
    </div>
  )
}

export default PasswordInput
