import { useEffect, useState, useCallback, useRef } from 'react'
import { isSupabaseConfigured, supabase } from '../services/supabase'
import { AuthContext } from './authContextInstance'
import { AUDIT_ACTIONS, ENTITY_TYPES, recordAuditEvent } from '../services/auditLog'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const activeProfileFetches = useRef(new Map())
  const activeUserIdRef = useRef(null)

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
    if (updated) setProfile(updated)
    setIsLoading(false)
  }, [fetchProfile, user])

  useEffect(() => {
    let isMounted = true

    if (!isSupabaseConfigured() || !supabase) {
      if (isMounted) setIsLoading(false)
      return undefined
    }

    // Check initial active Supabase session
    supabase.auth.getSession().then(async ({ data: { session: initSession }, error }) => {
      if (!isMounted) return
      if (error) {
        console.error('Gagal membaca sesi Supabase:', error)
        setAuthError(error.message)
      }

      if (initSession?.user) {
        const userProfile = await fetchProfile(initSession.user.id, initSession.user.email)
        if (isMounted) {
          activeUserIdRef.current = initSession.user.id
          setSession(initSession)
          setUser(initSession.user)
          setProfile(userProfile)
          setIsLoading(false)
        }
      } else {
        if (isMounted) {
          activeUserIdRef.current = null
          setSession(null)
          setUser(null)
          setProfile(null)
          setIsLoading(false)
        }
      }
    })

    // Listen for auth state changes from Supabase
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      if (!isMounted) return
      if (newSession?.user) {
        if (event === 'TOKEN_REFRESHED' && activeUserIdRef.current === newSession.user.id) {
          setSession(newSession)
          return
        }
        activeUserIdRef.current = newSession.user.id
        setIsLoading(true)
        const userProfile = await fetchProfile(newSession.user.id, newSession.user.email)
        if (isMounted) {
          setSession(newSession)
          setUser(newSession.user)
          setProfile(userProfile)
          setIsLoading(false)
        }
      } else {
        if (isMounted) {
          activeUserIdRef.current = null
          setSession(null)
          setUser(null)
          setProfile(null)
          setIsLoading(false)
        }
      }
    })

    // Realtime listener for profiles table
    let profileChannel = null
    const setupRealtime = (userId) => {
      if (!userId || !supabase) return
      if (profileChannel) supabase.removeChannel(profileChannel)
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
            if (isMounted && payload.new) {
              setProfile(payload.new)
            }
          }
        )
        .subscribe()
    }

    const handleWindowFocus = async () => {
      if (!supabase) return
      const activeUser = (await supabase.auth.getSession())?.data?.session?.user
      if (activeUser && isMounted) {
        setupRealtime(activeUser.id)
        const updated = await fetchProfile(activeUser.id, activeUser.email)
        if (updated && isMounted) setProfile(updated)
      }
    }
    window.addEventListener('focus', handleWindowFocus)

    return () => {
      isMounted = false
      subscription.unsubscribe()
      window.removeEventListener('focus', handleWindowFocus)
      if (profileChannel) supabase.removeChannel(profileChannel)
    }
  }, [fetchProfile])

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
    setProfile(loadedProfile)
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
