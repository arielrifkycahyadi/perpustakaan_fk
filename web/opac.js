(function () {
  let sb;
  const state = {
    page: 1,
    query: '',
    year: '',
    total: 0,
  };

  const els = {
    navLibraryName: document.getElementById('navLibraryName'),
    navLibrarySub: document.getElementById('navLibrarySub'),
    navAuthBtn: document.getElementById('navAuthBtn'),
    heroTitle: document.getElementById('heroTitle'),
    heroNotice: document.getElementById('heroNotice'),
    footerText: document.getElementById('footerText'),
    searchForm: document.getElementById('searchForm'),
    searchInput: document.getElementById('searchInput'),
    yearFilter: document.getElementById('yearFilter'),
    resetFilterBtn: document.getElementById('resetFilterBtn'),
    statBiblio: document.getElementById('statBiblio'),
    statItems: document.getElementById('statItems'),
    statAuthors: document.getElementById('statAuthors'),
    statStatus: document.getElementById('statStatus'),
    statLatency: document.getElementById('statLatency'),
    globalAlert: document.getElementById('globalAlert'),
    catalogHeading: document.getElementById('catalogHeading'),
    catalogMeta: document.getElementById('catalogMeta'),
    bookGrid: document.getElementById('bookGrid'),
    pagination: document.getElementById('pagination'),
    newsSection: document.getElementById('newsSection'),
    newsGrid: document.getElementById('newsGrid'),
    detailModal: document.getElementById('detailModal'),
    modalTitle: document.getElementById('modalTitle'),
    modalBody: document.getElementById('modalBody'),
    closeModalBtn: document.getElementById('closeModalBtn'),
  };

  function showAlert(type, message) {
    els.globalAlert.className = 'alert alert-' + type;
    els.globalAlert.textContent = message;
  }

  function clearAlert() {
    els.globalAlert.className = 'hidden';
    els.globalAlert.textContent = '';
  }

  async function initAuthButton() {
    const { data } = await sb.auth.getSession();
    if (data && data.session) {
      els.navAuthBtn.textContent = 'Buka Dashboard';
      els.navAuthBtn.href = '/dashboard.html';
    }
  }

  async function loadSettingsAndStats() {
    const t0 = performance.now();
    try {
      const [statsRes, settingsRes] = await Promise.all([
        sb.rpc('get_library_stats'),
        sb.from('setting').select('setting_key, setting_value').eq('is_public', true),
      ]);
      const latency = Math.round(performance.now() - t0);

      if (statsRes.error) throw statsRes.error;
      const stats = statsRes.data || {};
      els.statBiblio.textContent = Number(stats.total_biblio || 0).toLocaleString('id-ID');
      els.statItems.textContent = Number(stats.total_items || 0).toLocaleString('id-ID');
      els.statAuthors.textContent = Number(stats.total_authors || 0).toLocaleString('id-ID');
      els.statStatus.textContent = 'Online';
      els.statStatus.style.color = '#067647';
      els.statLatency.textContent = 'Latensi DB: ' + latency + ' ms';

      if (!settingsRes.error && Array.isArray(settingsRes.data)) {
        const map = {};
        settingsRes.data.forEach((row) => {
          map[row.setting_key] = row.setting_value;
        });
        if (map.library_name) {
          els.navLibraryName.textContent = map.library_name;
          els.heroTitle.textContent = map.library_name;
          document.title = 'OPAC — ' + map.library_name;
        }
        if (map.library_subname) {
          els.navLibrarySub.textContent = map.library_subname;
        }
        if (map.opac_notice) {
          els.heroNotice.textContent = map.opac_notice;
        }
        if (map.page_footer) {
          els.footerText.textContent = map.page_footer;
        }
      }
      clearAlert();
    } catch (err) {
      els.statStatus.textContent = 'Belum Terhubung';
      els.statStatus.style.color = '#b42318';
      els.statLatency.textContent = 'Periksa skema SQL Supabase';
      showAlert(
        'warning',
        'Database Supabase belum diinisialisasi atau gagal merespons (' +
          (err.message || 'Unknown error') +
          '). Jalankan file supabase/ALL_IN_ONE_SETUP.sql (atau 01_schema.sql lalu 02_seed_data.sql) di Supabase SQL Editor.'
      );
    }
  }

  async function loadYears() {
    try {
      const { data } = await sb
        .from('biblio')
        .select('publish_year')
        .eq('opac_hide', 0)
        .not('publish_year', 'is', null)
        .order('publish_year', { ascending: false })
        .limit(500);
      if (!data) return;
      const years = [...new Set(data.map((r) => String(r.publish_year || '').trim()).filter((y) => /^\d{4}$/.test(y)))];
      years.sort((a, b) => Number(b) - Number(a));
      years.forEach((y) => {
        const opt = document.createElement('option');
        opt.value = y;
        opt.textContent = y;
        els.yearFilter.appendChild(opt);
      });
    } catch (_) {
      // non-fatal
    }
  }

  async function loadBooks() {
    const pageSize = window.APP_CONFIG.PAGE_SIZE;
    const from = (state.page - 1) * pageSize;
    const to = from + pageSize - 1;

    els.catalogMeta.textContent = 'Memuat koleksi...';
    els.bookGrid.innerHTML = '';

    try {
      let query = sb
        .from('biblio')
        .select('biblio_id, title, authors_text, publish_year, isbn_issn, call_number, edition, classification, notes, topics_text, publisher:mst_publisher(publisher_name), place:mst_place(place_name)', { count: 'exact' })
        .eq('opac_hide', 0);

      if (state.query) {
        const q = state.query.replace(/[%_,]/g, ' ').trim();
        if (q) {
          query = query.or(
            `title.ilike.%${q}%,authors_text.ilike.%${q}%,isbn_issn.ilike.%${q}%,call_number.ilike.%${q}%,topics_text.ilike.%${q}%`
          );
        }
      }

      if (state.year) {
        query = query.eq('publish_year', state.year);
      }

      const { data, count, error } = await query
        .order('biblio_id', { ascending: false })
        .range(from, to);

      if (error) throw error;

      state.total = count || 0;
      const hasFilter = Boolean(state.query || state.year);
      els.resetFilterBtn.classList.toggle('hidden', !hasFilter);
      els.catalogHeading.textContent = hasFilter ? 'Hasil Pencarian Katalog' : 'Koleksi Terbaru';
      els.catalogMeta.textContent =
        state.total === 0
          ? 'Tidak ada koleksi yang cocok.'
          : `Menampilkan ${from + 1}–${Math.min(to + 1, state.total)} dari ${state.total.toLocaleString('id-ID')} judul`;

      if (!data || data.length === 0) {
        els.bookGrid.innerHTML = '<div class="card" style="grid-column:1/-1;text-align:center;">Tidak ada buku ditemukan untuk kata kunci tersebut.</div>';
        els.pagination.innerHTML = '';
        return;
      }

      els.bookGrid.innerHTML = data
        .map((book) => {
          const author = book.authors_text || 'Pengarang tidak tercatat';
          const pubName = book.publisher && book.publisher.publisher_name ? book.publisher.publisher_name : '-';
          return `
            <article class="book-card">
              <div class="book-badges">
                ${book.publish_year ? `<span class="badge">${window.escapeHtml(book.publish_year)}</span>` : ''}
                ${book.call_number ? `<span class="badge badge-success">${window.escapeHtml(book.call_number)}</span>` : ''}
              </div>
              <h3 class="book-title">${window.escapeHtml(book.title)}</h3>
              <div class="book-meta"><strong>Pengarang:</strong> ${window.escapeHtml(author)}</div>
              <div class="book-meta"><strong>Penerbit:</strong> ${window.escapeHtml(pubName)}</div>
              ${book.isbn_issn ? `<div class="book-meta"><strong>ISBN:</strong> ${window.escapeHtml(book.isbn_issn)}</div>` : ''}
              <div class="book-footer">
                <span class="muted" style="font-size:0.78rem;">ID #${book.biblio_id}</span>
                <button class="btn btn-outline btn-sm" type="button" data-detail-id="${book.biblio_id}">Lihat Detail</button>
              </div>
            </article>
          `;
        })
        .join('');

      els.bookGrid.querySelectorAll('[data-detail-id]').forEach((btn) => {
        btn.addEventListener('click', () => openDetail(Number(btn.getAttribute('data-detail-id'))));
      });

      renderPagination();
    } catch (err) {
      els.catalogMeta.textContent = 'Gagal memuat katalog.';
      els.bookGrid.innerHTML = `<div class="alert alert-danger" style="grid-column:1/-1;">Gagal mengambil data dari database: ${window.escapeHtml(err.message || 'Unknown error')}</div>`;
      els.pagination.innerHTML = '';
    }
  }

  function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.total / window.APP_CONFIG.PAGE_SIZE));
    if (totalPages <= 1) {
      els.pagination.innerHTML = '';
      return;
    }
    els.pagination.innerHTML = `
      <button class="btn btn-outline btn-sm" type="button" id="prevPageBtn" ${state.page <= 1 ? 'disabled' : ''}>&larr; Sebelumnya</button>
      <span class="muted">Halaman <strong>${state.page}</strong> dari <strong>${totalPages}</strong></span>
      <button class="btn btn-outline btn-sm" type="button" id="nextPageBtn" ${state.page >= totalPages ? 'disabled' : ''}>Berikutnya &rarr;</button>
    `;
    const prev = document.getElementById('prevPageBtn');
    const next = document.getElementById('nextPageBtn');
    if (prev) prev.addEventListener('click', () => { state.page--; loadBooks(); window.scrollTo({ top: 320, behavior: 'smooth' }); });
    if (next) next.addEventListener('click', () => { state.page++; loadBooks(); window.scrollTo({ top: 320, behavior: 'smooth' }); });
  }

  async function openDetail(biblioId) {
    els.modalTitle.textContent = 'Memuat detail buku...';
    els.modalBody.innerHTML = '<div class="muted">Mengambil data bibliografi &amp; eksemplar...</div>';
    els.detailModal.classList.add('open');

    try {
      const [bookRes, itemRes] = await Promise.all([
        sb
          .from('biblio')
          .select('*, publisher:mst_publisher(publisher_name), place:mst_place(place_name)')
          .eq('biblio_id', biblioId)
          .single(),
        sb
          .from('item')
          .select('item_id, item_code, call_number, item_status_id, location:mst_location(location_name), coll:mst_coll_type(coll_type_name)')
          .eq('biblio_id', biblioId)
          .order('item_code', { ascending: true }),
      ]);

      if (bookRes.error) throw bookRes.error;
      const b = bookRes.data;
      const items = itemRes.data || [];

      els.modalTitle.textContent = b.title;
      els.modalBody.innerHTML = `
        <div class="book-meta" style="margin-bottom:10px;">
          <strong>Pengarang:</strong> ${window.escapeHtml(b.authors_text || '-')}<br />
          <strong>Penerbit:</strong> ${window.escapeHtml((b.publisher && b.publisher.publisher_name) || '-')}<br />
          <strong>Tempat Terbit:</strong> ${window.escapeHtml((b.place && b.place.place_name) || '-')}<br />
          <strong>Tahun Terbit:</strong> ${window.escapeHtml(b.publish_year || '-')}<br />
          <strong>Edisi / Kolasi:</strong> ${window.escapeHtml([b.edition, b.physical_description].filter(Boolean).join(' / ') || '-')}<br />
          <strong>ISBN / ISSN:</strong> ${window.escapeHtml(b.isbn_issn || '-')}<br />
          <strong>No. Panggil / Klasifikasi:</strong> ${window.escapeHtml([b.call_number, b.classification].filter(Boolean).join(' · ') || '-')}<br />
          <strong>Subjek:</strong> ${window.escapeHtml(b.topics_text || '-')}
        </div>
        ${b.notes ? `<div class="alert alert-info">${window.escapeHtml(b.notes)}</div>` : ''}
        <h4 style="margin:16px 0 8px;">Ketersediaan Eksemplar (${items.length})</h4>
        ${
          items.length === 0
            ? '<div class="muted">Belum ada eksemplar fisik tercatat.</div>'
            : `<div class="table-wrap"><table><thead><tr><th>Kode</th><th>No. Panggil</th><th>Lokasi</th><th>Jenis Koleksi</th></tr></thead><tbody>${items
                .map(
                  (it) => `<tr>
                    <td><strong>${window.escapeHtml(it.item_code || '-')}</strong></td>
                    <td>${window.escapeHtml(it.call_number || '-')}</td>
                    <td>${window.escapeHtml((it.location && it.location.location_name) || '-')}</td>
                    <td>${window.escapeHtml((it.coll && it.coll.coll_type_name) || '-')}</td>
                  </tr>`
                )
                .join('')}</tbody></table></div>`
        }
      `;
    } catch (err) {
      els.modalTitle.textContent = 'Gagal Memuat Detail';
      els.modalBody.innerHTML = `<div class="alert alert-danger">${window.escapeHtml(err.message || 'Unknown error')}</div>`;
    }
  }

  async function loadNews() {
    try {
      const { data, error } = await sb
        .from('content')
        .select('content_id, content_title, content_desc, publish_date, last_update')
        .eq('is_draft', 0)
        .order('last_update', { ascending: false })
        .limit(6);

      if (error || !data || data.length === 0) {
        els.newsSection.classList.add('hidden');
        return;
      }

      els.newsGrid.innerHTML = data
        .map((n) => {
          const temp = document.createElement('div');
          temp.innerHTML = n.content_desc || '';
          const plain = (temp.textContent || temp.innerText || '').trim().slice(0, 180);
          return `
            <article class="card">
              <div class="muted" style="font-size:0.78rem;margin-bottom:4px;">${window.formatDateId(n.publish_date || n.last_update)}</div>
              <h3 class="book-title" style="margin-bottom:6px;">${window.escapeHtml(n.content_title)}</h3>
              <p class="muted" style="margin:0;">${window.escapeHtml(plain)}${plain.length >= 180 ? '...' : ''}</p>
            </article>
          `;
        })
        .join('');
    } catch (_) {
      els.newsSection.classList.add('hidden');
    }
  }

  function bindEvents() {
    els.searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      state.query = els.searchInput.value.trim();
      state.year = els.yearFilter.value;
      state.page = 1;
      loadBooks();
    });

    els.yearFilter.addEventListener('change', () => {
      state.year = els.yearFilter.value;
      state.page = 1;
      loadBooks();
    });

    els.resetFilterBtn.addEventListener('click', () => {
      els.searchInput.value = '';
      els.yearFilter.value = '';
      state.query = '';
      state.year = '';
      state.page = 1;
      loadBooks();
    });

    els.closeModalBtn.addEventListener('click', () => els.detailModal.classList.remove('open'));
    els.detailModal.addEventListener('click', (e) => {
      if (e.target === els.detailModal) els.detailModal.classList.remove('open');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') els.detailModal.classList.remove('open');
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      sb = window.createSupabaseClient();
      bindEvents();
      await Promise.all([initAuthButton(), loadSettingsAndStats(), loadYears(), loadBooks(), loadNews()]);
    } catch (err) {
      showAlert('danger', err.message || 'Gagal menginisialisasi aplikasi.');
    }
  });
})();
