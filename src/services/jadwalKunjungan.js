import { isSupabaseConfigured, supabase } from './supabase.js'
import { createId, readWorkspace, writeWorkspace } from '../data/workspace.js'
import { AUDIT_ACTIONS, ENTITY_TYPES, recordAuditEvent } from './auditLog.js'
import { saveFollowUp as saveFollowUpRecord } from './followUp.js'

const appointmentStatusFromApi = {
  pending: 'Terjadwal',
  terjadwal: 'Terjadwal',
  execute: 'Execute',
  selesai: 'Selesai',
  reschedule: 'Reschedule',
  'follow up': 'Follow Up',
  follow_up: 'Follow Up',
  tidak_ditemui: 'Tidak ditemui',
  'tidak ditemui': 'Tidak ditemui',
  batal: 'Batal',
  dibatalkan: 'Batal',
  'belum ada jadwal': 'Belum Ada Jadwal',
  belum_ada_jadwal: 'Belum Ada Jadwal',
}

const VALID_FOLLOW_UP_TYPES = new Set([
  'Telepon',
  'WhatsApp',
  'Pertemuan/Kunjungan Ulang',
  'Melengkapi Dokumen',
  'Penawaran Produk',
  'Lainnya',
])

/**
 * Normalisasi status kunjungan secara case-insensitive untuk konsistensi seluruh aplikasi.
 */
export function normalizeVisitStatus(status) {
  if (!status) return 'Terjadwal'
  const normalizedKey = String(status).trim().toLowerCase()
  return appointmentStatusFromApi[normalizedKey] || status
}

function normalizeOutcomeToDb(status) {
  const key = String(status || '').trim().toLowerCase()
  if (key === 'follow up' || key === 'follow_up') return 'follow_up'
  if (key === 'execute') return 'execute'
  if (key === 'selesai') return 'selesai'
  if (key === 'reschedule') return 'reschedule'
  if (key === 'tidak ditemui' || key === 'tidak_ditemui') return 'tidak_ditemui'
  if (key === 'batal' || key === 'dibatalkan') return 'batal'
  return ''
}

function isRpcMissingError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '')
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    /could not find the function/i.test(msg) ||
    /does not exist/i.test(msg)
  )
}

export function mapCustomerFromDb(customer) {
  return {
    id: customer.id,
    name: customer.nama || customer.name || '',
    customerKind: customer.jenis_nasabah || customer.customerKind || '',
    businessType: customer.jenis_usaha || customer.businessType || '',
    picName: customer.nama_pic || customer.picName || '',
    phone: customer.no_hp || customer.phone || '',
    noRekening: customer.no_rekening || customer.noRekening || '',
    address: customer.alamat || customer.address || '',
    loanStatus: customer.status_pinjaman || customer.loanStatus || 'Belum ada pinjaman',
    latitude: customer.latitude === null || customer.latitude === undefined ? '' : String(customer.latitude),
    longitude: customer.longitude === null || customer.longitude === undefined ? '' : String(customer.longitude),
    createdByRmId: customer.created_by_rm_id || customer.createdByRmId || null,
    latestVisitStatus: customer.latest_visit_status || customer.latestVisitStatus || 'Belum Ada Jadwal',
    latestVisitRmId: customer.latest_visit_rm_id || customer.latestVisitRmId || null,
    latestVisitDate: customer.latest_visit_date || customer.latestVisitDate || null,
    latestStatusChangedBy: customer.latest_status_changed_by || customer.latestStatusChangedBy || null,
    latestStatusUpdatedAt: customer.latest_status_updated_at || customer.latestStatusUpdatedAt || null,
  }
}

export function mapProcessFromDb(row) {
  if (!row) return null
  return {
    id: String(row.id),
    customerId: String(row.nasabah_id ?? row.customerId ?? ''),
    rmId: row.rm_id || row.rmId || null,
    rmName: row.profiles?.nama || row.rmName || '',
    title: row.judul_proses || row.title || 'Rangkaian Kunjungan',
    status: String(row.status || 'aktif').toLowerCase(),
    startedAt: row.started_at || row.startedAt || row.created_at || null,
    completedAt: row.completed_at || row.completedAt || null,
    completedBy: row.completed_by || row.completedBy || null,
    createdAt: row.created_at || row.createdAt || null,
    updatedAt: row.updated_at || row.updatedAt || null,
  }
}

export function mapAppointmentFromDb(appointment) {
  if (!appointment) return null
  const notes = appointment.catatan_hasil ?? appointment.notes ?? ''
  const normalizedStatus = normalizeVisitStatus(appointment.status)
  const isFollowUp =
    normalizedStatus === 'Follow Up' ||
    (normalizedStatus === 'Reschedule' &&
      (notes.startsWith('[Follow Up]') || appointment.is_follow_up === true))

  return {
    id: String(appointment.id),
    customerId: String(appointment.nasabah_id ?? appointment.customerId ?? ''),
    processId: appointment.process_id ? String(appointment.process_id) : (appointment.processId ? String(appointment.processId) : null),
    meetingSequence: appointment.meeting_sequence ?? appointment.meetingSequence ?? null,
    date: appointment.tanggal || appointment.date,
    time: appointment.waktu ? String(appointment.waktu).slice(0, 5) : (appointment.time || '09:00'),
    purpose: appointment.tujuan || appointment.purpose || 'Kunjungan Nasabah',
    priority: appointment.prioritas === 'tinggi' || appointment.priority === 'Tinggi' ? 'Tinggi' : 'Normal',
    rmId: appointment.rm_id || appointment.rmId || null,
    rmName: appointment.profiles?.nama || appointment.rmName || '',
    status: normalizedStatus,
    notes,
    isFollowUp,
    visitOutcome: isFollowUp ? 'Follow Up' : normalizedStatus,
    nextVisitDate: appointment.next_visit_date || appointment.nextVisitDate || null,
    executedAt: appointment.executed_at || appointment.executedAt || null,
    completedAt: appointment.completed_at || appointment.completedAt || null,
    completedBy: appointment.completed_by || appointment.completedBy || null,
    // Read-only historical legacy columns (not written by new flow)
    checkInAt: appointment.check_in_at || appointment.checkInAt || null,
    checkInLatitude: appointment.check_in_latitude ?? appointment.checkInLatitude ?? null,
    checkInLongitude: appointment.check_in_longitude ?? appointment.checkInLongitude ?? null,
    checkInAccuracy: appointment.check_in_accuracy ?? appointment.checkInAccuracy ?? null,
    checkInDistanceMeters: appointment.check_in_distance_meters ?? appointment.checkInDistanceMeters ?? null,
    createdAt: appointment.created_at || appointment.createdAt || null,
    updatedAt: appointment.updated_at || appointment.updatedAt || null,
  }
}

function mapFollowUpRowMinimal(row) {
  if (!row) return null
  return {
    id: String(row.id),
    customerId: String(row.nasabah_id ?? row.customerId ?? ''),
    appointmentId: row.jadwal_kunjungan_id ? String(row.jadwal_kunjungan_id) : (row.appointmentId ? String(row.appointmentId) : null),
    processId: row.process_id ? String(row.process_id) : (row.processId ? String(row.processId) : null),
    rmId: row.rm_id || row.rmId || null,
    date: row.tanggal_follow_up || row.date,
    time: row.waktu_follow_up ? String(row.waktu_follow_up).slice(0, 5) : (row.time || '09:00'),
    type: row.jenis_tindak_lanjut || row.type || 'Pertemuan/Kunjungan Ulang',
    notes: row.catatan ?? row.notes ?? '',
    priority: row.prioritas || row.priority || 'Normal',
    status: row.status || 'Belum Dilakukan',
    resultNotes: row.hasil_tindak_lanjut || row.resultNotes || '',
    completedAt: row.completed_at || row.completedAt || null,
    createdAt: row.created_at || row.createdAt || null,
    updatedAt: row.updated_at || row.updatedAt || null,
  }
}

// ============================================================================
// SUPABASE POSTGRESQL DATA LAYER
// ============================================================================

async function fetchCustomersSupabase() {
  const { data, error } = await supabase
    .from('nasabahs')
    .select('*')
    .is('deleted_at', null)
    .order('nama', { ascending: true })

  if (error) {
    console.error('Error fetching nasabahs from Supabase:', error)
    throw new Error(error.message || 'Gagal memuat data nasabah dari database PostgreSQL.')
  }
  return (data || []).map(mapCustomerFromDb)
}

async function fetchAppointmentsSupabase() {
  let { data, error } = await supabase
    .from('jadwal_kunjungans')
    .select('*, profiles:rm_id (nama)')
    .order('tanggal', { ascending: true })
    .order('waktu', { ascending: true })

  if (error) {
    // Fallback without join if FK relationship name differs
    const fallback = await supabase
      .from('jadwal_kunjungans')
      .select('*')
      .order('tanggal', { ascending: true })
      .order('waktu', { ascending: true })
    data = fallback.data
    error = fallback.error
  }

  if (error) {
    console.error('Error fetching jadwal from Supabase:', error)
    throw new Error(error.message || 'Gagal memuat jadwal kunjungan dari database PostgreSQL.')
  }
  return (data || []).map(mapAppointmentFromDb)
}

async function fetchVisitProcessesSupabase() {
  let { data, error } = await supabase
    .from('visit_processes')
    .select('*, profiles:rm_id (nama)')
    .order('created_at', { ascending: false })

  if (error && !isRpcMissingError(error)) {
    const fallback = await supabase
      .from('visit_processes')
      .select('*')
      .order('created_at', { ascending: false })
    data = fallback.data
    error = fallback.error
  }

  if (error) {
    if (isRpcMissingError(error) || error.code === '42P01') {
      return []
    }
    console.error('Error fetching visit_processes from Supabase:', error)
    return []
  }

  return (data || []).map(mapProcessFromDb)
}

async function saveCustomerSupabase(customer) {
  const payload = {
    nama: customer.name.trim(),
    jenis_nasabah: customer.customerKind || null,
    jenis_usaha: customer.businessType?.trim() || null,
    nama_pic: customer.picName?.trim() || null,
    alamat: customer.address.trim(),
    no_hp: customer.phone.trim(),
    no_rekening: customer.noRekening?.trim() || null,
    status_pinjaman: customer.loanStatus,
    latitude: customer.latitude === '' || customer.latitude == null ? null : Number(customer.latitude),
    longitude: customer.longitude === '' || customer.longitude == null ? null : Number(customer.longitude),
    updated_at: new Date().toISOString(),
  }

  const isExisting = Boolean(customer.id) && /^\d+$/.test(String(customer.id))

  if (isExisting) {
    const { data, error } = await supabase
      .from('nasabahs')
      .update(payload)
      .eq('id', customer.id)
      .select()
      .single()

    if (error) throw new Error(error.message || 'Gagal memperbarui data nasabah.')
    return mapCustomerFromDb(data)
  }

  const { data, error } = await supabase
    .from('nasabahs')
    .insert([{
      ...payload,
      created_by_rm_id: (await supabase.auth.getUser()).data?.user?.id ?? null,
    }])
    .select()
    .single()

  if (error) throw new Error(error.message || 'Gagal menyimpan nasabah baru ke PostgreSQL.')
  return mapCustomerFromDb(data)
}

async function deleteCustomerSupabase(customerId) {
  const { error } = await supabase
    .from('nasabahs')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', customerId)

  if (error) throw new Error(error.message || 'Gagal menonaktifkan nasabah.')
}

export function assertScheduleSlotAvailable(data, error, date, time) {
  if (error) {
    throw new Error(`Pemeriksaan bentrok jadwal gagal; jadwal tidak disimpan. ${error.message || 'Kueri gagal.'}`)
  }
  if (!Array.isArray(data)) {
    throw new Error('Hasil pemeriksaan bentrok jadwal tidak valid; jadwal tidak disimpan.')
  }
  if (data.length > 0) {
    throw new Error(`Peringatan Jadwal Bentrok: Anda sudah memiliki agenda aktif pada ${date} pukul ${time}.`)
  }
}

async function checkScheduleConflict(rmId, date, time, excludeId = null) {
  if (!supabase) {
    throw new Error('Koneksi Supabase tidak tersedia untuk memeriksa bentrok jadwal.')
  }
  if (!rmId) {
    throw new Error('RM pemilik jadwal tidak dapat ditentukan; jadwal tidak disimpan.')
  }
  const formattedTime = time && time.length === 5 ? `${time}:00` : time
  let query = supabase
    .from('jadwal_kunjungans')
    .select('id, tanggal, waktu, status')
    .eq('rm_id', rmId)
    .eq('tanggal', date)
    .eq('waktu', formattedTime)
    .eq('status', 'pending')

  if (excludeId && /^\d+$/.test(String(excludeId))) {
    query = query.neq('id', excludeId)
  }

  const { data, error } = await query
  assertScheduleSlotAvailable(data, error, date, time)
}

async function saveAppointmentSupabase(appointment) {
  const authUser = (await supabase.auth.getUser()).data?.user
  const rmId = authUser?.id
  if (!rmId) throw new Error('Sesi pengguna tidak valid. Silakan login kembali.')

  const formattedTime = appointment.time.length === 5 ? `${appointment.time}:00` : appointment.time
  const isExisting = Boolean(appointment.id) && /^\d+$/.test(String(appointment.id))

  if (isExisting) {
    const { data: existing, error: existingError } = await supabase
      .from('jadwal_kunjungans')
      .select('nasabah_id, process_id, rm_id')
      .eq('id', appointment.id)
      .maybeSingle()
    if (existingError) throw new Error(existingError.message || 'Gagal memeriksa jadwal yang akan diperbarui.')
    if (!existing) throw new Error('Jadwal kunjungan tidak ditemukan.')
    if (!existing.rm_id) throw new Error('RM pemilik jadwal tidak dapat ditentukan; perubahan dibatalkan.')

    if (existing.process_id) {
      const { data: process, error: processError } = await supabase
        .from('visit_processes')
        .select('nasabah_id, rm_id')
        .eq('id', existing.process_id)
        .maybeSingle()
      if (processError) throw new Error(processError.message || 'Gagal memeriksa rangkaian proses jadwal.')
      if (!process) throw new Error('Rangkaian proses jadwal tidak ditemukan; perubahan dibatalkan demi menjaga riwayat.')
      if (String(process.nasabah_id) !== String(existing.nasabah_id)) {
        throw new Error('Nasabah pada jadwal tidak sesuai dengan rangkaian prosesnya; perubahan dibatalkan demi menjaga riwayat.')
      }
      if (String(process.rm_id) !== String(existing.rm_id)) {
        throw new Error('RM pemilik jadwal tidak sesuai dengan rangkaian prosesnya; perubahan dibatalkan demi menjaga riwayat.')
      }
      if (String(appointment.customerId) !== String(process.nasabah_id)) {
        throw new Error('Nasabah tidak dapat diganti pada jadwal yang sudah terhubung ke rangkaian proses.')
      }
    }

    await checkScheduleConflict(existing.rm_id, appointment.date, appointment.time, appointment.id)
    const { data, error } = await supabase
      .from('jadwal_kunjungans')
      .update({
        nasabah_id: Number(appointment.customerId),
        tanggal: appointment.date,
        waktu: formattedTime,
        tujuan: appointment.purpose,
        prioritas: appointment.priority === 'Tinggi' ? 'tinggi' : 'normal',
        updated_at: new Date().toISOString(),
      })
      .eq('id', appointment.id)
      .select()
      .single()

    if (error) throw new Error(error.message || 'Gagal memperbarui jadwal kunjungan.')
    return { appointment: mapAppointmentFromDb(data), process: null, loggedByRpc: false }
  }

  let targetRmId = appointment.rmId || rmId
  if (appointment.processId) {
    const { data: process, error } = await supabase
      .from('visit_processes')
      .select('nasabah_id, rm_id')
      .eq('id', appointment.processId)
      .maybeSingle()
    if (error) throw new Error(error.message || 'Gagal memeriksa pemilik rangkaian proses.')
    if (!process) throw new Error('Rangkaian proses yang dipilih tidak ditemukan.')
    if (String(process.nasabah_id) !== String(appointment.customerId)) {
      throw new Error('Nasabah jadwal tidak sesuai dengan rangkaian proses yang dipilih.')
    }
    if (appointment.rmId && String(appointment.rmId) !== String(process.rm_id)) {
      throw new Error('RM pemilik jadwal harus sama dengan RM pemilik rangkaian proses.')
    }
    targetRmId = process.rm_id
  }

  // Gunakan RPC atomik create_visit_schedule agar langsung membuat visit_processes + meeting_sequence = 1
  const requestId = appointment.requestId || `sched-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  const { data: rpcData, error: rpcError } = await supabase.rpc('create_visit_schedule', {
    p_nasabah_id: Number(appointment.customerId),
    p_tanggal: appointment.date,
    p_waktu: formattedTime,
    p_tujuan: appointment.purpose,
    p_prioritas: appointment.priority === 'Tinggi' ? 'tinggi' : 'normal',
    p_process_id: appointment.processId || null,
    p_rm_id: targetRmId,
    p_request_id: requestId,
  })

  if (!rpcError && rpcData?.meeting) {
    return {
      appointment: mapAppointmentFromDb(rpcData.meeting),
      process: rpcData.process ? mapProcessFromDb(rpcData.process) : null,
      loggedByRpc: true,
    }
  }

  // Hanya izinkan fallback jika fungsi RPC benar-benar belum di-deploy di Supabase
  if (rpcError && !isRpcMissingError(rpcError)) {
    throw new Error(rpcError.message || 'Gagal menambahkan jadwal kunjungan.')
  }

  await checkScheduleConflict(targetRmId, appointment.date, appointment.time)
  const createdAt = new Date().toISOString()
  const { data, error } = await supabase
    .from('jadwal_kunjungans')
    .insert([{
      nasabah_id: Number(appointment.customerId),
      rm_id: targetRmId,
      tanggal: appointment.date,
      waktu: formattedTime,
      tujuan: appointment.purpose,
      prioritas: appointment.priority === 'Tinggi' ? 'tinggi' : 'normal',
      status: 'pending',
      created_at: createdAt,
      updated_at: createdAt,
    }])
    .select()
    .maybeSingle()

  if (error) {
    console.error('Error inserting jadwal to Supabase:', error)
    throw new Error(error.message || 'Gagal menambahkan jadwal kunjungan.')
  }
  if (data) return { appointment: mapAppointmentFromDb(data), process: null, loggedByRpc: false }

  const { data: insertedAppointment, error: readError } = await supabase
    .from('jadwal_kunjungans')
    .select('*')
    .eq('rm_id', targetRmId)
    .eq('nasabah_id', Number(appointment.customerId))
    .eq('created_at', createdAt)
    .maybeSingle()

  if (readError || !insertedAppointment) {
    throw new Error('Jadwal gagal diverifikasi setelah penyimpanan. Periksa kalender dan hak akses RLS.')
  }
  return { appointment: mapAppointmentFromDb(insertedAppointment), process: null, loggedByRpc: false }
}

async function deleteAppointmentSupabase(appointmentId) {
  const { error } = await supabase
    .from('jadwal_kunjungans')
    .delete()
    .eq('id', appointmentId)

  if (error) throw new Error(error.message || 'Gagal menghapus jadwal kunjungan.')
}

async function recordVisitMeetingOutcomeSupabase(appointment, visitData) {
  const dbOutcome = normalizeOutcomeToDb(visitData.status)
  if (!dbOutcome) {
    throw new Error('Status hasil pertemuan tidak valid.')
  }

  const nextDate = visitData.newDate || null
  const rawNextTime = visitData.newTime || '09:00'
  const formattedNextTime = rawNextTime.length === 5 ? `${rawNextTime}:00` : rawNextTime
  const followUpType = VALID_FOLLOW_UP_TYPES.has(visitData.followUpType)
    ? visitData.followUpType
    : 'Pertemuan/Kunjungan Ulang'
  const requestId = visitData.requestId || `outcome-${appointment.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  const { data, error } = await supabase.rpc('record_visit_meeting_outcome', {
    p_jadwal_id: Number(appointment.id),
    p_outcome: dbOutcome,
    p_notes: (visitData.notes ?? '').trim() || null,
    p_next_date: nextDate,
    p_next_time: nextDate ? formattedNextTime : null,
    p_follow_up_type: followUpType,
    p_request_id: requestId,
  })

  if (error) {
    if (isRpcMissingError(error)) {
      throw new Error(
        'RPC atomik record_visit_meeting_outcome belum tersedia di database Supabase. Terapkan migrasi 20261201000002_visit_processes_multi_meeting.sql terlebih dahulu agar riwayat multi-pertemuan tercatat aman tanpa data parsial.'
      )
    }
    throw new Error(error.message || 'Gagal menyimpan hasil pertemuan.')
  }

  const currentMeeting = mapAppointmentFromDb(data?.current_meeting || appointment)
  const nextAppointment = data?.next_meeting ? mapAppointmentFromDb(data.next_meeting) : null
  const process = data?.process ? mapProcessFromDb(data.process) : null
  const createdFollowUp = data?.created_follow_up ? mapFollowUpRowMinimal(data.created_follow_up) : null
  const closedFollowUpIds = Array.isArray(data?.closed_follow_up_ids)
    ? data.closed_follow_up_ids.map((id) => String(id))
    : []

  return {
    ...currentMeeting,
    nextAppointment,
    process,
    createdFollowUp,
    closedFollowUpIds,
    idempotent: Boolean(data?.idempotent),
    loggedByRpc: true,
  }
}

// ============================================================================
// LOCAL WORKSPACE TRANSACTIONAL ENGINE (MIRRORS POSTGRESQL ATOMIC RPC 1:1)
// ============================================================================

function recordVisitMeetingOutcomeLocal(appointment, visitData, currentUser = null) {
  const { workspace } = readWorkspace()
  const nowIso = new Date().toISOString()

  // Deep-copy working arrays so any validation failure leaves storage 100% untouched (atomic rollback)
  const processes = Array.isArray(workspace.processes) ? workspace.processes.map((p) => ({ ...p })) : []
  const appointments = Array.isArray(workspace.appointments) ? workspace.appointments.map((a) => ({ ...a })) : []
  const followUps = Array.isArray(workspace.followUps) ? workspace.followUps.map((f) => ({ ...f })) : []
  const processedRequests = workspace.processedRequests && typeof workspace.processedRequests === 'object'
    ? { ...workspace.processedRequests }
    : {}

  const requestId = visitData.requestId || null
  if (requestId && processedRequests[requestId]) {
    const cached = processedRequests[requestId]
    const existingApt = appointments.find((a) => String(a.id) === String(cached.appointmentId)) || appointment
    const existingNext = cached.nextAppointmentId
      ? appointments.find((a) => String(a.id) === String(cached.nextAppointmentId)) || null
      : null
    const existingProc = cached.processId
      ? processes.find((p) => String(p.id) === String(cached.processId)) || null
      : null
    const existingFu = cached.createdFollowUpId
      ? followUps.find((f) => String(f.id) === String(cached.createdFollowUpId)) || null
      : null
    return {
      ...existingApt,
      nextAppointment: existingNext,
      process: existingProc,
      createdFollowUp: existingFu,
      closedFollowUpIds: cached.closedFollowUpIds || [],
      idempotent: true,
      loggedByRpc: false,
    }
  }

  // 1. Auth & approval validation
  if (currentUser?.status && currentUser.status !== 'approved') {
    throw new Error('Akun Anda belum disetujui untuk melakukan aktivitas operasional.')
  }

  // 2. Locate target meeting (or accept passed appointment object for isolated unit tests)
  let targetIdx = appointments.findIndex((a) => String(a.id) === String(appointment.id))
  const currentMeeting = targetIdx >= 0 ? { ...appointments[targetIdx] } : { ...appointment }
  if (targetIdx < 0) {
    appointments.push(currentMeeting)
    targetIdx = appointments.length - 1
  }

  // 3. Ownership validation
  if (
    currentUser &&
    currentUser.role !== 'admin' &&
    currentMeeting.rmId &&
    currentUser.id &&
    String(currentMeeting.rmId) !== String(currentUser.id)
  ) {
    throw new Error('Anda tidak memiliki kewenangan untuk mengubah jadwal kunjungan milik RM lain.')
  }

  const dbOutcome = normalizeOutcomeToDb(visitData.status)
  if (!dbOutcome) {
    throw new Error('Status hasil pertemuan tidak valid.')
  }

  // 4. Transition guard: finalized meetings cannot be overwritten
  const currentNormStatus = normalizeVisitStatus(currentMeeting.status)
  if (currentNormStatus === 'Selesai' || currentNormStatus === 'Batal') {
    throw new Error(`Pertemuan ini sudah berstatus ${currentNormStatus} dan tidak dapat diubah lagi.`)
  }
  if (currentNormStatus === 'Follow Up' || currentNormStatus === 'Tidak ditemui') {
    throw new Error(`Hasil pertemuan ini sudah tercatat (${currentNormStatus}). Lanjutkan pembaruan melalui jadwal pertemuan berikutnya agar riwayat tidak tertimpa.`)
  }

  // 5. Bootstrap or load process
  let procIdx = currentMeeting.processId
    ? processes.findIndex((p) => String(p.id) === String(currentMeeting.processId))
    : -1

  if (procIdx < 0) {
    const newProcId = currentMeeting.processId ? String(currentMeeting.processId) : `proc-${createId()}`
    const bootstrappedProc = {
      id: newProcId,
      customerId: String(currentMeeting.customerId),
      rmId: currentMeeting.rmId || currentUser?.id || 'rm-01',
      title: currentMeeting.purpose || 'Rangkaian Kunjungan',
      status: currentNormStatus === 'Execute' ? 'execute' : 'aktif',
      startedAt: currentMeeting.createdAt || nowIso,
      completedAt: null,
      completedBy: null,
      createdAt: currentMeeting.createdAt || nowIso,
      updatedAt: nowIso,
    }
    processes.push(bootstrappedProc)
    procIdx = processes.length - 1
    currentMeeting.processId = newProcId
    if (!currentMeeting.meetingSequence) {
      currentMeeting.meetingSequence = 1
    }
    // Link directly referenced follow-ups of this meeting deterministically
    for (let i = 0; i < followUps.length; i += 1) {
      if (String(followUps[i].appointmentId) === String(currentMeeting.id) && !followUps[i].processId) {
        followUps[i].processId = newProcId
      }
    }
  }

  const proc = { ...processes[procIdx] }
  if (proc.status === 'selesai' || proc.status === 'batal') {
    throw new Error(`Rangkaian proses nasabah ini sudah ditutup (${proc.status}).`)
  }

  // Guard: if currentMeeting is Execute and already has a subsequent meeting, prevent overwriting
  if (currentNormStatus === 'Execute') {
    const hasChild = appointments.some(
      (a) =>
        String(a.processId) === String(proc.id) &&
        (a.meetingSequence || 1) > (currentMeeting.meetingSequence || 1)
    )
    if (hasChild) {
      throw new Error('Pertemuan Execute ini sudah memiliki jadwal pertemuan lanjutan. Perbarui hasil pada pertemuan lanjutan tersebut agar catatan Execute tidak tertimpa.')
    }
  }

  const nextDate = visitData.newDate || null
  const nextTime = visitData.newTime || '09:00'
  const followUpType = VALID_FOLLOW_UP_TYPES.has(visitData.followUpType)
    ? visitData.followUpType
    : 'Pertemuan/Kunjungan Ulang'

  if ((dbOutcome === 'follow_up' || dbOutcome === 'reschedule') && !nextDate) {
    throw new Error('Tanggal pertemuan berikutnya wajib ditentukan.')
  }

  // Schedule collision check for newly created meeting
  if (nextDate && ['follow_up', 'execute', 'reschedule', 'tidak_ditemui'].includes(dbOutcome)) {
    const targetRmId = currentMeeting.rmId || currentUser?.id || 'rm-01'
    const conflict = appointments.find(
      (a) =>
        String(a.id) !== String(currentMeeting.id) &&
        String(a.rmId || 'rm-01') === String(targetRmId) &&
        a.date === nextDate &&
        a.time === nextTime &&
        normalizeVisitStatus(a.status) === 'Terjadwal'
    )
    if (conflict) {
      throw new Error(`Peringatan Jadwal Bentrok: Anda sudah memiliki agenda aktif pada ${nextDate} pukul ${nextTime}.`)
    }
  }

  const rawNotes = (visitData.notes ?? '').trim()
  const cleanNotes = rawNotes.replace(/^\[Follow Up\]\s*/i, '').trim()

  const existingSequences = appointments
    .filter((a) => String(a.processId) === String(proc.id))
    .map((a) => Number(a.meetingSequence) || 1)
  const nextSequence = (existingSequences.length ? Math.max(...existingSequences) : 1) + 1

  const hadActiveFollowUp = followUps.some(
    (f) => String(f.appointmentId) === String(currentMeeting.id) && f.status === 'Belum Dilakukan'
  )

  let nextAppointment = null
  let createdFollowUp = null
  const closedFollowUpIds = []

  const closeActiveFollowUpsForMeeting = (targetStatus, resultNote) => {
    for (let i = 0; i < followUps.length; i += 1) {
      const fu = followUps[i]
      if (String(fu.appointmentId) === String(currentMeeting.id) && fu.status === 'Belum Dilakukan') {
        followUps[i] = {
          ...fu,
          status: targetStatus,
          resultNotes: resultNote || fu.resultNotes || '',
          completedAt: targetStatus === 'Selesai' ? nowIso : fu.completedAt,
          updatedAt: nowIso,
        }
        closedFollowUpIds.push(String(fu.id))
      }
    }
  }

  const createNextMeetingRecord = () => {
    const created = {
      id: createId(),
      customerId: String(currentMeeting.customerId),
      processId: String(proc.id),
      meetingSequence: nextSequence,
      date: nextDate,
      time: nextTime,
      purpose: currentMeeting.purpose || 'Kunjungan Nasabah',
      priority: currentMeeting.priority || 'Normal',
      rmId: currentMeeting.rmId || currentUser?.id || 'rm-01',
      rmName: currentMeeting.rmName || currentUser?.nama || '',
      status: 'Terjadwal',
      notes: '',
      isFollowUp: false,
      visitOutcome: 'Terjadwal',
      nextVisitDate: null,
      executedAt: null,
      completedAt: null,
      completedBy: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    appointments.push(created)
    return created
  }

  const createLinkedFollowUpRecord = (targetMeetingId, noteText) => {
    const created = {
      id: createId(),
      customerId: String(currentMeeting.customerId),
      appointmentId: String(targetMeetingId),
      processId: String(proc.id),
      rmId: currentMeeting.rmId || currentUser?.id || 'rm-01',
      rmName: currentMeeting.rmName || currentUser?.nama || '',
      date: nextDate,
      time: nextTime,
      type: followUpType,
      notes: noteText,
      priority: currentMeeting.priority || 'Normal',
      status: 'Belum Dilakukan',
      resultNotes: '',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    followUps.unshift(created)
    return created
  }

  if (dbOutcome === 'follow_up') {
    const finalNotes = cleanNotes || 'Pertemuan terlaksana, dilanjutkan agenda Follow Up berikutnya'
    Object.assign(currentMeeting, {
      status: 'Follow Up',
      isFollowUp: true,
      visitOutcome: 'Follow Up',
      notes: finalNotes,
      nextVisitDate: nextDate,
      completedAt: nowIso,
      completedBy: currentUser?.id || null,
      updatedAt: nowIso,
    })
    closeActiveFollowUpsForMeeting('Selesai', finalNotes)
    nextAppointment = createNextMeetingRecord()
    createdFollowUp = createLinkedFollowUpRecord(nextAppointment.id, finalNotes)
    proc.updatedAt = nowIso
  } else if (dbOutcome === 'execute') {
    const finalNotes = cleanNotes || 'Nasabah sepakat, proses sedang berjalan (Execute)'
    Object.assign(currentMeeting, {
      status: 'Execute',
      isFollowUp: false,
      visitOutcome: 'Execute',
      notes: finalNotes,
      executedAt: currentMeeting.executedAt || nowIso,
      nextVisitDate: nextDate,
      updatedAt: nowIso,
    })
    closeActiveFollowUpsForMeeting('Selesai', finalNotes)
    proc.status = 'execute'
    proc.updatedAt = nowIso
    if (nextDate) {
      nextAppointment = createNextMeetingRecord()
      createdFollowUp = createLinkedFollowUpRecord(nextAppointment.id, finalNotes)
    }
  } else if (dbOutcome === 'reschedule') {
    const finalNotes = cleanNotes || 'Nasabah berhalangan, jadwal pertemuan diatur ulang'
    Object.assign(currentMeeting, {
      status: 'Reschedule',
      isFollowUp: false,
      visitOutcome: 'Reschedule',
      notes: finalNotes,
      nextVisitDate: nextDate,
      updatedAt: nowIso,
    })
    closeActiveFollowUpsForMeeting('Dibatalkan', finalNotes)
    nextAppointment = createNextMeetingRecord()
    if (hadActiveFollowUp) {
      createdFollowUp = createLinkedFollowUpRecord(nextAppointment.id, finalNotes)
    }
    proc.updatedAt = nowIso
  } else if (dbOutcome === 'tidak_ditemui') {
    const finalNotes = cleanNotes || 'Nasabah tidak dapat ditemui di lokasi'
    Object.assign(currentMeeting, {
      status: 'Tidak ditemui',
      isFollowUp: false,
      visitOutcome: 'Tidak ditemui',
      notes: finalNotes,
      nextVisitDate: nextDate,
      completedAt: nowIso,
      completedBy: currentUser?.id || null,
      updatedAt: nowIso,
    })
    closeActiveFollowUpsForMeeting('Selesai', finalNotes)
    if (nextDate) {
      nextAppointment = createNextMeetingRecord()
    }
    proc.updatedAt = nowIso
  } else if (dbOutcome === 'batal') {
    const finalNotes = cleanNotes || 'Kunjungan dibatalkan'
    Object.assign(currentMeeting, {
      status: 'Batal',
      isFollowUp: false,
      visitOutcome: 'Batal',
      notes: finalNotes,
      completedAt: nowIso,
      completedBy: currentUser?.id || null,
      updatedAt: nowIso,
    })
    closeActiveFollowUpsForMeeting('Dibatalkan', finalNotes)
    const hasOtherPending = appointments.some(
      (a) =>
        String(a.processId) === String(proc.id) &&
        String(a.id) !== String(currentMeeting.id) &&
        normalizeVisitStatus(a.status) === 'Terjadwal'
    )
    if (!hasOtherPending) {
      proc.status = 'batal'
      proc.completedAt = nowIso
      proc.completedBy = currentUser?.id || null
    }
    proc.updatedAt = nowIso
  } else if (dbOutcome === 'selesai') {
    const fallbackOldNotes = (currentMeeting.notes || '').replace(/^\[Follow Up\]\s*/i, '').trim()
    const finalNotes = cleanNotes || fallbackOldNotes || 'Seluruh proses kunjungan nasabah selesai'
    Object.assign(currentMeeting, {
      status: 'Selesai',
      isFollowUp: false,
      visitOutcome: 'Selesai',
      notes: finalNotes,
      completedAt: nowIso,
      completedBy: currentUser?.id || null,
      updatedAt: nowIso,
    })
    proc.status = 'selesai'
    proc.completedAt = nowIso
    proc.completedBy = currentUser?.id || null
    proc.updatedAt = nowIso

    // Tutup seluruh follow-up aktif milik rangkaian proses INI SAJA (jangan sentuh rangkaian lain)
    for (let i = 0; i < followUps.length; i += 1) {
      const fu = followUps[i]
      if (
        fu.status === 'Belum Dilakukan' &&
        (String(fu.processId) === String(proc.id) || String(fu.appointmentId) === String(currentMeeting.id))
      ) {
        followUps[i] = {
          ...fu,
          status: 'Selesai',
          resultNotes: fu.resultNotes || finalNotes,
          completedAt: fu.completedAt || nowIso,
          updatedAt: nowIso,
        }
        closedFollowUpIds.push(String(fu.id))
      }
    }
  }

  appointments[targetIdx] = currentMeeting
  processes[procIdx] = proc

  if (requestId) {
    processedRequests[requestId] = {
      appointmentId: currentMeeting.id,
      nextAppointmentId: nextAppointment?.id || null,
      processId: proc.id,
      createdFollowUpId: createdFollowUp?.id || null,
      closedFollowUpIds,
    }
  }

  // Commit atomik tunggal ke storage lokal
  writeWorkspace({
    ...workspace,
    processes,
    appointments,
    followUps,
    processedRequests,
  })

  return {
    ...currentMeeting,
    nextAppointment,
    process: proc,
    createdFollowUp,
    closedFollowUpIds,
    idempotent: false,
    loggedByRpc: false,
  }
}

export async function fetchDashboardSummarySupabase(date) {
  if (!supabase) return null
  try {
    const { data, error } = await supabase.rpc('get_dashboard_summary', {
      p_date: date,
    })
    if (error) return null
    return data
  } catch {
    return null
  }
}

// ============================================================================
// PUBLIC UNIFIED SERVICE EXPORTS
// ============================================================================

export async function fetchCustomers() {
  return isSupabaseConfigured() && supabase
    ? await fetchCustomersSupabase()
    : readWorkspace().workspace.customers || []
}

export async function fetchAppointments(filterUser = null) {
  const list = isSupabaseConfigured() && supabase
    ? await fetchAppointmentsSupabase()
    : readWorkspace().workspace.appointments || []
  if (filterUser && filterUser.role === 'rm' && filterUser.id) {
    return list.filter((a) => !a.rmId || a.rmId === filterUser.id)
  }
  return list
}

export async function fetchVisitProcesses(filterUser = null) {
  const list = isSupabaseConfigured() && supabase
    ? await fetchVisitProcessesSupabase()
    : readWorkspace().workspace.processes || []
  if (filterUser && filterUser.role === 'rm' && filterUser.id) {
    return list.filter((p) => !p.rmId || p.rmId === filterUser.id)
  }
  return list
}

export async function fetchJadwalHistory(jadwalId) {
  if (!isSupabaseConfigured() || !supabase || !jadwalId) return []
  const { data, error } = await supabase
    .from('jadwal_history')
    .select('*')
    .eq('jadwal_id', Number(jadwalId))
    .order('created_at', { ascending: false })

  if (error) return []
  return data || []
}

export async function saveCustomer(customer, currentUser = null) {
  const isExisting = Boolean(customer.id)
  let saved
  if (isSupabaseConfigured() && supabase) {
    saved = await saveCustomerSupabase(customer)
  } else {
    const { workspace } = readWorkspace()
    const id = customer.id ? String(customer.id) : createId()
    const savedCustomer = {
      ...customer,
      id,
      createdByRmId: customer.createdByRmId || currentUser?.id || 'rm-01',
    }
    delete savedCustomer.type
    const exists = workspace.customers.some((c) => String(c.id) === id)
    const nextCustomers = exists
      ? workspace.customers.map((c) => String(c.id) === id ? savedCustomer : c)
      : [savedCustomer, ...workspace.customers]
    writeWorkspace({ ...workspace, customers: nextCustomers })
    saved = savedCustomer
  }

  void recordAuditEvent({
    action: isExisting ? AUDIT_ACTIONS.UPDATE_NASABAH : AUDIT_ACTIONS.CREATE_NASABAH,
    entityType: ENTITY_TYPES.NASABAH,
    entityId: saved.id,
    actor: currentUser,
    details: { nama: saved.name, noRekening: saved.noRekening },
  })

  return saved
}

export async function deleteCustomer(customerId, currentUser = null) {
  if (isSupabaseConfigured() && supabase) {
    await deleteCustomerSupabase(customerId)
  } else {
    const { workspace } = readWorkspace()
    const nextCustomers = workspace.customers.filter((c) => String(c.id) !== String(customerId))
    writeWorkspace({ ...workspace, customers: nextCustomers })
  }

  void recordAuditEvent({
    action: AUDIT_ACTIONS.DELETE_NASABAH,
    entityType: ENTITY_TYPES.NASABAH,
    entityId: customerId,
    actor: currentUser,
  })
}

export async function saveAppointment(appointment, currentUser = null) {
  const isExisting = Boolean(appointment.id)
  let saved
  let createdProcess = null
  let loggedByRpc = false

  if (isSupabaseConfigured() && supabase) {
    const res = await saveAppointmentSupabase(appointment)
    saved = res.appointment
    createdProcess = res.process
    loggedByRpc = res.loggedByRpc
  } else {
    const { workspace } = readWorkspace()
    const nowIso = new Date().toISOString()
    const processes = Array.isArray(workspace.processes) ? [...workspace.processes] : []
    const currentAppointment = isExisting
      ? (workspace.appointments || []).find((item) => String(item.id) === String(appointment.id))
      : null
    if (isExisting && !currentAppointment) throw new Error('Jadwal kunjungan tidak ditemukan.')
    const linkedProcessId = currentAppointment?.processId || appointment.processId
    const linkedProcess = linkedProcessId
      ? processes.find((item) => String(item.id) === String(linkedProcessId))
      : null
    if (linkedProcessId && !linkedProcess) {
      throw new Error('Rangkaian proses jadwal tidak ditemukan.')
    }
    if (
      currentAppointment?.processId &&
      linkedProcess &&
      String(appointment.customerId) !== String(currentAppointment.customerId)
    ) {
      throw new Error('Nasabah tidak dapat diganti pada jadwal yang sudah terhubung ke rangkaian proses.')
    }
    if (linkedProcess && String(linkedProcess.customerId) !== String(appointment.customerId)) {
      throw new Error('Nasabah jadwal tidak sesuai dengan rangkaian proses yang dipilih.')
    }
    if (appointment.rmId && linkedProcess?.rmId && String(appointment.rmId) !== String(linkedProcess.rmId)) {
      throw new Error('RM pemilik jadwal harus sama dengan RM pemilik rangkaian proses.')
    }
    const targetRmId = appointment.rmId ||
      linkedProcess?.rmId ||
      currentAppointment?.rmId ||
      currentUser?.id ||
      'rm-01'

    if (currentAppointment?.processId) {
      const process = processes.find((item) => String(item.id) === String(currentAppointment.processId))
      if (!process) throw new Error('Rangkaian proses jadwal tidak ditemukan; perubahan dibatalkan demi menjaga riwayat.')
      if (String(process.customerId) !== String(currentAppointment.customerId)) {
        throw new Error('Nasabah pada jadwal tidak sesuai dengan rangkaian prosesnya; perubahan dibatalkan demi menjaga riwayat.')
      }
      if (String(appointment.customerId) !== String(process.customerId)) {
        throw new Error('Nasabah tidak dapat diganti pada jadwal yang sudah terhubung ke rangkaian proses.')
      }
      if (appointment.processId && String(appointment.processId) !== String(currentAppointment.processId)) {
        throw new Error('Rangkaian proses pada jadwal tidak dapat diganti saat mengedit pertemuan.')
      }
    }

    // Collision check pada agenda aktif milik RM yang sama
    const conflict = (workspace.appointments || []).find((item) =>
      String(item.id) !== String(appointment.id) &&
      String(item.rmId || 'rm-01') === String(targetRmId) &&
      item.date === appointment.date &&
      item.time === appointment.time &&
      normalizeVisitStatus(item.status) === 'Terjadwal'
    )
    if (conflict) {
      throw new Error(`Peringatan Jadwal Bentrok: Anda sudah memiliki agenda aktif pada ${appointment.date} pukul ${appointment.time}.`)
    }

    let processId = isExisting
      ? currentAppointment.processId || null
      : appointment.processId || null
    let meetingSequence = isExisting
      ? currentAppointment.meetingSequence || null
      : appointment.meetingSequence || null

    if (!isExisting) {
      if (processId) {
        const seqs = (workspace.appointments || [])
          .filter((a) => String(a.processId) === String(processId))
          .map((a) => Number(a.meetingSequence) || 1)
        meetingSequence = (seqs.length ? Math.max(...seqs) : 0) + 1
      } else {
        processId = `proc-${createId()}`
        meetingSequence = 1
        createdProcess = {
          id: processId,
          customerId: String(appointment.customerId),
          rmId: targetRmId,
          rmName: currentUser?.nama || '',
          title: appointment.purpose || 'Kunjungan Nasabah',
          status: 'aktif',
          startedAt: nowIso,
          completedAt: null,
          completedBy: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        }
        processes.unshift(createdProcess)
      }
    }

    const id = appointment.id ? String(appointment.id) : createId()
    const savedAppointment = {
      ...appointment,
      id,
      customerId: String(appointment.customerId),
      processId,
      meetingSequence,
      status: appointment.status || 'Terjadwal',
      rmId: targetRmId,
      rmName: appointment.rmName || currentUser?.nama || '',
      createdAt: appointment.createdAt || nowIso,
      updatedAt: nowIso,
    }
    const exists = (workspace.appointments || []).some((a) => String(a.id) === id)
    const nextAppointments = exists
      ? workspace.appointments.map((a) => String(a.id) === id ? savedAppointment : a)
      : [...(workspace.appointments || []), savedAppointment]
    writeWorkspace({ ...workspace, processes, appointments: nextAppointments })
    saved = savedAppointment
  }

  if (!loggedByRpc) {
    void recordAuditEvent({
      action: isExisting ? AUDIT_ACTIONS.UPDATE_JADWAL : AUDIT_ACTIONS.CREATE_JADWAL,
      entityType: ENTITY_TYPES.JADWAL,
      entityId: saved.id,
      actor: currentUser,
      details: {
        processId: saved.processId,
        meetingSequence: saved.meetingSequence,
        date: saved.date,
        time: saved.time,
        purpose: saved.purpose,
        customerId: saved.customerId,
      },
    })
  }

  return createdProcess ? { ...saved, process: createdProcess } : saved
}

export async function deleteAppointment(appointmentId, currentUser = null) {
  if (isSupabaseConfigured() && supabase) {
    await deleteAppointmentSupabase(appointmentId)
  } else {
    const { workspace } = readWorkspace()
    const nextAppointments = workspace.appointments.filter((a) => String(a.id) !== String(appointmentId))
    writeWorkspace({ ...workspace, appointments: nextAppointments })
  }

  void recordAuditEvent({
    action: AUDIT_ACTIONS.DELETE_JADWAL,
    entityType: ENTITY_TYPES.JADWAL,
    entityId: appointmentId,
    actor: currentUser,
  })
}

/**
 * Satu pintu pembaruan hasil pertemuan (atomik).
 * Digunakan seragam oleh VisitUpdateModal, SchedulePage, FollowUpPage, dan Dashboard.
 */
export async function recordVisitMeetingOutcome(appointment, visitData, currentUser = null) {
  const result = isSupabaseConfigured() && supabase
    ? await recordVisitMeetingOutcomeSupabase(appointment, visitData)
    : recordVisitMeetingOutcomeLocal(appointment, visitData, currentUser)

  // Hindari duplikasi audit log jika RPC PostgreSQL sudah mencatat audit log secara atomik
  if (!result.loggedByRpc && !result.idempotent) {
    const actionMap = {
      Execute: AUDIT_ACTIONS.EXECUTE_VISIT,
      Selesai: AUDIT_ACTIONS.COMPLETE_VISIT,
      Reschedule: AUDIT_ACTIONS.RESCHEDULE_VISIT,
      'Follow Up': AUDIT_ACTIONS.CREATE_FOLLOW_UP,
      'Tidak ditemui': AUDIT_ACTIONS.UNMET_VISIT,
      Batal: AUDIT_ACTIONS.CANCEL_VISIT,
    }
    void recordAuditEvent({
      action: actionMap[visitData.status] || AUDIT_ACTIONS.UPDATE_JADWAL,
      entityType: ENTITY_TYPES.JADWAL,
      entityId: appointment.id,
      actor: currentUser,
      details: {
        processId: result.processId,
        meetingSequence: result.meetingSequence,
        status: visitData.status,
        previousStatus: appointment.status,
        notes: result.notes,
        nextDate: visitData.newDate || null,
        nextMeetingId: result.nextAppointment?.id || null,
        closedFollowUpIds: result.closedFollowUpIds || [],
      },
    })
  }

  return result
}

// Backward-compatible alias
export const submitVisitResult = recordVisitMeetingOutcome

export function validateAppointmentApiReady() {
  return true
}

/**
 * Membuat agenda Follow Up baru yang SELALU tertaut ke rangkaian proses (`processId`)
 * dan jadwal pertemuan (`appointmentId`), sehingga tidak pernah menghasilkan follow-up yatim (`appointmentId = null`).
 * Data lama yang sudah memiliki `appointmentId = null` tetap aman saat diedit/diselesaikan.
 */
export async function createLinkedFollowUpWithSchedule(followUpData, currentUser = null) {
  if (!followUpData?.customerId) {
    throw new Error('Nasabah wajib dipilih untuk membuat agenda Follow Up.')
  }
  if (!followUpData?.date) {
    throw new Error('Tanggal agenda Follow Up wajib ditentukan.')
  }
  if (
    currentUser?.role === 'admin' &&
    (
      (!followUpData.appointmentId && !followUpData.processId && !followUpData.rmId) ||
      String(followUpData.rmId) === String(currentUser.id)
    )
  ) {
    throw new Error('Admin harus menautkan Follow Up ke proses milik RM atau menentukan RM pemilik sebelum membuat jadwal.')
  }

  let linkedAppointment = null
  let linkedProcess = null
  let appointmentId = followUpData.appointmentId || null
  let processId = followUpData.processId || null

  if (!appointmentId) {
    const savedSched = await saveAppointment(
      {
        customerId: followUpData.customerId,
        date: followUpData.date,
        time: followUpData.time || '09:00',
        purpose: (followUpData.processTitle || '').trim() || followUpData.type || 'Pertemuan Lanjutan',
        priority: followUpData.priority || 'Normal',
        processId: processId || null,
        rmId: followUpData.rmId || null,
      },
      currentUser
    )
    const { process: proc, ...apt } = savedSched
    linkedAppointment = apt
    linkedProcess = proc || null
    appointmentId = apt.id
    processId = apt.processId || processId
  }

  const savedFollowUp = await saveFollowUpRecord(
    {
      ...followUpData,
      appointmentId,
      processId,
      status: followUpData.status || 'Belum Dilakukan',
    },
    currentUser
  )

  return {
    followUp: savedFollowUp,
    appointment: linkedAppointment,
    process: linkedProcess,
  }
}
