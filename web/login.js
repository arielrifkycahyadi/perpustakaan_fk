(function () {
  let sb;
  const form = document.getElementById('loginForm');
  const emailInput = document.getElementById('emailInput');
  const passwordInput = document.getElementById('passwordInput');
  const loginBtn = document.getElementById('loginBtn');
  const alertBox = document.getElementById('loginAlert');

  function showAlert(type, message) {
    alertBox.className = 'alert alert-' + type;
    alertBox.textContent = message;
  }

  function clearAlert() {
    alertBox.className = 'hidden';
    alertBox.textContent = '';
  }

  async function redirectIfAuthenticated() {
    const { data, error } = await sb.auth.getSession();
    if (!error && data && data.session) {
      window.location.replace('/dashboard.html');
      return true;
    }
    return false;
  }

  window.addEventListener('pageshow', (event) => {
    if (event.persisted && sb) {
      redirectIfAuthenticated();
    }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      sb = window.createSupabaseClient();
      const alreadyIn = await redirectIfAuthenticated();
      if (alreadyIn) return;

      const params = new URLSearchParams(window.location.search);
      if (params.get('reason') === 'auth_required') {
        showAlert('warning', 'Silakan login terlebih dahulu untuk mengakses halaman dashboard.');
      } else if (params.get('reason') === 'logged_out') {
        showAlert('success', 'Anda telah berhasil logout. Token sesi telah dihapus.');
      }

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearAlert();

        const email = emailInput.value.trim();
        const password = passwordInput.value;

        if (!email || !password) {
          showAlert('danger', 'Email dan password wajib diisi.');
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          showAlert('danger', 'Format email tidak valid.');
          return;
        }

        loginBtn.disabled = true;
        loginBtn.textContent = 'Memverifikasi...';

        try {
          const { data, error } = await sb.auth.signInWithPassword({ email, password });
          if (error) {
            const msg = String(error.message || '').toLowerCase();
            if (msg.includes('invalid login credentials')) {
              showAlert('danger', 'Login gagal: Email atau password salah.');
            } else if (msg.includes('email not confirmed')) {
              showAlert('warning', 'Email belum dikonfirmasi. Aktifkan user di Supabase Auth Dashboard.');
            } else {
              showAlert('danger', 'Login gagal: ' + error.message);
            }
            return;
          }

          if (data && data.session) {
            window.location.replace('/dashboard.html');
          } else {
            showAlert('danger', 'Sesi login tidak terbentuk. Coba ulangi beberapa saat lagi.');
          }
        } catch (err) {
          showAlert('danger', 'Terjadi kesalahan jaringan: ' + (err.message || 'Unknown error'));
        } finally {
          loginBtn.disabled = false;
          loginBtn.textContent = 'Masuk ke Dashboard';
        }
      });
    } catch (err) {
      showAlert('danger', err.message || 'Gagal memuat sistem autentikasi.');
    }
  });
})();
