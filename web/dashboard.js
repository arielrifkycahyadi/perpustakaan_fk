(function () {
  let sb;
  let currentUser = null;
  let currentProfile = null;
  let isStaff = false;

  const body = document.getElementById('protectedBody');
  const userBadge = document.getElementById('userBadge');
  const dashAlert = document.getElementById('dashAlert');
  const logoutBtn = document.getElementById('logoutBtn');
  const formModal = document.getElementById('formModal');
  const formModalTitle = document.getElementById('formModalTitle');
  const formModalBody = document.getElementById('formModalBody');

  function showAlert(type, message) {
    dashAlert.className = 'alert alert-' + type;
    dashAlert.textContent = message;
  }

  function clearAlert() {
    dashAlert.className = 'hidden';
    dashAlert.textContent = '';
  }

  function kickToLogin(reason) {
    body.classList.add('hidden');
    window.clearAllAuthStorage();
    window.location.replace('/login.html?reason=' + encodeURIComponent(reason || 'auth_required'));
  }

  async function requireSession() {
    const { data, error } = await sb.auth.getSession();
    if (error || !data || !data.session || !data.session.user) {
      kickToLogin('auth_required');
      return false;
    }
    currentUser = data.session.user;

    const { data: profile } = await sb
      .from('profiles')
      .select('id, email, username, realname, role')
      .eq('id', currentUser.id)
      .maybeSingle();

    currentProfile = profile || { email: currentUser.email, role: 'member', realname: currentUser.email };
    isStaff = ['admin', 'librarian'].includes(currentProfile.role);

    userBadge.textContent = `${currentProfile.realname || currentProfile.email} · Role: ${currentProfile.role}`;
    body.classList.remove('hidden');

    if (!isStaff) {
      showAlert(
        'warning',
        `Akun Anda (${currentProfile.email}) saat ini memiliki role "${currentProfile.role}". Untuk mengelola data katalog/anggota, ubah role menjadi "admin" melalui Supabase SQL Editor.`
      );
    }
    return true;
  }

  // Block bfcache Back-button restoration after logout
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      body.classList.add('hidden');
      if (sb) {
        requireSession();
      } else {
        kickToLogin('auth_required');
      }
    }
  });

  async function doLogout() {
    logoutBtn.disabled = true;
    logoutBtn.textContent = 'Keluar...';
    try {
      await sb.auth.signOut({ scope: 'global' });
    } catch (_) {
      // ensure local token is cleared even if offline
    }
    window.clearAllAuthStorage();
    body.classList.add('hidden');
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '/login.html?reason=logged_out');
    }
    window.location.replace('/login.html?reason=logged_out');
  }

  async function loadOverview() {
    const t0 = performance.now();
    const { data, error } = await sb.rpc('get_library_stats');
    const latency = Math.round(performance.now() - t0);
    if (error) {
      document.getElementById('healthSummary').innerHTML = `<div class="alert alert-danger">Koneksi gagal: ${window.escapeHtml(error.message)}</div>`;
      return;
    }
    document.getElementById('dStatBiblio').textContent = Number(data.total_biblio || 0).toLocaleString('id-ID');
    document.getElementById('dStatItems').textContent = Number(data.total_items || 0).toLocaleString('id-ID');
    document.getElementById('dStatMembers').textContent = data.total_members === null ? 'Khusus Admin' : Number(data.total_members).toLocaleString('id-ID');
    document.getElementById('dStatLoans').textContent = data.total_active_loans === null ? 'Khusus Admin' : Number(data.total_active_loans).toLocaleString('id-ID');
    document.getElementById('healthSummary').innerHTML = `
      <div class="alert alert-success" style="margin:0;">
        <strong>Status: Online</strong> &middot; Latensi Supabase: <strong>${latency} ms</strong> &middot;
        Pengarang: <strong>${data.total_authors}</strong> &middot; Penerbit: <strong>${data.total_publishers}</strong> &middot;
        Dicek pada: ${window.escapeHtml(new Date(data.checked_at).toLocaleString('id-ID'))}
      </div>
    `;
  }

  async function loadBiblio() {
    const q = document.getElementById('biblioSearch').value.trim().replace(/[%_,]/g, ' ');
    let query = sb
      .from('biblio')
      .select('biblio_id, title, authors_text, publish_year, call_number, isbn_issn, notes')
      .order('biblio_id', { ascending: false })
      .limit(50);
    if (q) {
      query = query.or(`title.ilike.%${q}%,authors_text.ilike.%${q}%,isbn_issn.ilike.%${q}%`);
    }
    const { data, error } = await query;
    const tbody = document.getElementById('biblioTbody');
    if (error) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted">Gagal: ${window.escapeHtml(error.message)}</td></tr>`;
      return;
    }
    tbody.innerHTML = (data || [])
      .map(
        (b) => `<tr>
          <td>${b.biblio_id}</td>
          <td><strong>${window.escapeHtml(b.title)}</strong></td>
          <td>${window.escapeHtml(b.authors_text || '-')}</td>
          <td>${window.escapeHtml(b.publish_year || '-')}</td>
          <td>${window.escapeHtml(b.call_number || '-')}</td>
          <td style="white-space:nowrap;">
            ${isStaff ? `<button class="btn btn-danger btn-sm" data-del-biblio="${b.biblio_id}">Hapus</button>` : '<span class="muted">Read-only</span>'}
          </td>
        </tr>`
      )
      .join('');
    tbody.querySelectorAll('[data-del-biblio]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Hapus buku #' + btn.getAttribute('data-del-biblio') + '?')) return;
        const { error: delErr } = await sb.from('biblio').delete().eq('biblio_id', Number(btn.getAttribute('data-del-biblio')));
        if (delErr) return showAlert('danger', 'Gagal hapus buku: ' + delErr.message);
        showAlert('success', 'Buku berhasil dihapus.');
        loadBiblio();
        loadOverview();
      });
    });
  }

  function openAddBiblioModal() {
    if (!isStaff) return showAlert('warning', 'Hanya admin/pustakawan yang dapat menambah buku.');
    formModalTitle.textContent = 'Tambah Buku Baru';
    formModalBody.innerHTML = `
      <form id="newBiblioForm">
        <div class="form-group"><label>Judul Buku *</label><input class="form-control" name="title" required /></div>
        <div class="form-grid">
          <div class="form-group"><label>Pengarang</label><input class="form-control" name="authors_text" /></div>
          <div class="form-group"><label>Tahun Terbit</label><input class="form-control" name="publish_year" maxlength="4" /></div>
        </div>
        <div class="form-grid">
          <div class="form-group"><label>ISBN / ISSN</label><input class="form-control" name="isbn_issn" /></div>
          <div class="form-group"><label>No. Panggil</label><input class="form-control" name="call_number" /></div>
        </div>
        <div class="form-group"><label>Catatan</label><textarea class="form-control" name="notes" rows="2"></textarea></div>
        <button class="btn btn-primary" type="submit">Simpan Buku</button>
      </form>
    `;
    formModal.classList.add('open');
    document.getElementById('newBiblioForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const { error } = await sb.from('biblio').insert({
        title: String(fd.get('title') || '').trim(),
        authors_text: String(fd.get('authors_text') || '').trim(),
        publish_year: String(fd.get('publish_year') || '').trim() || null,
        isbn_issn: String(fd.get('isbn_issn') || '').trim() || null,
        call_number: String(fd.get('call_number') || '').trim() || null,
        notes: String(fd.get('notes') || '').trim() || null,
        opac_hide: 0,
      });
      if (error) return showAlert('danger', 'Gagal menyimpan buku: ' + error.message);
      formModal.classList.remove('open');
      showAlert('success', 'Buku baru berhasil ditambahkan ke Supabase.');
      loadBiblio();
      loadOverview();
    });
  }

  async function loadItems() {
    const q = document.getElementById('itemSearch').value.trim().replace(/[%_,]/g, ' ');
    let query = sb
      .from('item')
      .select('item_id, item_code, call_number, biblio:biblio(title), location:mst_location(location_name)')
      .order('item_id', { ascending: false })
      .limit(50);
    if (q) query = query.ilike('item_code', `%${q}%`);
    const { data, error } = await query;
    const tbody = document.getElementById('itemTbody');
    if (error) {
      tbody.innerHTML = `<tr><td colspan="5" class="muted">Gagal: ${window.escapeHtml(error.message)}</td></tr>`;
      return;
    }
    tbody.innerHTML = (data || [])
      .map(
        (it) => `<tr>
          <td><strong>${window.escapeHtml(it.item_code || '-')}</strong></td>
          <td>${window.escapeHtml((it.biblio && it.biblio.title) || '-')}</td>
          <td>${window.escapeHtml(it.call_number || '-')}</td>
          <td>${window.escapeHtml((it.location && it.location.location_name) || '-')}</td>
          <td>${isStaff ? `<button class="btn btn-danger btn-sm" data-del-item="${it.item_id}">Hapus</button>` : '<span class="muted">Read-only</span>'}</td>
        </tr>`
      )
      .join('');
    tbody.querySelectorAll('[data-del-item]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Hapus eksemplar ini?')) return;
        const { error: delErr } = await sb.from('item').delete().eq('item_id', Number(btn.getAttribute('data-del-item')));
        if (delErr) return showAlert('danger', 'Gagal hapus eksemplar: ' + delErr.message);
        showAlert('success', 'Eksemplar dihapus.');
        loadItems();
        loadOverview();
      });
    });
  }

  function openAddItemModal() {
    if (!isStaff) return showAlert('warning', 'Hanya admin/pustakawan yang dapat menambah eksemplar.');
    formModalTitle.textContent = 'Tambah Eksemplar Baru';
    formModalBody.innerHTML = `
      <form id="newItemForm">
        <div class="form-grid">
          <div class="form-group"><label>ID Buku (biblio_id) *</label><input class="form-control" name="biblio_id" type="number" required /></div>
          <div class="form-group"><label>Kode Eksemplar *</label><input class="form-control" name="item_code" required /></div>
        </div>
        <div class="form-group"><label>No. Panggil</label><input class="form-control" name="call_number" /></div>
        <button class="btn btn-primary" type="submit">Simpan Eksemplar</button>
      </form>
    `;
    formModal.classList.add('open');
    document.getElementById('newItemForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const { error } = await sb.from('item').insert({
        biblio_id: Number(fd.get('biblio_id')),
        item_code: String(fd.get('item_code') || '').trim(),
        call_number: String(fd.get('call_number') || '').trim() || null,
      });
      if (error) return showAlert('danger', 'Gagal menyimpan eksemplar: ' + error.message);
      formModal.classList.remove('open');
      showAlert('success', 'Eksemplar berhasil ditambahkan.');
      loadItems();
      loadOverview();
    });
  }

  async function loadMembers() {
    const tbody = document.getElementById('memberTbody');
    if (!isStaff) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted">Data anggota hanya dapat diakses oleh Admin/Pustakawan.</td></tr>';
      return;
    }
    const { data, error } = await sb
      .from('member')
      .select('member_id, member_name, member_email, member_phone, expire_date')
      .order('member_name', { ascending: true });
    if (error) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted">Gagal: ${window.escapeHtml(error.message)}</td></tr>`;
      return;
    }
    tbody.innerHTML = (data || [])
      .map(
        (m) => `<tr>
          <td><strong>${window.escapeHtml(m.member_id)}</strong></td>
          <td>${window.escapeHtml(m.member_name)}</td>
          <td>${window.escapeHtml(m.member_email || '-')}</td>
          <td>${window.escapeHtml(m.member_phone || '-')}</td>
          <td>${window.formatDateId(m.expire_date)}</td>
          <td><button class="btn btn-danger btn-sm" data-del-member="${window.escapeHtml(m.member_id)}">Hapus</button></td>
        </tr>`
      )
      .join('');
    tbody.querySelectorAll('[data-del-member]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-del-member');
        if (!confirm('Hapus anggota ' + id + '?')) return;
        const { error: delErr } = await sb.from('member').delete().eq('member_id', id);
        if (delErr) return showAlert('danger', 'Gagal hapus anggota: ' + delErr.message);
        showAlert('success', 'Anggota dihapus.');
        loadMembers();
        loadOverview();
      });
    });
  }

  function openAddMemberModal() {
    if (!isStaff) return showAlert('warning', 'Hanya admin/pustakawan yang dapat menambah anggota.');
    formModalTitle.textContent = 'Tambah Anggota Baru';
    formModalBody.innerHTML = `
      <form id="newMemberForm">
        <div class="form-grid">
          <div class="form-group"><label>ID Anggota / NIM *</label><input class="form-control" name="member_id" required /></div>
          <div class="form-group"><label>Nama Lengkap *</label><input class="form-control" name="member_name" required /></div>
        </div>
        <div class="form-grid">
          <div class="form-group"><label>Email</label><input class="form-control" name="member_email" type="email" /></div>
          <div class="form-group"><label>Telepon</label><input class="form-control" name="member_phone" /></div>
        </div>
        <div class="form-group"><label>Berlaku Sampai</label><input class="form-control" name="expire_date" type="date" /></div>
        <button class="btn btn-primary" type="submit">Simpan Anggota</button>
      </form>
    `;
    formModal.classList.add('open');
    document.getElementById('newMemberForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const { error } = await sb.from('member').insert({
        member_id: String(fd.get('member_id') || '').trim(),
        member_name: String(fd.get('member_name') || '').trim(),
        member_email: String(fd.get('member_email') || '').trim() || null,
        member_phone: String(fd.get('member_phone') || '').trim() || null,
        expire_date: fd.get('expire_date') || null,
        register_date: new Date().toISOString().slice(0, 10),
      });
      if (error) return showAlert('danger', 'Gagal menyimpan anggota: ' + error.message);
      formModal.classList.remove('open');
      showAlert('success', 'Anggota baru berhasil ditambahkan.');
      loadMembers();
      loadOverview();
    });
  }

  async function loadLoans() {
    const tbody = document.getElementById('loanTbody');
    if (!isStaff) {
      tbody.innerHTML = '<tr><td colspan="7" class="muted">Data peminjaman hanya dapat diakses oleh Admin/Pustakawan.</td></tr>';
      return;
    }
    const { data, error } = await sb
      .from('loan')
      .select('*')
      .order('loan_id', { ascending: false })
      .limit(50);
    if (error) {
      tbody.innerHTML = `<tr><td colspan="7" class="muted">Gagal: ${window.escapeHtml(error.message)}</td></tr>`;
      return;
    }
    if (!data || data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="muted">Belum ada catatan peminjaman.</td></tr>';
      return;
    }
    tbody.innerHTML = data
      .map(
        (l) => `<tr>
          <td>${l.loan_id}</td>
          <td><strong>${window.escapeHtml(l.item_code)}</strong></td>
          <td>${window.escapeHtml(l.member_id)}</td>
          <td>${window.formatDateId(l.loan_date)}</td>
          <td>${window.formatDateId(l.due_date)}</td>
          <td>${l.is_return ? '<span class="badge badge-success">Kembali</span>' : '<span class="badge badge-warning">Dipinjam</span>'}</td>
          <td>${l.is_return ? '-' : `<button class="btn btn-outline btn-sm" data-return-loan="${l.loan_id}">Tandai Kembali</button>`}</td>
        </tr>`
      )
      .join('');
    tbody.querySelectorAll('[data-return-loan]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const { error: updErr } = await sb
          .from('loan')
          .update({ is_return: 1, return_date: new Date().toISOString().slice(0, 10) })
          .eq('loan_id', Number(btn.getAttribute('data-return-loan')));
        if (updErr) return showAlert('danger', 'Gagal memperbarui peminjaman: ' + updErr.message);
        showAlert('success', 'Buku ditandai sudah kembali.');
        loadLoans();
        loadOverview();
      });
    });
  }

  function openAddLoanModal() {
    if (!isStaff) return showAlert('warning', 'Hanya admin/pustakawan yang dapat mencatat peminjaman.');
    formModalTitle.textContent = 'Catat Peminjaman Baru';
    const dueDefault = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    formModalBody.innerHTML = `
      <form id="newLoanForm">
        <div class="form-grid">
          <div class="form-group"><label>Kode Eksemplar *</label><input class="form-control" name="item_code" required /></div>
          <div class="form-group"><label>ID Anggota *</label><input class="form-control" name="member_id" required /></div>
        </div>
        <div class="form-group"><label>Tanggal Jatuh Tempo *</label><input class="form-control" name="due_date" type="date" value="${dueDefault}" required /></div>
        <button class="btn btn-primary" type="submit">Simpan Peminjaman</button>
      </form>
    `;
    formModal.classList.add('open');
    document.getElementById('newLoanForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const { error } = await sb.from('loan').insert({
        item_code: String(fd.get('item_code') || '').trim(),
        member_id: String(fd.get('member_id') || '').trim(),
        due_date: fd.get('due_date'),
        created_by: currentUser.id,
      });
      if (error) return showAlert('danger', 'Gagal mencatat peminjaman: ' + error.message);
      formModal.classList.remove('open');
      showAlert('success', 'Peminjaman berhasil dicatat.');
      loadLoans();
      loadOverview();
    });
  }

  async function loadSettings() {
    const { data } = await sb.from('setting').select('setting_key, setting_value');
    const map = {};
    (data || []).forEach((r) => (map[r.setting_key] = r.setting_value));
    document.getElementById('setLibraryName').value = map.library_name || '';
    document.getElementById('setLibrarySub').value = map.library_subname || '';
    document.getElementById('setOpacNotice').value = map.opac_notice || '';
    document.getElementById('setFooter').value = map.page_footer || '';
  }

  function bindTabs() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearAlert();
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.getAttribute('data-tab');
        document.getElementById('tab-' + tab).classList.add('active');
        if (tab === 'biblio') loadBiblio();
        if (tab === 'items') loadItems();
        if (tab === 'members') loadMembers();
        if (tab === 'loans') loadLoans();
        if (tab === 'settings') loadSettings();
      });
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      sb = window.createSupabaseClient();
      const ok = await requireSession();
      if (!ok) return;

      sb.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
          kickToLogin('logged_out');
        }
      });

      bindTabs();
      logoutBtn.addEventListener('click', doLogout);
      document.getElementById('refreshHealthBtn').addEventListener('click', loadOverview);
      document.getElementById('addBiblioBtn').addEventListener('click', openAddBiblioModal);
      document.getElementById('addItemBtn').addEventListener('click', openAddItemModal);
      document.getElementById('addMemberBtn').addEventListener('click', openAddMemberModal);
      document.getElementById('addLoanBtn').addEventListener('click', openAddLoanModal);
      document.getElementById('biblioSearch').addEventListener('input', loadBiblio);
      document.getElementById('itemSearch').addEventListener('input', loadItems);
      document.getElementById('closeFormModal').addEventListener('click', () => formModal.classList.remove('open'));
      formModal.addEventListener('click', (e) => { if (e.target === formModal) formModal.classList.remove('open'); });

      document.getElementById('settingsForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!isStaff) return showAlert('warning', 'Hanya admin/pustakawan yang dapat mengubah pengaturan.');
        const rows = [
          { setting_key: 'library_name', setting_value: document.getElementById('setLibraryName').value.trim(), is_public: true },
          { setting_key: 'library_subname', setting_value: document.getElementById('setLibrarySub').value.trim(), is_public: true },
          { setting_key: 'opac_notice', setting_value: document.getElementById('setOpacNotice').value.trim(), is_public: true },
          { setting_key: 'page_footer', setting_value: document.getElementById('setFooter').value.trim(), is_public: true },
        ];
        const { error } = await sb.from('setting').upsert(rows);
        if (error) return showAlert('danger', 'Gagal menyimpan pengaturan: ' + error.message);
        showAlert('success', 'Pengaturan perpustakaan berhasil disimpan.');
      });

      await loadOverview();
    } catch (err) {
      showAlert('danger', err.message || 'Gagal memuat dashboard.');
    }
  });
})();
