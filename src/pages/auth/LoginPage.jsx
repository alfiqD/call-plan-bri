import { useState } from 'react'
import {
  ArrowRight,
  LoaderCircle,
  Mail,
  ShieldAlert,
} from 'lucide-react'
import { useAuth } from '../../context/useAuth'
import AuthLayout from '../../components/AuthLayout'
import PasswordInput from '../../components/PasswordInput'

function LoginPage({ onNavigate }) {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    if (!email || !password) {
      setError('Email dan kata sandi wajib diisi.')
      return
    }

    setLoading(true)
    try {
      await signIn(email, password, rememberMe)
    } catch (err) {
      console.error('Login gagal:', err)
      const msg = err.message || ''
      if (msg.includes('Invalid login credentials')) {
        setError('Email atau kata sandi tidak sesuai. Periksa kembali data login Anda.')
      } else if (msg.includes('Email not confirmed')) {
        setError('Email belum dikonfirmasi. Periksa kotak masuk atau spam email Anda.')
      } else {
        setError(msg || 'Gagal masuk. Periksa koneksi internet lalu coba lagi.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title="Masuk ke Akun Anda"
      subtitle="Sistem Monitoring Kunjungan Nasabah"
      maxWidth="max-w-[420px]"
      footer={
        <p className="text-xs text-slate-600">
          Belum memiliki akun RM?{' '}
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="font-semibold text-[#00529b] transition hover:text-[#003b70] hover:underline"
          >
            Daftar Akun
          </button>
        </p>
      }
    >
      {/* Error Alert */}
      {error && (
        <div
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800"
          role="alert"
        >
          <ShieldAlert size={16} className="mt-0.5 shrink-0 text-rose-600" />
          <p className="leading-relaxed">{error}</p>
        </div>
      )}

      {/* Form Controls */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Alamat Email</span>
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

        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Kata Sandi</span>
          <PasswordInput
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan kata sandi"
            required
            autoComplete="current-password"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <label className="flex cursor-pointer select-none items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="size-4 rounded border-slate-300 accent-[#00529b]"
            />
            <span>Ingat saya</span>
          </label>
          <button
            type="button"
            onClick={() => onNavigate('forgot-password')}
            className="text-xs font-semibold text-[#00529b] transition hover:text-[#003b70] hover:underline"
          >
            Lupa kata sandi?
          </button>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="button-primary !min-h-[46px] w-full text-[13.5px] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <LoaderCircle size={16} className="animate-spin text-white" />
              <span>Memverifikasi...</span>
            </>
          ) : (
            <>
              <span>Masuk</span>
              <ArrowRight size={15} />
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  )
}

export default LoginPage
