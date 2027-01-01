import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://ujembceuaapyizvjmfsp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_wKTQDWmbcHq_KUydYVjcJg_JRkh_Jjs';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Key storage terpusat (sinkron antar halaman)
export const STORAGE_KEYS = {
  WALI_SESSION: 'atm_santri_wali_session_v1',
  WALI_CACHE: 'sangu_wali_cache_v1',
  KASIR_SANTRI: 'sangu_pecil_transaksi_santri_v1',
  ADMIN_SESSION: 'sangu_pecil_admin_session_v1'
};

export const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const parseRupiah = (v) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.trunc(v)
    : Number(String(v ?? '').replace(/[^0-9-]/g, '') || 0);

export const formatRupiah = (v) => 'Rp ' + parseRupiah(v).toLocaleString('id-ID');

export const formatLimitLabel = (limitHarian) =>
  parseRupiah(limitHarian) <= 0 ? 'Unlimited' : formatRupiah(limitHarian);

export const getEffectiveSisaLimit = (s) => {
  if (!s) return 0;
  const limitHarian = parseRupiah(s.limit_harian);
  const saldo = parseRupiah(s.total_saldo ?? s.saldo);
  if (limitHarian <= 0) return saldo;
  const rawSisa = s.sisa_limit !== undefined && s.sisa_limit !== null && s.sisa_limit !== ''
    ? parseRupiah(s.sisa_limit)
    : saldo;
  return Math.min(rawSisa, limitHarian);
};

export function formatTanggalWib(isoStr) {
  if (!isoStr) return '-';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  const tgl = d.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const jam = d
    .toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    })
    .replace(':', '.');
  return `${tgl} (${jam} WIB)`;
}

function safeParseJson(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

function readFromStorages(key) {
  return (
    safeParseJson(localStorage.getItem(key)) ||
    safeParseJson(sessionStorage.getItem(key)) ||
    null
  );
}

function writeStorage(key, value, remember = true) {
  const str = JSON.stringify(value);
  if (remember) {
    localStorage.setItem(key, str);
    sessionStorage.setItem(key, str);
  } else {
    sessionStorage.setItem(key, str);
    localStorage.removeItem(key);
  }
}

function removeStorage(key) {
  localStorage.removeItem(key);
  sessionStorage.removeItem(key);
}

function normalizeAdminUser(rawUser = {}, fallbackUsername = '') {
  const username = String(rawUser.username || fallbackUsername || '').trim().toLowerCase();
  const fotoUrl = String(
    rawUser.link_foto_profil ?? rawUser.foto_url ?? rawUser.avatar_url ?? ''
  ).trim();
  return {
    username,
    nama_lengkap: String(rawUser.nama_petugas || rawUser.nama_lengkap || username).trim(),
    role: String(rawUser.role || 'ADMIN').toUpperCase(),
    foto_url: fotoUrl,
    link_foto_profil: fotoUrl
  };
}

// --- SESI ADMIN (admin.html / panel.html) ---
export function getAdminSession() {
  const raw = readFromStorages(STORAGE_KEYS.ADMIN_SESSION);
  if (!raw) return null;
  const user = raw.user || raw;
  return user && user.username ? normalizeAdminUser(user) : null;
}

export function setAdminSession(userObj, remember = true) {
  if (!userObj || !userObj.username) return;
  const normalized = normalizeAdminUser(userObj);
  writeStorage(
    STORAGE_KEYS.ADMIN_SESSION,
    { user: normalized, remember: Boolean(remember), loginAt: new Date().toISOString() },
    Boolean(remember)
  );
}

export function clearAdminSession() {
  removeStorage(STORAGE_KEYS.ADMIN_SESSION);
}

// --- SESI WALI (login.html & walisantri.html) ---
export function getWaliSession() {
  const raw = readFromStorages(STORAGE_KEYS.WALI_SESSION);
  if (!raw) return null;
  const id = String(raw.id_sipecil || raw.nis || '').trim().toUpperCase();
  if (!id) return null;
  return {
    id_sipecil: id,
    nis: id,
    nama_lengkap: String(raw.nama_lengkap || '').trim(),
    remember: raw.remember !== undefined ? Boolean(raw.remember) : true
  };
}

export function setWaliSession(sessionObj) {
  if (!sessionObj) return;
  const id = String(sessionObj.id_sipecil || sessionObj.nis || '').trim().toUpperCase();
  if (!id) return;
  const remember = sessionObj.remember !== undefined ? Boolean(sessionObj.remember) : true;
  const payload = {
    id_sipecil: id,
    nis: id,
    nama_lengkap: String(sessionObj.nama_lengkap || '').trim(),
    remember
  };
  writeStorage(STORAGE_KEYS.WALI_SESSION, payload, remember);
}

export function clearWaliSession() {
  removeStorage(STORAGE_KEYS.WALI_SESSION);
  removeStorage(STORAGE_KEYS.WALI_CACHE);
}

// --- SESI KASIR / GANTI SANTRI (transaksi.html) ---
export function getKasirSantriSession() {
  return readFromStorages(STORAGE_KEYS.KASIR_SANTRI);
}

export function setKasirSantriSession(santriObj, remember = true) {
  if (!santriObj) return;
  const id = String(santriObj.id_sipecil || santriObj.nis || '').trim().toUpperCase();
  if (!id) return;
  const payload = {
    ...santriObj,
    id_sipecil: id,
    nis: id
  };
  writeStorage(STORAGE_KEYS.KASIR_SANTRI, payload, Boolean(remember));
}

// --- AUTH & RPC ---
export async function loginAdminSupabase(username, pin, remember = true) {
  const u = String(username || '').trim().toLowerCase();
  const p = String(pin || '').trim();
  if (!u || !p) return { ok: false, message: 'Username dan PIN/password wajib diisi.' };

  const { data, error } = await supabase.rpc('rpc_login_admin', {
    p_username: u,
    p_pin: p
  });

  if (error) return { ok: false, message: error.message };

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !row.ok) {
    return { ok: false, message: row?.message || 'Username atau PIN tidak sesuai.' };
  }

  const user = normalizeAdminUser(row, u);
  setAdminSession(user, remember);
  return { ok: true, user };
}

export async function fetchAdminProfileSupabase(username) {
  const u = String(username || '').trim().toLowerCase();
  if (!u) return { ok: false, message: 'Username kosong.', user: null };

  const { data, error } = await supabase
    .from('admin')
    .select('username, nama_petugas, status, link_foto_profil')
    .ilike('username', u)
    .maybeSingle();

  if (error || !data) {
    return { ok: false, message: error?.message || 'Profil tidak ditemukan.', user: null };
  }

  const user = normalizeAdminUser(data, u);
  return { ok: true, user };
}

export async function updateAdminProfileSupabase({
  old_username,
  username,
  nama_lengkap,
  foto_url,
  password = null
}) {
  const oldU = String(old_username || username || '').trim().toLowerCase();
  const newU = String(username || '').trim().toLowerCase();
  const nama = String(nama_lengkap || '').trim();
  const foto = String(foto_url || '').trim();
  const pass = password ? String(password).trim() : null;

  if (!oldU || !newU || !nama) {
    return { ok: false, message: 'Nama lengkap dan username wajib diisi.' };
  }

  const { data: rpcData, error: rpcError } = await supabase.rpc('rpc_admin_update_profile', {
    p_old_username: oldU,
    p_username: newU,
    p_nama_lengkap: nama,
    p_foto_url: foto,
    p_password: pass
  });

  const rpcRow = Array.isArray(rpcData) ? rpcData[0] : rpcData;
  if (!rpcError && rpcRow?.ok !== false) {
    return {
      ok: true,
      source: 'rpc',
      user: normalizeAdminUser(
        {
          username: rpcRow?.username || newU,
          nama_petugas: rpcRow?.nama_lengkap || nama,
          link_foto_profil: rpcRow?.foto_url ?? foto
        },
        newU
      )
    };
  }

  const payload = {
    username: newU,
    nama_petugas: nama,
    link_foto_profil: foto || null
  };
  if (pass) payload.password = pass;

  const { data: updatedRows, error: tableError } = await supabase
    .from('admin')
    .update(payload)
    .eq('username', oldU)
    .select('username, nama_petugas, link_foto_profil');

  if (!tableError && Array.isArray(updatedRows) && updatedRows.length > 0) {
    return {
      ok: true,
      source: 'table',
      user: normalizeAdminUser(updatedRows[0], newU)
    };
  }

  return {
    ok: false,
    message: rpcRow?.message || rpcError?.message || tableError?.message || 'Gagal memperbarui profil admin.'
  };
}

export async function loginWaliSupabase(idSipecil, pin, remember = true) {
  const nis = String(idSipecil || '').trim().toUpperCase();
  const pinStr = String(pin || '').trim();
  if (!nis || !pinStr) return { ok: false, message: 'ID SiPecil dan PIN wajib diisi.' };

  const { data, error } = await supabase.rpc('rpc_login_wali', {
    p_id_sipecil: nis,
    p_pin: pinStr
  });

  if (error) return { ok: false, message: error.message };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !row.ok) {
    return { ok: false, message: row?.message || 'ID SiPecil atau PIN tidak sesuai.' };
  }

  const santri = row.santri || {};
  const finalId = String(santri.id_sipecil || nis).trim().toUpperCase();
  setWaliSession({
    id_sipecil: finalId,
    nis: finalId,
    nama_lengkap: santri.nama_lengkap || '',
    remember: Boolean(remember)
  });

  return {
    ok: true,
    santri: { ...santri, id_sipecil: finalId },
    riwayat: row.riwayat || [],
    topup: row.topup || []
  };
}

export async function fetchSantriView(idSipecil = '') {
  const cleanId = String(idSipecil || '').trim().toUpperCase();

  // Jalur kasir / transaksi: pakai RPC SECURITY DEFINER agar tidak menyentuh data_santri langsung
  if (cleanId) {
    const { data, error } = await supabase.rpc('rpc_get_santri_kasir', {
      p_id_sipecil: cleanId
    });
    if (error) {
      return { ok: false, message: error.message, data: [] };
    }
    const rows = Array.isArray(data) ? data : (data ? [data] : []);
    return { ok: true, data: rows };
  }

  // Jalur daftar penuh (untuk panel/admin yang memang punya akses ke v_data_santri)
  const { data, error } = await supabase
    .from('v_data_santri')
    .select('*')
    .order('id_sipecil', { ascending: true });

  return error
    ? { ok: false, message: error.message, data: [] }
    : { ok: true, data: data || [] };
}

export async function fetchRiwayatTransaksiSupabase(idSipecil = '', limit = 50) {
  const cleanId = String(idSipecil || '').trim().toUpperCase();

  // Jalur kasir / transaksi: pakai RPC SECURITY DEFINER agar tabel tetap terkunci
  if (cleanId) {
    const { data, error } = await supabase.rpc('rpc_get_riwayat_kasir', {
      p_id_sipecil: cleanId,
      p_limit: limit
    });
    if (error) {
      return { ok: false, message: error.message, data: [] };
    }
    return { ok: true, data: Array.isArray(data) ? data : [] };
  }

  // Jalur panel/admin (daftar penuh)
  const { data, error } = await supabase
    .from('riwayat_transaksi')
    .select('*')
    .order('waktu_transaksi', { ascending: false })
    .limit(limit);

  return error
    ? { ok: false, message: error.message, data: [] }
    : { ok: true, data: data || [] };
}

export async function updateLimitWaliSupabase(idSipecil, pin, limitBaru) {
  const { data, error } = await supabase.rpc('rpc_update_limit_wali', {
    p_id_sipecil: String(idSipecil || '').trim().toUpperCase(),
    p_pin: String(pin || '').trim(),
    p_limit_baru: Math.max(0, parseRupiah(limitBaru))
  });
  if (error) return { ok: false, message: error.message };
  const row = Array.isArray(data) ? data[0] : data;
  return row || { ok: false, message: 'Respons RPC kosong.' };
}

export async function updatePinWaliSupabase(idSipecil, pinLama, pinBaru) {
  const { data, error } = await supabase.rpc('rpc_update_pin_wali', {
    p_id_sipecil: String(idSipecil || '').trim().toUpperCase(),
    p_pin_lama: String(pinLama || '').trim(),
    p_pin_baru: String(pinBaru || '').trim()
  });
  if (error) return { ok: false, message: error.message };
  const row = Array.isArray(data) ? data[0] : data;
  return row || { ok: false, message: 'Respons RPC kosong.' };
}

export async function prosesTransaksiKasirSupabase(p) {
  const { data, error } = await supabase.rpc('rpc_proses_transaksi_kasir', {
    p_id_sipecil: String(p.id_sipecil || '').trim().toUpperCase(),
    p_jenis: String(p.jenis || '').trim(),
    p_nominal: parseRupiah(p.nominal),
    p_metode: String(p.metode || '').trim(),
    p_petugas: String(p.petugas || 'Pengurus').trim(),
    p_pin: String(p.pin || '').trim(),
    p_keterangan: String(p.keterangan || '').trim()
  });
  if (error) return { ok: false, message: error.message };
  const row = Array.isArray(data) ? data[0] : data;
  return row || { ok: false, message: 'Respons RPC kosong.' };
}

export async function setorTunaiKasirSupabase({
  id_sipecil,
  nominal,
  petugas = 'Pengurus',
  keterangan = ''
}) {
  const nom = parseRupiah(nominal);
  if (nom <= 0) return { ok: false, message: 'Nominal setor tunai harus lebih dari Rp 0.' };
  const { data, error } = await supabase.rpc('rpc_setor_tunai_kasir', {
    p_id_sipecil: String(id_sipecil || '').trim().toUpperCase(),
    p_nominal: nom,
    p_petugas: String(petugas || 'Pengurus').trim(),
    p_keterangan: String(keterangan || '').trim()
  });
  if (error) return { ok: false, message: error.message };
  const row = Array.isArray(data) ? data[0] : data;
  return row || { ok: false, message: 'Respons RPC kosong.' };
}

export async function ajukanTopupSupabase({
  id_sipecil,
  nama,
  nominal,
  metode = 'Setor Tunai Kasir',
  keterangan = ''
}) {
  const nom = parseRupiah(nominal);
  if (nom <= 0) return { ok: false, message: 'Nominal setor tunai harus lebih dari Rp 0.' };
  const idTopup =
    'TOP-' +
    new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14) +
    '-' +
    Math.floor(100 + Math.random() * 900);

  const { error } = await supabase.from('riwayat_topup').insert({
    id_topup: idTopup,
    id_sipecil: String(id_sipecil || '').trim().toUpperCase(),
    nama: String(nama || '').trim(),
    nominal_topup: nom,
    metode_pembayaran: metode,
    petugas: '',
    status: 'MENUNGGU',
    keterangan: String(keterangan || '').trim()
  });

  return error
    ? { ok: false, message: error.message }
    : { ok: true, id_topup: idTopup, message: 'Pengajuan setor tunai berhasil dikirim.' };
}

export async function fetchKasirDashboardSupabase() {
  const [santriRes, trxRes, topupRes] = await Promise.all([
    fetchSantriView(),
    fetchRiwayatTransaksiSupabase('', 50),
    supabase
      .from('riwayat_topup')
      .select('*')
      .order('waktu_topup', { ascending: false })
      .limit(50)
  ]);
  return {
    ok: santriRes.ok,
    santri: santriRes.data,
    riwayat: trxRes.data || [],
    topup: topupRes.data || []
  };
}

export async function getAdminDashboardSupabase() {
  const [santriRes, trxRes, topupRes] = await Promise.all([
    fetchSantriView(),
    fetchRiwayatTransaksiSupabase('', 100),
    supabase
      .from('riwayat_topup')
      .select('*')
      .order('waktu_topup', { ascending: false })
      .limit(100)
  ]);

  const santri = (santriRes.data || []).map((s) => ({
    nis: s.id_sipecil,
    id_sipecil: s.id_sipecil,
    nama: s.nama_lengkap,
    nama_lengkap: s.nama_lengkap,
    kamar: s.kamar || '',
    kelas_sekolah: s.kelas_sekolah || '',
    limit_harian: parseRupiah(s.limit_harian),
    sisa_limit: getEffectiveSisaLimit(s),
    saldo: parseRupiah(s.total_saldo),
    tunggakan: parseRupiah(s.tunggakan || 0),
    status: s.status || 'AKTIF'
  }));

  const transaksi = (trxRes.data || []).map((t) => ({
    id_trx: t.id_transaksi || t.id_trx || '-',
    waktu: formatTanggalWib(t.waktu_transaksi),
    nis: t.id_sipecil,
    nama: t.nama_santri || t.nama_lengkap || t.id_sipecil,
    jenis: t.jenis_transaksi,
    nominal: parseRupiah(t.nominal_transaksi ?? t.nominal),
    saldo_awal: parseRupiah(t.saldo_sebelum ?? t.saldo_awal),
    saldo_akhir: parseRupiah(t.saldo_sesudah ?? t.saldo_akhir),
    petugas: t.petugas || 'Admin',
    catatan: t.keterangan || ''
  }));

  const topup = (topupRes.data || []).map((tp) => ({
    id_topup: tp.id_topup,
    waktu: formatTanggalWib(tp.waktu_topup),
    nis: tp.id_sipecil,
    nama: tp.nama_santri || tp.nama || tp.id_sipecil,
    nominal: parseRupiah(tp.nominal_topup),
    metode: tp.metode_pembayaran || '-',
    link_bukti: tp.link_bukti || '',
    status: tp.status || 'MENUNGGU',
    catatan: tp.keterangan || ''
  }));

  return {
    ok: santriRes.ok,
    santri,
    transaksi,
    topup,
    kas_bulanan: [],
    users: []
  };
}
