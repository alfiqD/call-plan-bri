-- ==============================================================================
-- MIGRATION: Arsitektur Satu Rangkaian Proses dengan Banyak Pertemuan
-- Bank BRI KCP Iskandar Palembang - e-VisitBRI
-- Timestamp: 20261201000002
--
-- Prinsip:
-- 1. Non-destruktif: tidak menghapus tabel, kolom, atau data existing.
-- 2. Satu pertemuan = satu record jadwal_kunjungans permanen (tidak saling menimpa).
-- 3. Satu rangkaian proses = satu record visit_processes yang menghubungkan
--    banyak pertemuan (meeting_sequence 1, 2, 3, ...) dan agenda follow_ups.
-- 4. Data lama yang hubungannya tidak dapat dipastikan tetap dibiarkan
--    process_id = NULL dan meeting_sequence = NULL (tidak mengarang relasi).
-- 5. Memisahkan timestamp operasional (executed_at, completed_at, completed_by)
--    dari kolom GPS legacy (check_in_at) tanpa menghapus data audit historis.
-- 6. RPC atomik dalam satu transaksi PostgreSQL dengan idempotensi request_id.
-- ==============================================================================

-- 1. TABEL BARU: public.visit_processes
CREATE TABLE IF NOT EXISTS public.visit_processes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nasabah_id BIGINT NOT NULL REFERENCES public.nasabahs(id) ON DELETE RESTRICT,
    rm_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    judul_proses VARCHAR(160) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'aktif'
        CHECK (status IN ('aktif', 'execute', 'selesai', 'batal')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    completed_at TIMESTAMPTZ,
    completed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

COMMENT ON TABLE public.visit_processes IS 'Identitas rangkaian proses kunjungan nasabah yang dapat terdiri dari banyak pertemuan permanen';

CREATE INDEX IF NOT EXISTS idx_visit_processes_nasabah_status
    ON public.visit_processes(nasabah_id, status);
CREATE INDEX IF NOT EXISTS idx_visit_processes_rm_status
    ON public.visit_processes(rm_id, status);
CREATE INDEX IF NOT EXISTS idx_visit_processes_created_at
    ON public.visit_processes(created_at DESC);

-- 2. PERLUASAN ADITIF: public.jadwal_kunjungans
ALTER TABLE public.jadwal_kunjungans
    ADD COLUMN IF NOT EXISTS process_id UUID REFERENCES public.visit_processes(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS meeting_sequence INT,
    ADD COLUMN IF NOT EXISTS executed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS completed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS next_visit_date DATE,
    ADD COLUMN IF NOT EXISTS request_id TEXT;

-- Perbarui constraint status jadwal_kunjungans agar mendukung 'follow_up' secara eksplisit
ALTER TABLE public.jadwal_kunjungans
    DROP CONSTRAINT IF EXISTS jadwal_kunjungans_status_check;

ALTER TABLE public.jadwal_kunjungans
    ADD CONSTRAINT jadwal_kunjungans_status_check
    CHECK (status IN ('pending', 'follow_up', 'execute', 'selesai', 'reschedule', 'tidak_ditemui', 'batal'));

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_constraint
        WHERE conname = 'jadwal_kunjungans_meeting_sequence_check'
          AND conrelid = 'public.jadwal_kunjungans'::pg_catalog.regclass
    ) THEN
        ALTER TABLE public.jadwal_kunjungans
            ADD CONSTRAINT jadwal_kunjungans_meeting_sequence_check
            CHECK (meeting_sequence IS NULL OR meeting_sequence >= 1);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_jadwal_process_id
    ON public.jadwal_kunjungans(process_id, meeting_sequence);

CREATE UNIQUE INDEX IF NOT EXISTS idx_jadwal_process_sequence_unique
    ON public.jadwal_kunjungans(process_id, meeting_sequence)
    WHERE process_id IS NOT NULL AND meeting_sequence IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_jadwal_request_id_unique
    ON public.jadwal_kunjungans(request_id)
    WHERE request_id IS NOT NULL;

-- 3. PERLUASAN ADITIF: public.follow_ups & public.jadwal_history
ALTER TABLE public.follow_ups
    ADD COLUMN IF NOT EXISTS process_id UUID REFERENCES public.visit_processes(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS request_id TEXT;

CREATE INDEX IF NOT EXISTS idx_follow_ups_process_id
    ON public.follow_ups(process_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_follow_ups_request_id_unique
    ON public.follow_ups(request_id)
    WHERE request_id IS NOT NULL;

ALTER TABLE public.jadwal_history
    ADD COLUMN IF NOT EXISTS process_id UUID REFERENCES public.visit_processes(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS request_id TEXT;

CREATE INDEX IF NOT EXISTS idx_jadwal_history_process_id
    ON public.jadwal_history(process_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_jadwal_history_request_id_unique
    ON public.jadwal_history(request_id)
    WHERE request_id IS NOT NULL;

-- 4. PERBARUI CONSTRAINT MONITORING: public.nasabahs
ALTER TABLE public.nasabahs
    DROP CONSTRAINT IF EXISTS nasabahs_latest_visit_status_check;

ALTER TABLE public.nasabahs
    ADD CONSTRAINT nasabahs_latest_visit_status_check
    CHECK (latest_visit_status IN (
        'Belum Ada Jadwal',
        'pending',
        'follow_up',
        'execute',
        'selesai',
        'reschedule',
        'tidak_ditemui',
        'batal'
    ));

-- 5. STRATEGI BACKFILL AMAN (DETERMINISTIK, TANPA MENGARANG RELASI)
-- Data historis dibiarkan process_id = NULL & meeting_sequence = NULL karena
-- tidak dapat dipastikan keterkaitan rangkaian prosesnya.
-- Hanya timestamp operasional yang di-backfill secara aman untuk kompatibilitas laporan.
UPDATE public.jadwal_kunjungans
SET completed_at = COALESCE(completed_at, check_in_at, updated_at, created_at)
WHERE status = 'selesai'
  AND completed_at IS NULL;

UPDATE public.jadwal_kunjungans
SET executed_at = COALESCE(executed_at, check_in_at, updated_at, created_at)
WHERE status = 'execute'
  AND executed_at IS NULL;

-- 6. KEBIJAKAN ROW LEVEL SECURITY (RLS)
ALTER TABLE public.visit_processes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "visit_processes_select_policy" ON public.visit_processes;
CREATE POLICY "visit_processes_select_policy" ON public.visit_processes
    FOR SELECT
    TO authenticated
    USING (
        public.is_user_approved()
        AND (rm_id = auth.uid() OR public.current_user_role() = 'admin')
    );

DROP POLICY IF EXISTS "visit_processes_insert_policy" ON public.visit_processes;
CREATE POLICY "visit_processes_insert_policy" ON public.visit_processes
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_user_approved()
        AND (rm_id = auth.uid() OR public.current_user_role() = 'admin')
    );

DROP POLICY IF EXISTS "visit_processes_update_policy" ON public.visit_processes;
CREATE POLICY "visit_processes_update_policy" ON public.visit_processes
    FOR UPDATE
    TO authenticated
    USING (
        public.is_user_approved()
        AND (rm_id = auth.uid() OR public.current_user_role() = 'admin')
    )
    WITH CHECK (
        public.is_user_approved()
        AND (rm_id = auth.uid() OR public.current_user_role() = 'admin')
    );

-- Tidak ada policy DELETE untuk visit_processes (gunakan status 'batal' / 'selesai').
DROP POLICY IF EXISTS "visit_processes_delete_policy" ON public.visit_processes;

-- Hapus kemampuan hard-delete pada follow_ups agar riwayat follow-up permanen
-- (gunakan pembatalan status = 'Dibatalkan' atau penyelesaian status = 'Selesai').
DROP POLICY IF EXISTS "follow_ups_delete_policy" ON public.follow_ups;

-- Perbaiki RLS jadwal_history: RM dapat membaca riwayat jadwal miliknya sendiri,
-- Admin dapat memantau seluruh riwayat.
DROP POLICY IF EXISTS "jadwal_history_select_policy" ON public.jadwal_history;
CREATE POLICY "jadwal_history_select_policy" ON public.jadwal_history
    FOR SELECT
    TO authenticated
    USING (
        public.is_user_approved()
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

-- 7. RPC ATOMIK 1: MEMBUAT JADWAL PERTEMUAN BARU (OTOMATIS MEMBUAT / MENAUTKAN PROSES)
CREATE OR REPLACE FUNCTION public.create_visit_schedule(
    p_nasabah_id BIGINT,
    p_tanggal DATE,
    p_waktu TIME,
    p_tujuan VARCHAR(120),
    p_prioritas VARCHAR(20) DEFAULT 'normal',
    p_process_id UUID DEFAULT NULL,
    p_rm_id UUID DEFAULT NULL,
    p_request_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_profile public.profiles%ROWTYPE;
    v_target_rm_id UUID;
    v_process public.visit_processes%ROWTYPE;
    v_existing public.jadwal_kunjungans%ROWTYPE;
    v_meeting public.jadwal_kunjungans%ROWTYPE;
    v_next_seq INT := 1;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_clean_priority VARCHAR(20);
    v_clean_tujuan VARCHAR(120);
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Akses ditolak. Pengguna belum login.' USING ERRCODE = '28000';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
    IF NOT FOUND OR v_profile.status != 'approved' THEN
        RAISE EXCEPTION 'Akun Anda belum disetujui untuk melakukan aktivitas operasional.' USING ERRCODE = '42501';
    END IF;

    -- Idempotency guard untuk mencegah duplikasi akibat retry jaringan (tetap verifikasi kepemilikan)
    IF p_request_id IS NOT NULL THEN
        SELECT * INTO v_existing
        FROM public.jadwal_kunjungans
        WHERE request_id = p_request_id;
        IF FOUND THEN
            IF v_existing.rm_id != v_user_id AND v_profile.role != 'admin' THEN
                RAISE EXCEPTION 'Anda tidak berwenang mengakses request jadwal milik RM lain.' USING ERRCODE = '42501';
            END IF;
            SELECT * INTO v_process FROM public.visit_processes WHERE id = v_existing.process_id;
            RETURN jsonb_build_object(
                'success', true,
                'idempotent', true,
                'process', to_jsonb(v_process),
                'meeting', to_jsonb(v_existing)
            );
        END IF;
    END IF;

    IF p_nasabah_id IS NULL OR p_tanggal IS NULL OR p_waktu IS NULL THEN
        RAISE EXCEPTION 'Nasabah, tanggal, dan waktu kunjungan wajib diisi.' USING ERRCODE = '22023';
    END IF;

    v_clean_priority := CASE WHEN LOWER(COALESCE(p_prioritas, 'normal')) = 'tinggi' THEN 'tinggi' ELSE 'normal' END;
    v_clean_tujuan := COALESCE(NULLIF(TRIM(p_tujuan), ''), 'Kunjungan Nasabah');

    IF p_process_id IS NOT NULL THEN
        SELECT * INTO v_process
        FROM public.visit_processes
        WHERE id = p_process_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Rangkaian proses kunjungan tidak ditemukan.' USING ERRCODE = 'P0002';
        END IF;

        IF v_process.rm_id != v_user_id AND v_profile.role != 'admin' THEN
            RAISE EXCEPTION 'Anda tidak berwenang menambah pertemuan pada rangkaian milik RM lain.' USING ERRCODE = '42501';
        END IF;

        IF v_process.status IN ('selesai', 'batal') THEN
            RAISE EXCEPTION 'Rangkaian proses ini sudah selesai atau dibatalkan.' USING ERRCODE = '22023';
        END IF;

        IF v_process.nasabah_id != p_nasabah_id THEN
            RAISE EXCEPTION 'Nasabah tidak sesuai dengan rangkaian proses yang dipilih.' USING ERRCODE = '22023';
        END IF;

        -- Pertahankan kepemilikan RM rangkaian saat Admin menambah pertemuan lanjutan
        v_target_rm_id := v_process.rm_id;

        SELECT COALESCE(MAX(meeting_sequence), 0) + 1
        INTO v_next_seq
        FROM public.jadwal_kunjungans
        WHERE process_id = v_process.id;
    ELSE
        IF v_profile.role = 'admin' AND p_rm_id IS NOT NULL THEN
            v_target_rm_id := p_rm_id;
        ELSE
            v_target_rm_id := v_user_id;
        END IF;
    END IF;

    -- Deteksi bentrok jadwal aktif pada RM yang sama
    IF EXISTS (
        SELECT 1
        FROM public.jadwal_kunjungans j
        WHERE j.rm_id = v_target_rm_id
          AND j.tanggal = p_tanggal
          AND j.waktu = p_waktu
          AND j.status = 'pending'
    ) THEN
        RAISE EXCEPTION 'Peringatan Jadwal Bentrok: RM sudah memiliki agenda aktif pada % pukul %.', p_tanggal, to_char(p_waktu, 'HH24:MI')
            USING ERRCODE = '23505';
    END IF;

    IF p_process_id IS NULL THEN
        INSERT INTO public.visit_processes (
            nasabah_id,
            rm_id,
            judul_proses,
            status,
            started_at,
            created_at,
            updated_at
        ) VALUES (
            p_nasabah_id,
            v_target_rm_id,
            v_clean_tujuan,
            'aktif',
            v_now,
            v_now,
            v_now
        ) RETURNING * INTO v_process;

        v_next_seq := 1;
    END IF;

    INSERT INTO public.jadwal_kunjungans (
        nasabah_id,
        rm_id,
        process_id,
        meeting_sequence,
        tanggal,
        waktu,
        tujuan,
        prioritas,
        status,
        request_id,
        created_at,
        updated_at
    ) VALUES (
        p_nasabah_id,
        v_target_rm_id,
        v_process.id,
        v_next_seq,
        p_tanggal,
        p_waktu,
        v_clean_tujuan,
        v_clean_priority,
        'pending',
        p_request_id,
        v_now,
        v_now
    ) RETURNING * INTO v_meeting;

    INSERT INTO public.jadwal_history (
        jadwal_id,
        process_id,
        changed_by,
        action_type,
        previous_status,
        new_status,
        new_date,
        new_time,
        notes
    ) VALUES (
        v_meeting.id,
        v_process.id,
        v_user_id,
        'meeting_created',
        NULL,
        'pending',
        p_tanggal,
        p_waktu,
        'Pertemuan #' || v_next_seq || ' dijadwalkan: ' || v_clean_tujuan
    );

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
        'CREATE_JADWAL',
        'jadwal_kunjungan',
        v_meeting.id::text,
        jsonb_build_object(
            'process_id', v_process.id,
            'meeting_sequence', v_next_seq,
            'nasabah_id', p_nasabah_id,
            'tanggal', p_tanggal,
            'waktu', p_waktu,
            'tujuan', v_clean_tujuan
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'process', to_jsonb(v_process),
        'meeting', to_jsonb(v_meeting)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_visit_schedule(BIGINT, DATE, TIME, VARCHAR, VARCHAR, UUID, UUID, TEXT) TO authenticated;

-- 8. RPC ATOMIK 2: PENCATATAN HASIL PERTEMUAN & TRANSAKSI MULTI-PERTEMUAN
CREATE OR REPLACE FUNCTION public.record_visit_meeting_outcome(
    p_jadwal_id BIGINT,
    p_outcome TEXT,
    p_notes TEXT DEFAULT NULL,
    p_next_date DATE DEFAULT NULL,
    p_next_time TIME DEFAULT '09:00:00',
    p_follow_up_type VARCHAR(50) DEFAULT 'Pertemuan/Kunjungan Ulang',
    p_request_id TEXT DEFAULT NULL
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
    v_process public.visit_processes%ROWTYPE;
    v_updated_jadwal public.jadwal_kunjungans%ROWTYPE;
    v_next_jadwal public.jadwal_kunjungans%ROWTYPE;
    v_created_fu public.follow_ups%ROWTYPE;
    v_existing_history public.jadwal_history%ROWTYPE;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_outcome TEXT := LOWER(TRIM(COALESCE(p_outcome, '')));
    v_clean_notes TEXT;
    v_next_seq INT;
    v_next_time TIME := COALESCE(p_next_time, '09:00:00'::time);
    v_fu_type VARCHAR(50);
    v_closed_fu_ids BIGINT[] := ARRAY[]::BIGINT[];
    v_has_child_meeting BOOLEAN := false;
    v_has_other_pending BOOLEAN := false;
    v_audit_action VARCHAR(80);
    v_prev_status VARCHAR(30);
    v_had_active_fu BOOLEAN := false;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Akses ditolak. Pengguna belum login.' USING ERRCODE = '28000';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
    IF NOT FOUND OR v_profile.status != 'approved' THEN
        RAISE EXCEPTION 'Akun Anda belum disetujui untuk melakukan aktivitas operasional.' USING ERRCODE = '42501';
    END IF;

    -- Normalisasi nama outcome agar tahan variasi huruf/spasi
    v_outcome := CASE
        WHEN v_outcome IN ('follow_up', 'follow up') THEN 'follow_up'
        WHEN v_outcome = 'execute' THEN 'execute'
        WHEN v_outcome = 'selesai' THEN 'selesai'
        WHEN v_outcome = 'reschedule' THEN 'reschedule'
        WHEN v_outcome IN ('tidak_ditemui', 'tidak ditemui') THEN 'tidak_ditemui'
        WHEN v_outcome IN ('batal', 'dibatalkan') THEN 'batal'
        ELSE ''
    END;

    IF v_outcome = '' THEN
        RAISE EXCEPTION 'Status hasil pertemuan tidak valid.' USING ERRCODE = '22023';
    END IF;

    -- Idempotency guard untuk mencegah duplikasi jadwal/follow-up saat retry jaringan (tetap verifikasi kepemilikan)
    IF p_request_id IS NOT NULL THEN
        SELECT * INTO v_existing_history
        FROM public.jadwal_history
        WHERE request_id = p_request_id;
        IF FOUND THEN
            SELECT * INTO v_updated_jadwal FROM public.jadwal_kunjungans WHERE id = v_existing_history.jadwal_id;
            IF v_updated_jadwal.rm_id != v_user_id AND v_profile.role != 'admin' THEN
                RAISE EXCEPTION 'Anda tidak berwenang mengakses request pertemuan milik RM lain.' USING ERRCODE = '42501';
            END IF;
            SELECT * INTO v_process FROM public.visit_processes WHERE id = v_updated_jadwal.process_id;
            SELECT * INTO v_next_jadwal
            FROM public.jadwal_kunjungans
            WHERE request_id = p_request_id || ':next';
            SELECT * INTO v_created_fu
            FROM public.follow_ups
            WHERE request_id = p_request_id || ':fu';

            RETURN jsonb_build_object(
                'success', true,
                'idempotent', true,
                'process', to_jsonb(v_process),
                'current_meeting', to_jsonb(v_updated_jadwal),
                'next_meeting', CASE WHEN v_next_jadwal.id IS NOT NULL THEN to_jsonb(v_next_jadwal) ELSE NULL END,
                'created_follow_up', CASE WHEN v_created_fu.id IS NOT NULL THEN to_jsonb(v_created_fu) ELSE NULL END,
                'closed_follow_up_ids', to_jsonb(ARRAY[]::BIGINT[])
            );
        END IF;
    END IF;

    -- Kunci baris jadwal saat ini
    SELECT * INTO v_jadwal
    FROM public.jadwal_kunjungans
    WHERE id = p_jadwal_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Jadwal kunjungan #% tidak ditemukan.', p_jadwal_id USING ERRCODE = 'P0002';
    END IF;

    -- Validasi kepemilikan RM / kewenangan Admin
    IF v_jadwal.rm_id != v_user_id AND v_profile.role != 'admin' THEN
        RAISE EXCEPTION 'Anda tidak memiliki kewenangan untuk mengubah jadwal kunjungan milik RM lain.' USING ERRCODE = '42501';
    END IF;

    v_prev_status := v_jadwal.status;

    -- Validasi transisi status: pertemuan yang sudah final tidak boleh ditimpa
    IF v_jadwal.status IN ('selesai', 'batal') THEN
        RAISE EXCEPTION 'Pertemuan ini sudah berstatus % dan tidak dapat diubah lagi.', v_jadwal.status USING ERRCODE = '22023';
    END IF;

    IF v_jadwal.status IN ('follow_up', 'tidak_ditemui') THEN
        RAISE EXCEPTION 'Hasil pertemuan ini sudah tercatat (%). Lanjutkan pembaruan melalui jadwal pertemuan berikutnya agar riwayat tidak tertimpa.', v_jadwal.status
            USING ERRCODE = '22023';
    END IF;

    -- Bootstrap deterministik visit_processes untuk data legacy yang belum memiliki process_id
    IF v_jadwal.process_id IS NULL THEN
        INSERT INTO public.visit_processes (
            nasabah_id,
            rm_id,
            judul_proses,
            status,
            started_at,
            created_at,
            updated_at
        ) VALUES (
            v_jadwal.nasabah_id,
            v_jadwal.rm_id,
            COALESCE(NULLIF(TRIM(v_jadwal.tujuan), ''), 'Kunjungan Nasabah'),
            CASE WHEN v_jadwal.status = 'execute' THEN 'execute' ELSE 'aktif' END,
            COALESCE(v_jadwal.created_at, v_now),
            COALESCE(v_jadwal.created_at, v_now),
            v_now
        ) RETURNING * INTO v_process;

        UPDATE public.jadwal_kunjungans
        SET process_id = v_process.id,
            meeting_sequence = COALESCE(meeting_sequence, 1)
        WHERE id = v_jadwal.id
        RETURNING * INTO v_jadwal;

        -- Tautkan hanya follow_ups yang secara eksplisit mereferensikan jadwal ini
        UPDATE public.follow_ups
        SET process_id = v_process.id
        WHERE jadwal_kunjungan_id = v_jadwal.id
          AND process_id IS NULL;
    ELSE
        SELECT * INTO v_process
        FROM public.visit_processes
        WHERE id = v_jadwal.process_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Rangkaian proses terkait tidak ditemukan.' USING ERRCODE = 'P0002';
        END IF;

        IF v_process.status IN ('selesai', 'batal') THEN
            RAISE EXCEPTION 'Rangkaian proses nasabah ini sudah ditutup (%).', v_process.status USING ERRCODE = '22023';
        END IF;
    END IF;

    -- Jika pertemuan saat ini adalah 'execute' atau 'reschedule', cek apakah sudah memiliki pertemuan lanjutan
    IF v_jadwal.status IN ('execute', 'reschedule') THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.jadwal_kunjungans
            WHERE process_id = v_process.id
              AND meeting_sequence > COALESCE(v_jadwal.meeting_sequence, 1)
        ) INTO v_has_child_meeting;

        IF v_has_child_meeting THEN
            RAISE EXCEPTION 'Pertemuan % ini sudah memiliki jadwal pertemuan lanjutan. Perbarui hasil pada pertemuan lanjutan tersebut agar catatan tidak tertimpa.', v_jadwal.status
                USING ERRCODE = '22023';
        END IF;
    END IF;

    -- Validasi tanggal berikutnya bila wajib
    IF v_outcome IN ('follow_up', 'reschedule') AND p_next_date IS NULL THEN
        RAISE EXCEPTION 'Tanggal pertemuan berikutnya wajib ditentukan untuk status %.', v_outcome USING ERRCODE = '22023';
    END IF;

    -- Validasi jenis tindak lanjut sesuai constraint follow_ups
    v_fu_type := CASE
        WHEN p_follow_up_type IN (
            'Telepon', 'WhatsApp', 'Pertemuan/Kunjungan Ulang',
            'Melengkapi Dokumen', 'Penawaran Produk', 'Lainnya'
        ) THEN p_follow_up_type
        ELSE 'Pertemuan/Kunjungan Ulang'
    END;

    v_clean_notes := NULLIF(TRIM(REGEXP_REPLACE(COALESCE(p_notes, ''), '^\[Follow Up\]\s*', '', 'i')), '');

    -- Cek bentrok jadwal jika akan membuat jadwal pertemuan berikutnya
    IF p_next_date IS NOT NULL AND v_outcome IN ('follow_up', 'execute', 'reschedule', 'tidak_ditemui') THEN
        IF EXISTS (
            SELECT 1
            FROM public.jadwal_kunjungans j
            WHERE j.rm_id = v_jadwal.rm_id
              AND j.tanggal = p_next_date
              AND j.waktu = v_next_time
              AND j.status = 'pending'
              AND j.id != v_jadwal.id
        ) THEN
            RAISE EXCEPTION 'Peringatan Jadwal Bentrok: RM sudah memiliki agenda aktif pada % pukul %.', p_next_date, to_char(v_next_time, 'HH24:MI')
                USING ERRCODE = '23505';
        END IF;
    END IF;

    -- Hitung nomor urut pertemuan berikutnya dalam rangkaian ini
    SELECT COALESCE(MAX(meeting_sequence), 0) + 1
    INTO v_next_seq
    FROM public.jadwal_kunjungans
    WHERE process_id = v_process.id;

    -- Cek apakah pertemuan saat ini sebelumnya memiliki follow-up aktif
    SELECT EXISTS (
        SELECT 1
        FROM public.follow_ups
        WHERE jadwal_kunjungan_id = v_jadwal.id
          AND status = 'Belum Dilakukan'
    ) INTO v_had_active_fu;

    -- =========================================================================
    -- EKSEKUSI PER OUTCOME (TIDAK MENIMPA TANGGAL/CATATAN PERTEMUAN SEBELUMNYA)
    -- =========================================================================

    IF v_outcome = 'follow_up' THEN
        v_clean_notes := COALESCE(v_clean_notes, 'Pertemuan terlaksana, dilanjutkan agenda Follow Up berikutnya');

        -- 1. Simpan hasil permanen pertemuan saat ini (tanggal tetap pada tanggal pertemuan ini!)
        UPDATE public.jadwal_kunjungans
        SET status = 'follow_up',
            catatan_hasil = v_clean_notes,
            next_visit_date = p_next_date,
            completed_at = v_now,
            completed_by = v_user_id,
            updated_at = v_now
        WHERE id = v_jadwal.id
        RETURNING * INTO v_updated_jadwal;

        -- 2. Tutup agenda follow-up aktif untuk pertemuan saat ini agar tidak overdue palsu
        WITH closed AS (
            UPDATE public.follow_ups
            SET status = 'Selesai',
                hasil_tindak_lanjut = v_clean_notes,
                completed_at = v_now,
                updated_at = v_now
            WHERE jadwal_kunjungan_id = v_jadwal.id
              AND status = 'Belum Dilakukan'
            RETURNING id
        )
        SELECT COALESCE(array_agg(id), ARRAY[]::BIGINT[]) INTO v_closed_fu_ids FROM closed;

        -- 3. Buat record jadwal pertemuan berikutnya sebagai baris BARU
        INSERT INTO public.jadwal_kunjungans (
            nasabah_id,
            rm_id,
            process_id,
            meeting_sequence,
            tanggal,
            waktu,
            tujuan,
            prioritas,
            status,
            request_id,
            created_at,
            updated_at
        ) VALUES (
            v_jadwal.nasabah_id,
            v_jadwal.rm_id,
            v_process.id,
            v_next_seq,
            p_next_date,
            v_next_time,
            v_jadwal.tujuan,
            v_jadwal.prioritas,
            'pending',
            CASE WHEN p_request_id IS NOT NULL THEN p_request_id || ':next' ELSE NULL END,
            v_now,
            v_now
        ) RETURNING * INTO v_next_jadwal;

        -- 4. Buat agenda Follow Up baru yang tertaut ke pertemuan berikutnya & rangkaian proses ini
        INSERT INTO public.follow_ups (
            nasabah_id,
            jadwal_kunjungan_id,
            process_id,
            rm_id,
            tanggal_follow_up,
            waktu_follow_up,
            jenis_tindak_lanjut,
            catatan,
            prioritas,
            status,
            request_id,
            created_at,
            updated_at
        ) VALUES (
            v_jadwal.nasabah_id,
            v_next_jadwal.id,
            v_process.id,
            v_jadwal.rm_id,
            p_next_date,
            v_next_time,
            v_fu_type,
            v_clean_notes,
            CASE WHEN v_jadwal.prioritas = 'tinggi' THEN 'Tinggi' ELSE 'Normal' END,
            'Belum Dilakukan',
            CASE WHEN p_request_id IS NOT NULL THEN p_request_id || ':fu' ELSE NULL END,
            v_now,
            v_now
        ) RETURNING * INTO v_created_fu;

        UPDATE public.visit_processes
        SET updated_at = v_now
        WHERE id = v_process.id
        RETURNING * INTO v_process;

        v_audit_action := 'CREATE_FOLLOW_UP';

    ELSIF v_outcome = 'execute' THEN
        v_clean_notes := COALESCE(v_clean_notes, 'Nasabah sepakat, proses sedang berjalan (Execute)');

        -- 1. Simpan hasil Execute secara permanen dengan timestamp executed_at (BUKAN check_in_at!)
        UPDATE public.jadwal_kunjungans
        SET status = 'execute',
            catatan_hasil = v_clean_notes,
            executed_at = COALESCE(executed_at, v_now),
            next_visit_date = p_next_date,
            updated_at = v_now
        WHERE id = v_jadwal.id
        RETURNING * INTO v_updated_jadwal;

        -- 2. Tutup agenda follow-up aktif untuk pertemuan saat ini agar tidak menjadi overdue palsu
        WITH closed AS (
            UPDATE public.follow_ups
            SET status = 'Selesai',
                hasil_tindak_lanjut = v_clean_notes,
                completed_at = v_now,
                updated_at = v_now
            WHERE jadwal_kunjungan_id = v_jadwal.id
              AND status = 'Belum Dilakukan'
            RETURNING id
        )
        SELECT COALESCE(array_agg(id), ARRAY[]::BIGINT[]) INTO v_closed_fu_ids FROM closed;

        -- 3. Rangkaian proses berstatus 'execute' (belum ditutup/belum selesai)
        UPDATE public.visit_processes
        SET status = 'execute',
            updated_at = v_now
        WHERE id = v_process.id
        RETURNING * INTO v_process;

        -- 4. Jika RM menentukan jadwal lanjutan (misal 21 Desember), buat record pertemuan baru + follow-up
        IF p_next_date IS NOT NULL THEN
            INSERT INTO public.jadwal_kunjungans (
                nasabah_id,
                rm_id,
                process_id,
                meeting_sequence,
                tanggal,
                waktu,
                tujuan,
                prioritas,
                status,
                request_id,
                created_at,
                updated_at
            ) VALUES (
                v_jadwal.nasabah_id,
                v_jadwal.rm_id,
                v_process.id,
                v_next_seq,
                p_next_date,
                v_next_time,
                v_jadwal.tujuan,
                v_jadwal.prioritas,
                'pending',
                CASE WHEN p_request_id IS NOT NULL THEN p_request_id || ':next' ELSE NULL END,
                v_now,
                v_now
            ) RETURNING * INTO v_next_jadwal;

            INSERT INTO public.follow_ups (
                nasabah_id,
                jadwal_kunjungan_id,
                process_id,
                rm_id,
                tanggal_follow_up,
                waktu_follow_up,
                jenis_tindak_lanjut,
                catatan,
                prioritas,
                status,
                request_id,
                created_at,
                updated_at
            ) VALUES (
                v_jadwal.nasabah_id,
                v_next_jadwal.id,
                v_process.id,
                v_jadwal.rm_id,
                p_next_date,
                v_next_time,
                v_fu_type,
                v_clean_notes,
                CASE WHEN v_jadwal.prioritas = 'tinggi' THEN 'Tinggi' ELSE 'Normal' END,
                'Belum Dilakukan',
                CASE WHEN p_request_id IS NOT NULL THEN p_request_id || ':fu' ELSE NULL END,
                v_now,
                v_now
            ) RETURNING * INTO v_created_fu;
        END IF;

        v_audit_action := 'EXECUTE_VISIT';

    ELSIF v_outcome = 'reschedule' THEN
        v_clean_notes := COALESCE(v_clean_notes, 'Nasabah berhalangan, jadwal pertemuan diatur ulang');

        -- 1. Pertahankan record pertemuan lama sebagai status 'reschedule' (tanggal lama tetap terekam!)
        UPDATE public.jadwal_kunjungans
        SET status = 'reschedule',
            catatan_hasil = v_clean_notes,
            next_visit_date = p_next_date,
            updated_at = v_now
        WHERE id = v_jadwal.id
        RETURNING * INTO v_updated_jadwal;

        -- 2. Batalkan follow-up aktif milik jadwal lama (karena pertemuan belum terlaksana)
        WITH closed AS (
            UPDATE public.follow_ups
            SET status = 'Dibatalkan',
                hasil_tindak_lanjut = v_clean_notes,
                updated_at = v_now
            WHERE jadwal_kunjungan_id = v_jadwal.id
              AND status = 'Belum Dilakukan'
            RETURNING id
        )
        SELECT COALESCE(array_agg(id), ARRAY[]::BIGINT[]) INTO v_closed_fu_ids FROM closed;

        -- 3. Buat record jadwal pertemuan baru pada tanggal & jam baru
        INSERT INTO public.jadwal_kunjungans (
            nasabah_id,
            rm_id,
            process_id,
            meeting_sequence,
            tanggal,
            waktu,
            tujuan,
            prioritas,
            status,
            request_id,
            created_at,
            updated_at
        ) VALUES (
            v_jadwal.nasabah_id,
            v_jadwal.rm_id,
            v_process.id,
            v_next_seq,
            p_next_date,
            v_next_time,
            v_jadwal.tujuan,
            v_jadwal.prioritas,
            'pending',
            CASE WHEN p_request_id IS NOT NULL THEN p_request_id || ':next' ELSE NULL END,
            v_now,
            v_now
        ) RETURNING * INTO v_next_jadwal;

        -- Jika pertemuan lama merupakan agenda Follow Up aktif, pindahkan pengingat aktif ke jadwal baru
        IF v_had_active_fu THEN
            INSERT INTO public.follow_ups (
                nasabah_id,
                jadwal_kunjungan_id,
                process_id,
                rm_id,
                tanggal_follow_up,
                waktu_follow_up,
                jenis_tindak_lanjut,
                catatan,
                prioritas,
                status,
                request_id,
                created_at,
                updated_at
            ) VALUES (
                v_jadwal.nasabah_id,
                v_next_jadwal.id,
                v_process.id,
                v_jadwal.rm_id,
                p_next_date,
                v_next_time,
                v_fu_type,
                v_clean_notes,
                CASE WHEN v_jadwal.prioritas = 'tinggi' THEN 'Tinggi' ELSE 'Normal' END,
                'Belum Dilakukan',
                CASE WHEN p_request_id IS NOT NULL THEN p_request_id || ':fu' ELSE NULL END,
                v_now,
                v_now
            ) RETURNING * INTO v_created_fu;
        END IF;

        UPDATE public.visit_processes
        SET updated_at = v_now
        WHERE id = v_process.id
        RETURNING * INTO v_process;

        v_audit_action := 'RESCHEDULE_VISIT';

    ELSIF v_outcome = 'tidak_ditemui' THEN
        v_clean_notes := COALESCE(v_clean_notes, 'Nasabah tidak dapat ditemui di lokasi');

        UPDATE public.jadwal_kunjungans
        SET status = 'tidak_ditemui',
            catatan_hasil = v_clean_notes,
            next_visit_date = p_next_date,
            completed_at = v_now,
            completed_by = v_user_id,
            updated_at = v_now
        WHERE id = v_jadwal.id
        RETURNING * INTO v_updated_jadwal;

        WITH closed AS (
            UPDATE public.follow_ups
            SET status = 'Selesai',
                hasil_tindak_lanjut = v_clean_notes,
                completed_at = v_now,
                updated_at = v_now
            WHERE jadwal_kunjungan_id = v_jadwal.id
              AND status = 'Belum Dilakukan'
            RETURNING id
        )
        SELECT COALESCE(array_agg(id), ARRAY[]::BIGINT[]) INTO v_closed_fu_ids FROM closed;

        IF p_next_date IS NOT NULL THEN
            INSERT INTO public.jadwal_kunjungans (
                nasabah_id,
                rm_id,
                process_id,
                meeting_sequence,
                tanggal,
                waktu,
                tujuan,
                prioritas,
                status,
                request_id,
                created_at,
                updated_at
            ) VALUES (
                v_jadwal.nasabah_id,
                v_jadwal.rm_id,
                v_process.id,
                v_next_seq,
                p_next_date,
                v_next_time,
                v_jadwal.tujuan,
                v_jadwal.prioritas,
                'pending',
                CASE WHEN p_request_id IS NOT NULL THEN p_request_id || ':next' ELSE NULL END,
                v_now,
                v_now
            ) RETURNING * INTO v_next_jadwal;
        END IF;

        UPDATE public.visit_processes
        SET updated_at = v_now
        WHERE id = v_process.id
        RETURNING * INTO v_process;

        v_audit_action := 'UNMET_VISIT';

    ELSIF v_outcome = 'batal' THEN
        v_clean_notes := COALESCE(v_clean_notes, 'Kunjungan dibatalkan');

        UPDATE public.jadwal_kunjungans
        SET status = 'batal',
            catatan_hasil = v_clean_notes,
            completed_at = v_now,
            completed_by = v_user_id,
            updated_at = v_now
        WHERE id = v_jadwal.id
        RETURNING * INTO v_updated_jadwal;

        WITH closed AS (
            UPDATE public.follow_ups
            SET status = 'Dibatalkan',
                hasil_tindak_lanjut = v_clean_notes,
                updated_at = v_now
            WHERE jadwal_kunjungan_id = v_jadwal.id
              AND status = 'Belum Dilakukan'
            RETURNING id
        )
        SELECT COALESCE(array_agg(id), ARRAY[]::BIGINT[]) INTO v_closed_fu_ids FROM closed;

        SELECT EXISTS (
            SELECT 1
            FROM public.jadwal_kunjungans
            WHERE process_id = v_process.id
              AND id != v_jadwal.id
              AND status = 'pending'
        ) INTO v_has_other_pending;

        IF NOT v_has_other_pending THEN
            UPDATE public.visit_processes
            SET status = 'batal',
                completed_at = v_now,
                completed_by = v_user_id,
                updated_at = v_now
            WHERE id = v_process.id
            RETURNING * INTO v_process;
        ELSE
            UPDATE public.visit_processes
            SET updated_at = v_now
            WHERE id = v_process.id
            RETURNING * INTO v_process;
        END IF;

        v_audit_action := 'CANCEL_VISIT';

    ELSIF v_outcome = 'selesai' THEN
        v_clean_notes := COALESCE(
            v_clean_notes,
            NULLIF(TRIM(REGEXP_REPLACE(COALESCE(v_jadwal.catatan_hasil, ''), '^\[Follow Up\]\s*', '', 'i')), ''),
            'Seluruh proses kunjungan nasabah selesai'
        );

        -- 1. Tandai pertemuan terakhir selesai dengan completed_at & completed_by resmi
        UPDATE public.jadwal_kunjungans
        SET status = 'selesai',
            catatan_hasil = v_clean_notes,
            completed_at = v_now,
            completed_by = v_user_id,
            updated_at = v_now
        WHERE id = v_jadwal.id
        RETURNING * INTO v_updated_jadwal;

        -- 2. Tutup rangkaian proses INI SAJA (tidak menutup rangkaian lain nasabah yang sama!)
        UPDATE public.visit_processes
        SET status = 'selesai',
            completed_at = v_now,
            completed_by = v_user_id,
            updated_at = v_now
        WHERE id = v_process.id
        RETURNING * INTO v_process;

        -- 3. Keluarkan seluruh agenda Follow Up aktif milik rangkaian proses INI SAJA dari daftar aktif
        --    tanpa menghapus riwayat Follow Up!
        WITH closed AS (
            UPDATE public.follow_ups
            SET status = 'Selesai',
                hasil_tindak_lanjut = COALESCE(NULLIF(TRIM(hasil_tindak_lanjut), ''), v_clean_notes),
                completed_at = COALESCE(completed_at, v_now),
                updated_at = v_now
            WHERE status = 'Belum Dilakukan'
              AND (
                  process_id = v_process.id
                  OR jadwal_kunjungan_id = v_jadwal.id
              )
            RETURNING id
        )
        SELECT COALESCE(array_agg(id), ARRAY[]::BIGINT[]) INTO v_closed_fu_ids FROM closed;

        v_audit_action := 'COMPLETE_VISIT';
    END IF;

    -- Catat riwayat perubahan pada jadwal_history
    INSERT INTO public.jadwal_history (
        jadwal_id,
        process_id,
        changed_by,
        action_type,
        previous_status,
        new_status,
        previous_date,
        new_date,
        previous_time,
        new_time,
        notes,
        request_id
    ) VALUES (
        v_jadwal.id,
        v_process.id,
        v_user_id,
        CASE WHEN v_outcome = 'reschedule' THEN 'reschedule' ELSE 'outcome_recorded' END,
        v_prev_status,
        v_outcome,
        v_jadwal.tanggal,
        COALESCE(p_next_date, v_jadwal.tanggal),
        v_jadwal.waktu,
        COALESCE(p_next_time, v_jadwal.waktu),
        v_clean_notes,
        p_request_id
    );

    -- Jika pertemuan baru dibuat, catat pula jejak penciptaannya pada jadwal_history
    IF v_next_jadwal.id IS NOT NULL THEN
        INSERT INTO public.jadwal_history (
            jadwal_id,
            process_id,
            changed_by,
            action_type,
            previous_status,
            new_status,
            new_date,
            new_time,
            notes
        ) VALUES (
            v_next_jadwal.id,
            v_process.id,
            v_user_id,
            'meeting_created',
            NULL,
            'pending',
            v_next_jadwal.tanggal,
            v_next_jadwal.waktu,
            'Pertemuan #' || v_next_jadwal.meeting_sequence || ' dibuat otomatis dari hasil ' || v_outcome
        );
    END IF;

    -- Catat SATU entri audit log atomik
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
        v_audit_action,
        'jadwal_kunjungan',
        v_jadwal.id::text,
        jsonb_build_object(
            'process_id', v_process.id,
            'process_status', v_process.status,
            'meeting_sequence', v_updated_jadwal.meeting_sequence,
            'previous_status', v_prev_status,
            'new_status', v_outcome,
            'notes', v_clean_notes,
            'next_meeting_id', v_next_jadwal.id,
            'next_date', p_next_date,
            'closed_follow_up_ids', to_jsonb(v_closed_fu_ids),
            'completed_at', v_updated_jadwal.completed_at,
            'executed_at', v_updated_jadwal.executed_at
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'process', to_jsonb(v_process),
        'current_meeting', to_jsonb(v_updated_jadwal),
        'next_meeting', CASE WHEN v_next_jadwal.id IS NOT NULL THEN to_jsonb(v_next_jadwal) ELSE NULL END,
        'created_follow_up', CASE WHEN v_created_fu.id IS NOT NULL THEN to_jsonb(v_created_fu) ELSE NULL END,
        'closed_follow_up_ids', to_jsonb(v_closed_fu_ids)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_visit_meeting_outcome(BIGINT, TEXT, TEXT, DATE, TIME, VARCHAR, TEXT) TO authenticated;

-- 9. KOMPATIBILITAS MUNDUR RPC SELESAI
CREATE OR REPLACE FUNCTION public.complete_visit_result(
    p_jadwal_id BIGINT,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN public.record_visit_meeting_outcome(
        p_jadwal_id,
        'selesai',
        p_notes,
        NULL,
        NULL,
        NULL,
        NULL
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.complete_visit_result(BIGINT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_visit_administration(p_jadwal_id BIGINT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN public.record_visit_meeting_outcome(
        p_jadwal_id,
        'selesai',
        NULL,
        NULL,
        NULL,
        NULL,
        NULL
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.complete_visit_administration(BIGINT) TO authenticated;

-- 10. PERBARUI TRIGGER MONITORING NASABAH (BEBAS DARI SEMANTIK GPS CHECK-IN)
CREATE OR REPLACE FUNCTION public.sync_nasabah_visit_monitoring(p_nasabah_id BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_target_jadwal public.jadwal_kunjungans%ROWTYPE;
    v_target_process public.visit_processes%ROWTYPE;
    v_effective_status VARCHAR(30);
    v_rm_pelaksana_id UUID := NULL;
    v_status_changed_by UUID := NULL;
    v_status_updated_at TIMESTAMPTZ := NULL;
    v_visit_date DATE := NULL;
    v_today DATE := (pg_catalog.timezone('Asia/Jakarta', pg_catalog.now()))::pg_catalog.date;
BEGIN
    IF p_nasabah_id IS NULL THEN
        RETURN;
    END IF;

    PERFORM 1 FROM public.nasabahs WHERE id = p_nasabah_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    -- Evaluasi jadwal paling representatif sesuai siklus hidup multi-pertemuan
    SELECT j.* INTO v_target_jadwal
    FROM public.jadwal_kunjungans j
    LEFT JOIN public.visit_processes vp ON vp.id = j.process_id
    WHERE j.nasabah_id = p_nasabah_id
    ORDER BY
        CASE
            -- 1. Rangkaian aktif dalam status Execute mendapat prioritas tertinggi
            WHEN COALESCE(vp.status, '') = 'execute' OR (j.process_id IS NULL AND j.status = 'execute') THEN 1
            -- 2. Agenda pertemuan terjadwal aktif (hari ini atau mendatang)
            WHEN j.status = 'pending' AND j.tanggal >= v_today THEN 2
            -- 3. Pertemuan Follow Up / Reschedule yang masih berada di proses aktif
            WHEN j.status IN ('follow_up', 'reschedule') AND COALESCE(vp.status, 'aktif') = 'aktif' THEN 3
            -- 4. Hasil selesai / tidak ditemui terbaru
            WHEN j.status IN ('selesai', 'tidak_ditemui') THEN 4
            -- 5. Agenda pending terlewat
            WHEN j.status = 'pending' AND j.tanggal < v_today THEN 5
            WHEN j.status = 'batal' THEN 6
            ELSE 7
        END ASC,
        COALESCE(j.completed_at, j.executed_at, j.updated_at, j.created_at) DESC NULLS LAST,
        j.tanggal DESC,
        j.waktu DESC,
        j.id DESC
    LIMIT 1;

    IF NOT FOUND THEN
        UPDATE public.nasabahs
        SET latest_visit_status = 'Belum Ada Jadwal',
            latest_visit_rm_id = NULL,
            latest_visit_date = NULL,
            latest_status_changed_by = NULL,
            latest_status_updated_at = NULL
        WHERE id = p_nasabah_id;
        RETURN;
    END IF;

    v_effective_status := v_target_jadwal.status;

    -- Jika jadwal terhubung ke rangkaian proses aktif, refleksikan tahap rangkaian:
    -- - proses 'execute' -> tampilkan 'execute' meski pertemuan lanjutan berstatus 'pending'
    -- - proses 'aktif' dengan meeting_sequence > 1 -> tampilkan 'follow_up' jika pertemuan sebelumnya follow_up
    IF v_target_jadwal.process_id IS NOT NULL THEN
        SELECT * INTO v_target_process
        FROM public.visit_processes
        WHERE id = v_target_jadwal.process_id;

        IF FOUND THEN
            IF v_target_process.status = 'execute' THEN
                v_effective_status := 'execute';
            ELSIF v_target_process.status = 'selesai' THEN
                v_effective_status := 'selesai';
            ELSIF v_target_process.status = 'aktif' AND v_target_jadwal.status = 'pending' THEN
                IF EXISTS (
                    SELECT 1
                    FROM public.jadwal_kunjungans prev
                    WHERE prev.process_id = v_target_process.id
                      AND prev.status = 'follow_up'
                ) THEN
                    v_effective_status := 'follow_up';
                END IF;
            END IF;
        END IF;
    END IF;

    -- Identitas RM pelaksana diambil dari profil RM pemilik jadwal (tanpa ketergantungan GPS check-in)
    SELECT p.id INTO v_rm_pelaksana_id
    FROM public.profiles p
    WHERE p.id = v_target_jadwal.rm_id
      AND p.role = 'rm';

    -- Aktor & waktu perubahan status terakhir (prioritas kolom operasional, lalu jadwal_history)
    v_status_changed_by := v_target_jadwal.completed_by;
    v_status_updated_at := COALESCE(v_target_jadwal.completed_at, v_target_jadwal.executed_at);

    IF v_status_changed_by IS NULL OR v_status_updated_at IS NULL THEN
        SELECT h.changed_by, h.created_at
        INTO v_status_changed_by, v_status_updated_at
        FROM public.jadwal_history h
        WHERE h.jadwal_id = v_target_jadwal.id
        ORDER BY h.created_at DESC, h.id DESC
        LIMIT 1;
    END IF;

    IF v_status_changed_by IS NULL THEN
        v_status_changed_by := v_target_jadwal.rm_id;
    END IF;

    IF v_status_updated_at IS NULL THEN
        v_status_updated_at := COALESCE(v_target_jadwal.updated_at, v_target_jadwal.created_at);
    END IF;

    -- Tanggal kunjungan: utamakan tanggal penyelesaian/pelaksanaan resmi, fallback ke tanggal jadwal
    IF v_target_jadwal.completed_at IS NOT NULL THEN
        v_visit_date := (pg_catalog.timezone('Asia/Jakarta', v_target_jadwal.completed_at))::pg_catalog.date;
    ELSIF v_target_jadwal.executed_at IS NOT NULL THEN
        v_visit_date := (pg_catalog.timezone('Asia/Jakarta', v_target_jadwal.executed_at))::pg_catalog.date;
    ELSE
        v_visit_date := v_target_jadwal.tanggal;
    END IF;

    UPDATE public.nasabahs
    SET latest_visit_status = v_effective_status,
        latest_visit_rm_id = v_rm_pelaksana_id,
        latest_visit_date = v_visit_date,
        latest_status_changed_by = v_status_changed_by,
        latest_status_updated_at = v_status_updated_at
    WHERE id = p_nasabah_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_nasabah_visit_monitoring(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_nasabah_visit_monitoring(BIGINT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_nasabah_visit_monitoring(BIGINT) TO postgres, service_role;

-- Perbarui trigger function agar ikut memantau kolom executed_at, completed_at, process_id
CREATE OR REPLACE FUNCTION public.trg_nasabah_visit_monitoring_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM public.sync_nasabah_visit_monitoring(OLD.nasabah_id);
        RETURN OLD;
    ELSIF TG_OP = 'INSERT' THEN
        PERFORM public.sync_nasabah_visit_monitoring(NEW.nasabah_id);
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.nasabah_id IS DISTINCT FROM NEW.nasabah_id THEN
            IF OLD.nasabah_id < NEW.nasabah_id THEN
                PERFORM public.sync_nasabah_visit_monitoring(OLD.nasabah_id);
                PERFORM public.sync_nasabah_visit_monitoring(NEW.nasabah_id);
            ELSE
                PERFORM public.sync_nasabah_visit_monitoring(NEW.nasabah_id);
                PERFORM public.sync_nasabah_visit_monitoring(OLD.nasabah_id);
            END IF;
        ELSE
            IF OLD.status IS DISTINCT FROM NEW.status
               OR OLD.tanggal IS DISTINCT FROM NEW.tanggal
               OR OLD.waktu IS DISTINCT FROM NEW.waktu
               OR OLD.executed_at IS DISTINCT FROM NEW.executed_at
               OR OLD.completed_at IS DISTINCT FROM NEW.completed_at
               OR OLD.process_id IS DISTINCT FROM NEW.process_id
               OR OLD.rm_id IS DISTINCT FROM NEW.rm_id
            THEN
                PERFORM public.sync_nasabah_visit_monitoring(NEW.nasabah_id);
            END IF;
        END IF;
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$;

-- Trigger juga pada public.visit_processes saat status rangkaian berubah
CREATE OR REPLACE FUNCTION public.trg_visit_process_sync_monitoring()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
        PERFORM public.sync_nasabah_visit_monitoring(NEW.nasabah_id);
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_visit_process_sync_monitoring() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trg_visit_process_sync_monitoring() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trg_visit_process_sync_monitoring() TO postgres, service_role;

DROP TRIGGER IF EXISTS trg_sync_monitoring_on_visit_process ON public.visit_processes;
CREATE CONSTRAINT TRIGGER trg_sync_monitoring_on_visit_process
AFTER UPDATE ON public.visit_processes
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.trg_visit_process_sync_monitoring();

-- 11. DAFTARKAN public.visit_processes KE SUPABASE REALTIME (IDEMPOTEN)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'visit_processes'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.visit_processes;
    END IF;
END $$;
