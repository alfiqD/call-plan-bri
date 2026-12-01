const ACTIVE_PAGE_KEY = 'e-visit-bri:active-page'

export function restoreWorkspacePage(storage, { isAdmin, validPages, adminOnlyPages }) {
  if (!storage) return 'dashboard'

  try {
    const savedPage = storage.getItem(ACTIVE_PAGE_KEY)
    if (!validPages.includes(savedPage)) return 'dashboard'
    if (!isAdmin && adminOnlyPages.includes(savedPage)) return 'dashboard'
    return savedPage
  } catch (error) {
    console.warn('Gagal memulihkan halaman terakhir e-VisitBRI:', error)
    return 'dashboard'
  }
}

export function persistWorkspacePage(storage, page, validPages) {
  if (!storage || !validPages.includes(page)) return

  try {
    storage.setItem(ACTIVE_PAGE_KEY, page)
  } catch (error) {
    console.warn('Gagal menyimpan halaman terakhir e-VisitBRI:', error)
  }
}
