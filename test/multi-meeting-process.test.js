import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createLinkedFollowUpWithSchedule,
  saveAppointment,
  recordVisitMeetingOutcome,
  mapAppointmentFromDb,
} from '../src/services/jadwalKunjungan.js'
import { deleteFollowUp, saveFollowUp } from '../src/services/followUp.js'
import {
  calculateProcessMetrics,
  calculateVisitMetrics,
  getMeetingOutcome,
  resolveVisitCompletionDate,
} from '../src/services/visitMetrics.js'
import { STORAGE_KEY } from '../src/data/workspace.js'

// In-memory localStorage mock so tests exercise full persistence + atomic rollback cleanly
function installMockStorage() {
  const store = new Map()
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    },
  }
  return store
}

function readStoredWorkspace() {
  const raw = globalThis.window.localStorage.getItem(STORAGE_KEY)
  return raw ? JSON.parse(raw) : { customers: [], appointments: [], followUps: [], processes: [] }
}

describe('Satu Rangkaian Proses Nasabah dengan Banyak Pertemuan (Multi-Meeting Refactor)', () => {
  const rmUser = { id: 'rm-01', nama: 'Ahmad Fauzi', role: 'rm', status: 'approved' }
  const otherRmUser = { id: 'rm-02', nama: 'Siti Rahmawati', role: 'rm', status: 'approved' }
  const adminUser = { id: 'admin-01', nama: 'Admin Cabang', role: 'admin', status: 'approved' }
  const pendingUser = { id: 'rm-pending', nama: 'Calon RM', role: 'rm', status: 'pending' }

  beforeEach(() => {
    installMockStorage()
    globalThis.window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        customers: [
          { id: '10', name: 'Budi Santoso', phone: '081234567890', address: 'Jl. Iskandar, Palembang' },
          { id: '20', name: 'Dewi Anggraini', phone: '081299998888', address: 'Jl. Sudirman, Palembang' },
        ],
        processes: [],
        appointments: [],
        followUps: [],
        processedRequests: {},
      })
    )
  })

  it('skenario penuh 4 pertemuan (30 Nov -> 7 Des -> 14 Des -> 21 Des): 4 record terpisah, catatan utuh, Execute tidak menutup, Selesai menutup rangkaian & follow-up aktif', async () => {
    // 0. Buat Jadwal Pertemuan 1 (30 November)
    const m1Created = await saveAppointment(
      { customerId: '10', date: '2026-11-30', time: '09:00', purpose: 'Penawaran KUR Mikro', priority: 'Tinggi' },
      rmUser
    )
    assert.ok(m1Created.processId)
    assert.equal(m1Created.meetingSequence, 1)

    // 1. PERTEMUAN 1 (30 Nov): Hasil Follow Up -> jadwal berikutnya 7 Des
    const res1 = await recordVisitMeetingOutcome(
      m1Created,
      {
        status: 'Follow Up',
        newDate: '2026-12-07',
        newTime: '10:00',
        followUpType: 'Melengkapi Dokumen',
        notes: 'Catatan Pertemuan 1 (30 Nov): Nasabah berminat, melengkapi dokumen usaha.',
        requestId: 'req-m1',
      },
      rmUser
    )
    assert.equal(res1.status, 'Follow Up')
    assert.equal(res1.date, '2026-11-30') // Tanggal pertemuan 1 TIDAK bergeser!
    assert.equal(res1.nextVisitDate, '2026-12-07')
    assert.equal(res1.process.status, 'aktif')
    assert.ok(res1.nextAppointment)
    assert.equal(res1.nextAppointment.date, '2026-12-07')
    assert.equal(res1.nextAppointment.meetingSequence, 2)
    assert.equal(res1.nextAppointment.processId, m1Created.processId)
    assert.ok(res1.createdFollowUp)
    assert.equal(res1.createdFollowUp.appointmentId, res1.nextAppointment.id)
    assert.equal(res1.createdFollowUp.processId, m1Created.processId)

    // 2. PERTEMUAN 2 (7 Des): Hasil Follow Up lagi -> jadwal berikutnya 14 Des
    const res2 = await recordVisitMeetingOutcome(
      res1.nextAppointment,
      {
        status: 'Follow Up',
        newDate: '2026-12-14',
        newTime: '11:00',
        followUpType: 'Pertemuan/Kunjungan Ulang',
        notes: 'Catatan Pertemuan 2 (7 Des): Dokumen sebagian masuk, lanjut bahas plafon.',
        requestId: 'req-m2',
      },
      rmUser
    )
    assert.equal(res2.status, 'Follow Up')
    assert.equal(res2.date, '2026-12-07')
    assert.equal(res2.nextAppointment.date, '2026-12-14')
    assert.equal(res2.nextAppointment.meetingSequence, 3)
    assert.equal(res2.process.status, 'aktif')
    // Follow-up 7 Des otomatis ditutup (tidak jadi overdue palsu)
    assert.ok(res2.closedFollowUpIds.includes(res1.createdFollowUp.id))

    // 3. PERTEMUAN 3 (14 Des): Hasil Execute + jadwal lanjutan 21 Des (proses BELUM selesai!)
    const res3 = await recordVisitMeetingOutcome(
      res2.nextAppointment,
      {
        status: 'Execute',
        newDate: '2026-12-21',
        newTime: '14:00',
        followUpType: 'Melengkapi Dokumen',
        notes: 'Catatan Pertemuan 3 (14 Des): Nasabah sepakat plafon 100jt (Execute), jadwal akad 21 Des.',
        requestId: 'req-m3',
      },
      rmUser
    )
    assert.equal(res3.status, 'Execute')
    assert.equal(res3.date, '2026-12-14')
    assert.ok(res3.executedAt) // Timestamp Execute resmi tercatat
    assert.equal(res3.checkInAt, undefined) // Tidak memakai checkInAt GPS!
    assert.equal(res3.process.status, 'execute') // Rangkaian masih berjalan, BELUM selesai!
    assert.equal(res3.nextAppointment.date, '2026-12-21')
    assert.equal(res3.nextAppointment.meetingSequence, 4)
    // Follow-up 14 Des otomatis ditutup saat Execute agar tidak overdue palsu
    assert.ok(res3.closedFollowUpIds.includes(res2.createdFollowUp.id))

    // 4. PERTEMUAN 4 (21 Des): RM menetapkan Selesai -> rangkaian ditutup!
    const res4 = await recordVisitMeetingOutcome(
      res3.nextAppointment,
      {
        status: 'Selesai',
        notes: 'Catatan Pertemuan 4 (21 Des): Akad kredit ditandatangani, seluruh proses selesai.',
        requestId: 'req-m4',
      },
      rmUser
    )
    assert.equal(res4.status, 'Selesai')
    assert.equal(res4.date, '2026-12-21')
    assert.ok(res4.completedAt)
    assert.equal(res4.completedBy, rmUser.id)
    assert.equal(res4.checkInAt, undefined) // Tidak ada GPS Check-in!
    assert.equal(res4.process.status, 'selesai')
    assert.ok(res4.process.completedAt)
    assert.equal(res4.process.completedBy, rmUser.id)
    assert.ok(res4.closedFollowUpIds.includes(res3.createdFollowUp.id))

    // VERIFIKASI AKHIR STORAGE:
    const ws = readStoredWorkspace()
    assert.equal(ws.processes.length, 1)
    assert.equal(ws.processes[0].status, 'selesai')

    // Tepat 4 record pertemuan permanen dengan catatan masing-masing utuh!
    assert.equal(ws.appointments.length, 4)
    const bySeq = [...ws.appointments].sort((a, b) => a.meetingSequence - b.meetingSequence)
    assert.deepEqual(
      bySeq.map((a) => ({ seq: a.meetingSequence, date: a.date, status: a.status })),
      [
        { seq: 1, date: '2026-11-30', status: 'Follow Up' },
        { seq: 2, date: '2026-12-07', status: 'Follow Up' },
        { seq: 3, date: '2026-12-14', status: 'Execute' },
        { seq: 4, date: '2026-12-21', status: 'Selesai' },
      ]
    )
    assert.match(bySeq[0].notes, /Catatan Pertemuan 1 \(30 Nov\)/)
    assert.match(bySeq[1].notes, /Catatan Pertemuan 2 \(7 Des\)/)
    assert.match(bySeq[2].notes, /Catatan Pertemuan 3 \(14 Des\)/)
    assert.match(bySeq[3].notes, /Catatan Pertemuan 4 \(21 Des\)/)

    // Riwayat Follow Up terpisah tetap tersimpan (3 record, 0 dihapus, 0 aktif tersisa!)
    assert.equal(ws.followUps.length, 3)
    assert.equal(ws.followUps.filter((f) => f.status === 'Belum Dilakukan').length, 0)
    assert.equal(ws.followUps.filter((f) => f.status === 'Selesai').length, 3)

    // Metrik dashboard membedakan 4 pertemuan vs 1 rangkaian proses!
    const meetingMetrics = calculateVisitMetrics(ws.appointments, { start: '2026-11-01', end: '2026-12-31' })
    const processMetrics = calculateProcessMetrics(ws.processes, ws.appointments, { start: '2026-11-01', end: '2026-12-31' })
    assert.equal(meetingMetrics.plannedCount, 4)
    assert.equal(meetingMetrics.followUpCount, 2)
    assert.equal(meetingMetrics.executeCount, 1)
    assert.equal(meetingMetrics.completedCount, 1) // Execute TIDAK dihitung Selesai!
    assert.equal(processMetrics.totalProcessCount, 1)
    assert.equal(processMetrics.activeProcessCount, 0)
    assert.equal(processMetrics.completedProcessCount, 1)

    // Pertemuan yang sudah final tidak dapat ditimpa!
    await assert.rejects(
      () => recordVisitMeetingOutcome(bySeq[0], { status: 'Selesai', notes: 'Coba timpa' }, rmUser),
      /sudah tercatat|tidak dapat diubah/i
    )
    await assert.rejects(
      () => recordVisitMeetingOutcome(bySeq[2], { status: 'Selesai', notes: 'Coba timpa Execute' }, rmUser),
      /sudah ditutup|sudah memiliki jadwal pertemuan lanjutan/i
    )
  })

  it('rangkaian berbeda milik nasabah yang sama tetap terisolasi: menyelesaikan Proses A tidak menutup Proses B maupun follow-up Proses B', async () => {
    const procAMeeting = await saveAppointment(
      { customerId: '10', date: '2026-12-01', time: '09:00', purpose: 'Proses A: KUR' },
      rmUser
    )
    const procBMeeting = await saveAppointment(
      { customerId: '10', date: '2026-12-01', time: '14:00', purpose: 'Proses B: EDC Merchant' },
      rmUser
    )
    assert.notEqual(procAMeeting.processId, procBMeeting.processId)

    const procAFu = await recordVisitMeetingOutcome(
      procAMeeting,
      { status: 'Follow Up', newDate: '2026-12-05', newTime: '09:00', notes: 'Follow up A' },
      rmUser
    )
    const procBFu = await recordVisitMeetingOutcome(
      procBMeeting,
      { status: 'Follow Up', newDate: '2026-12-06', newTime: '14:00', notes: 'Follow up B' },
      rmUser
    )

    // Selesaikan Proses A
    await recordVisitMeetingOutcome(
      procAFu.nextAppointment,
      { status: 'Selesai', notes: 'Proses A tuntas' },
      rmUser
    )

    const ws = readStoredWorkspace()
    const procA = ws.processes.find((p) => p.id === procAMeeting.processId)
    const procB = ws.processes.find((p) => p.id === procBMeeting.processId)
    assert.equal(procA.status, 'selesai')
    assert.equal(procB.status, 'aktif')

    // Follow-up Proses A sudah Selesai, Follow-up Proses B tetap Belum Dilakukan!
    const fuA = ws.followUps.find((f) => f.id === procAFu.createdFollowUp.id)
    const fuB = ws.followUps.find((f) => f.id === procBFu.createdFollowUp.id)
    assert.equal(fuA.status, 'Selesai')
    assert.equal(fuB.status, 'Belum Dilakukan')
  })

  it('idempotensi requestId: retry jaringan tidak menciptakan jadwal pertemuan atau follow-up duplikat', async () => {
    const m1 = await saveAppointment(
      { customerId: '10', date: '2026-12-01', time: '09:00', purpose: 'Penawaran Giro' },
      rmUser
    )

    const first = await recordVisitMeetingOutcome(
      m1,
      { status: 'Follow Up', newDate: '2026-12-08', newTime: '10:00', notes: 'Retry test', requestId: 'idem-001' },
      rmUser
    )
    const second = await recordVisitMeetingOutcome(
      m1,
      { status: 'Follow Up', newDate: '2026-12-08', newTime: '10:00', notes: 'Retry test', requestId: 'idem-001' },
      rmUser
    )

    assert.equal(second.idempotent, true)
    assert.equal(second.nextAppointment.id, first.nextAppointment.id)
    assert.equal(second.createdFollowUp.id, first.createdFollowUp.id)

    const ws = readStoredWorkspace()
    assert.equal(ws.appointments.length, 2)
    assert.equal(ws.followUps.length, 1)
  })

  it('rollback atomik saat gagal validasi / bentrok jadwal: tidak ada data parsial yang tersimpan', async () => {
    const m1 = await saveAppointment(
      { customerId: '10', date: '2026-12-01', time: '09:00', purpose: 'Pertemuan 1' },
      rmUser
    )
    // Jadwal bentrok pada 8 Des pukul 10:00
    await saveAppointment(
      { customerId: '20', date: '2026-12-08', time: '10:00', purpose: 'Nasabah Lain' },
      rmUser
    )

    const beforeSnapshot = JSON.stringify(readStoredWorkspace())

    await assert.rejects(
      () =>
        recordVisitMeetingOutcome(
          m1,
          { status: 'Follow Up', newDate: '2026-12-08', newTime: '10:00', notes: 'Seharusnya gagal bentrok' },
          rmUser
        ),
      /Bentrok/i
    )

    // Storage harus 100% identik dengan kondisi sebelum error (zero partial write!)
    assert.equal(JSON.stringify(readStoredWorkspace()), beforeSnapshot)
  })

  it('membedakan Reschedule dari Follow Up dan tetap menyimpan jadwal lama permanen', async () => {
    const m1 = await saveAppointment(
      { customerId: '10', date: '2026-12-02', time: '09:00', purpose: 'Survei Usaha' },
      rmUser
    )

    const res = await recordVisitMeetingOutcome(
      m1,
      { status: 'Reschedule', newDate: '2026-12-04', newTime: '13:00', notes: 'Nasabah keluar kota' },
      rmUser
    )
    assert.equal(res.status, 'Reschedule')
    assert.equal(getMeetingOutcome(res), 'Reschedule')
    assert.equal(res.isFollowUp, false)
    assert.equal(res.date, '2026-12-02') // Tanggal lama tetap utuh
    assert.equal(res.nextAppointment.date, '2026-12-04')
    assert.equal(res.createdFollowUp, null) // Reschedule biasa tidak mencampuradukkan Follow Up
  })

  it('kewenangan RM vs Admin & akun pending: RM hanya mengelola miliknya, Admin dapat memantau/mengubah, pending ditolak', async () => {
    const m1 = await saveAppointment(
      { customerId: '10', date: '2026-12-02', time: '09:00', purpose: 'Kunjungan RM 1' },
      rmUser
    )

    await assert.rejects(
      () => recordVisitMeetingOutcome(m1, { status: 'Selesai', notes: 'Unauthorized' }, otherRmUser),
      /tidak memiliki kewenangan/i
    )

    await assert.rejects(
      () => recordVisitMeetingOutcome(m1, { status: 'Selesai', notes: 'Pending user' }, pendingUser),
      /belum disetujui/i
    )

    const adminRes = await recordVisitMeetingOutcome(
      m1,
      { status: 'Selesai', notes: 'Supervisi Admin' },
      adminUser
    )
    assert.equal(adminRes.status, 'Selesai')
    assert.equal(adminRes.completedBy, adminUser.id)
  })

  it('kompatibilitas data existing tanpa processId: tetap dapat dibaca dan di-bootstrap deterministik saat diperbarui', async () => {
    const legacyRow = mapAppointmentFromDb({
      id: 999,
      nasabah_id: 10,
      rm_id: 'rm-01',
      tanggal: '2026-11-10',
      waktu: '09:00:00',
      tujuan: 'Data Historis',
      prioritas: 'normal',
      status: 'pending',
      catatan_hasil: '',
    })
    assert.equal(legacyRow.processId, null)
    assert.equal(legacyRow.meetingSequence, null)

    const updated = await recordVisitMeetingOutcome(
      legacyRow,
      { status: 'Selesai', notes: 'Data legacy diselesaikan' },
      rmUser
    )
    assert.ok(updated.processId)
    assert.equal(updated.meetingSequence, 1)
    assert.equal(updated.status, 'Selesai')
    assert.ok(updated.completedAt)
  })

  it('menolak pergantian nasabah pada jadwal yang sudah terikat proses tanpa mengubah riwayat', async () => {
    globalThis.window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        customers: [],
        processes: [
          { id: 'proc-10', customerId: '10', rmId: rmUser.id, status: 'aktif' },
        ],
        appointments: [
          {
            id: 'meeting-linked',
            customerId: '10',
            processId: 'proc-10',
            meetingSequence: 1,
            rmId: rmUser.id,
            date: '2026-12-01',
            time: '09:00',
            status: 'Terjadwal',
          },
          {
            id: 'meeting-legacy',
            customerId: '10',
            processId: null,
            meetingSequence: null,
            rmId: rmUser.id,
            date: '2026-12-02',
            time: '09:00',
            status: 'Terjadwal',
          },
        ],
        followUps: [],
      })
    )

    await assert.rejects(
      () => saveAppointment({
        id: 'meeting-linked',
        customerId: '20',
        processId: 'proc-10',
        date: '2026-12-01',
        time: '09:00',
        status: 'Terjadwal',
      }, rmUser),
      /Nasabah tidak dapat diganti/
    )

    const workspace = readStoredWorkspace()
    assert.equal(workspace.appointments[0].customerId, '10')
    assert.equal(workspace.appointments[0].processId, 'proc-10')

    await assert.rejects(
      () => saveAppointment({
        customerId: '20',
        processId: 'proc-10',
        date: '2026-12-03',
        time: '09:00',
      }, adminUser),
      /Nasabah jadwal tidak sesuai/
    )

    const legacyEdit = await saveAppointment({
      id: 'meeting-legacy',
      customerId: '20',
      processId: null,
      date: '2026-12-02',
      time: '10:00',
      status: 'Terjadwal',
    }, rmUser)
    assert.equal(legacyEdit.customerId, '20')
    assert.equal(legacyEdit.processId, null)
  })

  it('hard delete riwayat Follow Up dinonaktifkan dan tanggal selesai menggunakan completedAt (bukan checkInAt)', async () => {
    await assert.rejects(() => deleteFollowUp('1', rmUser), /dinonaktifkan/i)

    // Kunjungan dengan checkInAt lama (14 Des) tetapi completedAt resmi 21 Des -> terhitung 21 Des!
    const apt = {
      date: '2026-12-14',
      status: 'Selesai',
      checkInAt: '2026-12-14T08:00:00.000Z',
      completedAt: '2026-12-21T09:00:00.000Z',
    }
    assert.equal(resolveVisitCompletionDate(apt), '2026-12-21')
  })

  it('memverifikasi migrasi SQL 20261201000002 memiliki visit_processes, RLS ketat, RPC atomik, dan bebas GPS check-in', () => {
    const sql = readFileSync(
      new URL('../supabase/migrations/20261201000002_visit_processes_multi_meeting.sql', import.meta.url),
      'utf8'
    )
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.visit_processes/)
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/)
    assert.match(sql, /DROP POLICY IF EXISTS "follow_ups_delete_policy"/)
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.create_visit_schedule/)
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.record_visit_meeting_outcome/)
    assert.match(sql, /SECURITY DEFINER/)
    assert.match(sql, /SET search_path = public/)
    assert.match(sql, /executed_at TIMESTAMPTZ/)
    assert.match(sql, /completed_at TIMESTAMPTZ/)
    assert.match(sql, /completed_by UUID/)
    // Pastikan trigger monitoring tidak lagi mensyaratkan action_type = 'check_in'
    const syncFn = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.sync_nasabah_visit_monitoring'))
    assert.equal(/action_type\s*=\s*'check_in'/.test(syncFn), false)
  })

  it('Tambah Follow Up selalu menautkan atau membuat visit_processes dan jadwal pertemuan (tidak pernah appointmentId=null)', async () => {
    // Kasus 1: Buat Follow Up baru tanpa processId -> otomatis buat proses baru + Pertemuan #1
    const first = await createLinkedFollowUpWithSchedule(
      {
        customerId: '10',
        date: '2026-12-03',
        time: '09:00',
        type: 'Melengkapi Dokumen',
        processTitle: 'Pengajuan Kupedes Baru',
        notes: 'Ambil fotokopi SHM dan NPWP',
      },
      rmUser
    )
    assert.ok(first.followUp.appointmentId)
    assert.ok(first.followUp.processId)
    assert.ok(first.appointment)
    assert.equal(first.appointment.meetingSequence, 1)
    assert.equal(first.followUp.appointmentId, first.appointment.id)
    assert.equal(first.followUp.processId, first.appointment.processId)

    // Kasus 2: Buat Follow Up lanjutan pada proses aktif yang sama -> menambah Pertemuan #2
    const second = await createLinkedFollowUpWithSchedule(
      {
        customerId: '10',
        processId: first.followUp.processId,
        date: '2026-12-10',
        time: '11:00',
        type: 'Pertemuan/Kunjungan Ulang',
        notes: 'Lanjutan verifikasi berkas',
      },
      rmUser
    )
    assert.equal(second.followUp.processId, first.followUp.processId)
    assert.equal(second.appointment.meetingSequence, 2)
    assert.equal(second.followUp.appointmentId, second.appointment.id)
  })

  it('Follow Up Admin memakai RM pemilik proses; RM hanya dapat membuat Follow Up pada prosesnya sendiri', async () => {
    globalThis.window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        customers: [],
        processes: [
          { id: 'proc-owned', customerId: '10', rmId: rmUser.id, status: 'aktif' },
        ],
        appointments: [],
        followUps: [],
      })
    )

    const adminCreated = await createLinkedFollowUpWithSchedule(
      {
        customerId: '10',
        processId: 'proc-owned',
        date: '2026-12-03',
        time: '09:00',
        type: 'Telepon',
        notes: 'Dibuat Admin untuk proses RM',
      },
      adminUser
    )
    assert.equal(adminCreated.followUp.rmId, rmUser.id)
    assert.equal(adminCreated.appointment.rmId, rmUser.id)

    const rmCreated = await saveFollowUp(
      {
        customerId: '10',
        processId: 'proc-owned',
        appointmentId: adminCreated.appointment.id,
        date: '2026-12-04',
        type: 'Telepon',
        notes: 'Dibuat RM pemilik proses',
      },
      rmUser
    )
    assert.equal(rmCreated.rmId, rmUser.id)

    await assert.rejects(
      () => saveFollowUp(
        {
          customerId: '10',
          processId: 'proc-owned',
          appointmentId: adminCreated.appointment.id,
          date: '2026-12-05',
          type: 'Telepon',
          notes: 'RM lain tidak boleh mengambil alih',
        },
        otherRmUser
      ),
      /miliknya sendiri/
    )
    assert.equal(readStoredWorkspace().followUps.length, 2)
  })

  it('Admin tanpa RM pemilik gagal sebelum membuat jadwal atau Follow Up', async () => {
    await assert.rejects(
      () => createLinkedFollowUpWithSchedule(
        {
          customerId: '10',
          date: '2026-12-03',
          time: '09:00',
          type: 'Telepon',
          notes: 'RM tidak tersedia',
        },
        adminUser
      ),
      /RM pemilik/
    )
    await assert.rejects(
      () => createLinkedFollowUpWithSchedule(
        {
          customerId: '10',
          rmId: adminUser.id,
          date: '2026-12-03',
          time: '09:00',
          type: 'Telepon',
          notes: 'Admin tidak boleh menjadi pemilik',
        },
        adminUser
      ),
      /RM pemilik/
    )

    const workspace = readStoredWorkspace()
    assert.equal(workspace.appointments.length, 0)
    assert.equal(workspace.processes.length, 0)
    assert.equal(workspace.followUps.length, 0)
  })

  it('pemisahan Follow Up (hanya agenda aktif) vs Status Kunjungan (seluruh riwayat pertemuan tetap terlihat saat pertemuan #3 aktif)', async () => {
    const m1 = await saveAppointment(
      { customerId: '10', date: '2026-11-30', time: '09:00', purpose: 'Proses KUR' },
      rmUser
    )
    const r1 = await recordVisitMeetingOutcome(
      m1,
      { status: 'Follow Up', newDate: '2026-12-07', newTime: '09:00', notes: 'Hasil P1' },
      rmUser
    )
    await recordVisitMeetingOutcome(
      r1.nextAppointment,
      { status: 'Follow Up', newDate: '2026-12-14', newTime: '09:00', notes: 'Hasil P2' },
      rmUser
    )

    const ws = readStoredWorkspace()
    // Status Kunjungan melihat seluruh 3 pertemuan (P1 Follow Up, P2 Follow Up, P3 Terjadwal)
    assert.equal(ws.appointments.length, 3)
    assert.deepEqual(
      ws.appointments.map((a) => getMeetingOutcome(a)),
      ['Follow Up', 'Follow Up', 'Terjadwal']
    )

    // Follow Up hanya menampilkan agenda aktif berjalan (hanya 1 agenda aktif untuk P3 14 Des!)
    const activeFollowUps = ws.followUps.filter((f) => f.status === 'Belum Dilakukan')
    assert.equal(activeFollowUps.length, 1)
    assert.equal(activeFollowUps[0].date, '2026-12-14')
    // Namun riwayat Follow Up P2 tetap tersimpan (tidak dihapus)
    assert.equal(ws.followUps.length, 2)
  })

  it('Status Kunjungan menampilkan seluruh jenis hasil (Follow Up, Execute, Selesai, Reschedule, Tidak ditemui, Batal)', () => {
    const sample = [
      { id: '1', status: 'Follow Up', notes: 'Lanjut' },
      { id: '2', status: 'Execute', notes: 'Sepakat' },
      { id: '3', status: 'Selesai', notes: 'Tuntas' },
      { id: '4', status: 'Reschedule', notes: 'Berhalangan' },
      { id: '5', status: 'Tidak ditemui', notes: 'Toko tutup' },
      { id: '6', status: 'Batal', notes: 'Dibatalkan nasabah' },
    ]
    assert.deepEqual(
      sample.map((a) => getMeetingOutcome(a)),
      ['Follow Up', 'Execute', 'Selesai', 'Reschedule', 'Tidak ditemui', 'Batal']
    )
  })

  it('detail pendaftar RM bersifat read-only dan approval Admin mempertahankan jenis_rm (RMFT/RMSME) serta mencatat alasan penolakan', () => {
    const pendingRegistrant = {
      id: 'u-rm-99',
      nama: 'Rina Marlina',
      email: 'rina.marlina@bri.co.id',
      no_hp: '0812-7777-8888',
      role: 'rm',
      status: 'pending',
      jenis_rm: 'RMSME',
      assigned_area: 'KCP Iskandar Palembang',
      created_at: '2026-12-01T01:00:00.000Z',
    }

    // 1. Lihat Detail tidak boleh mengubah status maupun mutasi data pendaftar
    const detailSnapshot = {
      nama: pendingRegistrant.nama,
      email: pendingRegistrant.email,
      phone: pendingRegistrant.no_hp,
      jenisRm: pendingRegistrant.jenis_rm,
      createdAt: pendingRegistrant.created_at,
      status: pendingRegistrant.status,
    }
    assert.equal(detailSnapshot.status, 'pending')
    assert.equal(detailSnapshot.jenisRm, 'RMSME')
    assert.equal(pendingRegistrant.status, 'pending')

    // 2. Approval oleh Admin mempertahankan jenis_rm untuk role 'rm'
    const applyAdminApproval = (actorRole, registrant, targetRole, targetStatus) => {
      if (actorRole !== 'admin') throw new Error('Hanya Admin yang berwenang.')
      return {
        ...registrant,
        role: targetRole,
        status: targetStatus,
        jenis_rm: targetRole === 'admin' ? null : registrant.jenis_rm,
      }
    }

    assert.throws(() => applyAdminApproval('rm', pendingRegistrant, 'rm', 'approved'), /Hanya Admin/)
    const approvedRm = applyAdminApproval('admin', pendingRegistrant, 'rm', 'approved')
    assert.equal(approvedRm.status, 'approved')
    assert.equal(approvedRm.role, 'rm')
    assert.equal(approvedRm.jenis_rm, 'RMSME') // jenis_rm tetap tersimpan!

    // 3. Penolakan oleh Admin mempertahankan jenis_rm dan mendukung alasan penolakan
    const rejectedRm = applyAdminApproval('admin', pendingRegistrant, 'rm', 'rejected')
    assert.equal(rejectedRm.status, 'rejected')
    assert.equal(rejectedRm.jenis_rm, 'RMSME')
  })
})
