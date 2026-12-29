import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://ujembceuaapyizvjmfsp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_wKTQDWmbcHq_KUydYVjcJg_JRkh_Jjs';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const parseRupiah = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(String(v || '').replace(/[^0-9-]/g, '') || 0));
export const formatRupiah = (v) => 'Rp ' + parseRupiah(v).toLocaleString('id-ID');
export const formatLimitLabel = (limitHarian) => (parseRupiah(limitHarian) <= 0 ? 'Unlimited' : formatRupiah(limitHarian));
export const getEffectiveSisaLimit = (s) => (!s ? 0 : parseRupiah(s.limit_harian) <= 0 ? parseRupiah(s.total_saldo) : parseRupiah(s.sisa_limit));

export function formatTanggalWib(isoStr) {
  if (!isoStr) return '-';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  const tgl = d.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const jam = d.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '.');
  return `${tgl} (${jam} WIB)`;
}

const readSession = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (_) { return null; } };
export const getAdminSession = () => readSession('sangu_admin_session');
export const setAdminSession = (u) => sessionStorage.setItem('sangu_admin_session', JSON.stringify(u));
export const clearAdminSession = () => sessionStorage.removeItem('sangu_admin_session');
export const getWaliSession = () => readSession('sangu_wali_session');
export const setWaliSession = (s) => sessionStorage.setItem('sangu_wali_session', JSON.stringify(s));
export const clearWaliSession = () => sessionStorage.removeItem('sangu_wali_session');

export async function loginAdminSupabase(username, password) {
  const u = String(username || '').trim().toLowerCase();
  const p = String(password || '').trim();
  if (!u || !p) return { ok: false, message: 'Username dan password wajib diisi.' };
  const { data, error } = await supabase.from('admin').select('username, nama_petugas, status, terakhir_login, link_foto_profil').eq('username', u).eq('password', p).maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: 'Username atau password salah.' };
  if (String(data.status || '').toUpperCase() !== 'AKTIF') return { ok: false, message: `Akun berstatus ${data.status}.` };
  const nowIso = new Date().toISOString();
  await supabase.from('admin').update({ terakhir_login: nowIso }).eq('username', data.username);
  const user = { username: data.username, nama_lengkap: data.nama_petugas, foto_url: data.link_foto_profil || '', terakhir_login: nowIso };
  setAdminSession(user);
  return { ok: true, user };
}

export async function fetchSantriView(idSipecil = '') {
  let q = supabase.from('v_data_santri').select('*').order('id_sipecil', { ascending: true });
  if (idSipecil) q = q.eq('id_sipecil', String(idSipecil).trim());
  const { data, error } = await q;
  return error ? { ok: false, message: error.message, data: [] } : { ok: true, data: data || [] };
}

export async function loginWaliSupabase(idSipecil, pin) {
  const nis = String(idSipecil || '').trim();
  const pinStr = String(pin || '').trim();
  if (!nis || !pinStr) return { ok: false, message: 'ID SiPecil dan PIN wajib diisi.' };
  const { data: auth, error } = await supabase.from('data_santri').select('id_sipecil, status').eq('id_sipecil', nis).eq('pin', pinStr).maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!auth) return { ok: false, message: 'ID SiPecil atau PIN tidak sesuai.' };
  if (String(auth.status || '').toUpperCase() !== 'AKTIF') return { ok: false, message: `Kartu santri berstatus ${auth.status}.` };
  const santriRes = await fetchSantriView(nis);
  if (!santriRes.ok || !santriRes.data.length) return { ok: false, message: 'Data santri tidak ditemukan.' };
  const santri = santriRes.data[0];
  setWaliSession({ id_sipecil: nis, nama_lengkap: santri.nama_lengkap });
  const [trxRes, topupRes] = await Promise.all([
    supabase.from('riwayat_transaksi').select('*').eq('id_sipecil', nis).order('waktu_transaksi', { ascending: false }).limit(40),
    supabase.from('riwayat_topup').select('*').eq('id_sipecil', nis).order('waktu_topup', { ascending: false }).limit(40)
  ]);
  return { ok: true, santri, riwayat: trxRes.data || [], topup: topupRes.data || [] };
}

export async function updateLimitWaliSupabase(idSipecil, pin, limitBaru) {
  const { data, error } = await supabase.rpc('rpc_update_limit_wali', {
    p_id_sipecil: String(idSipecil || '').trim(),
    p_pin: String(pin || '').trim(),
    p_limit_baru: parseRupiah(limitBaru)
  });
  if (error) return { ok: false, message: error.message };
  return data || { ok: false, message: 'Respons RPC kosong.' };
}

export async function updatePinWaliSupabase(idSipecil, pinLama, pinBaru) {
  const { data, error } = await supabase.rpc('rpc_update_pin_wali', {
    p_id_sipecil: String(idSipecil || '').trim(),
    p_pin_lama: String(pinLama || '').trim(),
    p_pin_baru: String(pinBaru || '').trim()
  });
  if (error) return { ok: false, message: error.message };
  return data || { ok: false, message: 'Respons RPC kosong.' };
}

export const prosesTransaksiKasirSupabase = async (p) => {
  const { data, error } = await supabase.rpc('rpc_proses_transaksi_kasir', {
    p_id_sipecil: String(p.id_sipecil || '').trim(),
    p_jenis: String(p.jenis || '').trim(),
    p_nominal: parseRupiah(p.nominal),
    p_metode: String(p.metode || '').trim(),
    p_petugas: String(p.petugas || 'Pengurus').trim(),
    p_pin: String(p.pin || '').trim(),
    p_keterangan: String(p.keterangan || '').trim()
  });
  return error ? { ok: false, message: error.message } : (data || { ok: false, message: 'Respons RPC kosong.' });
};

export async function ajukanTopupSupabase({ id_sipecil, nama, nominal, metode = 'Setor Tunai Kasir', keterangan = '' }) {
  const nom = parseRupiah(nominal);
  if (nom <= 0) return { ok: false, message: 'Nominal setor tunai harus lebih dari Rp 0.' };
  const idTopup = 'TOP-' + new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14) + '-' + Math.floor(100 + Math.random() * 900);
  const { error } = await supabase.from('riwayat_topup').insert({
    id_topup: idTopup, id_sipecil: String(id_sipecil || '').trim(), nama: String(nama || '').trim(),
    nominal_topup: nom, metode_pembayaran: metode, petugas: '', status: 'MENUNGGU', keterangan: String(keterangan || '').trim()
  });
  return error ? { ok: false, message: error.message } : { ok: true, id_topup: idTopup, message: 'Pengajuan setor tunai berhasil dikirim.' };
}

export async function fetchKasirDashboardSupabase() {
  const [santriRes, trxRes, topupRes] = await Promise.all([
    fetchSantriView(),
    supabase.from('riwayat_transaksi').select('*').order('waktu_transaksi', { ascending: false }).limit(50),
    supabase.from('riwayat_topup').select('*').order('waktu_topup', { ascending: false }).limit(50)
  ]);
  return { ok: santriRes.ok, santri: santriRes.data, riwayat: trxRes.data || [], topup: topupRes.data || [] };
}
