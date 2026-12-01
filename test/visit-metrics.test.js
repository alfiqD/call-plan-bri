import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateProcessMetrics,
  calculateVisitMetrics,
  getWeekDateRange,
} from '../src/services/visitMetrics.js'

describe('Weekly visit & process metrics', () => {
  it('creates a Monday-to-Sunday range for any date in the week', () => {
    assert.deepEqual(
      getWeekDateRange(new Date(2026, 10, 4)),
      { start: '2026-11-02', end: '2026-11-08' }
    )
    assert.deepEqual(
      getWeekDateRange(new Date(2026, 10, 8)),
      { start: '2026-11-02', end: '2026-11-08' }
    )
  })

  it('keeps scheduled plans, completed visits, execute, follow-up, and pending visits as separate counts', () => {
    const appointments = [
      ...[2, 3, 4, 5].map((day) => ({
        date: `2026-11-0${day}`,
        completedAt: `2026-11-0${day}T08:00:00.000Z`,
        status: 'Selesai',
      })),
      { date: '2026-11-06', status: 'Terjadwal' },
      { date: '2026-11-06', status: 'Execute', executedAt: '2026-11-06T09:00:00.000Z' },
      { date: '2026-11-07', status: 'Batal' },
    ]

    assert.deepEqual(
      calculateVisitMetrics(appointments, { start: '2026-11-02', end: '2026-11-08' }),
      {
        plannedCount: 6,
        completedCount: 4,
        pendingCount: 1,
        followUpCount: 0,
        executeCount: 1,
        rescheduledCount: 0,
        notMetCount: 0,
        cancelledCount: 1,
      }
    )
  })

  it('counts completed visits by completedAt first (fallback checkInAt for legacy only), while plans follow scheduled date', () => {
    const appointments = [
      {
        date: '2026-10-30',
        completedAt: '2026-11-03T08:00:00.000Z',
        status: 'Selesai',
      },
      { date: '2026-11-04', status: 'Reschedule' },
      { date: '2026-11-05', status: 'Tidak ditemui' },
    ]

    assert.deepEqual(
      calculateVisitMetrics(appointments, { start: '2026-11-02', end: '2026-11-08' }),
      {
        plannedCount: 2,
        completedCount: 1,
        pendingCount: 0,
        followUpCount: 0,
        executeCount: 0,
        rescheduledCount: 1,
        notMetCount: 1,
        cancelledCount: 0,
      }
    )
  })

  it('distinguishes process counts from individual meeting counts (4 meetings in 1 process = 1 process)', () => {
    const processes = [
      { id: 'proc-1', status: 'selesai', startedAt: '2026-11-30T08:00:00.000Z', completedAt: '2026-12-21T09:00:00.000Z' },
      { id: 'proc-2', status: 'execute', startedAt: '2026-12-10T08:00:00.000Z', completedAt: null },
    ]
    const appointments = [
      { id: '1', processId: 'proc-1', meetingSequence: 1, date: '2026-11-30', status: 'Follow Up' },
      { id: '2', processId: 'proc-1', meetingSequence: 2, date: '2026-12-07', status: 'Follow Up' },
      { id: '3', processId: 'proc-1', meetingSequence: 3, date: '2026-12-14', status: 'Execute', executedAt: '2026-12-14T10:00:00.000Z' },
      { id: '4', processId: 'proc-1', meetingSequence: 4, date: '2026-12-21', status: 'Selesai', completedAt: '2026-12-21T09:00:00.000Z' },
      { id: '5', processId: 'proc-2', meetingSequence: 1, date: '2026-12-10', status: 'Execute', executedAt: '2026-12-10T10:00:00.000Z' },
    ]

    const meetingStats = calculateVisitMetrics(appointments, { start: '2026-11-01', end: '2026-12-31' })
    const processStats = calculateProcessMetrics(processes, appointments, { start: '2026-11-01', end: '2026-12-31' })

    assert.equal(meetingStats.plannedCount, 5)
    assert.equal(meetingStats.completedCount, 1)
    assert.equal(meetingStats.executeCount, 2)
    assert.equal(meetingStats.followUpCount, 2)

    assert.equal(processStats.totalProcessCount, 2)
    assert.equal(processStats.activeProcessCount, 1)
    assert.equal(processStats.executeProcessCount, 1)
    assert.equal(processStats.completedProcessCount, 1)
  })
})
