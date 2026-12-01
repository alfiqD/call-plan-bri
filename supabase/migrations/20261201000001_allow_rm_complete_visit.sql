-- ==============================================================================
-- MIGRATION: Wewenang RM Menetapkan Status Selesai & Pencatatan Riwayat
-- Bank BRI KCP Iskandar Palembang - e-VisitBRI
-- Timestamp: 20261201000001
--
-- Catatan:
-- - Non-destruktif: tidak menghapus tabel, kolom, riwayat kunjungan, maupun follow_ups.
-- - Mengizinkan RM yang approved menetapkan status 'selesai' pada jadwal miliknya sendiri.
-- - Admin tetap dapat memantau dan memperbarui seluruh data.
-- - Menjamin jadwal_history, audit_logs, dan trigger sync_nasabah_visit_monitoring tetap akurat.
-- ==============================================================================

-- 1. Kebijakan RLS INSERT pada public.jadwal_history agar pencatatan riwayat dari RM/Admin valid
DROP POLICY IF EXISTS "jadwal_history_insert_policy" ON public.jadwal_history;
CREATE POLICY "jadwal_history_insert_policy" ON public.jadwal_history
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_user_approved()
        AND changed_by = auth.uid()
        AND (
            public.current_user_role() = 'admin'
            OR EXISTS (
                SELECT 1
                FROM public.jadwal_kunjungans j
                WHERE j.id = jadwal_history.jadwal_id
                  AND j.rm_id = auth.uid()
            )
        )
    );

-- 2. RPC Terpadu: Menetapkan Status Kunjungan Selesai oleh RM (pada jadwal miliknya) atau Admin
CREATE OR REPLACE FUNCTION public.complete_visit_result(
    p_jadwal_id BIGINT,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_profile public.profiles%ROWTYPE;
    v_jadwal public.jadwal_kunjungans%ROWTYPE;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_clean_notes TEXT;
    v_final_notes TEXT;
    v_has_rm_checkin BOOLEAN := false;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Akses ditolak. Pengguna belum login.' USING ERRCODE = '28000';
    END IF;

    SELECT * INTO v_profile
    FROM public.profiles
    WHERE id = v_user_id;

    IF NOT FOUND OR v_profile.status != 'approved' THEN
        RAISE EXCEPTION 'Akun Anda belum disetujui untuk melakukan aktivitas operasional.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_jadwal
    FROM public.jadwal_kunjungans
    WHERE id = p_jadwal_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Jadwal kunjungan #% tidak ditemukan.', p_jadwal_id USING ERRCODE = 'P0002';
    END IF;

    -- Kewenangan ketat: RM hanya boleh mengubah data miliknya sendiri; Admin boleh semua
    IF v_jadwal.rm_id != v_user_id AND v_profile.role != 'admin' THEN
        RAISE EXCEPTION 'Anda tidak memiliki kewenangan untuk menyelesaikan jadwal kunjungan milik RM lain.' USING ERRCODE = '42501';
    END IF;

    IF v_jadwal.status = 'batal' THEN
        RAISE EXCEPTION 'Jadwal yang sudah dibatalkan tidak dapat diubah menjadi Selesai.' USING ERRCODE = '22023';
    END IF;

    v_clean_notes := NULLIF(TRIM(REGEXP_REPLACE(COALESCE(p_notes, ''), '^\[Follow Up\]\s*', '', 'i')), '');
    v_final_notes := COALESCE(
        v_clean_notes,
        NULLIF(TRIM(REGEXP_REPLACE(COALESCE(v_jadwal.catatan_hasil, ''), '^\[Follow Up\]\s*', '', 'i')), ''),
        'Kunjungan dan proses nasabah selesai'
    );

    -- Perbarui status jadwal menjadi selesai (tanpa menghapus riwayat)
    UPDATE public.jadwal_kunjungans
    SET status = 'selesai',
        catatan_hasil = v_final_notes,
        check_in_at = COALESCE(check_in_at, v_now),
        updated_at = v_now
    WHERE id = p_jadwal_id;

    -- Jika pelaksana adalah RM dan belum ada catatan 'check_in' pada jadwal_history,
    -- catat agar sync_nasabah_visit_monitoring dapat menampilkan identitas RM pelaksana.
    IF v_profile.role = 'rm' THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.jadwal_history
            WHERE jadwal_id = p_jadwal_id
              AND action_type = 'check_in'
              AND changed_by = v_user_id
        ) INTO v_has_rm_checkin;

        IF NOT v_has_rm_checkin THEN
            INSERT INTO public.jadwal_history (
                jadwal_id,
                changed_by,
                action_type,
                previous_status,
                new_status,
                notes
            ) VALUES (
                p_jadwal_id,
                v_user_id,
                'check_in',
                v_jadwal.status,
                'selesai',
                v_final_notes
            );
        END IF;
    END IF;

    -- Catat riwayat perubahan status (waktu & pengguna pengubah)
    INSERT INTO public.jadwal_history (
        jadwal_id,
        changed_by,
        action_type,
        previous_status,
        new_status,
        notes
    ) VALUES (
        p_jadwal_id,
        v_user_id,
        'status_change',
        v_jadwal.status,
        'selesai',
        v_final_notes
    );

    -- Catat audit log resmi
    INSERT INTO public.audit_logs (
        actor_id,
        actor_email,
        actor_name,
        actor_role,
        action,
        entity_type,
        entity_id,
        metadata
    ) VALUES (
        v_user_id,
        v_profile.email,
        v_profile.nama,
        COALESCE(v_profile.role, 'rm'),
        'COMPLETE_VISIT',
        'jadwal_kunjungan',
        p_jadwal_id::text,
        jsonb_build_object(
            'previous_status', v_jadwal.status,
            'new_status', 'selesai',
            'notes', v_final_notes,
            'completed_at', v_now
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'message', 'Kunjungan dan proses nasabah berhasil ditandai selesai.',
        'status', 'selesai',
        'completed_at', v_now,
        'completed_by', v_user_id
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.complete_visit_result(BIGINT, TEXT) TO authenticated;

-- 3. Kompatibilitas mundur: perbarui complete_visit_administration agar tidak lagi
--    memblokir RM yang berwenang pada jadwal miliknya sendiri.
CREATE OR REPLACE FUNCTION public.complete_visit_administration(p_jadwal_id BIGINT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN public.complete_visit_result(p_jadwal_id, NULL);
END;
$$;

GRANT EXECUTE ON FUNCTION public.complete_visit_administration(BIGINT) TO authenticated;
