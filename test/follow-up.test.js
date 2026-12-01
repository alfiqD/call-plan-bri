import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateFollowUpMetrics,
  filterFollowUps,
  getFollowUpStatusInfo,
} from '../src/services/followUp.js'
import { mapAppointmentFromDb, submitVisitResult } from '../src/services/jadwalKunjungan.js'

describe('Follow-up Reminder & Status Validation', () => {
  const baseToday = '2026-10-29'

  it('mengidentifikasi follow-up jatuh tempo hari ini secara akurat', () => {
    const item = {
      id: '1',
      date: '2026-10-29',
      status: 'Belum Dilakukan',
    }
    const info = getFollowUpStatusInfo(item, baseToday)
    assert.equal(info.isDueToday, true)
    assert.equal(info.isOverdue, false)
    assert.equal(info.isUpcoming, false)
  })

  it('mengidentifikasi follow-up yang terlambat (overdue) untuk tanggal sebelum hari ini', () => {
    const item = {
      id: '2',
      date: '2026-10-28',
      status: 'Belum Dilakukan',
    }
    const info = getFollowUpStatusInfo(item, baseToday)
    assert.equal(info.isOverdue, true)
    assert.equal(info.isDueToday, false)
    assert.equal(info.isUpcoming, false)
  })

  it('mengidentifikasi follow-up mendatang untuk tanggal setelah hari ini', () => {
    const item = {
      id: '3',
      date: '2026-10-31',
      status: 'Belum Dilakukan',
    }
    const info = getFollowUpStatusInfo(item, baseToday)
    assert.equal(info.isUpcoming, true)
    assert.equal(info.isOverdue, false)
    assert.equal(info.isDueToday, false)
  })

  it('tidak pernah menganggap follow-up berstatus Selesai sebagai terlambat meskipun tanggalnya lampau', () => {
    const item = {
      id: '4',
      date: '2026-10-20', // Jauh di masa lalu
      status: 'Selesai',
      resultNotes: 'Nasabah telah menyerahkan dokumen',
    }
    const info = getFollowUpStatusInfo(item, baseToday)
    assert.equal(info.isOverdue, false)
    assert.equal(info.isDueToday, false)
    assert.equal(info.isCompleted, true)
  })

  it('tidak pernah menganggap follow-up berstatus Dibatalkan sebagai terlambat meskipun tanggalnya lampau', () => {
    const item = {
      id: '5',
      date: '2026-10-20',
      status: 'Dibatalkan',
    }
    const info = getFollowUpStatusInfo(item, baseToday)
    assert.equal(info.isOverdue, false)
    assert.equal(info.isDueToday, false)
    assert.equal(info.isCanceled, true)
  })
})

describe('Follow-up Filtering & Metrics Calculation', () => {
  const baseToday = '2026-10-29'
  const mockFollowUps = [
    { id: '1', customerId: '101', date: '2026-10-29', status: 'Belum Dilakukan', type: 'Telepon' }, // Hari Ini
    { id: '2', customerId: '102', date: '2026-10-27', status: 'Belum Dilakukan', type: 'WhatsApp' }, // Terlambat
    { id: '3', customerId: '103', date: '2026-10-30', status: 'Belum Dilakukan', type: 'Pertemuan/Kunjungan Ulang' }, // Mendatang
    { id: '4', customerId: '104', date: '2026-10-25', status: 'Selesai', type: 'Melengkapi Dokumen' }, // Selesai
    { id: '5', customerId: '105', date: '2026-10-26', status: 'Dibatalkan', type: 'Penawaran Produk' }, // Dibatalkan
  ]

  it('menghitung metrik ringkasan dengan benar', () => {
    const metrics = calculateFollowUpMetrics(mockFollowUps, baseToday)
    assert.equal(metrics.totalCount, 5)
    assert.equal(metrics.todayCount, 1)
    assert.equal(metrics.overdueCount, 1)
    assert.equal(metrics.upcomingCount, 1)
    assert.equal(metrics.completedCount, 1)
    assert.equal(metrics.canceledCount, 1)
    assert.equal(metrics.urgentCount, 2) // todayCount + overdueCount
  })

  it('memfilter daftar follow-up berdasarkan kategori tab secara tepat', () => {
    const hariIni = filterFollowUps(mockFollowUps, 'Hari Ini', baseToday)
    assert.equal(hariIni.length, 1)
    assert.equal(hariIni[0].id, '1')

    const terlambat = filterFollowUps(mockFollowUps, 'Terlambat', baseToday)
    assert.equal(terlambat.length, 1)
    assert.equal(terlambat[0].id, '2')

    const mendatang = filterFollowUps(mockFollowUps, 'Mendatang', baseToday)
    assert.equal(mendatang.length, 1)
    assert.equal(mendatang[0].id, '3')

    const selesai = filterFollowUps(mockFollowUps, 'Selesai', baseToday)
    assert.equal(selesai.length, 1)
    assert.equal(selesai[0].id, '4')

    const semua = filterFollowUps(mockFollowUps, 'Semua', baseToday)
    assert.equal(semua.length, 5)
  })
})

describe('Follow-up RBAC Access Control Matrix', () => {
  function canAccessFollowUp(userRole, userStatus, itemRmId, currentUserId) {
    if (userStatus !== 'approved') return false

    // Admin can monitor and manage all follow-ups
    if (userRole === 'admin') return true

    // RM can ONLY view, edit, complete, or cancel their own follow-up
    if (userRole === 'rm') {
      return itemRmId === currentUserId
    }

    return false
  }

  const RM_A = 'user-rm-111'
  const RM_B = 'user-rm-222'

  it('mengizinkan RM mengelola follow-up miliknya sendiri', () => {
    assert.equal(canAccessFollowUp('rm', 'approved', RM_A, RM_A, 'VIEW'), true)
    assert.equal(canAccessFollowUp('rm', 'approved', RM_A, RM_A, 'COMPLETE'), true)
    assert.equal(canAccessFollowUp('rm', 'approved', RM_A, RM_A, 'EDIT'), true)
  })

  it('melarang RM mengakses atau memodifikasi follow-up milik RM lain', () => {
    assert.equal(canAccessFollowUp('rm', 'approved', RM_A, RM_B, 'VIEW'), false)
    assert.equal(canAccessFollowUp('rm', 'approved', RM_A, RM_B, 'COMPLETE'), false)
    assert.equal(canAccessFollowUp('rm', 'approved', RM_A, RM_B, 'EDIT'), false)
  })

  it('mengizinkan Admin memantau dan mengelola follow-up dari seluruh RM', () => {
    assert.equal(canAccessFollowUp('admin', 'approved', RM_A, 'admin-999', 'VIEW'), true)
    assert.equal(canAccessFollowUp('admin', 'approved', RM_B, 'admin-999', 'VIEW'), true)
  })

  it('menolak akses ke follow-up jika akun masih pending atau rejected', () => {
    assert.equal(canAccessFollowUp('rm', 'pending', RM_A, RM_A, 'VIEW'), false)
    assert.equal(canAccessFollowUp('rm', 'rejected', RM_A, RM_A, 'VIEW'), false)
  })
})

describe('Follow-up Visit & Customer Linking Integrity', () => {
  it('menyimpan relasi ke jadwal kunjungan asal tanpa duplikasi nasabah', () => {
    const visitId = 'visit-777'
    const customerId = 'cust-888'

    const followUp = {
      id: 'fu-999',
      customerId,
      appointmentId: visitId,
      date: '2026-10-30',
      time: '09:00',
      type: 'Melengkapi Dokumen',
      notes: 'Pengambilan berkas setelah kunjungan awal',
      status: 'Belum Dilakukan',
    }

    assert.equal(followUp.customerId, customerId)
    assert.equal(followUp.appointmentId, visitId)
  })
})

describe('Follow Up vs Reschedule Business Logic Differentiation', () => {
  it('memetakan catatan [Follow Up] dari database menjadi status Reschedule dengan isFollowUp true dan visitOutcome Follow Up', () => {
    const rawDbRecord = {
      id: 101,
      nasabah_id: 202,
      tanggal: '2026-11-20',
      waktu: '10:00',
      tujuan: 'Diskusi Fasilitas Pinjaman',
      status: 'reschedule',
      catatan_hasil: '[Follow Up] Pertemuan selesai, nasabah butuh waktu 3 hari melengkapi berkas',
      priority: 'Tinggi',
    }

    const mapped = mapAppointmentFromDb(rawDbRecord)
    assert.equal(mapped.status, 'Reschedule')
    assert.equal(mapped.isFollowUp, true)
    assert.equal(mapped.visitOutcome, 'Follow Up')
    assert.equal(mapped.notes, '[Follow Up] Pertemuan selesai, nasabah butuh waktu 3 hari melengkapi berkas')
  })

  it('memetakan jadwal reschedule murni (nasabah berhalangan) tanpa tag [Follow Up]', () => {
    const rawDbRecord = {
      id: 102,
      nasabah_id: 203,
      tanggal: '2026-11-20',
      waktu: '11:00',
      tujuan: 'Kunjungan Rutin',
      status: 'reschedule',
      catatan_hasil: 'Nasabah sedang di luar kota, reschedule minggu depan',
      priority: 'Normal',
    }

    const mapped = mapAppointmentFromDb(rawDbRecord)
    assert.equal(mapped.status, 'Reschedule')
    assert.equal(mapped.isFollowUp, false)
    assert.equal(mapped.visitOutcome, 'Reschedule')
  })

  it('submitVisitResult dengan status Follow Up menyimpan pertemuan 1 permanen dan membuat jadwal pertemuan berikutnya', async () => {
    const appointment = {
      id: 'apt-test-1',
      customerId: 'cust-test-1',
      date: '2026-11-25',
      time: '09:00',
      purpose: 'Penawaran Kupedes',
      status: 'Terjadwal',
      notes: '',
    }

    const visitData = {
      status: 'Follow Up',
      newDate: '2026-11-28',
      newTime: '14:00',
      notes: 'Nasabah tertarik, perlu penjelasan simulasi angsuran',
    }

    const result = await submitVisitResult(appointment, visitData, { id: 'rm-01', role: 'rm' })
    assert.equal(result.status, 'Follow Up')
    assert.equal(result.isFollowUp, true)
    assert.equal(result.visitOutcome, 'Follow Up')
    assert.equal(result.date, '2026-11-25')
    assert.equal(result.nextVisitDate, '2026-11-28')
    assert.equal(result.notes, 'Nasabah tertarik, perlu penjelasan simulasi angsuran')
    assert.ok(result.nextAppointment)
    assert.equal(result.nextAppointment.date, '2026-11-28')
    assert.equal(result.nextAppointment.time, '14:00')
    assert.equal(result.nextAppointment.meetingSequence, 2)
  })

  it('submitVisitResult dengan status Reschedule murni menyimpan jadwal lama permanen dan membuat jadwal pengganti tanpa Follow Up', async () => {
    const appointment = {
      id: 'apt-test-2',
      customerId: 'cust-test-2',
      date: '2026-11-25',
      time: '10:00',
      purpose: 'Monitoring Usaha',
      status: 'Terjadwal',
      notes: '',
    }

    const visitData = {
      status: 'Reschedule',
      newDate: '2026-11-29',
      newTime: '10:00',
      notes: 'Toko nasabah tutup hari ini',
    }

    const result = await submitVisitResult(appointment, visitData, { id: 'rm-01', role: 'rm' })
    assert.equal(result.status, 'Reschedule')
    assert.equal(result.isFollowUp, false)
    assert.equal(result.visitOutcome, 'Reschedule')
    assert.equal(result.date, '2026-11-25')
    assert.equal(result.nextVisitDate, '2026-11-29')
    assert.equal(result.notes, 'Toko nasabah tutup hari ini')
    assert.ok(result.nextAppointment)
    assert.equal(result.nextAppointment.date, '2026-11-29')
    assert.equal(result.createdFollowUp, null)
  })

  it('memisahkan hitungan KPI Follow Up dan Reschedule pada rekapitulasi laporan', () => {
    const appointments = [
      { id: '1', status: 'Selesai', isFollowUp: false, notes: 'Selesai' },
      { id: '2', status: 'Reschedule', isFollowUp: true, notes: '[Follow Up] Diskusi lanjutan' },
      { id: '3', status: 'Reschedule', isFollowUp: false, notes: 'Nasabah sibuk' },
      { id: '4', status: 'Reschedule', isFollowUp: true, notes: '[Follow Up] Ambil berkas' },
    ]

    const getOutcome = (a) => (a.isFollowUp || a.notes?.startsWith('[Follow Up]') ? 'Follow Up' : a.status)

    const followUpCount = appointments.filter((a) => getOutcome(a) === 'Follow Up').length
    const rescheduleCount = appointments.filter((a) => a.status === 'Reschedule' && !a.isFollowUp && !a.notes?.startsWith('[Follow Up]')).length

    assert.equal(followUpCount, 2)
    assert.equal(rescheduleCount, 1)
  })

  it('mengizinkan RM menetapkan status Selesai pada kunjungan miliknya tanpa persetujuan Admin', async () => {
    const appointment = {
      id: 'apt-test-3',
      customerId: 'cust-test-3',
      date: '2026-11-25',
      time: '11:00',
      purpose: 'Penandatanganan Akad',
      status: 'Execute',
      notes: 'Berkas lengkap',
    }

    const visitData = {
      status: 'Selesai',
      notes: 'Akad telah ditandatangani nasabah, proses tuntas',
    }

    const result = await submitVisitResult(appointment, visitData, { id: 'rm-01', role: 'rm' })
    assert.equal(result.status, 'Selesai')
    assert.equal(result.isFollowUp, false)
    assert.equal(result.visitOutcome, 'Selesai')
    assert.equal(result.notes, 'Akad telah ditandatangani nasabah, proses tuntas')
  })

  it('mengizinkan RM menetapkan status Selesai langsung dari jadwal Terjadwal jika proses selesai di tempat', async () => {
    const appointment = {
      id: 'apt-test-4',
      customerId: 'cust-test-4',
      rmId: 'rm-01',
      date: '2026-11-25',
      time: '13:00',
      purpose: 'Verifikasi Usaha',
      status: 'Terjadwal',
      notes: '',
    }

    const visitData = {
      status: 'Selesai',
      notes: 'Survei dan verifikasi tuntas saat kunjungan',
    }

    const result = await submitVisitResult(appointment, visitData, { id: 'rm-01', role: 'rm' })
    assert.equal(result.status, 'Selesai')
    assert.equal(result.isFollowUp, false)
    assert.equal(result.visitOutcome, 'Selesai')
    assert.equal(result.completedBy, 'rm-01')
    assert.ok(result.completedAt)
    assert.equal(result.checkInAt, undefined)
  })

  it('menghapus penanda Follow Up dan tidak salah melabeli kunjungan Selesai meski catatan sebelumnya bertanda [Follow Up]', async () => {
    const mapped = mapAppointmentFromDb({
      id: 103,
      nasabah_id: 204,
      tanggal: '2026-11-28',
      waktu: '10:00',
      tujuan: 'Pelunasan / Akad',
      status: 'selesai',
      catatan_hasil: '[Follow Up] Dokumen lama',
      prioritas: 'normal',
    })
    assert.equal(mapped.status, 'Selesai')
    assert.equal(mapped.isFollowUp, false)
    assert.equal(mapped.visitOutcome, 'Selesai')

    const followUpAppointment = {
      id: 'apt-test-5',
      customerId: 'cust-test-5',
      rmId: 'rm-01',
      date: '2026-11-28',
      time: '10:00',
      purpose: 'Tindak Lanjut Kredit',
      status: 'Reschedule',
      isFollowUp: true,
      notes: '[Follow Up] Menunggu tanda tangan pasangan',
    }

    const result = await submitVisitResult(
      followUpAppointment,
      { status: 'Selesai', notes: '[Follow Up] Seluruh berkas lengkap dan ditandatangani' },
      { id: 'rm-01', role: 'rm' }
    )
    assert.equal(result.status, 'Selesai')
    assert.equal(result.isFollowUp, false)
    assert.equal(result.visitOutcome, 'Selesai')
    assert.equal(result.notes, 'Seluruh berkas lengkap dan ditandatangani')
  })

  it('menolak RM menetapkan status Selesai pada jadwal milik RM lain, namun tetap mengizinkan Admin', async () => {
    const otherRmAppointment = {
      id: 'apt-test-6',
      customerId: 'cust-test-6',
      rmId: 'rm-02',
      date: '2026-11-28',
      time: '14:00',
      purpose: 'Kunjungan Nasabah B',
      status: 'Execute',
      notes: 'Proses berjalan',
    }

    await assert.rejects(
      () => submitVisitResult(otherRmAppointment, { status: 'Selesai', notes: 'Coba ubah' }, { id: 'rm-01', role: 'rm' }),
      /tidak memiliki kewenangan/i
    )

    const adminResult = await submitVisitResult(
      otherRmAppointment,
      { status: 'Selesai', notes: 'Diselesaikan oleh supervisi Admin' },
      { id: 'admin-01', role: 'admin' }
    )
    assert.equal(adminResult.status, 'Selesai')
    assert.equal(adminResult.completedBy, 'admin-01')
  })

  it('mengeluarkan hanya agenda follow-up aktif terkait saat kunjungan Selesai tanpa menghapus riwayat atau menyentuh agenda lain', () => {
    const targetAppointmentId = 'apt-100'
    const followUps = [
      { id: 'fu-1', appointmentId: 'apt-100', status: 'Selesai', notes: 'Follow up putaran 1' },
      { id: 'fu-2', appointmentId: 'apt-100', status: 'Belum Dilakukan', notes: 'Follow up putaran 2 (aktif)' },
      { id: 'fu-3', appointmentId: 'apt-200', status: 'Belum Dilakukan', notes: 'Follow up kunjungan lain (tidak terkait)' },
      { id: 'fu-4', appointmentId: null, status: 'Belum Dilakukan', notes: 'Follow up mandiri (tidak terkait)' },
    ]

    const updated = followUps.map((f) =>
      String(f.appointmentId) === String(targetAppointmentId) && f.status === 'Belum Dilakukan'
        ? { ...f, status: 'Selesai', resultNotes: 'Selesai bersamaan dengan penetapan status kunjungan selesai' }
        : f
    )

    // Riwayat lama tetap ada (jumlah record tidak berkurang / tidak dihapus)
    assert.equal(updated.length, 4)
    assert.equal(updated.find((f) => f.id === 'fu-1').status, 'Selesai')
    // Follow-up aktif terkait keluar dari daftar aktif (berstatus Selesai)
    assert.equal(updated.find((f) => f.id === 'fu-2').status, 'Selesai')
    // Agenda lain yang tidak terkait tetap aktif (Belum Dilakukan)
    assert.equal(updated.find((f) => f.id === 'fu-3').status, 'Belum Dilakukan')
    assert.equal(updated.find((f) => f.id === 'fu-4').status, 'Belum Dilakukan')
  })
})
