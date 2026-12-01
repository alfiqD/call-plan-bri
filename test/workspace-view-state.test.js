import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { persistWorkspacePage, restoreWorkspacePage } from '../src/services/workspaceViewState.js'

const validPages = ['dashboard', 'customers', 'schedule', 'follow-up', 'admin-users']
const adminOnlyPages = ['admin-users']

function createMemoryStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, String(value)),
  }
}

describe('Safe workspace page restoration', () => {
  it('restores a valid last page for the active workspace', () => {
    const storage = createMemoryStorage()
    persistWorkspacePage(storage, 'follow-up', validPages)

    assert.equal(
      restoreWorkspacePage(storage, { isAdmin: false, validPages, adminOnlyPages }),
      'follow-up'
    )
  })

  it('falls back to dashboard for unknown or role-restricted page values', () => {
    const storage = createMemoryStorage()
    persistWorkspacePage(storage, 'admin-users', validPages)
    assert.equal(
      restoreWorkspacePage(storage, { isAdmin: false, validPages, adminOnlyPages }),
      'dashboard'
    )

    storage.setItem('e-visit-bri:active-page', 'unknown')
    assert.equal(
      restoreWorkspacePage(storage, { isAdmin: true, validPages, adminOnlyPages }),
      'dashboard'
    )
  })

  it('allows Admin to restore an authorized administration page', () => {
    const storage = createMemoryStorage()
    persistWorkspacePage(storage, 'admin-users', validPages)

    assert.equal(
      restoreWorkspacePage(storage, { isAdmin: true, validPages, adminOnlyPages }),
      'admin-users'
    )
  })
})
