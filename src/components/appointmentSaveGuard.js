export async function runWithSavingGuard(savingRef, setIsSaving, save) {
  if (savingRef.current) return false

  savingRef.current = true
  try {
    setIsSaving(true)
    await save()
    return true
  } finally {
    savingRef.current = false
    setIsSaving(false)
  }
}
