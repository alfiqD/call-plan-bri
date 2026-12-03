import { ShieldAlert } from 'lucide-react'

function FormAlert({ message, className = '' }) {
  if (!message) return null

  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 ${className}`.trim()}
      role="alert"
    >
      <ShieldAlert size={15} className="mt-0.5 shrink-0 text-rose-600" />
      <p className="leading-relaxed">{message}</p>
    </div>
  )
}

export default FormAlert
