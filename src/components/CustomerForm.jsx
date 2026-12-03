import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ExternalLink, LoaderCircle, MapPin, Search } from 'lucide-react'
import { createId } from '../data/workspace'
import { reverseGeocode, searchAddress } from '../services/geocoding'
import { hasGoogleMapsApiKey, reverseGoogleGeocode, searchGoogleAddress } from '../services/googleMaps'
import { getMapLinks } from '../services/mapLinks'
import Modal from './Modal'
import FormAlert from './FormAlert'
import ModalFormFooter from './ModalFormFooter'

const LocationMap = lazy(() => import('./LocationMap'))
const GoogleMapLocation = lazy(() => import('./GoogleMapLocation'))

const emptyCustomer = {
  name: '',
  customerKind: '',
  businessType: '',
  picName: '',
  phone: '',
  noRekening: '',
  address: '',
  loanStatus: 'Belum ada pinjaman',
  latitude: '',
  longitude: '',
}

function CustomerForm({ customer, onClose, onSubmit }) {
  const [form, setForm] = useState(() => ({ ...emptyCustomer, ...customer, noRekening: customer?.noRekening || '' }))
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isMapOpen, setIsMapOpen] = useState(false)
  const [mapProvider, setMapProvider] = useState('openstreetmap')
  const [addressLookup, setAddressLookup] = useState('')
  const [googleMapNotice, setGoogleMapNotice] = useState('')
  const [mapSearchQuery, setMapSearchQuery] = useState(form.address)
  const [mapSearchStatus, setMapSearchStatus] = useState('')
  const addressRef = useRef(form.address)
  const resolvedAddressRef = useRef(customer?.address || '')
  const resolvedProviderRef = useRef(customer?.address ? mapProvider : '')
  const lookupController = useRef(null)
  const update = (event) => {
    const { name, value } = event.target
    if (name === 'address') addressRef.current = value
    setForm((current) => ({
      ...current,
      ...(name === 'address' && value !== current.address ? { latitude: '', longitude: '' } : {}),
      [name]: name === 'noRekening' ? value.replace(/\D/g, '') : value,
    }))
  }
  const mapPosition = form.latitude && form.longitude
    ? { lat: Number(form.latitude), lng: Number(form.longitude) }
    : null
  const mapLinks = getMapLinks({
    address: form.address,
    latitude: form.latitude,
    longitude: form.longitude,
  })
  const handleGoogleMapError = useCallback((mapError) => {
    setMapProvider('openstreetmap')
    const message = mapError instanceof Error
      ? mapError.message
      : 'Google Maps tidak dapat dimuat. Periksa API key dan pengaturan Google Cloud.'
    setGoogleMapNotice(`${message} Peta di formulir tetap menggunakan OpenStreetMap.`)
  }, [])

  useEffect(() => () => lookupController.current?.abort(), [])

  const startAddressLookup = () => {
    lookupController.current?.abort()
    const controller = new AbortController()
    lookupController.current = controller
    return controller
  }

  const findPositionFromAddress = useCallback(async (address) => {
    const query = address.trim()
    const hasCoordinates = Boolean(form.latitude && form.longitude)
    if (query.length < 5 || (resolvedAddressRef.current === query && hasCoordinates && resolvedProviderRef.current === mapProvider)) return

    const controller = startAddressLookup()
    setAddressLookup('Mencari titik dan alamat di peta...')
    let providerUsed = mapProvider
    try {
      let result
      if (mapProvider === 'google') {
        try {
          result = await searchGoogleAddress(query)
        } catch (googleError) {
          if (controller.signal.aborted) return
          console.error('Pencarian Google Maps gagal; mencoba OpenStreetMap.', googleError)
          providerUsed = 'openstreetmap'
          setAddressLookup('Google Maps tidak tersedia. Mencoba mencari alamat melalui OpenStreetMap...')
          result = await searchAddress(query, { signal: controller.signal })
        }
      } else {
        result = await searchAddress(query, { signal: controller.signal })
      }
      if (controller.signal.aborted) return
      if (!result && providerUsed === 'google') {
        providerUsed = 'openstreetmap'
        setAddressLookup('Alamat tidak ditemukan di Google Maps. Mencoba OpenStreetMap...')
        result = await searchAddress(query, { signal: controller.signal })
      }
      if (controller.signal.aborted) return
      if (addressRef.current !== address) return
      if (!result) {
        setAddressLookup('Alamat tidak ditemukan. Periksa alamat atau pilih titik secara manual di peta.')
        return
      }
      setForm((current) => ({
        ...current,
        address: result.address,
        latitude: result.latitude.toFixed(7),
        longitude: result.longitude.toFixed(7),
      }))
      addressRef.current = result.address
      resolvedAddressRef.current = result.address
      resolvedProviderRef.current = providerUsed
      if (providerUsed !== mapProvider) setMapProvider(providerUsed)
      setAddressLookup(providerUsed === 'google'
        ? 'Lokasi ditemukan. Periksa kembali pin dan alamat lengkapnya.'
        : mapProvider === 'google'
          ? 'Lokasi ditemukan melalui OpenStreetMap. Periksa kembali pin dan alamatnya.'
          : 'Lokasi ditemukan. Periksa kembali pin dan alamat lengkapnya.')
    } catch (lookupError) {
      if (controller.signal.aborted) return
      if (lookupError.name === 'AbortError') return
      console.error('Gagal mencari lokasi berdasarkan alamat.', lookupError)
      setAddressLookup(lookupError instanceof Error ? lookupError.message : 'Lokasi alamat gagal dicari.')
    }
  }, [form.latitude, form.longitude, mapProvider])

  const searchMapLocation = async () => {
    const query = mapSearchQuery.trim()
    if (query.length < 3) {
      setMapSearchStatus('Masukkan alamat atau nama tempat (minimal 3 karakter).')
      return
    }

    const controller = startAddressLookup()
    setMapSearchStatus('Mencari lokasi...')
    let providerUsed = mapProvider
    try {
      let result
      if (mapProvider === 'google') {
        try {
          result = await searchGoogleAddress(query)
        } catch (googleError) {
          if (controller.signal.aborted) return
          console.error('Pencarian lokasi Google Maps gagal; mencoba OpenStreetMap.', googleError)
          providerUsed = 'openstreetmap'
          setMapSearchStatus('Google Maps tidak tersedia. Mencoba OpenStreetMap...')
          result = await searchAddress(query, { signal: controller.signal })
        }
      } else {
        result = await searchAddress(query, { signal: controller.signal })
      }

      if (controller.signal.aborted) return
      if (!result && providerUsed === 'google') {
        providerUsed = 'openstreetmap'
        setMapSearchStatus('Lokasi tidak ditemukan di Google Maps. Mencoba OpenStreetMap...')
        result = await searchAddress(query, { signal: controller.signal })
      }
      if (controller.signal.aborted) return
      if (!result) {
        setMapSearchStatus('Lokasi tidak ditemukan. Coba kata kunci atau alamat yang lebih lengkap.')
        return
      }

      const latitude = Number(result.latitude).toFixed(7)
      const longitude = Number(result.longitude).toFixed(7)
      setForm((current) => ({ ...current, address: result.address, latitude, longitude }))
      addressRef.current = result.address
      resolvedAddressRef.current = result.address
      resolvedProviderRef.current = providerUsed
      setMapSearchQuery(result.address)
      if (providerUsed !== mapProvider) {
        setMapProvider(providerUsed)
        setGoogleMapNotice('Pencarian Google Maps gagal. Lokasi ditemukan melalui OpenStreetMap.')
      }
      setMapSearchStatus('Lokasi ditemukan. Pin telah dipindahkan ke hasil pencarian.')
    } catch (lookupError) {
      if (controller.signal.aborted || lookupError.name === 'AbortError') return
      console.error('Gagal mencari lokasi pada pemilih titik.', lookupError)
      setMapSearchStatus(lookupError instanceof Error ? lookupError.message : 'Lokasi gagal dicari. Coba lagi.')
    }
  }

  useEffect(() => {
    if (form.address.trim().length < 5) return undefined

    const timeout = window.setTimeout(() => {
      void findPositionFromAddress(form.address)
    }, 900)

    return () => window.clearTimeout(timeout)
  }, [findPositionFromAddress, form.address])

  const selectMapPosition = async ({ lat, lng }) => {
    const latitude = lat.toFixed(7)
    const longitude = lng.toFixed(7)
    setForm((current) => ({
      ...current,
      latitude,
      longitude,
    }))
    const controller = startAddressLookup()
    setAddressLookup('Membaca alamat lengkap dari titik peta...')
    try {
      let address
      let providerUsed = mapProvider
      if (mapProvider === 'google') {
        try {
          address = await reverseGoogleGeocode(latitude, longitude)
        } catch (googleError) {
          if (controller.signal.aborted) return
          console.error('Reverse geocoding Google Maps gagal; mencoba OpenStreetMap.', googleError)
          providerUsed = 'openstreetmap'
          setAddressLookup('Google Maps tidak tersedia. Membaca alamat melalui OpenStreetMap...')
          address = await reverseGeocode(latitude, longitude, { signal: controller.signal })
        }
      } else {
        address = await reverseGeocode(latitude, longitude, { signal: controller.signal })
      }
      if (controller.signal.aborted) return
      if (!address) {
        setAddressLookup('Pin tersimpan, tetapi alamat lengkap tidak ditemukan untuk titik ini.')
        return
      }
      setForm((current) => ({ ...current, address }))
      addressRef.current = address
      resolvedAddressRef.current = address
      resolvedProviderRef.current = providerUsed
      if (providerUsed !== mapProvider) setMapProvider(providerUsed)
      setAddressLookup(providerUsed === 'google'
        ? 'Alamat lengkap diperbarui dari Google Maps.'
        : mapProvider === 'google'
          ? 'Alamat lengkap diperbarui dari OpenStreetMap.'
          : 'Alamat lengkap diperbarui dari peta.')
    } catch (lookupError) {
      if (controller.signal.aborted) return
      if (lookupError.name === 'AbortError') return
      console.error('Gagal membaca alamat dari titik peta.', lookupError)
      setAddressLookup(lookupError instanceof Error
        ? `Pin tersimpan, tetapi alamat otomatis gagal dibaca: ${lookupError.message}`
        : 'Pin tersimpan, tetapi alamat otomatis gagal dibaca. Isi alamat secara manual.')
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if (isSubmitting) return
    setError('')
    if (Boolean(form.latitude) !== Boolean(form.longitude)) {
      setError('Latitude dan longitude harus diisi berpasangan.')
      return
    }

    setIsSubmitting(true)
    try {
      await onSubmit({ ...form, id: customer?.id || createId('nasabah') })
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Data nasabah gagal disimpan.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      title={customer ? 'Edit Data Nasabah' : 'Tambah Nasabah'}
      description="Lengkapi informasi kontak dan koordinat lokasi nasabah."
      onClose={onClose}
      closeDisabled={isSubmitting}
    >
      <form onSubmit={submit} className="space-y-5">
        <FormAlert message={error} />

        {/* Section 1: Identitas Nasabah */}
        <div className="space-y-3.5">
          <div className="border-b border-slate-100 pb-1.5">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#00529b]">
              Identitas Nasabah
            </h3>
          </div>
          <label className="form-label">
            <span>Nama Nasabah <span className="text-rose-500">*</span></span>
            <input
              name="name"
              value={form.name}
              onChange={update}
              required
              maxLength={150}
              placeholder="Nama perorangan atau badan usaha"
              className="form-control !min-h-[42px]"
            />
          </label>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="form-label">
              Jenis Nasabah
              <select name="customerKind" value={form.customerKind} onChange={update} className="form-control !min-h-[42px]">
                <option value="">Pilih jenis nasabah</option>
                <option value="Individu">Individu</option>
                <option value="Badan Usaha">Badan Usaha</option>
              </select>
            </label>
            <label className="form-label">
              Jenis Usaha
              <input
                name="businessType"
                value={form.businessType}
                onChange={update}
                maxLength={150}
                placeholder="Contoh: Perdagangan, Jasa, Kuliner"
                className="form-control !min-h-[42px]"
              />
            </label>
          </div>
        </div>

        {/* Section 2: Kontak & Rekening */}
        <div className="space-y-3.5">
          <div className="border-b border-slate-100 pb-1.5">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#00529b]">
              Kontak &amp; Informasi Pinjaman
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="form-label">
              Nama PIC / Kontak
              <input
                name="picName"
                value={form.picName}
                onChange={update}
                maxLength={150}
                placeholder="Nama penanggung jawab"
                className="form-control !min-h-[42px]"
              />
            </label>
            <label className="form-label">
              <span>Nomor Telepon <span className="text-rose-500">*</span></span>
              <input
                name="phone"
                value={form.phone}
                onChange={update}
                required
                maxLength={24}
                placeholder="08xx-xxxx-xxxx"
                className="form-control !min-h-[42px]"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="form-label">
              Nomor Rekening
              <input
                name="noRekening"
                value={form.noRekening}
                onChange={update}
                maxLength={50}
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="Nomor rekening nasabah (opsional)"
                className="form-control !min-h-[42px]"
              />
            </label>
            <label className="form-label">
              Status Pinjaman
              <select name="loanStatus" value={form.loanStatus} onChange={update} className="form-control !min-h-[42px]">
                <option>Belum ada pinjaman</option>
                <option>Dalam pengajuan</option>
                <option>Aktif</option>
                <option>Perlu tindak lanjut</option>
                <option>Lunas</option>
              </select>
            </label>
          </div>
        </div>

        {/* Section 3: Alamat & Lokasi Peta */}
        <div className="space-y-3.5">
          <div className="border-b border-slate-100 pb-1.5">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#00529b]">
              Alamat &amp; Lokasi Peta
            </h3>
          </div>
          <label className="form-label">
            <span>Alamat Usaha / Domisili <span className="text-rose-500">*</span></span>
            <textarea
              name="address"
              value={form.address}
              onChange={update}
              required
              maxLength={500}
              rows={2}
              placeholder="Alamat lengkap nasabah"
              className="form-control resize-y"
            />
          </label>
          <label className="form-label">
            Penyedia Peta
            <select value={mapProvider} onChange={(event) => setMapProvider(event.target.value)} className="form-control !min-h-[42px]">
              <option value="google">Google Maps {hasGoogleMapsApiKey() ? '' : '(Perlu API Key)'}</option>
              <option value="openstreetmap">OpenStreetMap</option>
            </select>
          </label>
          {addressLookup && <p className="text-[11px] leading-4 text-slate-500" role="status">{addressLookup}</p>}
          <details open={Boolean(form.latitude || form.longitude)} className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <summary className="cursor-pointer text-xs font-semibold text-slate-700">
              Koordinat lokasi nasabah <span className="font-normal text-slate-400">(Digunakan untuk pemetaan dan navigasi rute)</span>
            </summary>
            <p className="mb-3 mt-1.5 text-[11px] leading-4 text-slate-500">
              Titik koordinat dapat dicari otomatis dari alamat atau ditentukan langsung melalui peta.
            </p>
            {mapPosition && !isMapOpen && (
              <div className="mb-3 space-y-2">
                <p className="text-[11px] font-semibold text-emerald-700">Titik lokasi: {form.latitude}, {form.longitude}</p>
                <Suspense fallback={<div className="flex h-[200px] items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500"><LoaderCircle className="mr-2 size-4 animate-spin" />Memuat peta...</div>}>
                  {mapProvider === 'google'
                    ? <GoogleMapLocation
                      position={mapPosition}
                      onPick={selectMapPosition}
                      onMapError={handleGoogleMapError}
                      height="200px"
                    />
                    : <LocationMap position={mapPosition} onPick={selectMapPosition} height="200px" />}
                </Suspense>
              </div>
            )}
            <button
              type="button"
              onClick={() => { setMapSearchQuery(form.address); setMapSearchStatus(''); setIsMapOpen(true) }}
              className="button-secondary !min-h-[44px] mb-3 w-full"
            >
              <MapPin size={15} />Pilih Titik di Peta
            </button>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="form-label">Latitude
                <input type="number" name="latitude" value={form.latitude} onChange={update} min="-90" max="90" step="any" placeholder="-2.9761" className="form-control" />
              </label>
              <label className="form-label">Longitude
                <input type="number" name="longitude" value={form.longitude} onChange={update} min="-180" max="180" step="any" placeholder="104.7754" className="form-control" />
              </label>
            </div>
          </details>
        </div>
        <ModalFormFooter
          onCancel={onClose}
          loading={isSubmitting}
          submitVariant={customer ? 'primary' : 'orange'}
          submitLabel={customer ? 'Simpan Perubahan' : 'Tambah Nasabah'}
        />
      </form>
      {isMapOpen && (
        <Modal
          title="Pilih Titik Lokasi Nasabah"
          description="Arahkan pin ke lokasi tepat nasabah pada peta."
          onClose={() => setIsMapOpen(false)}
          wide
          portal
        >
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="search"
                value={mapSearchQuery}
                onChange={(event) => setMapSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void searchMapLocation()
                  }
                }}
                maxLength={500}
                placeholder="Cari alamat atau nama tempat..."
                aria-label="Cari lokasi pada peta"
                className="form-control min-w-0 flex-1"
              />
              <button type="button" onClick={() => void searchMapLocation()} className="button-primary shrink-0">
                <Search size={14} />Cari Lokasi
              </button>
            </div>
            {mapSearchStatus && <p className="text-xs leading-5 text-slate-600" role="status">{mapSearchStatus}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { setGoogleMapNotice(''); setMapProvider('google') }} aria-pressed={mapProvider === 'google'} className={`button-secondary ${mapProvider === 'google' ? 'border-blue-300 bg-blue-50 text-[#00529b] font-semibold' : ''}`}>Google Maps</button>
              <button type="button" onClick={() => setMapProvider('openstreetmap')} aria-pressed={mapProvider === 'openstreetmap'} className={`button-secondary ${mapProvider === 'openstreetmap' ? 'border-blue-300 bg-blue-50 text-[#00529b] font-semibold' : ''}`}>OpenStreetMap</button>
            </div>
            {googleMapNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900" role="alert">
                <p>{googleMapNotice}</p>
                <a href={mapLinks.googleMaps} target="_blank" rel="noopener noreferrer" className="button-secondary shrink-0">
                  <ExternalLink size={14} />Buka Google Maps
                </a>
              </div>
            )}
            <Suspense fallback={<div className="flex h-[360px] items-center justify-center text-xs text-slate-500"><LoaderCircle className="mr-2 size-4 animate-spin" />Memuat peta...</div>}>
              {mapProvider === 'google'
                ? <GoogleMapLocation
                  position={mapPosition}
                  onPick={selectMapPosition}
                  onMapError={handleGoogleMapError}
                />
                : <LocationMap position={mapPosition} onPick={selectMapPosition} />}
            </Suspense>
            <p className="text-[11px] leading-4 text-slate-500">
              {mapPosition ? `Titik koordinat: ${form.latitude}, ${form.longitude}.` : 'Geser dan perbesar peta, lalu klik lokasi nasabah.'}
            </p>
            <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                <a href={mapLinks.openStreetMap} target="_blank" rel="noopener noreferrer" className="button-secondary !min-h-[40px] text-xs"><ExternalLink size={13} />OpenStreetMap</a>
                <a href={mapLinks.googleMaps} target="_blank" rel="noopener noreferrer" className="button-secondary !min-h-[40px] text-xs"><ExternalLink size={13} />Google Maps</a>
                {mapLinks.streetView && <a href={mapLinks.streetView} target="_blank" rel="noopener noreferrer" className="button-secondary !min-h-[40px] text-xs"><ExternalLink size={13} />Street View</a>}
              </div>
              <button type="button" onClick={() => setIsMapOpen(false)} disabled={!mapPosition} className="button-orange !min-h-[44px] w-full sm:w-auto disabled:cursor-not-allowed disabled:opacity-50">Gunakan Titik Ini</button>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  )
}

export default CustomerForm
