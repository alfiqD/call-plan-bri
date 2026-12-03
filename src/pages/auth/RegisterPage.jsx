import { useState, useMemo } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Info,
  LoaderCircle,
  Mail,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react'
import { useAuth } from '../../context/useAuth'
import AuthLayout from '../../components/AuthLayout'
import BrandWordmark from '../../components/BrandWordmark'
import PasswordInput from '../../components/PasswordInput'

function RegisterPage({ onNavigate }) {
  const { signUp, isConfigured } = useAuth()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [jenisRm, setJenisRm] = useState('RMFT')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  const passwordStrength = useMemo(() => {
    if (!password) return { score: 0, label: 'Belum diisi', color: 'bg-slate-200', textColor: 'text-slate-500' }
    let score = 0
    if (password.length >= 6) score += 1
    if (password.length >= 8) score += 1
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1
    if (/[0-9]/.test(password)) score += 1

    if (score <= 1) return { score: 1, label: 'Lemah (min. 6 karakter)', color: 'bg-rose-500', textColor: 'text-rose-600' }
    if (score <= 2) return { score: 2, label: 'Cukup Aman', color: 'bg-amber-500', textColor: 'text-amber-600' }
    return { score: 3, label: 'Kuat', color: 'bg-emerald-500', textColor: 'text-emerald-600' }
  }, [password])

  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword
  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    const cleanEmail = email.trim().toLowerCase()
    const cleanFullName = fullName.trim()

    if (!cleanFullName || !cleanEmail || !password || !confirmPassword) {
      setError('Semua kolom formulir pendaftaran wajib diisi.')
      return
    }

    if (!jenisRm || !['RMFT', 'RMSME'].includes(jenisRm)) {
      setError('Pilih jenis spesialisasi Relationship Manager (RMFT atau RMSME).')
      return
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(cleanEmail)) {
      setError('Format email tidak valid (contoh: nama@bri.co.id).')
      return
    }

    if (password.length < 6) {
      setError('Kata sandi minimal 6 karakter.')
      return
    }

    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.')
      return
    }

    setLoading(true)
    try {
      await signUp(cleanEmail, password, cleanFullName, jenisRm)
      setSuccess(true)
    } catch (err) {
      console.error('Pendaftaran gagal:', err)
      const msg = err.message || ''
      if (msg.includes('User already registered')) {
        setError('Alamat email ini sudah terdaftar. Silakan masuk ke akun Anda.')
      } else if (msg.toLowerCase().includes('rate limit')) {
        setError('Batas pengiriman email terlampaui. Tunggu beberapa saat lalu coba lagi.')
      } else {
        setError(msg || 'Pendaftaran gagal. Periksa koneksi internet lalu coba lagi.')
      }
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <AuthLayout showHeader={false} maxWidth="max-w-[440px]">
        <div className="py-2 text-center">
          <div className="mb-5">
            <BrandWordmark className="text-[24px] tracking-tight" />
            <p className="mt-1 text-[11px] font-medium text-slate-500">
              Bank BRI KCP Iskandar Palembang
            </p>
          </div>

          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={28} />
          </div>

          <h1 className="mt-4 text-lg font-bold tracking-tight text-slate-900">
            Pendaftaran Berhasil Dikirim
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Akun RM untuk <strong className="break-all text-slate-900">{email}</strong> ({jenisRm}) telah tercatat di sistem.
          </p>

          <div className="my-5 rounded-xl border border-blue-200/80 bg-[#f0f6fc] p-3.5 text-left">
            <div className="flex items-start gap-2.5">
              <ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#00529b]" />
              <div className="space-y-1 text-xs leading-relaxed text-slate-700">
                <p className="font-semibold text-[#003b70]">Menunggu Persetujuan Admin</p>
                <p>
                  Akun Anda akan aktif setelah diverifikasi dan disetujui oleh Administrator KCP Iskandar Palembang.
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="button-primary !min-h-[46px] w-full text-[13.5px]"
          >
            <span>Lanjut ke Halaman Masuk</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Daftar Akun RM"
      subtitle="Pendaftaran akun Relationship Manager baru"
      maxWidth="max-w-[480px]"
      footer={
        <p className="text-xs text-slate-600">
          Sudah memiliki akun?{' '}
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="font-semibold text-[#00529b] transition hover:text-[#003b70] hover:underline"
          >
            Masuk di sini
          </button>
        </p>
      }
    >
      {/* Approval Info Notice */}
      <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-blue-200/70 bg-[#f0f6fc]/80 px-3.5 py-2.5 text-xs text-slate-700">
        <Info size={15} className="mt-0.5 shrink-0 text-[#00529b]" />
        <p className="leading-relaxed">
          Akun baru terdaftar sebagai <strong className="text-[#003b70]">Relationship Manager</strong> dan memerlukan persetujuan Admin sebelum dapat digunakan.
        </p>
      </div>

      {error && (
        <div
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800"
          role="alert"
        >
          <ShieldAlert size={16} className="mt-0.5 shrink-0 text-rose-600" />
          <p className="leading-relaxed">{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Nama Lengkap</span>
          <div className="relative mt-1.5">
            <User className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Contoh: Ahmad Fauzi"
              required
              maxLength={150}
              autoComplete="name"
              className="form-control !min-h-[44px] pl-10"
            />
          </div>
        </label>

        {/* Pilihan Jenis RM (Wajib) */}
        <fieldset>
          <legend className="text-xs font-semibold text-slate-700">
            Spesialisasi RM <span className="text-rose-500">*</span>
          </legend>
          <div className="mt-1.5 grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2">
            <label
              className={`relative flex cursor-pointer flex-col rounded-xl border p-3 transition-all ${
                jenisRm === 'RMFT'
                  ? 'border-[#00529b] bg-[#f0f6fc] ring-1 ring-[#00529b]'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
              }`}
            >
              <input
                type="radio"
                name="jenisRm"
                value="RMFT"
                checked={jenisRm === 'RMFT'}
                onChange={() => setJenisRm('RMFT')}
                className="sr-only"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">RMFT</span>
                <span
                  className={`flex size-4 shrink-0 items-center justify-center rounded-full border transition ${
                    jenisRm === 'RMFT'
                      ? 'border-[#00529b] bg-[#00529b]'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {jenisRm === 'RMFT' && <span className="size-1.5 rounded-full bg-white" />}
                </span>
              </div>
              <span className="mt-1 text-[11px] font-semibold leading-tight text-[#00529b]">
                Funding &amp; Transaction
              </span>
              <span className="mt-1 hidden text-[10.5px] leading-snug text-slate-500 min-[380px]:block">
                Penghimpunan dana, giro, deposito &amp; transaksi
              </span>
            </label>

            <label
              className={`relative flex cursor-pointer flex-col rounded-xl border p-3 transition-all ${
                jenisRm === 'RMSME'
                  ? 'border-[#00529b] bg-[#f0f6fc] ring-1 ring-[#00529b]'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
              }`}
            >
              <input
                type="radio"
                name="jenisRm"
                value="RMSME"
                checked={jenisRm === 'RMSME'}
                onChange={() => setJenisRm('RMSME')}
                className="sr-only"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">RMSME</span>
                <span
                  className={`flex size-4 shrink-0 items-center justify-center rounded-full border transition ${
                    jenisRm === 'RMSME'
                      ? 'border-[#00529b] bg-[#00529b]'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {jenisRm === 'RMSME' && <span className="size-1.5 rounded-full bg-white" />}
                </span>
              </div>
              <span className="mt-1 text-[11px] font-semibold leading-tight text-[#00529b]">
                Small Medium Enterprise
              </span>
              <span className="mt-1 hidden text-[10.5px] leading-snug text-slate-500 min-[380px]:block">
                Penyaluran kredit &amp; pembiayaan UMKM
              </span>
            </label>
          </div>
        </fieldset>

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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Kata Sandi</span>
            <PasswordInput
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 6 karakter"
              required
              autoComplete="new-password"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Konfirmasi Sandi</span>
            <PasswordInput
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi kata sandi"
              required
              autoComplete="new-password"
              showLabel="Tampilkan konfirmasi sandi"
              hideLabel="Sembunyikan konfirmasi sandi"
            />
          </label>
        </div>

        {password.length > 0 && (
          <div className="space-y-1.5 pt-0.5">
            <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
              {[1, 2, 3].map((level) => (
                <span
                  key={level}
                  className={`h-1 rounded-full transition-colors ${
                    passwordStrength.score >= level ? passwordStrength.color : 'bg-slate-200'
                  }`}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="text-slate-500">
                Kekuatan sandi: <strong className={passwordStrength.textColor}>{passwordStrength.label}</strong>
              </span>
              {passwordsMatch && (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                  <CheckCircle2 size={12} /> Kata sandi cocok
                </span>
              )}
              {passwordsMismatch && (
                <span className="font-semibold text-rose-600">
                  Konfirmasi belum cocok
                </span>
              )}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !isConfigured}
          className="button-primary !min-h-[46px] mt-1 w-full text-[13.5px] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <LoaderCircle size={16} className="animate-spin text-white" />
              <span>Mendaftarkan...</span>
            </>
          ) : (
            <>
              <span>Daftar Akun</span>
              <ArrowRight size={15} />
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  )
}

export default RegisterPage
