import { useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  LoaderCircle,
  Mail,
  ShieldAlert,
} from 'lucide-react'
import { useAuth } from '../../context/useAuth'
import AuthLayout from '../../components/AuthLayout'

function ForgotPasswordPage({ onNavigate }) {
  const { resetPassword } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    if (!email) {
      setError('Masukkan alamat email akun Anda.')
      return
    }

    setLoading(true)
    try {
      await resetPassword(email)
      setSent(true)
    } catch (err) {
      console.error('Reset password error:', err)
      setError(err.message || 'Gagal mengirim email pemulihan kata sandi.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title={sent ? 'Tautan Pemulihan Terkirim' : 'Lupa Kata Sandi'}
      subtitle={
        sent
          ? 'Periksa kotak masuk atau folder spam email Anda'
          : 'Masukkan email terdaftar untuk mengatur ulang kata sandi'
      }
      maxWidth="max-w-[420px]"
      footer={
        !sent ? (
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00529b] transition hover:text-[#003b70] hover:underline"
          >
            <ArrowLeft size={14} />
            <span>Kembali ke Halaman Masuk</span>
          </button>
        ) : null
      }
    >
      {sent ? (
        <div className="py-2 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={28} />
          </div>
          <p className="mt-4 text-xs leading-relaxed text-slate-600">
            Tautan pemulihan kata sandi telah dikirim ke{' '}
            <strong className="break-all text-slate-900">{email}</strong>.
          </p>

          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="button-primary !min-h-[46px] mt-5 w-full text-[13.5px]"
          >
            <ArrowLeft size={15} />
            <span>Kembali ke Halaman Masuk</span>
          </button>
        </div>
      ) : (
        <div>
          {error && (
            <div
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800"
              role="alert"
            >
              <ShieldAlert size={16} className="mt-0.5 shrink-0 text-rose-600" />
              <p className="leading-relaxed">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Email Akun</span>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@bri.co.id"
                  required
                  autoComplete="email"
                  className="form-control !min-h-[44px] pl-10"
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="button-primary !min-h-[46px] w-full text-[13.5px] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <LoaderCircle size={16} className="animate-spin text-white" />
                  <span>Mengirim...</span>
                </>
              ) : (
                <span>Kirim Tautan Pemulihan</span>
              )}
            </button>
          </form>
        </div>
      )}
    </AuthLayout>
  )
}

export default ForgotPasswordPage
