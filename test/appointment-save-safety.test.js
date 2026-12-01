import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runWithSavingGuard } from '../src/components/appointmentSaveGuard.js'
import { assertScheduleSlotAvailable } from '../src/services/jadwalKunjungan.js'

const appointmentFormSource = readFileSync(
  new URL('../src/components/AppointmentForm.jsx', import.meta.url),
  'utf8'
)
const scheduleServiceSource = readFileSync(
  new URL('../src/services/jadwalKunjungan.js', import.meta.url),
  'utf8'
)

describe('Appointment save safeguards', () => {
  it('blocks duplicate submissions while the first save is pending', async () => {
    const savingRef = { current: false }
    const savingStates = []
    let finishSave
    let saveCount = 0
    const pendingSave = new Promise((resolve) => {
      finishSave = resolve
    })

    const firstSave = runWithSavingGuard(savingRef, (value) => savingStates.push(value), async () => {
      saveCount += 1
      await pendingSave
    })
    const secondSave = await runWithSavingGuard(savingRef, (value) => savingStates.push(value), async () => {
      saveCount += 1
    })

    assert.equal(secondSave, false)
    assert.equal(saveCount, 1)
    assert.equal(savingRef.current, true)
    assert.deepEqual(savingStates, [true])

    finishSave()
    assert.equal(await firstSave, true)
    assert.equal(savingRef.current, false)
    assert.deepEqual(savingStates, [true, false])
  })

  it('releases the save lock and resets state after a failed save', async () => {
    const savingRef = { current: false }
    const savingStates = []

    await assert.rejects(
      runWithSavingGuard(savingRef, (value) => savingStates.push(value), async () => {
        throw new Error('save failed')
      }),
      /save failed/
    )

    assert.equal(savingRef.current, false)
    assert.deepEqual(savingStates, [true, false])
  })

  it('disables the submit button and reuses a create request ID until the form changes', () => {
    assert.match(appointmentFormSource, /if \(savingRef\.current\) return/)
    assert.match(appointmentFormSource, /disabled=\{isSaving\}/)
    assert.match(appointmentFormSource, /requestIdRef\.current = null/)
    assert.match(appointmentFormSource, /requestIdRef\.current \|\|=/)
    assert.match(appointmentFormSource, /\{\s*requestId\s*\}/)
  })

  it('checks an edited appointment against its stored RM owner before updating', () => {
    assert.match(scheduleServiceSource, /select\('nasabah_id, process_id, rm_id'\)/)
    assert.match(
      scheduleServiceSource,
      /\.eq\('rm_id', rmId\)\s*\.eq\('tanggal', date\)\s*\.eq\('waktu', formattedTime\)/
    )
    const ownerCheckIndex = scheduleServiceSource.indexOf(
      'await checkScheduleConflict(existing.rm_id, appointment.date, appointment.time, appointment.id)'
    )
    const updateIndex = scheduleServiceSource.indexOf('.update({', ownerCheckIndex)

    assert.notEqual(ownerCheckIndex, -1)
    assert.ok(updateIndex > ownerCheckIndex)
  })

  it('fails closed when the conflict query fails or returns a conflicting slot', () => {
    assert.throws(
      () => assertScheduleSlotAvailable(null, { message: 'permission denied' }, '2026-12-01', '09:00'),
      /Pemeriksaan bentrok jadwal gagal.*permission denied/
    )
    assert.throws(
      () => assertScheduleSlotAvailable([{ id: 8 }], null, '2026-12-01', '09:00'),
      /Peringatan Jadwal Bentrok/
    )
    assert.throws(
      () => assertScheduleSlotAvailable(null, null, '2026-12-01', '09:00'),
      /tidak valid/
    )
    assert.doesNotThrow(() => assertScheduleSlotAvailable([], null, '2026-12-01', '09:00'))
  })
})
