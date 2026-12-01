import { localDateKey } from '../data/workspace.js'

export function getWeekDateRange(date = new Date()) {
  const monday = new Date(date)
  monday.setHours(12, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))

  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)

  return {
    start: localDateKey(monday),
    end: localDateKey(sunday),
  }
}

/**
 * Resolve completion date for a completed visit.
 * Uses official `completedAt` timestamp first.
 * Falls back to legacy `checkInAt` ONLY for historical records created before `completedAt` existed,
 * and finally falls back to the meeting's scheduled `date`.
 */
export function resolveVisitCompletionDate(appointment) {
  if (!appointment) return null
  if (appointment.completedAt) {
    return localDateKey(new Date(appointment.completedAt))
  }
  if (appointment.checkInAt) {
    return localDateKey(new Date(appointment.checkInAt))
  }
  return appointment.date || null
}

/**
 * Determine canonical UI outcome label for a single meeting record.
 */
export function getMeetingOutcome(appointment) {
  if (!appointment) return 'Terjadwal'
  if (appointment.status === 'Follow Up') return 'Follow Up'
  if (
    appointment.status === 'Reschedule' &&
    (appointment.isFollowUp || appointment.notes?.startsWith('[Follow Up]'))
  ) {
    return 'Follow Up'
  }
  return appointment.status || 'Terjadwal'
}

/**
 * Calculate per-meeting metrics within a date range.
 * Every meeting record in a multi-meeting process is counted individually.
 * `Execute` is NEVER counted as `Selesai`.
 */
export function calculateVisitMetrics(appointments = [], { start, end }) {
  const planned = appointments.filter((appointment) => (
    appointment.date >= start &&
    appointment.date <= end &&
    appointment.status !== 'Batal'
  ))

  const completed = appointments.filter((appointment) => {
    if (appointment.status !== 'Selesai') return false
    const completedDate = resolveVisitCompletionDate(appointment)
    return Boolean(completedDate && completedDate >= start && completedDate <= end)
  })

  const pending = planned.filter((appointment) => appointment.status === 'Terjadwal')
  const followUp = planned.filter((appointment) => getMeetingOutcome(appointment) === 'Follow Up')
  const execute = planned.filter((appointment) => appointment.status === 'Execute')
  const rescheduled = planned.filter((appointment) => getMeetingOutcome(appointment) === 'Reschedule')
  const notMet = planned.filter((appointment) => appointment.status === 'Tidak ditemui')
  const cancelled = appointments.filter((appointment) => (
    appointment.date >= start &&
    appointment.date <= end &&
    appointment.status === 'Batal'
  ))

  return {
    plannedCount: planned.length,
    completedCount: completed.length,
    pendingCount: pending.length,
    followUpCount: followUp.length,
    executeCount: execute.length,
    rescheduledCount: rescheduled.length,
    notMetCount: notMet.length,
    cancelledCount: cancelled.length,
  }
}

/**
 * Calculate process-level metrics (rangkaian proses) separately from individual meeting counts.
 * One process with 4 meetings counts as 1 process and 4 meetings.
 */
export function calculateProcessMetrics(processes = [], appointments = [], range = null) {
  // Use explicit visit_processes when available; otherwise derive uniquely from processId
  const processMap = new Map()

  for (const proc of processes || []) {
    if (!proc?.id) continue
    processMap.set(String(proc.id), {
      id: String(proc.id),
      status: String(proc.status || 'aktif').toLowerCase(),
      startedAt: proc.startedAt || proc.createdAt || null,
      completedAt: proc.completedAt || null,
      rmId: proc.rmId || null,
    })
  }

  // Fallback for appointments with processId not yet present in processes array
  for (const apt of appointments || []) {
    if (!apt?.processId) continue
    const pid = String(apt.processId)
    if (!processMap.has(pid)) {
      const inferredStatus = apt.status === 'Selesai'
        ? 'selesai'
        : apt.status === 'Execute'
          ? 'execute'
          : apt.status === 'Batal'
            ? 'batal'
            : 'aktif'
      processMap.set(pid, {
        id: pid,
        status: inferredStatus,
        startedAt: apt.date || null,
        completedAt: apt.completedAt || null,
        rmId: apt.rmId || null,
      })
    }
  }

  let list = Array.from(processMap.values())

  if (range?.start && range?.end) {
    // Include processes that have at least one meeting in range OR were completed in range
    const processIdsInRange = new Set()
    for (const apt of appointments || []) {
      if (!apt?.processId) continue
      const inScheduled = apt.date >= range.start && apt.date <= range.end
      const completedDate = apt.status === 'Selesai' ? resolveVisitCompletionDate(apt) : null
      const inCompleted = Boolean(completedDate && completedDate >= range.start && completedDate <= range.end)
      if (inScheduled || inCompleted) {
        processIdsInRange.add(String(apt.processId))
      }
    }
    list = list.filter((proc) => {
      if (processIdsInRange.has(proc.id)) return true
      if (proc.completedAt) {
        const compDay = localDateKey(new Date(proc.completedAt))
        if (compDay >= range.start && compDay <= range.end) return true
      }
      if (proc.status === 'aktif' || proc.status === 'execute') return true
      return false
    })
  }

  const activeCount = list.filter((p) => p.status === 'aktif').length
  const executeCount = list.filter((p) => p.status === 'execute').length
  const completedCount = list.filter((p) => p.status === 'selesai').length
  const cancelledCount = list.filter((p) => p.status === 'batal').length

  return {
    totalProcessCount: list.length,
    activeProcessCount: activeCount + executeCount,
    inProgressProcessCount: activeCount,
    executeProcessCount: executeCount,
    completedProcessCount: completedCount,
    cancelledProcessCount: cancelledCount,
  }
}
