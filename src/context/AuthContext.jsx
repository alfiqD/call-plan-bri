import { useEffect, useState, useCallback, useRef } from 'react'
import { isSupabaseConfigured, supabase } from '../services/supabase'
import { AuthContext } from './authContextInstance'
import { AUDIT_ACTIONS, ENTITY_TYPES, recordAuditEvent } from '../services/auditLog'

const PROFILE_FOCUS_THROTTLE_MS = 30 * 1000

function hasProfileChanged(prev, next) {
  if (prev === next) return false
  if (!prev || !next) return true
  return (
    prev.id !== next.id ||
    prev.nama !== next.nama ||
    prev.email !== next.email ||
    prev.role !== next.role ||
    prev.jenis_rm !== next.jenis_rm ||
    prev.status !== next.status ||
    prev.assigned_area !== next.assigned_area ||
    prev.approved_at !== next.approved_at ||
    prev.updated_at !== next.updated_at
  )
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const activeProfileFetches = useRef(new Map())
  const activeUserIdRef = useRef(null)
  const activeProfileRef = useRef(null)
  const lastFocusProfileCheckRef = useRef(0)

  const updateProfileIfChanged = useCallback((nextProfile) => {
    if (!hasProfileChanged(activeProfileRef.current, nextProfile)) {
      return
    }
    activeProfileRef.current = nextProfile
    setProfile(nextProfile)
  }, [])

  const fetchProfile = useCallback(async (userId, userEmail) => {
    if (!supabase || !userId) return null

    // Deduplikasi request in-flight: gunakan promise yang sedang berjalan jika ada
    if (activeProfileFetches.current.has(userId)) {
      return activeProfileFetches.current.get(userId)
    }

    const fetchPromise = (async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .single()

        if (error && error.code === 'PGRST116') {
          // Row not found yet (e.g. trigger delay), fallback
          return {
            id: userId,
            nama: userEmail ? userEmail.split('@')[0] : 'Pengguna',
            email: userEmail,
            role: 'rm',
            jenis_rm: null,
            status: 'pending',
            assigned_area: 'Palembang',
          }
        }
        if (error) {
          console.error('Gagal mengambil profil pengguna dari Supabase:', error)
          return null
        }
        return data
      } catch (err) {
        console.error('Error saat fetchProfile:', err)
        return null
      } finally {
        activeProfileFetches.current.delete(userId)
      }
    })()

    activeProfileFetches.current.set(userId, fetchPromise)
    return fetchPromise
  }, [])

  const refreshProfile = useCallback(async () => {
    if (!user) return
    setIsLoading(true)
    const updated = await fetchProfile(user.id, user.email)
    if (updated) updateProfileIfChanged(updated)
    setIsLoading(false)
  }, [fetchProfile, updateProfileIfChanged, user])

  useEffect(() => {
    let isMounted = true

    if (!isSupabaseConfigured() || !supabase) {
      if (isMounted) setIsLoading(false)
      return undefined
    }

    // Track deferred async tasks so nothing runs after unmount
    const pendingTimers = new Set()
    const scheduleAsyncTask = (task) => {
      const timerId = window.setTimeout(async () => {
        pendingTimers.delete(timerId)
        if (!isMounted) return
        try {
          await task()
        } catch (err) {
          console.error('Error pada proses autentikasi latar belakang:', err)
        }
      }, 0)
      pendingTimers.add(timerId)
    }

    // Realtime listener for profiles table (singleton per active userId — never recreated on focus)
    let profileChannel = null
    let subscribedUserId = null

    const teardownRealtime = () => {
      if (profileChannel && supabase) {
        supabase.removeChannel(profileChannel)
      }
      profileChannel = null
      subscribedUserId = null
    }

    const setupRealtime = (userId) => {
      if (!userId || !supabase) {
        teardownRealtime()
        return
      }
      if (profileChannel && subscribedUserId === userId) {
        return
      }
      teardownRealtime()
      subscribedUserId = userId
      profileChannel = supabase
        .channel(`public-profiles-user-${userId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'profiles',
            filter: `id=eq.${userId}`,
          },
          (payload) => {
            if (
              isMounted &&
              payload.new &&
              activeUserIdRef.current === userId &&
              payload.new.id === userId
            ) {
              updateProfileIfChanged(payload.new)
            }
          }
        )
        .subscribe()
    }

    const clearAuthState = () => {
      teardownRealtime()
      activeUserIdRef.current = null
      activeProfileRef.current = null
      setSession(null)
      setUser(null)
      setProfile(null)
      setIsLoading(false)
    }

    const isProfileResultStillCurrent = (targetUserId, fetchedProfile) => {
      if (!isMounted) return false
      if (activeUserIdRef.current !== targetUserId) return false
      if (fetchedProfile && fetchedProfile.id && fetchedProfile.id !== targetUserId) return false
      return true
    }

    // Check initial active Supabase session
    supabase.auth.getSession().then(async ({ data: { session: initSession }, error }) => {
      if (!isMounted) return
      if (error) {
        console.error('Gagal membaca sesi Supabase:', error)
        setAuthError(error.message)
      }

      if (initSession?.user) {
        const targetUserId = initSession.user.id
        activeUserIdRef.current = targetUserId
        setupRealtime(targetUserId)
        const userProfile = await fetchProfile(targetUserId, initSession.user.email)
        if (!isProfileResultStillCurrent(targetUserId, userProfile)) return
        setSession(initSession)
        setUser(initSession.user)
        updateProfileIfChanged(userProfile)
        setIsLoading(false)
      } else {
        if (isMounted) {
          clearAuthState()
        }
      }
    })

    // Synchronous onAuthStateChange callback (no awaited Supabase calls inside callback to prevent GoTrue auth-lock deadlock)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!isMounted) return

      if (event === 'SIGNED_OUT' || !newSession?.user) {
        clearAuthState()
        return
      }

      const nextUserId = newSession.user.id
      const nextUserEmail = newSession.user.email
      const isAccountSwitch =
        Boolean(activeUserIdRef.current) && activeUserIdRef.current !== nextUserId
      const isSameActiveUser =
        activeUserIdRef.current === nextUserId && activeProfileRef.current?.id === nextUserId

      // Same authenticated user with verified matching profile:
      // never flip isLoading to true or unmount MainWorkspace.
      if (isSameActiveUser) {
        setupRealtime(nextUserId)
        setSession(newSession)
        if (event === 'TOKEN_REFRESHED') {
          return
        }
        setUser((prev) =>
          prev?.id === nextUserId && prev?.updated_at === newSession.user.updated_at
            ? prev
            : newSession.user
        )
        if (event === 'USER_UPDATED') {
          scheduleAsyncTask(async () => {
            const userProfile = await fetchProfile(nextUserId, nextUserEmail)
            if (userProfile && isProfileResultStillCurrent(nextUserId, userProfile)) {
              updateProfileIfChanged(userProfile)
            }
          })
        }
        return
      }

      // Account switch: explicitly clear old profile & channel before loading new account
      if (isAccountSwitch) {
        teardownRealtime()
        activeProfileRef.current = null
        setProfile(null)
      }

      // Initial login or account switch: defer Supabase profile query outside auth callback
      activeUserIdRef.current = nextUserId
      setupRealtime(nextUserId)
      setIsLoading(true)

      scheduleAsyncTask(async () => {
        const userProfile = await fetchProfile(nextUserId, nextUserEmail)
        if (!isProfileResultStillCurrent(nextUserId, userProfile)) return
        setSession(newSession)
        setUser(newSession.user)
        updateProfileIfChanged(userProfile)
        setIsLoading(false)
      })
    })

    const handleWindowFocus = async () => {
      if (!supabase || !isMounted) return
      const now = Date.now()
      if (now - lastFocusProfileCheckRef.current < PROFILE_FOCUS_THROTTLE_MS) {
        return
      }
      lastFocusProfileCheckRef.current = now

      try {
        const activeUser = (await supabase.auth.getSession())?.data?.session?.user
        if (!isMounted) return

        if (!activeUser) {
          if (activeUserIdRef.current) {
            clearAuthState()
          }
          return
        }

        // Only refresh profile silently if session user matches active user
        if (activeUserIdRef.current && activeUserIdRef.current !== activeUser.id) {
          return
        }

        setupRealtime(activeUser.id)
        const updated = await fetchProfile(activeUser.id, activeUser.email)
        if (updated && isProfileResultStillCurrent(activeUser.id, updated)) {
          updateProfileIfChanged(updated)
        }
      } catch (err) {
        console.warn('Gagal memeriksa status profil saat jendela aktif:', err)
      }
    }
    window.addEventListener('focus', handleWindowFocus)

    return () => {
      isMounted = false
      for (const timerId of pendingTimers) {
        window.clearTimeout(timerId)
      }
      pendingTimers.clear()
      subscription.unsubscribe()
      window.removeEventListener('focus', handleWindowFocus)
      teardownRealtime()
    }
  }, [fetchProfile, updateProfileIfChanged])

  const signIn = async (email, password, rememberMe = true) => {
    setAuthError('')
    const cleanEmail = email.trim().toLowerCase()

    if (!cleanEmail || !password) {
      const err = new Error('Email dan kata sandi wajib diisi.')
      setAuthError(err.message)
      throw err
    }

    if (!isSupabaseConfigured() || !supabase) {
      const err = new Error('Koneksi ke server Supabase belum terkonfigurasi. Hubungi Administrator sistem.')
      setAuthError(err.message)
      throw err
    }

    if (typeof window !== 'undefined') {
      if (rememberMe) {
        window.sessionStorage.removeItem('cp_session_only')
      } else {
        window.sessionStorage.setItem('cp_session_only', '1')
      }
    }

    setIsLoading(true)

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    })
    if (error) {
      setIsLoading(false)
      setAuthError(error.message)
      throw error
    }

    let loadedProfile = null
    if (data.user) {
      loadedProfile = await fetchProfile(data.user.id, data.user.email)
    }

    setSession(data.session)
    activeUserIdRef.current = data.user?.id || null
    setUser(data.user)
    updateProfileIfChanged(loadedProfile)
    setIsLoading(false)

    void recordAuditEvent({
      action: AUDIT_ACTIONS.LOGIN,
      entityType: ENTITY_TYPES.AUTH,
      entityId: data.user.id,
      actor: {
        id: data.user.id,
        email: data.user.email,
        nama: loadedProfile?.nama || data.user.email?.split('@')[0],
        role: loadedProfile?.role || 'rm',
      },
      details: {
        rememberMe,
        client: 'Web Internal Bank BRI',
      },
    })

    return data
  }

  const signUp = async (email, password, fullName, jenisRm = null) => {
    setAuthError('')
    if (!isSupabaseConfigured() || !supabase) {
      throw new Error('Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di .env.')
    }
    const cleanEmail = email.trim().toLowerCase()
    const userData = {
      full_name: fullName.trim(),
    }
    if (jenisRm) {
      userData.jenis_rm = jenisRm
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: userData,
      },
    })
    if (error) {
      setAuthError(error.message)
      throw error
    }
    return data
  }

  const signOut = async () => {
    try {
      if (user) {
        try {
          await recordAuditEvent({
            action: AUDIT_ACTIONS.LOGOUT,
            entityType: ENTITY_TYPES.AUTH,
            entityId: user.id,
            actor: profile || { id: user.id, email: user.email, role: 'rm' },
          })
        } catch (auditErr) {
          console.warn('Gagal mencatat audit log logout:', auditErr)
        }
      }

      if (supabase) {
        try {
          await supabase.auth.signOut()
        } catch (sbErr) {
          console.warn('Gagal sign out dari Supabase:', sbErr)
        }
      }
    } catch (err) {
      console.error('Error saat proses sign out:', err)
    } finally {
      // Clear all local auth artifacts and tokens
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.removeItem('cp_session_only')
          window.localStorage.removeItem('call-plan-demo-session')
          for (const storage of [window.localStorage, window.sessionStorage]) {
            Object.keys(storage).forEach((key) => {
              if (key.startsWith('sb-') && key.endsWith('-auth-token')) {
                storage.removeItem(key)
              }
            })
          }
        } catch (storageErr) {
          console.warn('Gagal membersihkan storage saat logout:', storageErr)
        }
      }

      setSession(null)
      activeUserIdRef.current = null
      activeProfileRef.current = null
      setUser(null)
      setProfile(null)
      setAuthError('')
    }
  }

  const resetPassword = async (email) => {
    if (!supabase) return
    const cleanEmail = email.trim().toLowerCase()
    const { data, error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    if (error) throw error
    return data
  }

  const value = {
    session,
    user,
    profile,
    role: profile?.role || 'rm',
    jenisRm: profile?.jenis_rm || null,
    status: profile?.status || 'pending',
    isApproved: profile?.status === 'approved' || profile?.role === 'admin',
    isAdmin: profile?.role === 'admin',
    isRM: profile?.role !== 'admin',
    isLoading,
    authError,
    isConfigured: isSupabaseConfigured(),
    signIn,
    signUp,
    signOut,
    resetPassword,
    refreshProfile,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export default AuthProvider
