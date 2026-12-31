/**
 * Supabase Client Configuration for Perpustakaan Fakultas Kedokteran Universitas Muhammadiyah Palu.
 *
 * NOTE: Only the public URL and publishable (anon) key are placed here.
 * Sensitive tables (member, loan, profiles) and all write operations are
 * strictly protected by Supabase Row Level Security (RLS) policies in
 * supabase/01_schema.sql. NEVER put a service_role/secret key in this file.
 */
window.APP_CONFIG = {
  SUPABASE_URL: 'https://cpmsluigfgaxglauulqc.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_bwMbpcQiwe1Vpc0KUHUgTw_4ufXzH2y',
  LIBRARY_NAME: 'Perpustakaan Fakultas Kedokteran',
  UNIVERSITY_NAME: 'Universitas Muhammadiyah Palu',
  PAGE_SIZE: 12,
};

window.createSupabaseClient = function () {
  if (!window.supabase || !window.supabase.createClient) {
    throw new Error('Library Supabase JS belum dimuat. Periksa koneksi internet.');
  }
  return window.supabase.createClient(
    window.APP_CONFIG.SUPABASE_URL,
    window.APP_CONFIG.SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: window.localStorage,
        storageKey: 'ppfk_unismuhpalu_auth_session',
      },
    }
  );
};

window.clearAllAuthStorage = function () {
  try {
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('sb-') || k.includes('supabase') || k.startsWith('ppfk_'))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    window.sessionStorage.clear();
  } catch (_) {
    // ignore storage errors
  }
};

window.escapeHtml = function (value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

window.formatDateId = function (iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};
