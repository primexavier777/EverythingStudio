    let latestPhases = [];
    let selectedPhaseId = 'faz1';
    let openItems = new Set();
    let trelloBoards = [];
    let activeView = 'overview';
    let selectedTrelloListIdx = 0;
    let trelloSearchQuery = '';
    let openTrelloCards = new Set();

    function toggleHudDrawer(ev) {
      if (ev) ev.stopPropagation();
      const wrap = document.getElementById('hudBoardsWrap');
      if (wrap) {
        const voiceWrap = document.getElementById('hudVoiceWrap');
        if (voiceWrap) voiceWrap.classList.remove('open');
        const agWrap = document.getElementById('hudAgentMemWrap');
        if (agWrap) agWrap.classList.remove('open');
        const memWrap = document.getElementById('hudMemWrap');
        if (memWrap) memWrap.classList.remove('open');
        wrap.classList.toggle('open');
      } else {
        const dr = document.getElementById('hudRightDrawer');
        if (dr) dr.classList.toggle('collapsed');
      }
      const cntEl = document.getElementById('hudBoardsCountLbl');
      if (cntEl) cntEl.textContent = `${Array.isArray(trelloBoards) ? trelloBoards.length : 0}`;
    }
    function toggleHudSection(secId) {
      const el = document.getElementById(secId);
      if (el) el.classList.toggle('shut');
    }
    let hudActiveAgent = '';
    function selectHudAgent(name) {
      hudActiveAgent = (hudActiveAgent === name) ? '' : (name || '');
      const badge = document.getElementById('hudActiveAgentBadge');
      if (badge) {
        if (hudActiveAgent) {
          badge.classList.add('show');
          badge.textContent = `@${hudActiveAgent} ×`;
        } else {
          badge.classList.remove('show');
          badge.textContent = '';
        }
      }
      renderHudDrawer();
    }
    function renderHudDrawer() {
      const agBox = document.getElementById('hudAgentsList');
      const agCnt = document.getElementById('hudAgentsCount');
      if (agBox && Array.isArray(studioAgents)) {
        const visible = studioAgents.filter(a => !a.hidden);
        const runningCnt = visible.filter(a => getAgentVisualState(a) === 'running').length;
        if (agCnt) agCnt.textContent = runningCnt > 0 ? `${runningCnt}/${visible.length}` : `${visible.length}`;
        agBox.innerHTML = visible.map(a => {
          const vst = getAgentVisualState(a);
          const isRunning = vst === 'running';
          const isDisabled = vst === 'disabled' || a.enabled === false;
          const isError = vst === 'error';
          const stCol = isRunning ? '#22C55E' : (isError ? '#F43F5E' : (isDisabled ? '#64748B' : '#FBBF24'));
          const stAcc = isRunning ? '#34D399' : (isError ? '#FB7185' : (isDisabled ? '#475569' : '#F59E0B'));
          const dotOpacity = isDisabled ? '0.45' : '1';
          const isAct = hudActiveAgent === a.name;
          const avSvg = (typeof studioAvatarSvg === 'function') ? studioAvatarSvg(a, 20) : '';
          const stateCls = isRunning ? 'is-running' : (isError ? 'is-error' : (isDisabled ? 'is-disabled' : ''));
          const rightHtml = isRunning
            ? `<span class="hud-drawer-state-pill">AKTİF</span>`
            : `<span class="hud-drawer-meta">${a.totalTasks ? `${a.doneTasks}/${a.totalTasks}` : ''}</span>`;
          return `<button type="button" class="hud-drawer-item ${isAct ? 'active' : ''} ${stateCls}" style="--ag-col:${stCol};--ag-acc:${stAcc}" onclick="selectHudAgent('${esc(a.name).replace(/'/g, "\\'")}')">
            <span class="hud-drawer-left">
              <span class="hud-agent-av">${avSvg}<span class="hud-drawer-dot" style="background:${stCol};opacity:${dotOpacity};box-shadow:0 0 ${isRunning ? '10' : '7'}px ${stCol}"></span></span>
              <span class="hud-drawer-name">${esc(a.name)}</span>
            </span>
            ${rightHtml}
          </button>`;
        }).join('');
      }
      const bdBox = document.getElementById('hudBoardsList');
      const bdCnt = document.getElementById('hudBoardsCount');
      if (bdBox && Array.isArray(trelloBoards)) {
        if (bdCnt) bdCnt.textContent = `${trelloBoards.length}`;
        const curProj = (currentTabObj()?.project || 'Genel Stüdyo').toLowerCase();
        bdBox.innerHTML = trelloBoards.map(b => {
          const isSel = curProj === (b.shortName || '').toLowerCase();
          return `<button type="button" class="hud-drawer-item ${isSel ? 'active' : ''}" style="--bd-col:${b.accent || '#38BDF8'}" onclick="selectChatProject('${esc(b.shortName)}');renderHudDrawer()">
            <span class="hud-drawer-left">
              <span class="hud-drawer-dot" style="background:${b.accent};box-shadow:0 0 8px ${b.accent}"></span>
              <span class="hud-drawer-name">${esc(b.shortName)}</span>
            </span>
            <span class="hud-drawer-meta" onclick="event.stopPropagation();switchView('${b.id}')" title="Panoyu Aç">%${b.overall ?? 0} ↗</span>
          </button>`;
        }).join('');
      }
      const cntEl = document.getElementById('hudBoardsCountLbl');
      if (cntEl) cntEl.textContent = `${Array.isArray(trelloBoards) ? trelloBoards.length : 0}`;
    }
    function toggleSidebar() {
      const sb = document.getElementById('sidebar');
      sb.classList.toggle('collapsed');
      document.getElementById('sideToggleIcon').textContent = sb.classList.contains('collapsed') ? '»' : '«';
    }

    function esc(str) {
      return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    }

    function toggleHudPanel(viewId) {
      if (activeView === viewId) switchView('chat');
      else switchView(viewId);
    }
    function switchView(viewId) {
      activeView = viewId;
      const wrapEl = document.querySelector('.wrap');
      if (wrapEl) {
        wrapEl.classList.add('chat-hud-mode');
        wrapEl.classList.toggle('hud-panel-open', viewId !== 'chat');
      }
      document.querySelectorAll('#hudLeftRail .hud-rail-btn[data-view]').forEach(el => {
        el.classList.toggle('active', el.getAttribute('data-view') === viewId);
      });
      selectedTrelloListIdx = 0;
      trelloSearchQuery = '';
      openTrelloCards.clear();
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      const btn = document.getElementById('nav-' + viewId);
      if (btn) btn.classList.add('active');

      const overview = document.querySelector('main.bento');
      const tv = document.getElementById('trelloView');
      const cv = document.getElementById('chatView');
      const pv = document.getElementById('customPageView');
      const vv = document.getElementById('vaultView');
      const wv = document.getElementById('workspaceView');
      const titleEl = document.getElementById('topbarTitle');
      const subEl = document.getElementById('topbarSub');
      // MetaNova Galaxy HUD stays permanently mounted behind any slide-out panel
      if (cv) cv.style.display = 'block';
      if (pv) pv.style.display = 'none';
      if (vv) vv.style.display = 'none';
      if (wv) wv.style.display = 'none';
      if (viewId === 'workspace') {
        if (titleEl) titleEl.innerHTML = `METANOVA <span style="color:#7DD3FC">//</span> ${t('tb_workspace')}`;
        if (subEl) subEl.textContent = 'Mühendislik Şeması • Yerel Modüller & Canlı Bağlantı Haritası';
        overview.style.display = 'none';
        tv.style.display = 'none';
        if (wv) wv.style.display = 'flex';
        renderWorkspaceBlueprint();
        if (typeof loadLocalApps === 'function') loadLocalApps();
      } else if (viewId === 'vault') {
        if (titleEl) titleEl.innerHTML = `METANOVA <span style="color:var(--cyan)">//</span> ${t('tb_vault')}`;
        if (subEl) subEl.textContent = 'Üretilen 3D Modeller (.blend / .fbx / .glb) & 4/4 Görseller';
        overview.style.display = 'none';
        tv.style.display = 'none';
        if (vv) vv.style.display = 'flex';
        loadVault();
      } else if (viewId === 'chat') {
        if (titleEl) titleEl.innerHTML = `METANOVA`;
        if (subEl) subEl.textContent = 'Doğal Sohbet • Fikir Netleştirme & Katman Planlama';
        overview.style.display = 'none';
        tv.style.display = 'none';
        renderChat();
      } else if (viewId === 'overview') {
        if (titleEl) titleEl.innerHTML = `METANOVA <span style="color:var(--cyan)">//</span> ${t('tb_overview')}`;
        if (subEl) {
          const hwNow = window._lastHw || {};
          const gLabel = hwNow.gpuName ? `${hwNow.gpuName}${hwNow.vramTotalGb ? ` (${hwNow.vramTotalGb} GB VRAM)` : ''}` : 'Yerel Donanım';
          subEl.textContent = `${gLabel} • Onay & Ajan İş Dağıtımı`;
        }
        overview.style.display = 'grid';
        tv.style.display = 'none';
      } else if (viewId.startsWith('page-')) {
        const pg = customPages.find(x => x.id === viewId);
        if (titleEl) titleEl.innerHTML = `METANOVA <span style="color:var(--cyan)">//</span> ${esc((pg?.title || 'SAYFA').toUpperCase())}`;
        if (subEl) subEl.textContent = pg?.subtitle || 'MetaNova Özel Sayfası';
        overview.style.display = 'none';
        tv.style.display = 'none';
        if (pv) pv.style.display = 'block';
        renderCustomPage(viewId);
      } else {
        const b = trelloBoards.find(x => x.id === viewId);
        if (titleEl) titleEl.innerHTML = `METANOVA <span style="color:${b?.accent || 'var(--cyan)'}">//</span> ${esc((b?.shortName || 'TRELLO').toUpperCase())}`;
        if (subEl) subEl.textContent = `${b?.listCount || 0} Katman • ${b?.cardCount || 0} Kart • Canlı Trello Senkronizasyonu`;
        overview.style.display = 'none';
        tv.style.display = 'block';
        renderTrelloBoard();
      }
    }

    let vaultData = { models: [], images: [], trash: [], projects: [] };
    let vaultTypeFilter = 'all';
    let vaultProjFilter = 'all';
    let vaultSearchQuery = '';
    let vaultViewMode = 'grid'; // 'grid' | 'list'
    let vaultSortBy = 'newest'; // 'newest' | 'name' | 'size'

    const VK_ICO = {
      cube: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
      image: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
      layout: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>`,
      wave: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
      search: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
      refresh: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
      grid: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`,
      list: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>`,
      star: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
      starFill: `<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
      folder: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
      restore: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`,
      vault: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
    };

    function _vaultOnSearch(el) {
      vaultSearchQuery = el.value;
      const pos = el.selectionStart || vaultSearchQuery.length;
      renderVault();
      const next = document.querySelector('#vaultView .vk-search');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    }
    function _keepSearchFocus(el, sel, applyFn, renderFn) {
      const val = el.value;
      const pos = typeof el.selectionStart === 'number' ? el.selectionStart : val.length;
      applyFn(val);
      renderFn();
      const next = document.querySelector(sel);
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    }
    function _vaultFormatSize(kb) {
      const n = Number(kb || 0);
      if (n >= 1024) return `${(n / 1024).toFixed(1)} MB`;
      return `${Math.round(n)} KB`;
    }
    function _vaultSortItems(arr) {
      const list = [...arr];
      if (vaultSortBy === 'name') list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'));
      else if (vaultSortBy === 'size') list.sort((a, b) => (Number(b.sizeKb || 0) - Number(a.sizeKb || 0)));
      else list.sort((a, b) => Number(b.mtime || 0) - Number(a.mtime || 0));
      return list;
    }

    async function loadVault() {
      const vv = document.getElementById('vaultView');
      if (vv && !vaultData.models.length && !vaultData.images.length && !(vaultData.trash || []).length) {
        vv.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:16px">Üretim Kasası yükleniyor...</div>`;
      }
      try {
        const r = await fetch('/api/studio/vault');
        const d = await r.json();
        if (d.ok) vaultData = d;
      } catch {}
      renderVault();
    }

    async function openVaultItem(path, mode) {
      try {
        const r = await fetch('/api/studio/open-folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, mode: mode || 'folder' }),
        });
        if (!r.ok) throw new Error('Açılamadı');
        if (typeof showToast === 'function') showToast(mode === 'blender' ? '✓ Blender ile açılıyor...' : '✓ Klasörde gösteriliyor...', 1800, 'info');
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Dosya/klasör açılamadı: ' + (e.message || e), 3400, 'err');
      }
    }

    async function toggleVaultApprove(path, currentlyApproved) {
      try {
        const r = await fetch('/api/studio/vault/approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, approved: !currentlyApproved }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'İşlem başarısız');
        if (d.vault) {
          vaultData = d.vault;
          renderVault();
        }
        if (typeof showToast === 'function') {
          showToast(!currentlyApproved ? '★ Kasa öğesi onaylandı' : 'Onay kaldırıldı', 2200, !currentlyApproved ? 'ok' : 'info');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Onay güncellenemedi: ' + (e.message || e), 3400, 'err');
      }
    }

    async function trashVaultItem(path, project) {
      try {
        const r = await fetch('/api/studio/vault/trash', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'trash', path, project }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Taşınamadı');
        if (d.vault) {
          vaultData = d.vault;
          renderVault();
        }
        if (typeof showToast === 'function') showToast('✓ Çöp kutusuna taşındı (10 gün saklanır)', 2800, 'warn');
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Çöp kutusuna taşınamadı: ' + (e.message || e), 3400, 'err');
      }
    }

    async function manageTrashItem(id, action) {
      try {
        const r = await fetch('/api/studio/vault/trash', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, id }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'İşlem başarısız');
        if (d.vault) {
          vaultData = d.vault;
          renderVault();
        }
        if (typeof showToast === 'function') {
          const labels = { restore: '✓ Dosya geri yüklendi', purge: 'Kalıcı olarak silindi', purge_all: '✓ Çöp kutusu boşaltıldı' };
          showToast(labels[action] || '✓ İşlem tamamlandı', 2600, action === 'restore' ? 'ok' : 'warn');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Çöp işlemi başarısız: ' + (e.message || e), 3400, 'err');
      }
    }

    let _studioDialogResolve = null;
    function _resolveStudioDialog(val) {
      document.getElementById('studioDialogBg')?.classList.remove('open');
      if (_studioDialogResolve) { const fn = _studioDialogResolve; _studioDialogResolve = null; fn(val); }
    }
    function studioConfirm(msg, title = 'Onay') {
      return new Promise(resolve => {
        _studioDialogResolve = resolve;
        const box = document.getElementById('studioDialogBox');
        const bg = document.getElementById('studioDialogBg');
        if (!box || !bg) { resolve(true); return; }
        box.innerHTML = `
          <div class="ob-modal-hdr">
            <span style="font-size:13.5px;font-weight:700;color:var(--text)">${esc(title)}</span>
            <button class="win-btn close" onclick="_resolveStudioDialog(false)">✕</button>
          </div>
          <div class="ob-modal-body" style="font-size:12.5px;color:rgba(255,255,255,0.85);line-height:1.5">${esc(msg)}</div>
          <div class="ob-modal-foot">
            <div></div>
            <div style="display:flex;gap:8px">
              <button class="btn-ghost" onclick="_resolveStudioDialog(false)">İptal</button>
              <button class="btn-prim" onclick="_resolveStudioDialog(true)">Onayla</button>
            </div>
          </div>`;
        bg.classList.add('open');
      });
    }
    function studioAlert(msg, title = 'Bilgi') {
      return new Promise(resolve => {
        _studioDialogResolve = resolve;
        const box = document.getElementById('studioDialogBox');
        const bg = document.getElementById('studioDialogBg');
        if (!box || !bg) { resolve(true); return; }
        box.innerHTML = `
          <div class="ob-modal-hdr">
            <span style="font-size:13.5px;font-weight:700;color:var(--text)">${esc(title)}</span>
            <button class="win-btn close" onclick="_resolveStudioDialog(true)">✕</button>
          </div>
          <div class="ob-modal-body" style="font-size:12.5px;color:rgba(255,255,255,0.85);line-height:1.5">${esc(msg)}</div>
          <div class="ob-modal-foot">
            <div></div>
            <button class="btn-prim" onclick="_resolveStudioDialog(true)">Tamam</button>
          </div>`;
        bg.classList.add('open');
      });
    }

    async function emptyVaultTrash() {
      if (!(await studioConfirm('Çöp kutusundaki tüm dosyalar kalıcı olarak silinsin mi?', 'Çöp Kutusunu Boşalt'))) return;
      await manageTrashItem('', 'purge_all');
    }

    const ICO_TRASH = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`;

    let _curModel3dPath = '';
    function openModel3dViewer(url, name, path, posterUrl) {
      const modal = document.getElementById('model3dModal');
      const stage = document.getElementById('model3dStage');
      const title = document.getElementById('model3dTitle');
      const rotBtn = document.getElementById('model3dRotBtn');
      if (!modal || !stage || !url) return;
      _curModel3dPath = path || '';
      if (title) title.textContent = name || '3D Model';
      if (rotBtn) rotBtn.classList.add('active');
      const posterAttr = posterUrl ? `poster="${esc(posterUrl)}"` : '';
      stage.innerHTML = `<model-viewer id="activeModelViewer" src="${esc(url)}" ${posterAttr} alt="${esc(name || '3D Model')}" camera-controls touch-action="pan-y" auto-rotate auto-rotate-delay="400" rotation-per-second="22deg" shadow-intensity="1.15" exposure="1.05" environment-image="neutral" interaction-prompt="auto"></model-viewer>`;
      modal.classList.add('open');
    }
    function closeModel3dViewer() {
      const modal = document.getElementById('model3dModal');
      const stage = document.getElementById('model3dStage');
      if (modal) modal.classList.remove('open');
      if (stage) stage.innerHTML = '';
      _curModel3dPath = '';
    }
    function toggleModel3dRotate() {
      const mv = document.getElementById('activeModelViewer');
      const btn = document.getElementById('model3dRotBtn');
      if (!mv) return;
      if (mv.hasAttribute('auto-rotate')) {
        mv.removeAttribute('auto-rotate');
        if (btn) btn.classList.remove('active');
      } else {
        mv.setAttribute('auto-rotate', '');
        if (btn) btn.classList.add('active');
      }
    }
    function resetModel3dCamera() {
      const mv = document.getElementById('activeModelViewer');
      if (!mv) return;
      mv.cameraOrbit = 'auto auto auto';
      mv.cameraTarget = 'auto auto auto';
      mv.fieldOfView = 'auto';
      if (typeof mv.jumpCameraToGoal === 'function') mv.jumpCameraToGoal();
    }
    function openCurrentModel3dFolder() {
      if (_curModel3dPath && typeof openVaultItem === 'function') openVaultItem(_curModel3dPath, 'folder');
    }
    window.openModel3dViewer = openModel3dViewer;
    window.closeModel3dViewer = closeModel3dViewer;
    window.toggleModel3dRotate = toggleModel3dRotate;
    window.resetModel3dCamera = resetModel3dCamera;
    window.openCurrentModel3dFolder = openCurrentModel3dFolder;

    function renderVaultModelCard(m) {
      const pEsc = esc(m.path).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const projEsc = esc(m.project).replace(/'/g, "\\'");
      const is3dLive = (m.ext === 'GLB' || m.ext === 'GLTF') && !!m.url;
      const uEsc = esc(m.url || '').replace(/'/g, "\\'");
      const nEsc = esc(m.name || '').replace(/'/g, "\\'");
      const prevEsc = esc(m.previewUrl || '').replace(/'/g, "\\'");
      const thumbClick = is3dLive
        ? `onclick="openModel3dViewer('${uEsc}','${nEsc}','${pEsc}','${prevEsc}')"`
        : (m.previewUrl ? `onclick="openLightbox('${prevEsc}','${nEsc}')"` : '');
      return `
        <article class="vk-card ${m.isApproved ? 'approved' : ''}">
          <div class="vk-thumb ${(is3dLive || m.previewUrl) ? 'clickable' : ''}" ${thumbClick}>
            ${m.previewUrl ? `<img src="${esc(m.previewUrl)}" alt="${esc(m.name)}">` : `<div class="vk-thumb-glyph">${VK_ICO.cube}</div>`}
            <span class="vk-ext-badge ${m.isApproved ? 'is-ok' : ''}">${m.isApproved ? '★ ' : ''}${esc(m.ext || '3D')}</span>
            ${is3dLive ? `<span class="vk-3d-pill">↻ 3D Döndür</span>` : ''}
            <button type="button" class="vk-trash-btn" onclick="event.stopPropagation();trashVaultItem('${pEsc}','${projEsc}')" title="Çöp Kutusuna At (10 gün saklanır)">${ICO_TRASH}</button>
          </div>
          <div class="vk-body">
            <div class="vk-name" title="${esc(m.name)}">${esc(m.name)}</div>
            <div class="vk-meta">
              <span class="vk-meta-proj" title="${esc(m.project)}">${esc(m.project)}</span>
              <span>${_vaultFormatSize(m.sizeKb)} · ${esc(m.mtimeStr || '')}</span>
            </div>
            <div class="vk-actions">
              <button type="button" class="vk-btn ${m.isApproved ? 'approve-active' : ''}" onclick="toggleVaultApprove('${pEsc}',${m.isApproved ? 'true' : 'false'})">${m.isApproved ? VK_ICO.starFill : VK_ICO.star}${m.isApproved ? 'Onaylı' : 'Onayla'}</button>
              ${is3dLive ? `<button type="button" class="vk-btn primary" onclick="openModel3dViewer('${uEsc}','${nEsc}','${pEsc}','${prevEsc}')">3D</button>` : ''}
              ${m.ext === 'BLEND' ? `<button type="button" class="vk-btn primary" onclick="openVaultItem('${pEsc}','blender')">Blender</button>` : ''}
              <button type="button" class="vk-btn" onclick="openVaultItem('${pEsc}','folder')" title="Klasörde Göster">${VK_ICO.folder}Aç</button>
            </div>
          </div>
        </article>
      `;
    }

    /* ============================================================
       CONCEPT 10: CAD / Blueprint Workspace Engine
       ============================================================ */
    let bpSelectedId = 'metanova';
    let bpAddMenuOpen = false;
    let bpInspectorOpen = false;
    let bpChartMetric = 'vram';
    let bpVramHist = [];
    let bpRamHist = [];
    const BP_POS_KEY = 'es_bp_node_pos_v2';
    const BP_PINNED_KEY = 'es_bp_pinned_apps_v1';
    const BP_NODE_W = 212;
    const BP_NODE_H_MID = 62;
    const BP_DEFAULT_POS = {
      freellmapi: { x: 28, y: 152 },
      metanova: { x: 324, y: 152 },
      blender: { x: 620, y: 54 },
      agents: { x: 620, y: 254 },
    };
    const BP_CORE_NODES = [
      { id: 'freellmapi', name: 'FreeLLMAPI', modId: 'EX-LLM-01', x: 28, y: 152, proto: 'HTTP / OpenAI', bind: '127.0.0.1:3001', cap: 'LOCAL PROXY', svcKey: 'freellmapi', tags: ['PORT: 3001', 'API: LOCAL'], io: 'PROMPT → YANIT', inPins: ['IN'], outPins: ['OUT'], inDesc: 'Kullanıcı / Model İsteği', outDesc: 'LLM Yanıtı → MetaNova' },
      { id: 'metanova', name: 'MetaNova', modId: 'CORE-MN-00', x: 324, y: 152, proto: 'CORE / ORCH', bind: '127.0.0.1:4173', cap: 'PLANNER HUB', isMetaNova: true, tags: ['CORE: HUB', 'CHAT + PLAN'], io: 'LLM → EXEC', inPins: ['IN', 'DATA', 'CTL'], outPins: ['OUT'], inDesc: 'FreeLLMAPI Yanıt Akışı', outDesc: '3D Komut & Ajan Görevleri' },
      { id: 'blender', name: 'Blender Bridge', modId: 'EX-3D-02', x: 620, y: 54, proto: 'TCP / RPC', bind: '127.0.0.1:9876', cap: '8.00 GB VRAM', svcKey: 'blender', tags: ['IPC: SOCKET', '3D'], io: 'KOMUT → 3D', inPins: ['IN', 'DATA', 'CTL'], outPins: ['OUT'], inDesc: 'MetaNova 3D / Sahne Komutu', outDesc: 'Render & .blend Çıktısı' },
      { id: 'agents', name: 'AI Agents', modId: 'EX-AGT-03', x: 620, y: 254, proto: 'BUS / JSON', bind: '127.0.0.1:4173', cap: 'MULTI-AGENT', isAgents: true, tags: ['BUS: MUX', 'AJANLAR'], io: 'GÖREV → ÇIKTI', inPins: ['IN', 'DATA', 'CTL'], outPins: ['OUT'], inDesc: 'MetaNova Görev Dağıtımı', outDesc: 'Kod, Test & Rapor Çıktısı' },
    ];
    let BP_NODES = BP_CORE_NODES.map(n => ({ ...n }));
    let BP_LINKS = [
      { from: 'freellmapi', fromPin: 'OUT', to: 'metanova', toPin: 'IN', label: 'LLM → API', w: 72 },
      { from: 'metanova', fromPin: 'OUT', to: 'blender', toPin: 'IN', label: '3D / IPC', w: 62 },
      { from: 'metanova', fromPin: 'OUT', to: 'agents', toPin: 'DATA', label: 'GÖREV', w: 58 },
    ];
    const BP_AUTO_SEED_IDS = new Set();
    function _getBpPinnedIds() {
      try { return new Set(JSON.parse(localStorage.getItem(BP_PINNED_KEY) || '[]')); } catch { return new Set(); }
    }
    function _saveBpPinnedIds(set) {
      try { localStorage.setItem(BP_PINNED_KEY, JSON.stringify([...set])); } catch {}
    }
    function toggleBpPinApp(appId) {
      const set = _getBpPinnedIds();
      if (set.has(appId)) set.delete(appId);
      else set.add(appId);
      _saveBpPinnedIds(set);
      bpAddMenuOpen = false;
      _syncBpNodes();
      renderWorkspaceBlueprint();
    }
    function _syncBpNodes() {
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(BP_POS_KEY) || '{}'); } catch {}
      const ags = (typeof studioAgents !== 'undefined' && Array.isArray(studioAgents)) ? studioAgents : [];
      const linkedSet = new Set();
      ags.forEach(ag => {
        if (Array.isArray(ag.linkedApps)) ag.linkedApps.forEach(id => linkedSet.add(id));
      });
      const pinnedSet = _getBpPinnedIds();
      const apps = (typeof localAppsList !== 'undefined' && Array.isArray(localAppsList)) ? localAppsList : [];
      const coreIds = new Set(['blender', 'freellmapi']);

      const dynamicApps = apps.filter(a => {
        if (!a || coreIds.has(a.id)) return false;
        const isSkill = a.kind === 'skill' || a.installType === 'skill';
        if (pinnedSet.has(a.id)) return true;
        if (linkedSet.has(a.id)) return true;
        if (!isSkill && a.running) return true;
        if (!isSkill && a.installed && BP_AUTO_SEED_IDS.has(a.id)) return true;
        return false;
      });

      const nextNodes = BP_CORE_NODES.map(n => {
        const copy = { ...n };
        if (copy.isAgents) {
          const activeCnt = ags.filter(a => !a.hidden && a.enabled !== false).length || 0;
          const totalCnt = ags.length || 0;
          copy.tags = ['BUS: MUX', `${activeCnt}/${totalCnt} AJAN`];
        }
        const p = saved[copy.id] || BP_DEFAULT_POS[copy.id];
        if (p && typeof p.x === 'number' && typeof p.y === 'number') {
          copy.x = Math.round(p.x);
          copy.y = Math.round(p.y);
        }
        return copy;
      });

      const nextLinks = [
        { from: 'freellmapi', fromPin: 'OUT', to: 'metanova', toPin: 'IN', label: 'LLM → API', w: 72 },
        { from: 'metanova', fromPin: 'OUT', to: 'blender', toPin: 'IN', label: '3D / IPC', w: 62 },
        { from: 'metanova', fromPin: 'OUT', to: 'agents', toPin: 'DATA', label: 'GÖREV', w: 58 },
      ];

      const usedSlots = new Set(nextNodes.map(n => `${Math.round(n.x / 296)},${Math.round(n.y / 206)}`));
      dynamicApps.forEach((a, idx) => {
        const nid = `app:${a.id}`;
        const isSkill = a.kind === 'skill' || a.installType === 'skill';
        let defPos = BP_DEFAULT_POS[nid];
        if (!defPos) {
          let found = null;
          for (let r = 2; r < 24 && !found; r++) {
            for (let c = 0; c < 3 && !found; c++) {
              const candX = 28 + c * 296;
              const candY = 42 + r * 206;
              const key = `${Math.round(candX / 296)},${Math.round(candY / 206)}`;
              if (!usedSlots.has(key)) { found = { x: candX, y: candY }; usedSlots.add(key); }
            }
          }
          defPos = found || { x: 28, y: 454 + idx * 206 };
        }
        const p = saved[nid] || defPos;
        usedSlots.add(`${Math.round(p.x / 296)},${Math.round(p.y / 206)}`);
        const shortName = String(a.name || a.id).replace(/\s*\([^)]*\)\s*/g, '').trim() || a.id;
        const modTag = (isSkill ? 'SKL' : (a.category || 'APP')).slice(0, 3).toUpperCase();
        nextNodes.push({
          id: nid,
          appId: a.id,
          name: shortName,
          modId: `${modTag}-${String(idx + 1).padStart(2, '0')}`,
          x: Math.round(p.x),
          y: Math.round(p.y),
          proto: isSkill ? 'SKILL.MD' : (a.port ? 'HTTP / RPC' : 'LOCAL / CLI'),
          bind: a.port ? `127.0.0.1:${a.port}` : (isSkill ? 'Skills/' + a.id : 'LOCAL EXEC'),
          cap: isSkill ? 'PROMPT SKILL' : (a.running ? 'RUNNING' : (a.installed ? 'INSTALLED' : 'OFFLINE')),
          tags: [isSkill ? 'SKILL.MD' : (a.port ? `PORT: ${a.port}` : 'LOCAL CLI'), (a.category || 'TOOL').toUpperCase().slice(0, 10)],
          io: isSkill ? 'CTX → AJAN' : 'IN → OUT',
          inPins: isSkill ? ['IN'] : ['IN', 'DATA', 'CTL'],
          outPins: ['OUT'],
          inDesc: isSkill ? 'SKILL.md Talimat Enjeksiyonu' : 'MetaNova / Ajan İsteği',
          outDesc: isSkill ? 'Uzman Bağlam → AI Agents' : `${a.name} Çıktısı → AI Agents`,
          isDynamic: true,
          isSkill,
          isPinned: pinnedSet.has(a.id),
        });
        if (linkedSet.has(a.id) || isSkill) {
          nextLinks.push({ from: nid, fromPin: 'OUT', to: 'agents', toPin: 'CTL', label: isSkill ? 'SKILL' : a.id.toUpperCase().slice(0, 8), w: 62 });
        } else {
          nextLinks.push({ from: 'metanova', fromPin: 'OUT', to: nid, toPin: 'IN', label: a.id.toUpperCase().slice(0, 8), w: 62 });
        }
      });

      BP_NODES = nextNodes;
      BP_LINKS = nextLinks;
    }
    function _saveBpPos() {
      try {
        const out = {};
        BP_NODES.forEach(n => { out[n.id] = { x: Math.round(n.x), y: Math.round(n.y) }; });
        localStorage.setItem(BP_POS_KEY, JSON.stringify(out));
      } catch (e) {}
    }
    function resetBpLayout() {
      localStorage.removeItem(BP_POS_KEY);
      _syncBpNodes();
      renderWorkspaceBlueprint();
    }
    function _bpNodeCenterY(n) {
      const el = document.querySelector(`.bp-node[data-bp-id="${n.id}"]`);
      return n.y + (el && el.offsetHeight ? el.offsetHeight / 2 : BP_NODE_H_MID);
    }
    function _bpPinPos(n, side, pinName) {
      const el = document.querySelector(`.bp-node[data-bp-id="${n.id}"]`);
      if (el) {
        const sq = el.querySelector(`.bp-pin.${side}[data-pin="${pinName}"] .bp-pin-sq`);
        if (sq) {
          const er = el.getBoundingClientRect();
          const sr = sq.getBoundingClientRect();
          if (er.width > 0 && sr.height > 0) {
            return {
              x: side === 'out' ? n.x + er.width : n.x,
              y: n.y + (sr.top - er.top) + sr.height / 2,
            };
          }
        }
      }
      const cy = _bpNodeCenterY(n);
      const offset = pinName === 'DATA' ? 14 : (pinName === 'CTL' ? 28 : 0);
      return { x: side === 'out' ? n.x + BP_NODE_W : n.x, y: cy + offset - 8 };
    }
    function _bpComputeWiresSvg() {
      const byId = {};
      BP_NODES.forEach(n => { byId[n.id] = n; });
      let basePaths = '';
      let flowPaths = '';
      let pills = '';
      BP_LINKS.forEach((lnk, li) => {
        const a = byId[lnk.from];
        const b = byId[lnk.to];
        if (!a || !b) return;
        const p1 = _bpPinPos(a, 'out', lnk.fromPin || 'OUT');
        const p2 = _bpPinPos(b, 'in', lnk.toPin || 'IN');
        const x1 = p1.x, y1 = p1.y, x2 = p2.x, y2 = p2.y;
        const stagger = ((li % 3) - 1) * 14;
        let d, lx, ly;
        if (x2 >= x1 + 24) {
          const mx = Math.round((x1 + x2) / 2) + stagger;
          d = `M ${x1} ${y1} L ${mx} ${y1} L ${mx} ${y2} L ${x2} ${y2}`;
          lx = mx;
          ly = Math.round((y1 + y2) / 2) + stagger;
        } else {
          // Clean horizontal bus in the open row gap so wires & pills never cover nodes
          const outX = x1 + 18 + (li % 3) * 8;
          const inX = x2 - 18 - (li % 3) * 8;
          const rowGapY = y1 < y2 ? Math.round(a.y + 182) : Math.round(b.y + 182);
          d = `M ${x1} ${y1} L ${outX} ${y1} L ${outX} ${rowGapY} L ${inX} ${rowGapY} L ${inX} ${y2} L ${x2} ${y2}`;
          lx = Math.round((outX + inX) / 2) + stagger * 2;
          ly = rowGapY;
        }
        basePaths += `<path d="${d}" fill="none" stroke="rgba(125,211,252,0.34)" stroke-width="1.5" marker-end="url(#bpArrow)"/>`;
        flowPaths += `<path class="bp-wire-flow" d="${d}" fill="none" stroke="rgba(56,189,248,0.88)" stroke-width="1.4"/>`;
        if (lnk.label) {
          pills += `<g transform="translate(${lx - Math.round(lnk.w / 2)},${ly - 9})">
            <rect width="${lnk.w}" height="16" rx="3" fill="#071022" stroke="rgba(125,211,252,0.44)" stroke-width="1"/>
            <text x="${lnk.w / 2}" y="11" text-anchor="middle" fill="#E0F2FE" font-size="8" font-weight="700" font-family="ui-monospace,Consolas,monospace">${esc(lnk.label)}</text>
          </g>`;
        }
      });
      return `
        <defs>
          <marker id="bpArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 1 1 L 9 5 L 1 9 z" fill="#38BDF8"/>
          </marker>
        </defs>
        ${basePaths}${flowPaths}${pills}
      `;
    }
    function _bpUpdateWiresDom() {
      const svg = document.getElementById('bpWiresSvg');
      const stage = document.getElementById('bpStageEl');
      if (!svg) return;
      if (stage) {
        const w = Math.max(820, stage.clientWidth || 864);
        const h = Math.max(460, stage.clientHeight || 500);
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      }
      svg.innerHTML = _bpComputeWiresSvg();
    }
    let _bpDrag = null;
    function _bpStartDrag(e, id) {
      if (e.button !== 0) return;
      const n = BP_NODES.find(x => x.id === id);
      const el = e.currentTarget;
      const stage = document.getElementById('bpStageEl');
      if (!n || !el || !stage) return;
      e.preventDefault();
      _bpDrag = {
        id, n, el, stage,
        startX: e.clientX,
        startY: e.clientY,
        origX: n.x,
        origY: n.y,
        moved: false,
      };
      el.classList.add('dragging');
      window.addEventListener('pointermove', _bpOnDragMove);
      window.addEventListener('pointerup', _bpOnDragEnd);
    }
    function _bpOnDragMove(e) {
      if (!_bpDrag) return;
      const dx = e.clientX - _bpDrag.startX;
      const dy = e.clientY - _bpDrag.startY;
      if (!_bpDrag.moved && Math.hypot(dx, dy) < 4) return;
      _bpDrag.moved = true;
      const maxX = Math.max(8, (_bpDrag.stage.clientWidth || 864) - BP_NODE_W - 8);
      const maxY = Math.max(8, (_bpDrag.stage.clientHeight || 500) - (_bpDrag.el.offsetHeight || 104) - 8);
      const nx = Math.max(8, Math.min(maxX, Math.round(_bpDrag.origX + dx)));
      const ny = Math.max(8, Math.min(maxY, Math.round(_bpDrag.origY + dy)));
      _bpDrag.n.x = nx;
      _bpDrag.n.y = ny;
      _bpDrag.el.style.left = nx + 'px';
      _bpDrag.el.style.top = ny + 'px';
      _bpUpdateWiresDom();
      const coord = document.getElementById('bpCoordReadout');
      if (coord) {
        coord.textContent = `X: ${nx.toFixed(2).padStart(7, '0')}  Y: ${ny.toFixed(2).padStart(7, '0')}  NODE: ${_bpDrag.n.name.toUpperCase()}`;
      }
    }
    function _bpOnDragEnd() {
      if (!_bpDrag) return;
      const d = _bpDrag;
      _bpDrag = null;
      d.el.classList.remove('dragging');
      window.removeEventListener('pointermove', _bpOnDragMove);
      window.removeEventListener('pointerup', _bpOnDragEnd);
      if (d.moved) {
        _saveBpPos();
        if (bpSelectedId !== d.id) {
          bpSelectedId = d.id;
          renderWorkspaceBlueprint();
        }
      } else {
        selectBpNode(d.id);
      }
    }

    function _bpNodeOnline(n) {
      const svcs = window.lastServicesState || {};
      if (n.isMetaNova) return true;
      if (n.svcKey) return !!svcs[n.svcKey];
      if (n.isAgents) return (studioAgents || []).some(a => getAgentVisualState(a) === 'running');
      if (n.appId) {
        const hit = (localAppsList || []).find(a => a.id === n.appId);
        return hit ? (hit.running || hit.installed) : false;
      }
      return false;
    }

    function selectBpNode(id) {
      bpSelectedId = id;
      renderWorkspaceBlueprint();
    }

    function updateBpCoords(e) {
      const el = document.getElementById('bpCoordReadout');
      const wv = document.getElementById('workspaceView');
      if (!el || !wv) return;
      const r = wv.getBoundingClientRect();
      const x = Math.max(0, e.clientX - r.left).toFixed(2).padStart(7, '0');
      const y = Math.max(0, e.clientY - r.top).toFixed(2).padStart(7, '0');
      el.textContent = `X: ${x}  Y: ${y}  SCALE 1:1`;
    }

    function testBpLink(id) {
      const n = BP_NODES.find(x => x.id === id);
      const out = document.getElementById('bpLinkResult');
      if (!n || !out) return;
      const ok = _bpNodeOnline(n);
      out.textContent = ok ? `PING OK • ${n.name} NOMINAL` : `LINK STANDBY • ${n.name} PASIF`;
      out.style.color = ok ? '#6EE7B7' : '#FCD34D';
    }

    function _tfrPushSample(vramPct, ramPct) {
      if (!bpVramHist.length) {
        const baseV = Math.max(8, Math.min(92, vramPct || 24));
        const baseR = Math.max(15, Math.min(95, ramPct || 58));
        for (let i = 0; i < 20; i++) {
          bpVramHist.push(Math.round(Math.max(4, Math.min(98, baseV + Math.sin(i * 0.55) * 6 + Math.cos(i * 0.25) * 3))));
          bpRamHist.push(Math.round(Math.max(10, Math.min(98, baseR + Math.cos(i * 0.45) * 4 + Math.sin(i * 0.3) * 2))));
        }
      } else {
        bpVramHist.push(Math.round(Math.max(2, Math.min(100, vramPct || bpVramHist[bpVramHist.length - 1]))));
        bpRamHist.push(Math.round(Math.max(2, Math.min(100, ramPct || bpRamHist[bpRamHist.length - 1]))));
        if (bpVramHist.length > 28) bpVramHist.shift();
        if (bpRamHist.length > 28) bpRamHist.shift();
      }
    }

    function _tfrSparkSvg(vals, strokeColor) {
      const w = 900, h = 76, padX = 12, padY = 10;
      const n = Math.max(2, vals.length);
      const pts = vals.map((v, i) => {
        const x = padX + (i / (n - 1)) * (w - padX * 2);
        const y = h - padY - (Math.max(0, Math.min(100, v)) / 100) * (h - padY * 2);
        return [x, y];
      });
      let lineD = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
      for (let i = 1; i < pts.length; i++) {
        const cx = ((pts[i - 1][0] + pts[i][0]) / 2).toFixed(1);
        lineD += ` C ${cx} ${pts[i - 1][1].toFixed(1)}, ${cx} ${pts[i][1].toFixed(1)}, ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}`;
      }
      const areaD = `${lineD} L ${pts[pts.length - 1][0].toFixed(1)} ${h - 2} L ${pts[0][0].toFixed(1)} ${h - 2} Z`;
      const gridLines = [0, 25, 50, 75, 100].map(pct => {
        const y = (h - padY - (pct / 100) * (h - padY * 2)).toFixed(1);
        return `<line x1="${padX}" y1="${y}" x2="${w - padX}" y2="${y}" stroke="rgba(148,163,184,0.08)" stroke-width="1"/>`;
      }).join('');
      return `
        <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:78px;display:block">
          <defs>
            <linearGradient id="tfrAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.28"/>
              <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.01"/>
            </linearGradient>
          </defs>
          ${gridLines}
          <path d="${areaD}" fill="url(#tfrAreaGrad)"/>
          <path d="${lineD}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round" style="filter:drop-shadow(0 0 6px ${strokeColor}66)"/>
          ${pts.length ? `<circle cx="${pts[pts.length - 1][0].toFixed(1)}" cy="${pts[pts.length - 1][1].toFixed(1)}" r="3.6" fill="${strokeColor}" style="filter:drop-shadow(0 0 8px ${strokeColor})"/>` : ''}
        </svg>`;
    }

    function openTfrNode(id) {
      bpSelectedId = id;
      bpInspectorOpen = true;
      renderWorkspaceBlueprint();
    }

    let teamSelectedNodeId = 'self';

    function selectTeamNode(id) {
      teamSelectedNodeId = id;
      renderWorkspaceBlueprint();
    }

    async function quickInviteTeamServer() {
      const st = peerMeshState || {};
      const p2p = st.p2p || {};
      if (p2p.status === 'running' && st.p2pInvite) {
        copyTextToClipboard(st.p2pInvite, 'Sunucu davet kodu kopyalandı!');
        return;
      }
      await togglePeerP2p(true);
    }

    function renderWorkspaceBlueprint() {
      const wv = document.getElementById('workspaceView');
      if (!wv) return;
      wv.classList.add('tfr-root');
      if (!peerMeshState) {
        loadPeerMeshStatus(false);
      }
      const st = peerMeshState || {};
      const p2p = st.p2p || {};
      const sh = st.shareServices || {};
      const myModels = st.myModels || [];
      const peers = st.peers || [];
      const team = _getStudioTeam();
      const isMember = st.teamRole === 'member';
      const roster = Array.isArray(st.roster) ? st.roster : [];
      const hasTeam = Boolean(team || peers.length > 0 || roster.length > 0);
      const serverName = st.teamName || (team ? team.name : (peers[0]?.name || peers[0]?.remoteName || 'MetaNova Sunucusu'));
      const hw = (typeof lastStatusData !== 'undefined' && lastStatusData && lastStatusData.hardware) ? lastStatusData.hardware : {};
      const vramPct = Number(hw.vramPct || parseInt(document.getElementById('cp09VramPct')?.textContent || '25', 10) || 25);
      const vramSub = document.getElementById('cp09VramGb')?.textContent || '2.0 / 8.0 GB';

      const selfName = st.displayName || 'Bu Bilgisayar';
      const selfEntry = {
        id: 'self',
        name: selfName,
        role: isMember ? 'Üye' : 'Sunucu Sahibi',
        isSelf: true,
        online: true,
        modelCount: myModels.length,
        models: myModels,
      };
      const remoteMembers = [];
      if (isMember && roster.length) {
        roster.filter(m => !m.isSelf).forEach((m, idx) => {
          remoteMembers.push({
            id: m.id || `roster_${idx}`,
            name: m.name || `Üye ${idx + 1}`,
            role: m.role === 'leader' ? 'Sunucu Sahibi' : 'Üye',
            isSelf: false,
            online: Boolean(m.online),
            modelCount: Number(m.modelCount || 0),
            models: m.models || [],
          });
        });
      } else {
        peers.forEach((p, idx) => {
          const isOn = Boolean(p.online || p.status === 'online' || p.connected);
          remoteMembers.push({
            id: p.id || `peer_${idx}`,
            name: p.name || p.remoteName || `Üye ${idx + 1}`,
            role: p.role === 'leader' ? 'Sunucu Sahibi' : 'Üye',
            isSelf: false,
            online: isOn,
            modelCount: Array.isArray(p.models) ? p.models.length : Number(p.modelCount || 0),
            models: Array.isArray(p.models) ? p.models : [],
          });
        });
      }
      const allMembers = [selfEntry, ...remoteMembers];
      const onlineCount = allMembers.filter(m => m.online).length;
      const totalCount = allMembers.length;
      const p2pRunning = p2p.status === 'running';
      const p2pBusy = p2p.status === 'starting' || p2p.status === 'downloading';

      const initials = (name) => String(name || 'U').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || 'U';

      // EMPTY STATE: Server Creation & Join Lobby
      if (!hasTeam) {
        wv.innerHTML = `
          <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 24px;overflow-y:auto">
            <div style="width:100%;max-width:860px;display:flex;flex-direction:column;gap:22px">
              <div style="text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px">
                <div style="width:52px;height:52px;border-radius:14px;background:rgba(15,118,110,0.18);border:1px solid rgba(45,212,191,0.35);display:flex;align-items:center;justify-content:center;color:#5EEAD4">
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M12 7.5v4.5m0 0-5.2 4.1M12 12l5.2 4.1"/></svg>
                </div>
                <h2 style="margin:0;font-size:22px;font-weight:700;color:#F8FAFC;letter-spacing:-0.02em">Stüdyo Sunucusu Kur veya Katıl</h2>
                <p style="margin:0;font-size:13px;color:#94A3B8;max-width:520px;line-height:1.5">Kendi özel P2P stüdyo sunucunu başlatıp takım arkadaşlarını davet et; bilgisayarları açık olduğunda canlı olarak bağlanıp yerel modelleri ve üretimi paylaşın.</p>
              </div>

              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px">
                <div style="padding:24px;border-radius:16px;background:rgba(15,23,42,0.82);border:1px solid rgba(45,212,191,0.28);display:flex;flex-direction:column;gap:16px">
                  <div>
                    <div style="font-size:11px;font-weight:700;color:#5EEAD4;letter-spacing:0.08em;text-transform:uppercase">Yeni Sunucu</div>
                    <div style="font-size:17px;font-weight:700;color:#F8FAFC;margin-top:4px">Kendi Sunucunu Başlat</div>
                    <div style="font-size:12.5px;color:#94A3B8;margin-top:4px">Sunucuya bir isim ver; anında şifreli davet kodu üretip arkadaşlarını içeri al.</div>
                  </div>
                  <div style="display:flex;flex-direction:column;gap:6px">
                    <label style="font-size:11.5px;color:#CBD5E1;font-weight:600">Sunucu Adı</label>
                    <input id="teamNameInp" class="settings-search" style="margin:0;width:100%;padding:10px 12px;font-size:13px;background:#071120!important;border:1px solid rgba(148,163,184,0.22)!important;border-radius:10px;color:#F8FAFC!important" placeholder="Örn: MechForge Stüdyo" onkeydown="if(event.key==='Enter')createStudioTeam()">
                  </div>
                  <div style="display:flex;flex-direction:column;gap:6px">
                    <span style="font-size:11.5px;color:#94A3B8">Sunucuda paylaşılacak servisler:</span>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="am-pill ${sh.ollama !== false ? 'active' : ''}" onclick="savePeerShareSettings({shareServices:{...(peerMeshState?.shareServices||{}),ollama:${sh.ollama === false}}})">Ollama</button>
                      <button type="button" class="am-pill ${sh.lmstudio !== false ? 'active' : ''}" onclick="savePeerShareSettings({shareServices:{...(peerMeshState?.shareServices||{}),lmstudio:${sh.lmstudio === false}}})">LM Studio</button>
                      <button type="button" class="am-pill ${sh.freellmapi ? 'active' : ''}" onclick="savePeerShareSettings({shareServices:{...(peerMeshState?.shareServices||{}),freellmapi:${!sh.freellmapi}}})">FreeLLMAPI</button>
                    </div>
                  </div>
                  <button type="button" class="btn-prim" style="margin-top:auto;padding:11px 16px;font-size:13px;font-weight:600;border-radius:10px;width:100%" onclick="createStudioTeam()">Sunucuyu Kur</button>
                </div>

                <div style="padding:24px;border-radius:16px;background:rgba(15,23,42,0.82);border:1px solid rgba(148,163,184,0.18);display:flex;flex-direction:column;gap:16px">
                  <div>
                    <div style="font-size:11px;font-weight:700;color:#94A3B8;letter-spacing:0.08em;text-transform:uppercase">Davet ile Bağlan</div>
                    <div style="font-size:17px;font-weight:700;color:#F8FAFC;margin-top:4px">Mevcut Sunucuya Katıl</div>
                    <div style="font-size:12.5px;color:#94A3B8;margin-top:4px">Sunucu sahibinden aldığın <code style="color:#5EEAD4">espeer://</code> davet kodunu aşağıya yapıştır.</div>
                  </div>
                  <div style="display:flex;flex-direction:column;gap:6px">
                    <label style="font-size:11.5px;color:#CBD5E1;font-weight:600">Davet Kodu</label>
                    <input id="peerInviteInput" class="settings-search" style="margin:0;width:100%;padding:10px 12px;font-size:12px;font-family:Consolas,monospace;background:#071120!important;border:1px solid rgba(148,163,184,0.22)!important;border-radius:10px;color:#F8FAFC!important" placeholder="espeer://..." onkeydown="if(event.key==='Enter')addPeerFriend(this)">
                  </div>
                  <div style="font-size:11.5px;color:#64748B;line-height:1.45;padding:10px 12px;border-radius:10px;background:rgba(7,17,32,0.6);border:1px solid rgba(148,163,184,0.1)">
                    Bağlandığında sunucudaki tüm üyelerin çevrimiçi durumu ve paylaşılan AI modelleri otomatik olarak senkronize edilir.
                  </div>
                  <button type="button" class="btn-ghost" style="margin-top:auto;padding:11px 16px;font-size:13px;font-weight:600;border-radius:10px;width:100%;border-color:rgba(148,163,184,0.3)" onclick="addPeerFriend(this)">Sunucuya Katıl</button>
                </div>
              </div>
            </div>
          </div>
        `;
        return;
      }

      // ACTIVE SERVER LOBBY (Full-width, Industrial Orange & Graphite Gray, High-Craft Density)
      const totalSharedModels = allMembers.reduce((acc, m) => acc + (m.modelCount || 0), 0);
      const clockTxt = (document.getElementById('clock')?.textContent || '--:--:--').replace('SYNC ', '');
      const ramPct = Number(hw.ramPct || parseInt(document.getElementById('cp09RamPct')?.textContent || '62', 10) || 62);
      const ramSub = document.getElementById('cp09RamGb')?.textContent || '9.8 / 15.9 GB';
      const allSharedModelRows = [];
      allMembers.forEach(m => {
        (m.models || []).forEach(mm => {
          allSharedModelRows.push({
            model: typeof mm === 'string' ? mm : (mm.name || mm.id || 'Model'),
            owner: m.name + (m.isSelf ? ' (Sen)' : ''),
            online: m.online,
          });
        });
      });

      wv.innerHTML = `
        <div style="height:100%;display:flex;flex-direction:column;padding:18px 24px 20px 84px;gap:16px;overflow-y:auto;width:100%;background:radial-gradient(circle at 18% 0%, rgba(249,115,22,0.08), transparent 46%), #111317">
          <!-- Full-Width Industrial Server Header -->
          <div style="padding:18px 22px;border-radius:14px;background:linear-gradient(180deg, #1B1E24 0%, #15181D 100%);border:1px solid rgba(249,115,22,0.28);box-shadow:inset 0 1px 0 rgba(255,255,255,0.04);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:14px;min-width:0">
              <div style="width:48px;height:48px;border-radius:12px;background:rgba(249,115,22,0.16);border:1px solid rgba(249,115,22,0.45);display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:800;color:#FB923C;flex-shrink:0">
                ${esc(initials(serverName))}
              </div>
              <div style="min-width:0">
                <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
                  <h2 style="margin:0;font-size:19px;font-weight:700;color:#F4F4F5;letter-spacing:-0.01em">${esc(serverName)}</h2>
                  <span style="display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:6px;font-size:11px;font-weight:600;background:${p2pRunning ? 'rgba(249,115,22,0.16)' : 'rgba(113,113,122,0.18)'};color:${p2pRunning ? '#FB923C' : '#D4D4D8'};border:1px solid ${p2pRunning ? 'rgba(249,115,22,0.4)' : 'rgba(113,113,122,0.3)'}">
                    <span style="width:6px;height:6px;border-radius:50%;background:${p2pRunning ? '#F97316' : (p2pBusy ? '#FBBF24' : '#A1A1AA')}"></span>
                    ${p2pRunning ? 'SUNUCU AÇIK · P2P ŞİFRELİ' : (p2pBusy ? 'BAŞLATILIYOR...' : 'YEREL HAZIR')}
                  </span>
                  <span style="padding:3px 8px;border-radius:6px;font-size:10.5px;font-family:Consolas,monospace;background:#20242B;color:#A1A1AA;border:1px solid rgba(255,255,255,0.06)">IROH QUIC · E2E</span>
                </div>
                <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:12px;color:#A1A1AA;margin-top:5px;font-variant-numeric:tabular-nums">
                  <span><strong style="color:#F4F4F5">${onlineCount}/${totalCount}</strong> Çevrimiçi Üye</span>
                  <span style="color:#3F3F46">•</span>
                  <span><strong style="color:#FB923C">${totalSharedModels}</strong> Paylaşılan Model</span>
                  <span style="color:#3F3F46">•</span>
                  <span>GPU VRAM <strong style="color:#F4F4F5">${esc(vramSub)}</strong> (${vramPct}%)</span>
                  <span style="color:#3F3F46">•</span>
                  <span>RAM <strong style="color:#F4F4F5">${esc(ramSub)}</strong> (${ramPct}%)</span>
                </div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              ${!isMember ? `
                <button type="button" style="padding:9px 16px;font-size:12.5px;font-weight:700;border-radius:9px;border:1px solid #FB923C;background:#EA580C;color:#FFF;cursor:pointer" onclick="quickInviteTeamServer()">
                  ${p2pRunning && st.p2pInvite ? 'Davet Kodunu Kopyala' : '+ Üye Davet Et'}
                </button>
              ` : ''}
              <button type="button" class="btn-ghost" style="padding:8px 12px;font-size:12px;border-radius:9px;background:#20242B;border-color:rgba(255,255,255,0.1);color:#E4E4E7" onclick="refreshPeersList(this)">↻ Yenile</button>
              ${!isMember && (p2pRunning || p2pBusy) ? `<button type="button" class="btn-ghost" style="padding:8px 12px;font-size:12px;border-radius:9px;color:#FCA5A5;border-color:rgba(248,113,113,0.28)" onclick="togglePeerP2p(false)">Yayını Durdur</button>` : ''}
              <button type="button" class="btn-ghost" style="padding:8px 12px;font-size:12px;border-radius:9px;color:#FCA5A5;border-color:rgba(248,113,113,0.28)" onclick="dissolveStudioTeam()">${isMember ? 'Sunucudan Ayrıl' : 'Sunucuyu Kapat'}</button>
            </div>
          </div>

          <!-- Telemetry Strip (4 balanced KPI tiles) -->
          <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px">
            <div style="padding:13px 16px;border-radius:12px;background:#171A20;border:1px solid rgba(255,255,255,0.07)">
              <div style="font-size:10.5px;font-weight:600;color:#71717A;text-transform:uppercase;letter-spacing:0.06em">Aktif Bilgisayarlar</div>
              <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:6px">
                <span style="font-size:20px;font-weight:700;color:#F4F4F5;font-variant-numeric:tabular-nums">${onlineCount} <span style="font-size:12px;color:#71717A">/ ${totalCount}</span></span>
                <span style="font-size:11px;color:#FB923C;font-weight:600">${onlineCount === totalCount ? 'Tümü Açık' : 'Kısmi'}</span>
              </div>
            </div>
            <div style="padding:13px 16px;border-radius:12px;background:#171A20;border:1px solid rgba(255,255,255,0.07)">
              <div style="font-size:10.5px;font-weight:600;color:#71717A;text-transform:uppercase;letter-spacing:0.06em">Model Havuzu</div>
              <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:6px">
                <span style="font-size:20px;font-weight:700;color:#F4F4F5;font-variant-numeric:tabular-nums">${totalSharedModels}</span>
                <span style="font-size:11px;color:#A1A1AA">Erişilebilir</span>
              </div>
            </div>
            <div style="padding:13px 16px;border-radius:12px;background:#171A20;border:1px solid rgba(255,255,255,0.07)">
              <div style="font-size:10.5px;font-weight:600;color:#71717A;text-transform:uppercase;letter-spacing:0.06em">Tünel Protokolü</div>
              <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:6px">
                <span style="font-size:16px;font-weight:700;color:${p2pRunning ? '#FB923C' : '#D4D4D8'}">${p2pRunning ? 'P2P Aktif' : 'Beklemede'}</span>
                <span style="font-size:11px;font-family:Consolas,monospace;color:#71717A">QUIC</span>
              </div>
            </div>
            <div style="padding:13px 16px;border-radius:12px;background:#171A20;border:1px solid rgba(255,255,255,0.07)">
              <div style="font-size:10.5px;font-weight:600;color:#71717A;text-transform:uppercase;letter-spacing:0.06em">Yerel GPU Yükü</div>
              <div style="display:flex;align-items:center;gap:10px;margin-top:8px">
                <div style="flex:1;height:6px;border-radius:999px;background:#272B34;overflow:hidden">
                  <div style="width:${Math.min(100, Math.max(4, vramPct))}%;height:100%;background:linear-gradient(90deg,#EA580C,#FB923C)"></div>
                </div>
                <span style="font-size:12px;font-weight:700;color:#F4F4F5;font-variant-numeric:tabular-nums">${vramPct}%</span>
              </div>
            </div>
          </div>

          <!-- Main 2-Column Balanced Workspace -->
          <div style="display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:16px;align-items:start;flex:1">
            <!-- Left Column: Members + Shared Model Pool -->
            <div style="display:flex;flex-direction:column;gap:16px">
              <div style="padding:18px;border-radius:14px;background:#171A20;border:1px solid rgba(255,255,255,0.07);display:flex;flex-direction:column;gap:14px">
                <div style="display:flex;align-items:center;justify-content:space-between">
                  <div style="font-size:12.5px;font-weight:700;color:#E4E4E7;letter-spacing:0.04em;text-transform:uppercase">Bağlı Üyeler &amp; Bilgisayarlar</div>
                  <span style="font-size:11px;color:#A1A1AA;font-variant-numeric:tabular-nums">${onlineCount} çevrimiçi · ${totalCount - onlineCount} çevrimdışı</span>
                </div>
                <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px">
                  ${allMembers.map(m => `
                    <div style="padding:15px;border-radius:12px;background:#1D2028;border:1px solid ${m.online ? 'rgba(249,115,22,0.34)' : 'rgba(255,255,255,0.07)'};display:flex;flex-direction:column;gap:11px">
                      <div style="display:flex;align-items:center;gap:11px">
                        <div style="position:relative;width:40px;height:40px;border-radius:10px;background:${m.isSelf ? 'rgba(249,115,22,0.18)' : '#262A34'};border:1px solid ${m.online ? 'rgba(249,115,22,0.45)' : 'rgba(255,255,255,0.1)'};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;color:${m.isSelf ? '#FB923C' : '#E4E4E7'};flex-shrink:0">
                          ${esc(initials(m.name))}
                          <span style="position:absolute;right:-3px;bottom:-3px;width:11px;height:11px;border-radius:50%;background:${m.online ? '#F97316' : '#52525B'};border:2px solid #1D2028"></span>
                        </div>
                        <div style="min-width:0;flex:1">
                          <div style="font-size:13.5px;font-weight:700;color:#F4F4F5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.name)}${m.isSelf ? ' (Sen)' : ''}</div>
                          <div style="font-size:11.5px;color:${m.online ? '#FB923C' : '#71717A'};margin-top:2px">${m.online ? 'Bilgisayar Açık · Bağlı' : 'Çevrimdışı'}</div>
                        </div>
                      </div>
                      <div style="display:flex;align-items:center;justify-content:space-between;padding-top:9px;border-top:1px solid rgba(255,255,255,0.06);font-size:11.5px;color:#A1A1AA">
                        <span style="padding:2px 8px;border-radius:5px;background:#262A34;color:#D4D4D8;font-size:10.5px;font-weight:600">${esc(m.role)}</span>
                        <span style="font-family:Consolas,monospace;color:#E4E4E7">${m.modelCount} model</span>
                      </div>
                    </div>
                  `).join('')}

                  ${!isMember ? `
                    <button type="button" onclick="quickInviteTeamServer()" style="padding:15px;border-radius:12px;background:rgba(249,115,22,0.05);border:1.5px dashed rgba(249,115,22,0.34);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;cursor:pointer;min-height:112px;color:#A1A1AA">
                      <span style="font-size:20px;color:#FB923C;line-height:1">+</span>
                      <span style="font-size:13px;font-weight:700;color:#F4F4F5">Yeni Üye Davet Et</span>
                      <span style="font-size:11px;color:#A1A1AA">${p2pRunning && st.p2pInvite ? 'Davet kodunu kopyala' : 'P2P davet linki oluştur'}</span>
                    </button>
                  ` : ''}
                </div>
              </div>

              <!-- Shared Models & Live Port Table -->
              <div style="padding:18px;border-radius:14px;background:#171A20;border:1px solid rgba(255,255,255,0.07);display:flex;flex-direction:column;gap:12px">
                <div style="display:flex;align-items:center;justify-content:space-between">
                  <div style="font-size:12.5px;font-weight:700;color:#E4E4E7;letter-spacing:0.04em;text-transform:uppercase">Sunucudaki Paylaşılan Modeller</div>
                  <span style="font-size:11px;font-family:Consolas,monospace;color:#71717A">${allSharedModelRows.length} KAYIT</span>
                </div>
                ${allSharedModelRows.length ? `
                  <div style="display:flex;flex-direction:column;gap:6px">
                    ${allSharedModelRows.slice(0, 8).map(row => `
                      <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:9px;background:#1D2028;border:1px solid rgba(255,255,255,0.05);font-size:12px">
                        <span style="font-family:Consolas,monospace;color:#F4F4F5;font-weight:600">${esc(row.model)}</span>
                        <div style="display:flex;align-items:center;gap:10px">
                          <span style="color:#A1A1AA;font-size:11.5px">${esc(row.owner)}</span>
                          <span style="padding:2px 7px;border-radius:5px;font-size:10px;font-weight:700;background:${row.online ? 'rgba(249,115,22,0.16)' : 'rgba(113,113,122,0.18)'};color:${row.online ? '#FB923C' : '#A1A1AA'}">${row.online ? 'HAZIR' : 'KAPALI'}</span>
                        </div>
                      </div>
                    `).join('')}
                  </div>
                ` : `
                  <div style="padding:14px;border-radius:10px;background:#1D2028;border:1px solid rgba(255,255,255,0.05);font-size:12px;color:#A1A1AA;display:flex;align-items:center;justify-content:space-between;gap:12px">
                    <span>Henüz paylaşılan yerel model algılanmadı. Ollama, LM Studio veya FreeLLMAPI açıkken otomatik listelenir.</span>
                    <button type="button" class="btn-ghost" style="padding:5px 10px;font-size:11px;white-space:nowrap" onclick="refreshPeersList(this)">Tara</button>
                  </div>
                `}
              </div>
            </div>

            <!-- Right Column: Invite, Share Services & Tunnel Ports -->
            <div style="display:flex;flex-direction:column;gap:14px">
              <div style="padding:18px;border-radius:14px;background:#171A20;border:1px solid rgba(249,115,22,0.24);display:flex;flex-direction:column;gap:12px">
                <div style="display:flex;align-items:center;justify-content:space-between">
                  <div style="font-size:13px;font-weight:700;color:#F4F4F5">İnsan Davet Et</div>
                  <span style="font-size:10.5px;font-family:Consolas,monospace;color:#FB923C">espeer://</span>
                </div>
                ${!isMember ? `
                  ${p2p.error ? `<div style="font-size:11.5px;color:#FCA5A5">Hata: ${esc(p2p.error)}</div>` : ''}
                  ${p2pRunning && st.p2pInvite ? `
                    <div style="display:flex;flex-direction:column;gap:8px">
                      <div style="font-size:11.5px;color:#A1A1AA">Bu davet kodunu arkadaşına gönder:</div>
                      <input class="settings-search" style="margin:0;width:100%;padding:9px 10px;font-size:11px;font-family:Consolas,monospace;background:#111317!important;border:1px solid rgba(249,115,22,0.3)!important;border-radius:8px;color:#FB923C!important" readonly value="${esc(st.p2pInvite)}">
                      <button type="button" style="padding:9px 12px;font-size:12px;font-weight:700;border-radius:8px;border:1px solid #FB923C;background:#EA580C;color:#FFF;cursor:pointer;width:100%" onclick="copyTextToClipboard('${esc(st.p2pInvite)}','Davet kodu kopyalandı!')">Davet Kodunu Kopyala</button>
                    </div>
                  ` : `
                    <div style="font-size:12px;color:#A1A1AA;line-height:1.45">Arkadaşlarının sunucuna bağlanabilmesi için P2P davet bağlantısını başlat.</div>
                    <button type="button" style="padding:9px 12px;font-size:12.5px;font-weight:700;border-radius:8px;border:1px solid #FB923C;background:#EA580C;color:#FFF;cursor:pointer;width:100%" onclick="togglePeerP2p(true)">${p2pBusy ? 'Bağlantı Hazırlanıyor...' : 'Davet Kodu Oluştur'}</button>
                  `}
                  <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:12px;display:flex;flex-direction:column;gap:8px">
                    <div style="font-size:11.5px;color:#A1A1AA">Başka bir üyenin kodunu ekle:</div>
                    <div style="display:flex;gap:6px">
                      <input id="peerInviteInput" class="settings-search" style="margin:0;flex:1;min-width:0;padding:8px 9px;font-size:11px;font-family:Consolas,monospace;background:#111317!important;border:1px solid rgba(255,255,255,0.12)!important;border-radius:8px;color:#F4F4F5!important" placeholder="espeer://...">
                      <button type="button" class="btn-ghost" style="padding:8px 12px;font-size:11.5px;border-radius:8px;white-space:nowrap;background:#20242B;color:#F4F4F5" onclick="addPeerFriend(this)">+ Ekle</button>
                    </div>
                  </div>
                ` : `<div style="font-size:12px;color:#A1A1AA">Bu sunucuya üye olarak bağlısın. Yeni üye davetini yalnızca sunucu sahibi oluşturabilir.</div>`}
              </div>

              <div style="padding:18px;border-radius:14px;background:#171A20;border:1px solid rgba(255,255,255,0.07);display:flex;flex-direction:column;gap:12px">
                <div style="display:flex;align-items:center;justify-content:space-between">
                  <div style="font-size:13px;font-weight:700;color:#F4F4F5">Paylaşılan Servisler</div>
                  <button type="button" class="sw ${st.enabled ? 'on' : ''}" onclick="savePeerShareSettings({enabled:${!st.enabled}})" title="Paylaşımı Aç/Kapat"></button>
                </div>
                <div style="font-size:11.5px;color:#A1A1AA">Sunucudaki üyelerin erişebileceği yerel kaynaklar:</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button type="button" class="am-pill ${sh.ollama !== false ? 'active' : ''}" onclick="savePeerShareSettings({shareServices:{...(peerMeshState?.shareServices||{}),ollama:${sh.ollama === false}}})">Ollama</button>
                  <button type="button" class="am-pill ${sh.lmstudio !== false ? 'active' : ''}" onclick="savePeerShareSettings({shareServices:{...(peerMeshState?.shareServices||{}),lmstudio:${sh.lmstudio === false}}})">LM Studio</button>
                  <button type="button" class="am-pill ${sh.freellmapi ? 'active' : ''}" onclick="savePeerShareSettings({shareServices:{...(peerMeshState?.shareServices||{}),freellmapi:${!sh.freellmapi}}})">FreeLLMAPI</button>
                </div>
                <div style="border-top:1px solid rgba(255,255,255,0.07);padding-top:10px;display:flex;flex-direction:column;gap:6px;font-size:11.5px">
                  <div style="color:#71717A;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em">Yerel Stüdyo Portları</div>
                  <div style="display:flex;justify-content:space-between;color:#D4D4D8"><span>MetaNova Sunucu</span><span style="font-family:Consolas,monospace;color:#FB923C">:4173</span></div>
                  <div style="display:flex;justify-content:space-between;color:#D4D4D8"><span>Modly 3D Motoru</span><span style="font-family:Consolas,monospace;color:#A1A1AA">:8766</span></div>
                  <div style="display:flex;justify-content:space-between;color:#D4D4D8"><span>Blender Köprüsü</span><span style="font-family:Consolas,monospace;color:#A1A1AA">:9876</span></div>
                  <div style="display:flex;justify-content:space-between;color:#71717A;padding-top:4px"><span>Son Senkron</span><span style="font-family:Consolas,monospace">${esc(clockTxt)}</span></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }



    function renderVaultImgCard(im) {
      const pEsc = esc(im.path).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const projEsc = esc(im.project).replace(/'/g, "\\'");
      return `
        <article class="vk-card ${im.isApproved ? 'approved' : ''}">
          <div class="vk-thumb clickable" onclick="openLightbox('${esc(im.url)}','${esc(im.name)}')">
            <img src="${esc(im.url)}" alt="${esc(im.name)}">
            <span class="vk-ext-badge ${im.isApproved ? 'is-ok' : ''}">${im.isApproved ? '★ ' : ''}${esc(im.ext || 'IMG')}</span>
            <button type="button" class="vk-trash-btn" onclick="event.stopPropagation();trashVaultItem('${pEsc}','${projEsc}')" title="Çöp Kutusuna At (10 gün saklanır)">${ICO_TRASH}</button>
          </div>
          <div class="vk-body">
            <div class="vk-name" title="${esc(im.name)}">${esc(im.name)}</div>
            <div class="vk-meta">
              <span class="vk-meta-proj" title="${esc(im.project)}">${esc(im.project)}</span>
              <span>${_vaultFormatSize(im.sizeKb)} · ${esc(im.mtimeStr || '')}</span>
            </div>
            <div class="vk-actions">
              <button type="button" class="vk-btn ${im.isApproved ? 'approve-active' : ''}" onclick="toggleVaultApprove('${pEsc}',${im.isApproved ? 'true' : 'false'})">${im.isApproved ? VK_ICO.starFill : VK_ICO.star}${im.isApproved ? 'Onaylı' : 'Onayla'}</button>
              <button type="button" class="vk-btn" onclick="openVaultItem('${pEsc}','folder')" title="Klasörde Göster">${VK_ICO.folder}Aç</button>
            </div>
          </div>
        </article>
      `;
    }

    function renderVaultUiCard(u) {
      const pEsc = esc(u.path).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const projEsc = esc(u.project).replace(/'/g, "\\'");
      return `
        <article class="vk-card ${u.isApproved ? 'approved' : ''}">
          <div class="vk-thumb ${u.isImage ? 'clickable' : ''}" ${u.isImage ? `onclick="openLightbox('${esc(u.url)}','${esc(u.name)}')"` : ''}>
            ${u.isImage ? `<img src="${esc(u.url)}" alt="${esc(u.name)}">` : `<div class="vk-thumb-glyph">${VK_ICO.layout}</div>`}
            <span class="vk-ext-badge ${u.isApproved ? 'is-ok' : ''}">${u.isApproved ? '★ ' : ''}${esc(u.ext || 'UI')}</span>
            <button type="button" class="vk-trash-btn" onclick="event.stopPropagation();trashVaultItem('${pEsc}','${projEsc}')" title="Çöp Kutusuna At (10 gün saklanır)">${ICO_TRASH}</button>
          </div>
          <div class="vk-body">
            <div class="vk-name" title="${esc(u.name)}">${esc(u.name)}</div>
            <div class="vk-meta">
              <span class="vk-meta-proj" title="${esc(u.project)}">${esc(u.project)}</span>
              <span>${_vaultFormatSize(u.sizeKb)} · ${esc(u.mtimeStr || '')}</span>
            </div>
            <div class="vk-actions">
              <button type="button" class="vk-btn ${u.isApproved ? 'approve-active' : ''}" onclick="toggleVaultApprove('${pEsc}',${u.isApproved ? 'true' : 'false'})">${u.isApproved ? VK_ICO.starFill : VK_ICO.star}${u.isApproved ? 'Onaylı' : 'Onayla'}</button>
              <button type="button" class="vk-btn" onclick="openVaultItem('${pEsc}','folder')" title="Klasörde Göster">${VK_ICO.folder}Aç</button>
            </div>
          </div>
        </article>
      `;
    }

    function renderVaultAudioCard(a) {
      const pEsc = esc(a.path).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const projEsc = esc(a.project).replace(/'/g, "\\'");
      return `
        <article class="vk-card ${a.isApproved ? 'approved' : ''}">
          <div class="vk-thumb" style="aspect-ratio:16/7">
            <div class="vk-thumb-glyph" style="width:40px;height:40px;color:#7DD3FC">${VK_ICO.wave}</div>
            <span class="vk-ext-badge ${a.isApproved ? 'is-ok' : ''}">${a.isApproved ? '★ ' : ''}${esc(a.ext || 'AUDIO')}</span>
            <button type="button" class="vk-trash-btn" onclick="event.stopPropagation();trashVaultItem('${pEsc}','${projEsc}')" title="Çöp Kutusuna At (10 gün saklanır)">${ICO_TRASH}</button>
          </div>
          <div class="vk-body">
            <div class="vk-name" title="${esc(a.name)}">${esc(a.name)}</div>
            <audio controls preload="none" src="${esc(a.url)}" class="vk-audio-bar"></audio>
            <div class="vk-meta">
              <span class="vk-meta-proj" title="${esc(a.project)}">${esc(a.project)}</span>
              <span>${_vaultFormatSize(a.sizeKb)} · ${esc(a.mtimeStr || '')}</span>
            </div>
            <div class="vk-actions">
              <button type="button" class="vk-btn ${a.isApproved ? 'approve-active' : ''}" onclick="toggleVaultApprove('${pEsc}',${a.isApproved ? 'true' : 'false'})">${a.isApproved ? VK_ICO.starFill : VK_ICO.star}${a.isApproved ? 'Onaylı' : 'Onayla'}</button>
              <button type="button" class="vk-btn" onclick="openVaultItem('${pEsc}','folder')" title="Klasörde Göster">${VK_ICO.folder}Aç</button>
            </div>
          </div>
        </article>
      `;
    }

    function renderVaultListRow(item, kind) {
      const pEsc = esc(item.path).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const projEsc = esc(item.project).replace(/'/g, "\\'");
      const thumbUrl = kind === 'models' ? item.previewUrl : ((kind === 'images' || (kind === 'ui' && item.isImage)) ? item.url : '');
      const glyph = kind === 'models' ? VK_ICO.cube : (kind === 'ui' ? VK_ICO.layout : (kind === 'audio' ? VK_ICO.wave : VK_ICO.image));
      return `
        <div class="vk-row">
          <div class="vk-row-thumb" ${thumbUrl ? `onclick="openLightbox('${esc(thumbUrl)}','${esc(item.name)}')"` : ''}>
            ${thumbUrl ? `<img src="${esc(thumbUrl)}" alt="">` : glyph}
          </div>
          <div class="vk-name" title="${esc(item.name)}">${esc(item.name)}</div>
          <span class="vk-ext-badge ${item.isApproved ? 'is-ok' : ''}" style="position:static;justify-self:start">${item.isApproved ? '★ ' : ''}${esc(item.ext || kind.toUpperCase())}</span>
          <span class="vk-meta-proj vk-col-hide" style="font-size:11.5px">${esc(item.project)}</span>
          <span class="vk-col-hide" style="font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums;font-size:11px;color:#94A3B8">${_vaultFormatSize(item.sizeKb)}</span>
          <span class="vk-col-hide" style="font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums;font-size:11px;color:#64748B">${esc(item.mtimeStr || '')}</span>
          <div style="display:flex;gap:5px">
            <button type="button" class="vk-btn ${item.isApproved ? 'approve-active' : ''}" style="flex:0 0 auto;padding:0 8px" onclick="toggleVaultApprove('${pEsc}',${item.isApproved ? 'true' : 'false'})">${item.isApproved ? VK_ICO.starFill : VK_ICO.star}</button>
            <button type="button" class="vk-btn" style="flex:0 0 auto;padding:0 8px" onclick="openVaultItem('${pEsc}','folder')" title="Klasörde Göster">${VK_ICO.folder}</button>
            <button type="button" class="vk-btn danger" style="flex:0 0 auto;padding:0 8px" onclick="trashVaultItem('${pEsc}','${projEsc}')" title="Çöp Kutusuna At">${ICO_TRASH}</button>
          </div>
        </div>
      `;
    }



    function _renderVaultSection(title, items, cardFn, kind) {
      if (!items.length) return '';
      return `
        <section class="vk-sec">
          <div class="vk-sec-hdr">
            <span class="vk-sec-title">${title}</span>
            <span class="vk-sec-meta">${items.length} öğe</span>
          </div>
          ${vaultViewMode === 'list'
            ? `<div class="vk-list">${items.map(it => renderVaultListRow(it, kind)).join('')}</div>`
            : `<div class="vk-grid">${items.map(cardFn).join('')}</div>`
          }
        </section>
      `;
    }

    function renderVault() {
      const vv = document.getElementById('vaultView');
      if (!vv) return;
      const q = (vaultSearchQuery || '').trim().toLowerCase();
      const matchFn = it => {
        if (vaultProjFilter !== 'all' && it.project !== vaultProjFilter) return false;
        if (q && !(`${it.name || ''} ${it.project || ''} ${it.ext || ''}`).toLowerCase().includes(q)) return false;
        return true;
      };
      const models = _vaultSortItems((vaultData.models || []).filter(matchFn));
      const images = _vaultSortItems((vaultData.images || []).filter(matchFn));
      const uiItems = _vaultSortItems((vaultData.ui || []).filter(matchFn));
      const audioItems = _vaultSortItems((vaultData.audio || []).filter(matchFn));
      const trash = (vaultData.trash || []).filter(t => !q || (`${t.name || ''} ${t.project || ''}`).toLowerCase().includes(q));
      const appModels = models.filter(m => m.isApproved);
      const appImages = images.filter(im => im.isApproved);
      const appUi = uiItems.filter(u => u.isApproved);
      const appAudio = audioItems.filter(a => a.isApproved);
      const appTotal = appModels.length + appImages.length + appUi.length + appAudio.length;
      const totalCount = models.length + images.length + uiItems.length + audioItems.length;
      const showApprovedOnly = vaultTypeFilter === 'approved';
      const showTrashOnly = vaultTypeFilter === 'trash';
      const showModels = vaultTypeFilter === 'all' || vaultTypeFilter === 'models';
      const showImages = vaultTypeFilter === 'all' || vaultTypeFilter === 'images';
      const showUi = vaultTypeFilter === 'all' || vaultTypeFilter === 'ui';
      const showAudio = vaultTypeFilter === 'all' || vaultTypeFilter === 'audio';
      const projs = vaultData.projects || [];

      const pills = [
        ['all', 'Tümü', totalCount, ''],
        ['approved', 'Onaylananlar', appTotal, 'is-approved'],
        ['models', '3D Modeller', models.length, ''],
        ['images', 'Görseller', images.length, ''],
        ['ui', 'UI & Arayüz', uiItems.length, ''],
        ['audio', 'Ses & SFX', audioItems.length, ''],
        ['trash', 'Çöp Kutusu', (vaultData.trash || []).length, 'is-trash'],
      ];

      vv.innerHTML = `
        <header class="vk-hdr">
          <div class="vk-title">
            <span class="vk-dot"></span>
            <span>METANOVA</span><span style="color:#475569">//</span><span style="color:#6EE7B7">${t('tb_vault')}</span>
          </div>
          <div class="vk-controls">
            <div class="vk-search-wrap">
              ${VK_ICO.search}
              <input class="vk-search" placeholder="Dosya, proje veya uzantı ara..." value="${esc(vaultSearchQuery)}" oninput="_vaultOnSearch(this)">
            </div>
            <select class="vk-select" onchange="vaultProjFilter=this.value;renderVault()" title="Klasöre göre filtrele">
              <option value="all" ${vaultProjFilter === 'all' ? 'selected' : ''}>Tüm Klasörler</option>
              ${projs.map(p => `<option value="${esc(p)}" ${vaultProjFilter === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}
            </select>
            <select class="vk-select" onchange="vaultSortBy=this.value;renderVault()" title="Sıralama">
              <option value="newest" ${vaultSortBy === 'newest' ? 'selected' : ''}>En Yeni</option>
              <option value="name" ${vaultSortBy === 'name' ? 'selected' : ''}>Ada Göre</option>
              <option value="size" ${vaultSortBy === 'size' ? 'selected' : ''}>Boyuta Göre</option>
            </select>
            <div class="vk-seg" role="group" aria-label="Görünüm">
              <button type="button" class="vk-seg-btn ${vaultViewMode === 'grid' ? 'active' : ''}" onclick="vaultViewMode='grid';renderVault()" title="Izgara Görünümü">${VK_ICO.grid}</button>
              <button type="button" class="vk-seg-btn ${vaultViewMode === 'list' ? 'active' : ''}" onclick="vaultViewMode='list';renderVault()" title="Liste Görünümü">${VK_ICO.list}</button>
            </div>
            <button type="button" class="vk-icon-btn" onclick="loadVault()" title="Yenile">${VK_ICO.refresh}Yenile</button>
          </div>
        </header>

        <div class="vk-filters">
          <div class="vk-pill-row">
            ${pills.map(([k, lbl, cnt, cls]) => `
              <button type="button" class="vk-pill ${cls} ${vaultTypeFilter === k ? 'active' : ''}" onclick="vaultTypeFilter='${k}';renderVault()">
                <span>${lbl}</span><span class="vk-cnt">${cnt}</span>
              </button>
            `).join('')}
          </div>
          <span class="vk-sec-meta">${showTrashOnly ? trash.length : (showApprovedOnly ? appTotal : totalCount)} sonuç</span>
        </div>

        ${showTrashOnly ? `
          <div class="vk-trash-banner">
            <span>Çöp kutusundaki dosyalar 10 gün boyunca saklanır; ardından kalıcı olarak silinir.</span>
            ${(vaultData.trash || []).length ? `<button type="button" class="vk-btn danger" style="flex:0 0 auto;padding:0 12px" onclick="emptyVaultTrash()">${ICO_TRASH}Tümünü Kalıcı Sil (${(vaultData.trash || []).length})</button>` : ''}
          </div>
          ${trash.length ? `
            <div class="vk-grid">
              ${trash.map(t => `
                <article class="vk-card trashed">
                  <div class="vk-thumb ${t.isImage ? 'clickable' : ''}" ${t.isImage ? `onclick="openLightbox('${esc(t.url)}','${esc(t.name)}')"` : ''}>
                    ${t.isImage ? `<img src="${esc(t.url)}" style="opacity:.72" alt="${esc(t.name)}">` : `<div class="vk-thumb-glyph">${VK_ICO.cube}</div>`}
                    <span class="vk-ext-badge is-warn">${t.daysLeft}g kaldı</span>
                  </div>
                  <div class="vk-body">
                    <div class="vk-name" title="${esc(t.name)}">${esc(t.name)}</div>
                    <div class="vk-meta">
                      <span class="vk-meta-proj">${esc(t.project)}</span>
                      <span>${_vaultFormatSize(t.sizeKb)} · ${esc(t.deletedStr || '')}</span>
                    </div>
                    <div class="vk-actions">
                      <button type="button" class="vk-btn primary" onclick="manageTrashItem('${esc(t.id)}','restore')">${VK_ICO.restore}Geri Al</button>
                      <button type="button" class="vk-btn danger" onclick="manageTrashItem('${esc(t.id)}','purge')">Sil</button>
                    </div>
                  </div>
                </article>
              `).join('')}
            </div>
          ` : `<div class="vk-empty">${VK_ICO.vault}<b>Çöp kutusu boş</b><span>Silinen 3D model, görsel, UI ve ses dosyaları 10 gün burada tutulur.</span></div>`}
        ` : ''}

        ${(!showTrashOnly && showApprovedOnly) ? (
          appTotal ? [
            _renderVaultSection('Onaylı 3D Modeller', appModels, renderVaultModelCard, 'models'),
            _renderVaultSection('Onaylı Görseller', appImages, renderVaultImgCard, 'images'),
            _renderVaultSection('Onaylı UI & Arayüz', appUi, renderVaultUiCard, 'ui'),
            _renderVaultSection('Onaylı Ses & SFX', appAudio, renderVaultAudioCard, 'audio'),
          ].join('') : `<div class="vk-empty">${VK_ICO.vault}<b>Henüz onaylanan çıktı yok</b><span>Beğendiğin varlıkların üzerindeki Onayla butonuna basarak buraya sabitleyebilirsin.</span></div>`
        ) : ''}

        ${(!showTrashOnly && !showApprovedOnly) ? (
          ((showModels && models.length) || (showImages && images.length) || (showUi && uiItems.length) || (showAudio && audioItems.length)) ? [
            showModels ? _renderVaultSection('3D Modeller', models, renderVaultModelCard, 'models') : '',
            showImages ? _renderVaultSection('Üretim & Konsept Görselleri', images, renderVaultImgCard, 'images') : '',
            showUi ? _renderVaultSection('UI & Arayüz Tasarımları', uiItems, renderVaultUiCard, 'ui') : '',
            showAudio ? _renderVaultSection('Ses & SFX Dosyaları', audioItems, renderVaultAudioCard, 'audio') : '',
          ].join('') : `<div class="vk-empty">${VK_ICO.vault}<b>Eşleşen dosya bulunamadı</b><span>${q ? `"${esc(vaultSearchQuery)}" aramasına uygun çıktı yok. Filtreleri temizleyebilirsin.` : 'Bu kategoride henüz kayıtlı bir üretim çıktısı bulunmuyor.'}</span></div>`
        ) : ''}
      `;
    }

    function selectTrelloList(idx) {
      selectedTrelloListIdx = idx;
      trelloSearchQuery = '';
      renderTrelloBoard();
    }

    function toggleTrelloCard(key) {
      if (openTrelloCards.has(key)) openTrelloCards.delete(key);
      else openTrelloCards.add(key);
      renderTrelloBoard();
    }

    function onTrelloSearch(val) {
      trelloSearchQuery = val;
      renderTrelloBoard(true);
    }

    function renderSidebarTrello() {
      const nav = document.getElementById('trelloNav');
      nav.innerHTML = trelloBoards.map(b => `
        <button class="nav-btn ${activeView === b.id ? 'active' : ''}" id="nav-${b.id}" onclick="switchView('${b.id}')">
          <span class="nav-dot" style="background:${b.accent};box-shadow:0 0 8px ${b.accent}"></span>
          <div class="nav-info">
            <span class="nav-name">${esc(b.shortName)}</span>
            <span class="nav-sub">${b.listCount} Katman • ${b.cardCount} Kart</span>
          </div>
        </button>
      `).join('');
      const totalLists = trelloBoards.reduce((s,b) => s + (b.listCount || 0), 0);
      const totalCards = trelloBoards.reduce((s,b) => s + (b.cardCount || 0), 0);
      document.getElementById('sidebarFoot').textContent = `3 Pano • ${totalLists} Katman • ${totalCards} Kart`;
      const strip = document.getElementById('chatTrelloStrip');
      if (strip) {
        const curProj = (currentTabObj()?.project || 'Genel Stüdyo');
        strip.innerHTML = trelloBoards.map(b => {
          const isSel = curProj.toLowerCase() === (b.shortName || '').toLowerCase();
          return `
          <button class="chat-trello-card ${isSel ? 'active' : ''}" onclick="selectChatProject('${esc(b.shortName)}')">
            <div style="display:flex;align-items:center;gap:9px">
              <span class="nav-dot" style="background:${b.accent};box-shadow:0 0 8px ${b.accent}"></span>
              <div style="text-align:left">
                <div style="font-size:12.5px;font-weight:700">${esc(b.shortName)}</div>
                <div style="font-size:11px;color:var(--muted);font-family:Consolas,monospace">${b.listCount} Katman • ${b.cardCount} Kart</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-family:Consolas,monospace;font-size:11.5px;font-weight:700;color:${isSel ? '#FCD34D' : b.accent}">${isSel ? '✓ Seçili' : `%${b.overall ?? 0}`}</span>
              <span onclick="event.stopPropagation();switchView('${b.id}')" title="Panoyu Aç" style="font-size:11px;color:var(--muted);padding:2px 6px;border-radius:6px;background:rgba(255,255,255,0.05)">↗</span>
            </div>
          </button>`;
        }).join('');
      }
      if (typeof renderHudDrawer === 'function') renderHudDrawer();
    }

    function renderTrelloBoard(keepFocus) {
      const b = trelloBoards.find(x => x.id === activeView);
      const tv = document.getElementById('trelloView');
      if (!b) { tv.innerHTML = '<div class="card">Pano bulunamadı.</div>'; return; }

      const q = trelloSearchQuery.trim().toLowerCase();
      let rows = [];
      let headerLabel = '';

      if (q) {
        b.lists.forEach((lst, li) => {
          lst.cards.forEach((c, ci) => {
            if (c.name.toLowerCase().includes(q) || (c.desc && c.desc.toLowerCase().includes(q)) || lst.name.toLowerCase().includes(q)) {
              rows.push({ listName: lst.name, card: c, key: `${b.id}-${li}-${ci}` });
            }
          });
        });
        headerLabel = `"${esc(trelloSearchQuery)}" araması • ${rows.length} sonuç`;
      } else {
        const curList = b.lists[selectedTrelloListIdx] || b.lists[0];
        if (curList) {
          rows = curList.cards.map((c, ci) => ({ listName: curList.name, card: c, key: `${b.id}-${selectedTrelloListIdx}-${ci}` }));
          headerLabel = `${esc(curList.name)} • ${curList.cardCount} kart`;
        }
      }

      const ov = b.overall ?? 0;
      const ast = b.assets || {};
      const brk = b.breakdown || [];
      const blkList = b.blockers || [];
      const nxtList = b.nextSteps || [];

      tv.innerHTML = `
        <div class="bento">
          <!-- 1. Proje Tamamlanma Gauge -->
          <section class="card span-4">
            <div class="card-head">
              <span class="card-title">${esc(b.shortName)} Tamamlanma</span>
              <span class="tag" style="color:${b.accent}">${esc(b.lastActivity)}</span>
            </div>
            <div class="gauge-wrap">
              <div class="gauge" style="--pct: ${ov}%">
                <div class="gauge-in">
                  <div class="gauge-num">${ov}%</div>
                  <div class="gauge-lbl">İLERLEME</div>
                </div>
              </div>
              <div class="stat-mini">
                <div class="stat-row"><span>Tamamlanan Katman</span><b style="color:var(--emerald)">${b.done ?? 0}</b></div>
                <div class="stat-row"><span>Devam Eden Katman</span><b style="color:var(--cyan)">${b.inProgress ?? 0}</b></div>
                <div class="stat-row"><span>Bekleyen Katman</span><b style="color:var(--muted)">${b.pending ?? 0}</b></div>
                <div class="stat-row" style="border:0"><span>Blokaj</span><b style="color:var(--amber)">${b.blockerCount ?? blkList.length}</b></div>
              </div>
            </div>
          </section>

          <!-- 2. Departman / Faz Kırılımı -->
          <section class="card span-4">
            <div class="card-head">
              <span class="card-title">Trello & Katman İlerlemesi</span>
              <span class="tag">${b.listCount} KATMAN</span>
            </div>
            <div>
              ${brk.map(x => `
                <div class="bar-row">
                  <div class="bar-head"><span>${esc(x.name)}</span><b>${x.pct}%</b></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${x.pct}%"></div></div>
                </div>
              `).join('')}
            </div>
          </section>

          <!-- 3. Proje Asset & Trello Özeti -->
          <section class="card span-4">
            <div class="card-head">
              <span class="card-title">Proje Asset & Trello</span>
              <a class="tag" href="${esc(b.url)}" target="_blank" rel="noopener" style="text-decoration:none">TRELLO'DA AÇ ↗</a>
            </div>
            <div class="asset-grid">
              <div class="asset-box"><div class="num" style="color:${b.accent}">${b.completedCards ?? 0} / ${b.cardCount}</div><div class="lbl">Tamamlanan / Trello Kartı (${b.listCount} Katman)</div></div>
              <div class="asset-box"><div class="num">${(ast.targetModels ?? 0) > 0 ? `${ast.doneModels ?? ast.fbx ?? 0} / ${ast.targetModels}` : (ast.fbx ?? 0)}</div><div class="lbl">${(ast.targetModels ?? 0) > 0 ? 'Üretilen / Hedef Model' : 'FBX Model'}</div></div>
              <div class="asset-box"><div class="num">${ast.blend ?? 0}</div><div class="lbl">.blend Sahne</div></div>
              <div class="asset-box"><div class="num">${ast.refs ?? 0}</div><div class="lbl">Referans Dosyası</div></div>
            </div>
          </section>

          <!-- 4. Proje Faz Hattı + Kartlar -->
          <section class="card span-7">
            <div class="card-head">
              <span class="card-title">${esc(b.name)} • Katman Hattı (Tıkla → Kartlar → Detay)</span>
              <div class="trello-actions">
                <input class="search-box" id="trelloSearchInput" type="text" placeholder="Kart veya katman ara..." value="${esc(trelloSearchQuery)}" oninput="onTrelloSearch(this.value)" />
              </div>
            </div>

            <div class="phase-strip">
              ${b.lists.map((lst, i) => {
                const lp = lst.pct ?? 0;
                const stCls = lp === 100 ? 'done' : (lp > 0 ? 'prog' : '');
                const isAct = !q && i === selectedTrelloListIdx;
                const shortTitle = lst.name.replace(/^Faz\s*\d+:\s*/i, '');
                return `
                  <div class="p-node p-node-sm ${stCls} ${isAct ? 'active' : ''}" onclick="selectTrelloList(${i})" title="${esc(lst.name)}">
                    <div class="p-dot">${lp}%</div>
                    <div class="p-title">${i + 1}. ${esc(shortTitle)}</div>
                    <div class="p-meta">${lst.cardCount} kart</div>
                  </div>
                `;
              }).join('')}
            </div>

            <div class="detail-panel">
              <div class="detail-header">
                <span>${headerLabel}</span>
                <span>%${(b.lists[selectedTrelloListIdx]?.pct ?? 0)} • Detay için karta tıkla</span>
              </div>
              ${rows.length ? rows.map((r, idx) => {
                const isOpen = openTrelloCards.has(r.key);
                return `
                  <div class="item-line ${isOpen ? 'open' : ''}" onclick="toggleTrelloCard('${r.key}')">
                    <div class="item-row">
                      <div class="item-left">
                        <span class="item-arrow">▶</span>
                        <span class="item-num">${idx + 1}.</span>
                        <span>${esc(r.card.name)}</span>
                      </div>
                      <div class="item-right">
                        ${q ? `<span class="badge st-prog">${esc(r.listName.split(':')[0])}</span>` : ''}
                        ${r.card.dueComplete ? `<span class="badge st-done">Tamamlandı</span>` : `<span class="badge st-wait">Planlandı</span>`}
                      </div>
                    </div>
                    <div class="item-detail">
                      ${r.card.desc ? esc(r.card.desc) : 'Açıklama özeti yok.'}
                      ${r.card.url ? `<div style="margin-top:6px"><a href="${esc(r.card.url)}" target="_blank" rel="noopener" style="color:var(--cyan);font-weight:700;text-decoration:none">Kartı Trello'da Aç ↗</a></div>` : ''}
                    </div>
                  </div>
                `;
              }).join('') : '<div style="padding:12px;color:var(--muted);font-size:13px">Eşleşen kart bulunamadı.</div>'}
            </div>
          </section>

          <!-- 5. Proje Blokajları & Sıradaki Adımlar -->
          <section class="card span-5">
            <div class="card-head">
              <span class="card-title">Blokajlar & Sıradaki Adımlar</span>
              <span class="tag">AKSİYON</span>
            </div>
            <ul class="clean-list warn" style="margin-bottom:14px">
              ${blkList.map((x, i) => `<li><b>${i + 1}.</b> ${esc(x)}</li>`).join('')}
            </ul>
            <ul class="clean-list">
              ${nxtList.map((x, i) => `<li><b>${i + 1}.</b> ${esc(x)}</li>`).join('')}
            </ul>
          </section>
        </div>
      `;
      if (keepFocus) {
        const inp = document.getElementById('trelloSearchInput');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }
    }

    async function loadTrello() {
      try {
        const res = await fetch('/api/trello?_=' + Date.now());
        const data = await res.json();
        trelloBoards = data.boards || [];
        renderSidebarTrello();
        if (activeView !== 'overview') renderTrelloBoard();
      } catch (e) {
        document.getElementById('sidebarFoot').textContent = 'Trello yüklenemedi';
      }
    }

    function setPill(id, ok) {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.remove('on', 'off');
      el.classList.add(ok ? 'on' : 'off');
    }

    function statusClass(s) {
      s = s.toLowerCase();
      if (s.includes('tamam')) return 'st-done';
      if (s.includes('devam')) return 'st-prog';
      if (s.includes('eriş') || s.includes('hata')) return 'st-err';
      return 'st-wait';
    }

    function classifyTask(name) {
      const n = name.toLowerCase();
      if (n.includes('ajan') || n.includes('skill') || n.includes('referans') || n.includes('moodboard')) return 'faz1';
      if (n.includes('3d') || n.includes('fbx') || n.includes('asset') || n.includes('bake') || n.includes('pbr')) return 'faz2';
      if (n.includes('entegrasyon') || n.includes('oyun kodu') || n.includes('ue5') || n.includes('luau') || n.includes('motor')) return 'faz3';
      return 'faz4';
    }

    function getDetailText(t) {
      const n = t.name.toLowerCase();
      if (n.includes('ajan')) return 'Yol: ./StudioPack/agents/ — 9 rolün AGENTS.md şablonları yüklendi ve aktif.';
      if (n.includes('skill')) return 'Yol: ./StudioPack/skills/ — 7 SKILL.md paketi + Blender & UE5 Python scriptleri py_compile ile doğrulandı.';
      if (n.includes('referans')) return 'Yol: ./References — 00-INDEX.md, 00-Studio-Moodboard.canvas ve görsel indeks hazır.';
      if (n.includes('3d modelleme')) return 'Kaynak: ./Exports/MechForge — MARK1 kilitli, MARK2 aktif, 21 modül mimarisi tamamlandı.';
      if (n.includes('mvp fbx')) return 'Yol: ./Exports/FBX/M_MVP — 26 FBX, 1 manifest.json, 1 .blend.';
      if (n.includes('roblox asset')) return 'Yol: ./Exports — Roblox varlık paketleri (FBX + BLEND).';
      if (n.includes('ue5 entegrasyon')) return 'Durum: FBX dosyaları hazır, UE 5.8 import + Nanite + LOD0/LOD1 + 2048px ORM materyal bağlantısı bekleniyor.';
      if (n.includes('pbr')) return 'Durum: bake_mech_pbr_maps mevcut ama henüz PNG/TGA doku çıktısı alınmadı. Bake sonrası 8 GB VRAM ölçümü yapılacak.';
      if (n.includes('gdd')) return 'Bekleyen: Oyun Mimarı tarafından ./Projects/ altında çekirdek döngü ve faz dokümanı yazılacak.';
      if (n.includes('oyun kodu')) return 'Bekleyen: UE 5.8 C++ (Enhanced Input) / Roblox Luau (--!strict Client-Server) iskeleti başlatılacak.';
      if (n.includes('ses')) return 'Bekleyen: sfx_*, vo_*, UI_* standardında ücretsiz ses ve HUD varlıkları üretilecek.';
      if (n.includes('roblox motor')) return 'Bekleyen: FBX paketleri Roblox Studio içine alınıp 10.000 üçgen sınırı ve Client-Server testi yapılacak.';
      return 'Durum: MetaNova -> Trello bağlantısı sonrası hedef model sayacı (trello_stats.json) otomatik güncellenecek.';
    }

    function buildPhases(tasks) {
      const defs = [
        { id: 'faz1', num: 1, title: '1. Stüdyo & Referans', items: [] },
        { id: 'faz2', num: 2, title: '2. 3D & Asset', items: [] },
        { id: 'faz3', num: 3, title: '3. Motor & Kod', items: [] },
        { id: 'faz4', num: 4, title: '4. Tasarım & Yönetim', items: [] }
      ];
      const map = Object.fromEntries(defs.map(d => [d.id, d]));
      tasks.forEach(t => map[classifyTask(t.name)].items.push(t));
      return defs.map(p => {
        const valid = p.items.filter(x => x.pct >= 0);
        const avg = valid.length ? Math.round(valid.reduce((a,b) => a + b.pct, 0) / valid.length) : 0;
        const doneCount = p.items.filter(x => x.status.toLowerCase().includes('tamam')).length;
        return { ...p, avg, doneCount };
      });
    }

    function selectPhase(id) {
      selectedPhaseId = id;
      renderPipeline();
    }

    function toggleItem(key) {
      if (openItems.has(key)) openItems.delete(key);
      else openItems.add(key);
      renderPipeline();
    }

    function renderPipeline() {
      const track = document.getElementById('pipelineTrack');
      const fill = document.getElementById('pipelineFill');
      track.querySelectorAll('.p-node').forEach(n => n.remove());

      const avgTotal = latestPhases.length
        ? Math.round(latestPhases.reduce((a,b) => a + b.avg, 0) / latestPhases.length)
        : 0;
      fill.style.width = avgTotal + '%';

      latestPhases.forEach(p => {
        const node = document.createElement('div');
        const stCls = p.avg === 100 ? 'done' : (p.avg > 0 ? 'prog' : '');
        node.className = `p-node ${stCls} ${p.id === selectedPhaseId ? 'active' : ''}`;
        node.onclick = () => selectPhase(p.id);
        node.innerHTML = `
          <div class="p-dot">${p.avg}%</div>
          <div class="p-title">${p.title}</div>
          <div class="p-meta">${p.doneCount}/${p.items.length} tamam</div>
        `;
        track.appendChild(node);
      });

      const cur = latestPhases.find(x => x.id === selectedPhaseId) || latestPhases[0];
      const panel = document.getElementById('detailPanel');
      if (!cur) { panel.innerHTML = ''; return; }

      panel.innerHTML = `
        <div class="detail-header">
          <span>${cur.title}</span>
          <span>%${cur.avg} • ${cur.items.length} iş kalemi</span>
        </div>
        ${cur.items.map((t, idx) => {
          const key = `${cur.id}-${idx}`;
          const isOpen = openItems.has(key);
          const pctStr = t.pct >= 0 ? t.pct + '%' : '?';
          return `
            <div class="item-line ${isOpen ? 'open' : ''}" onclick="toggleItem('${key}')">
              <div class="item-row">
                <div class="item-left">
                  <span class="item-arrow">▶</span>
                  <span class="item-num">${idx + 1}.</span>
                  <span>${t.name}</span>
                </div>
                <div class="item-right">
                  <span class="badge ${statusClass(t.status)}">${t.status}</span>
                  <span class="item-pct">${pctStr}</span>
                </div>
              </div>
              <div class="item-detail">${getDetailText(t)}</div>
            </div>
          `;
        }).join('')}
      `;
    }

    async function refresh() {
      try {
        const res = await fetch('/api/status?_=' + Date.now());
        const d = await res.json();
        document.getElementById('clock').textContent = 'SYNC ' + d.checkedAt;
        if (d.services) window.lastServicesState = d.services;
        setPill('svc-freellm', d.services?.freellmapi);
        setPill('svc-modly', d.services?.modly);
        setPill('svc-blender', d.services?.blender);
        setPill('svc-fooocus', d.services?.fooocus);
        const hw = d.hardware || {};
        const svcs = d.services || {};
        const ramPct = Math.max(0, Math.min(100, hw.ramPct || 0));
        const vramPct = Math.max(0, Math.min(100, hw.vramPct || 0));
        const kpiRam = document.getElementById('kpiRam');
        const kpiRamSub = document.getElementById('kpiRamSub');
        const kpiRamBar = document.getElementById('kpiRamBar');
        if (kpiRam) kpiRam.textContent = `${hw.ramUsedGb ?? 0} / ${hw.ramTotalGb || '—'} GB`;
        if (kpiRamSub) kpiRamSub.textContent = `%${ramPct} Kullanılıyor`;
        if (kpiRamBar) kpiRamBar.style.width = `${ramPct}%`;
        const kpiGpu = document.getElementById('kpiGpuName');
        const vramBar = document.getElementById('kpiVramBar');
        const vramSub = document.getElementById('kpiVramSub');
        window._lastHw = hw;
        if (kpiGpu) kpiGpu.textContent = hw.gpuName || 'GPU Algılanmadı';
        if (vramBar) vramBar.style.width = `${vramPct}%`;
        if (vramSub) {
          const vStr = hw.vramTotalGb ? `VRAM ${hw.vramUsedGb ?? 0}/${hw.vramTotalGb} GB` : 'VRAM —';
          const lStr = hw.gpuLoad != null ? `GPU %${hw.gpuLoad}` : 'GPU —';
          const tStr = hw.gpuTemp != null ? `${hw.gpuTemp}°C` : '—°C';
          vramSub.textContent = `${vStr} • ${lStr} • ${tStr}`;
        }
        if (typeof updateCockpit09 === 'function') updateCockpit09(hw, svcs);
        if (activeView === 'workspace' && typeof renderWorkspaceBlueprint === 'function') renderWorkspaceBlueprint();
      } catch (e) {
        document.getElementById('clock').textContent = 'ERR ' + e.message;
      }
    }

    async function toggleService(svc) {
      const btn = document.getElementById('svc-' + svc);
      if (btn) btn.style.opacity = '0.6';
      const names = { freellm: 'FreeLLMAPI', freellmapi: 'FreeLLMAPI', modly: 'Modly 3D', blender: 'Blender MCP', fooocus: 'Fooocus' };
      const label = names[svc] || svc;
      try {
        const r = await fetch('/api/studio/service-toggle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ service: svc }),
        });
        const d = await r.json();
        if (!r.ok || d.ok === false) throw new Error(d.error || 'Servis değiştirilemedi');
        if (d.services) {
          window.lastServicesState = d.services;
          setPill('svc-freellm', d.services.freellmapi);
          setPill('svc-modly', d.services.modly);
          setPill('svc-blender', d.services.blender);
          setPill('svc-fooocus', d.services.fooocus);
          const key = svc === 'freellm' ? 'freellmapi' : svc;
          const isOn = !!d.services[key];
          if (typeof showToast === 'function') {
            showToast(isOn ? `✓ ${label} başlatıldı` : `${label} durduruldu`, 2800, isOn ? 'ok' : 'warn');
          }
        } else if (typeof showToast === 'function') {
          showToast(`✓ ${label} isteği gönderildi`, 2400, 'info');
        }
        if (typeof loadLocalApps === 'function' && isSettingsOpen() && activeSettingsCat === 'localapps') {
          loadLocalApps();
        }
        setTimeout(refresh, 1500);
      } catch (e) {
        if (typeof showToast === 'function') showToast(`✕ ${label} hatası: ${e.message || e}`, 3800, 'err');
      }
      if (btn) btn.style.opacity = '1';
    }

    let studioAgents = [];
    let studioPlan = null;
    let focusedAgent = null;
    let openStudioTasks = new Set();
    let lastAgentsSig = '';

    function statusLabel(st) {
      if (st === 'running') return ['Çalışıyor', 'st-prog'];
      if (st === 'done') return ['Tamamlandı', 'st-done'];
      if (st === 'error') return ['Hata', 'st-err'];
      return ['Bekliyor', 'st-wait'];
    }

    function stableIndex(val, len) {
      let h = 2166136261;
      for (let i = 0; i < val.length; i++) {
        h ^= val.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0) % len;
    }

    function getPlushMeta(ag) {
      const seed = ag.avatarSeed || ag.id || ag.name || 'bot';
      const autoColors = ['#e8483f','#f08a24','#f0b429','#3ecf8e','#2fbfa0','#3b93f0','#8b5cf6','#e152b0'];
      const hueMap = {0:'#e8483f',30:'#f08a24',55:'#f0b429',100:'#8ece34',150:'#3ecf8e',185:'#2fbfa0',215:'#3b93f0',245:'#5d67ee',280:'#8b5cf6',320:'#e152b0'};
      const col = ag.avatarColor || (ag.avatarHue !== null && ag.avatarHue !== undefined ? hueMap[ag.avatarHue] : null) || autoColors[stableIndex(seed + ':color', autoColors.length)];
      const shapes = ['cercle','galet','squircle','capsule','triangle','hexagone','nuage','goutte','carre','losange','pentagone'];
      const repShapes = shapes.filter(s => s !== 'goutte');
      let shape = shapes[stableIndex(seed + ':shape', shapes.length)];
      if (shape === 'goutte') shape = repShapes[stableIndex(seed + ':shape:replacement', repShapes.length)];
      const exp = stableIndex(seed + ':expression', 4);
      return { shape, col, exp };
    }

    const AGENT_STYLES = [
      { id: 'visor', name: '1. Parlayan Vizör Bot' },
      { id: 'pixel', name: '2. LED Pixelbot' },
      { id: 'iso', name: '3. İzometrik 3D' },
      { id: 'vector', name: '4. Taktik Vektör' },
      { id: 'mecha', name: '5. Cyber-Mecha' },
    ];

    function getAgentRoleSpec(ag) {
      const n = String(ag?.name || '').toLowerCase();
      if (n.includes('mimar')) return { role: 'arch', color: '#38BDF8', accent: '#818CF8' };
      if (n.includes('araştır') || n.includes('arastir')) return { role: 'research', color: '#22D3EE', accent: '#34D399' };
      if (n.includes('3d') || n.includes('konsept')) return { role: 'art3d', color: '#F472B6', accent: '#A855F7' };
      if (n.includes('blender')) return { role: 'blender', color: '#FB923C', accent: '#38BDF8' };
      if (n.includes('motor')) return { role: 'engine', color: '#A78BFA', accent: '#60A5FA' };
      if (n.includes('kod')) return { role: 'code', color: '#4ADE80', accent: '#22D3EE' };
      if (n.includes('roblox')) return { role: 'roblox', color: '#F43F5E', accent: '#FB7185' };
      if (n.includes('qa') || n.includes('denet')) return { role: 'qa', color: '#FBBF24', accent: '#34D399' };
      if (n.includes('ses') || n.includes('ui')) return { role: 'sound', color: '#C084FC', accent: '#F472B6' };
      return { role: 'arch', color: '#38BDF8', accent: '#A78BFA' };
    }

    function studioAvatarSvg(ag, size = 56, forceStyle = null) {
      const st = forceStyle || studioSettings.agentStyle || 'visor';
      const { role, color, accent } = getAgentRoleSpec(ag);
      const uid = 'av_' + Math.random().toString(36).slice(2, 8);

      if (st === 'pixel') {
        const faceMap = {
          arch: `<rect x="13" y="10" width="4" height="4" fill="${accent}"/><rect x="31" y="10" width="4" height="4" fill="${accent}"/><rect x="22" y="8" width="4" height="4" fill="${accent}"/>`,
          blender: `<rect x="14" y="10" width="20" height="3" fill="${color}"/><rect x="19" y="7" width="10" height="3" fill="${accent}"/>`,
          roblox: `<rect x="12" y="9" width="24" height="4" fill="${color}"/><rect x="20" y="6" width="8" height="3" fill="#fff"/>`,
          sound: `<rect x="8" y="16" width="4" height="14" rx="1" fill="${accent}"/><rect x="36" y="16" width="4" height="14" rx="1" fill="${accent}"/>`,
          code: `<rect x="13" y="19" width="9" height="6" rx="1" fill="none" stroke="${color}" stroke-width="2"/><rect x="26" y="19" width="9" height="6" rx="1" fill="none" stroke="${color}" stroke-width="2"/>`,
        };
        const prop = faceMap[role] || `<rect x="22" y="7" width="4" height="4" fill="${color}"/>`;
        return `<div class="av-wrap" style="width:${size}px;height:${size}px">
          <svg viewBox="0 0 48 48">
            <rect x="4" y="4" width="40" height="40" rx="10" fill="#0D1117" stroke="${color}" stroke-opacity="0.45" stroke-width="1.5"/>
            <g class="av-pixel-grp">
              <rect x="11" y="13" width="26" height="24" rx="4" fill="#161B26" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
              ${prop}
              <rect x="16" y="20" width="4" height="4" rx="1" fill="${color}"/>
              <rect x="28" y="20" width="4" height="4" rx="1" fill="${color}"/>
              <rect x="17" y="29" width="3" height="3" rx="0.8" fill="${accent}"/>
              <rect x="22.5" y="28" width="3" height="4" rx="0.8" fill="${color}"/>
              <rect x="28" y="29" width="3" height="3" rx="0.8" fill="${accent}"/>
            </g>
          </svg>
        </div>`;
      }

      if (st === 'iso') {
        const glyph = {
          arch: `<polygon points="24,14 33,27 15,27" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`,
          research: `<circle cx="23" cy="21" r="5.5" fill="none" stroke="${color}" stroke-width="2"/><line x1="27" y1="25" x2="32" y2="30" stroke="${accent}" stroke-width="2.2" stroke-linecap="round"/>`,
          art3d: `<polygon points="24,13 33,18 33,27 24,32 15,27 15,18" fill="none" stroke="${color}" stroke-width="1.8"/><line x1="24" y1="13" x2="24" y2="32" stroke="${accent}" stroke-width="1.4"/>`,
          blender: `<circle cx="24" cy="22" r="6" fill="none" stroke="${color}" stroke-width="2.2"/><circle cx="24" cy="22" r="2" fill="${accent}"/>`,
          engine: `<path d="M18 16h12l-3 6h5l-9 10 2-7h-5z" fill="${color}"/>`,
          code: `<path d="M19 17l-5 5 5 5M29 17l5 5-5 5" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
          roblox: `<rect x="17" y="15" width="14" height="14" rx="2" transform="rotate(-12 24 22)" fill="none" stroke="${color}" stroke-width="2.3"/><rect x="22" y="20" width="4" height="4" transform="rotate(-12 24 22)" fill="${accent}"/>`,
          qa: `<path d="M24 13l9 4v6c0 5-4 8-9 10-5-2-9-5-9-10v-6z" fill="none" stroke="${color}" stroke-width="2"/><path d="M20 22l3 3 5-5" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>`,
          sound: `<path d="M16 25v-4M20 28v-10M24 30v-14M28 28v-10M32 25v-4" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`,
        }[role] || '';
        return `<div class="av-wrap" style="width:${size}px;height:${size}px">
          <svg viewBox="0 0 48 48">
            <g class="av-iso-grp">
              <polygon points="24,4 42,13 42,33 24,43 6,33 6,13" fill="#13161F" stroke="rgba(255,255,255,0.12)" stroke-width="1.2"/>
              <polygon points="24,4 42,13 24,22 6,13" fill="#262C3A"/>
              <polygon points="6,13 24,22 24,43 6,33" fill="#1A1F2B"/>
              <polygon points="42,13 42,33 24,43 24,22" fill="#11151E"/>
              <polygon points="24,6 40,14 24,21 8,14" fill="none" stroke="${color}" stroke-opacity="0.45" stroke-width="1"/>
              ${glyph}
            </g>
          </svg>
        </div>`;
      }

      if (st === 'vector') {
        const icon = {
          arch: `<path d="M24 14l9 16H15z" fill="none" stroke="#F8FAFC" stroke-width="2" stroke-linejoin="round"/><circle cx="24" cy="24" r="2" fill="${color}"/>`,
          research: `<circle cx="22" cy="22" r="6" fill="none" stroke="#F8FAFC" stroke-width="2"/><path d="M26.5 26.5L32 32" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`,
          art3d: `<path d="M24 13l9 5v11l-9 5-9-5V18z" fill="none" stroke="#F8FAFC" stroke-width="1.9"/><path d="M15 18l9 5 9-5M24 23v11" stroke="${color}" stroke-width="1.6"/>`,
          blender: `<circle cx="24" cy="24" r="6.5" fill="none" stroke="#F8FAFC" stroke-width="2"/><path d="M24 14v3M24 31v3M14 24h3M31 24h3" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`,
          engine: `<circle cx="24" cy="24" r="4" fill="none" stroke="${color}" stroke-width="2"/><path d="M24 14v3M24 31v3M14 24h3M31 24h3M17 17l2 2M29 29l2 2M31 17l-2 2M19 29l-2 2" stroke="#F8FAFC" stroke-width="1.8" stroke-linecap="round"/>`,
          code: `<path d="M19 18l-5 6 5 6M29 18l5 6-5 6M25.5 16l-3 16" fill="none" stroke="#F8FAFC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
          roblox: `<rect x="17" y="17" width="14" height="14" rx="2.5" transform="rotate(-14 24 24)" fill="none" stroke="#F8FAFC" stroke-width="2.2"/><rect x="22" y="22" width="4" height="4" transform="rotate(-14 24 24)" fill="${color}"/>`,
          qa: `<path d="M24 14l8 3.5V24c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6.5z" fill="none" stroke="#F8FAFC" stroke-width="2"/><path d="M20.5 24l2.5 2.5 5-5" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`,
          sound: `<path d="M16 26v-4M20 29V19M24 32V16M28 29V19M32 26v-4" stroke="#F8FAFC" stroke-width="2.1" stroke-linecap="round"/>`,
        }[role] || '';
        return `<div class="av-wrap" style="width:${size}px;height:${size}px">
          <svg viewBox="0 0 48 48">
            <circle cx="24" cy="24" r="21" fill="#090B10" stroke="rgba(255,255,255,0.12)" stroke-width="1.2"/>
            <circle cx="14" cy="14" r="1" fill="${color}" opacity="0.65"/><circle cx="35" cy="15" r="1.2" fill="${accent}" opacity="0.7"/>
            <circle cx="15" cy="34" r="1.1" fill="${accent}" opacity="0.55"/><circle cx="34" cy="33" r="1" fill="${color}" opacity="0.65"/>
            <circle class="av-orbit-ring" cx="24" cy="24" r="18" fill="none" stroke="${color}" stroke-width="1.4" stroke-dasharray="6 5" stroke-opacity="0.75"/>
            ${icon}
          </svg>
        </div>`;
      }

      if (st === 'mecha') {
        const crest = {
          arch: `<polygon points="24,6 28,13 20,13" fill="${accent}"/>`,
          blender: `<path d="M14 12l4 4M34 12l-4 4" stroke="${color}" stroke-width="2.5" stroke-linecap="round"/>`,
          roblox: `<rect x="19" y="7" width="10" height="5" rx="1" fill="${color}"/>`,
          sound: `<rect x="6" y="18" width="4" height="12" rx="2" fill="${accent}"/><rect x="38" y="18" width="4" height="12" rx="2" fill="${accent}"/>`,
        }[role] || `<rect x="21" y="7" width="6" height="4" rx="1.5" fill="${accent}"/>`;
        return `<div class="av-wrap" style="width:${size}px;height:${size}px">
          <svg viewBox="0 0 48 48">
            <path d="M10 14L17 9H31L38 14V30L30 41H18L10 30Z" fill="#111522" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>
            <path d="M14 13H34" stroke="${accent}" stroke-width="2.2" stroke-linecap="round"/>
            ${crest}
            <polygon points="14,20 34,20 31,27 17,27" fill="#070A12" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
            <rect class="av-visor-glow" x="17" y="22" width="6" height="3" rx="1" fill="${color}"/>
            <rect class="av-visor-glow" x="25" y="22" width="6" height="3" rx="1" fill="${color}"/>
            <path d="M19 33h10" stroke="rgba(255,255,255,0.35)" stroke-width="1.8" stroke-linecap="round"/>
          </svg>
        </div>`;
      }

      // Default: 'visor' (Minimal Glowing-Visor Bots — MetaNova Style)
      const visorExtra = {
        arch: `<circle cx="19" cy="24" r="2.6" fill="#fff"/><circle cx="29" cy="24" r="2.6" fill="#fff"/>`,
        research: `<circle cx="19" cy="24" r="2.8" fill="none" stroke="#fff" stroke-width="1.7"/><circle cx="29" cy="24" r="2.2" fill="#fff"/>`,
        art3d: `<polygon points="18,22 22,24 18,26" fill="#fff"/><polygon points="30,22 26,24 30,26" fill="#fff"/>`,
        blender: `<circle cx="24" cy="24" r="3" fill="none" stroke="${color}" stroke-width="1.8"/><circle cx="24" cy="24" r="1.3" fill="#fff"/>`,
        engine: `<rect x="16" y="23" width="16" height="2.4" rx="1.2" fill="#fff"/>`,
        code: `<path d="M18 22l-2.5 2 2.5 2M30 22l2.5 2-2.5 2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>`,
        roblox: `<rect x="17" y="21.5" width="5" height="5" rx="1" fill="#fff"/><rect x="26" y="21.5" width="5" height="5" rx="1" fill="#fff"/>`,
        qa: `<path d="M18 24l2 2 4-4" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="29" cy="24" r="2" fill="${color}"/>`,
        sound: `<path d="M17 25v-2M20.5 26.5v-5M24 27.5v-7M27.5 26.5v-5M31 25v-2" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>`,
      }[role] || `<circle cx="19" cy="24" r="2.4" fill="#fff"/><circle cx="29" cy="24" r="2.4" fill="#fff"/>`;

      return `<div class="av-wrap" style="width:${size}px;height:${size}px">
        <svg viewBox="0 0 48 48">
          <defs><radialGradient id="${uid}" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="${color}" stop-opacity="0.34"/><stop offset="100%" stop-color="#0B0E17" stop-opacity="0.95"/></radialGradient></defs>
          <circle cx="24" cy="24" r="21" fill="url(#${uid})" stroke="${color}" stroke-width="2"/>
          <circle class="av-orbit-ring" cx="24" cy="24" r="22.8" fill="none" stroke="${accent}" stroke-width="1.2" stroke-dasharray="5 6" stroke-opacity="0.7"/>
          <rect x="11.5" y="18" width="25" height="12" rx="6" fill="#090D16" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
          <g class="av-visor-glow">${visorExtra}</g>
        </svg>
      </div>`;
    }

    function getAgentVisualState(a) {
      if (a.enabled === false || a.status === 'disabled') return 'disabled';
      if (a.status === 'running' || (a.runningTasks || 0) > 0) return 'running';
      if (a.status === 'error' || (a.errorTasks || 0) > 0) return 'error';
      if ((a.totalTasks || 0) > 0) {
        if ((a.doneTasks || 0) >= a.totalTasks) return 'done';
        return 'waiting';
      }
      return 'idle';
    }

    function renderSidebarAgents() {
      const box = document.getElementById('sidebarAgents');
      if (!box) return;
      const visibleAgents = studioAgents.filter(a => !a.hidden);
      const activeCnt = visibleAgents.filter(a => getAgentVisualState(a) === 'running').length;
      const enabledCnt = visibleAgents.filter(a => a.enabled !== false).length;
      const cntEl = document.getElementById('agentActiveCount');
      if (cntEl) cntEl.textContent = `${activeCnt}/${enabledCnt}`;
      box.innerHTML = visibleAgents.map(a => {
        const vst = getAgentVisualState(a);
        const titleTxt = a.enabled === false
          ? `${a.name} • Kapalı`
          : `${a.name} • ${a.doneTasks}/${a.totalTasks} (%${a.pct})`;
        return `
        <button class="agent-box st-${vst} ${focusedAgent === a.name ? 'active' : ''}"
                onclick="focusAgent('${esc(a.name).replace(/'/g, "\\'")}')" title="${esc(titleTxt)}">
          ${a.totalTasks > 0 ? `<span class="agent-badge-mini">${a.doneTasks}/${a.totalTasks}</span>` : ''}
          <span class="agent-dot ${vst}"></span>
          ${studioAvatarSvg(a, 58)}
          <span class="agent-name">${esc(a.name)}</span>
        </button>`;
      }).join('') + `
        <button class="agent-box agent-add-box" onclick="openAgentManagerModal()" title="Ajanları Yönet & Yeni Ajan Üret">
          <span style="font-size:28px;font-weight:300;line-height:1;color:var(--cyan)">+</span>
          <span class="agent-name" style="color:var(--muted)">Ajan Yönet</span>
        </button>`;
      if (typeof renderHudDrawer === 'function') renderHudDrawer();
    }

    const AGENT_BUILDER_CATALOG = [
      {
        id: 'gamedev', icon: '🎮', name: 'Oyun Yapımı',
        programs: [
          { id: 'unity', icon: '⚙️', name: 'Unity (C#)', role: 'Unity C# Sistem Mimarı', hint: 'ScriptableObject, URP/HDRP, component cache ve temiz C# mimarisi kullanır.' },
          { id: 'unreal', icon: '🌌', name: 'Unreal Engine 5', role: 'UE5 C++ & Blueprint Uzmanı', hint: 'Nanite/Lumen bütçeleri, Enhanced Input, Gameplay Ability ve C++ optimizasyonu izler.' },
          { id: 'roblox', icon: '🧱', name: 'Roblox Studio', role: 'Luau & Client-Server Uzmanı', hint: '--!strict Luau, GetService(), RemoteEvent sunucu doğrulaması ve DataStore güvenliği uygular.' },
          { id: 'godot', icon: '🕹️', name: 'Godot Engine', role: 'GDScript & Sahne Mimarı', hint: 'Node/Signal mimarisi, tip güvenli GDScript 4 ve hafif performans odaklı sahneler kurar.' },
        ],
        features: [
          'Client-Server Güvenliği', 'Envanter & Loot Sistemi', 'Savaş & Hasar Mekaniği',
          'NPC Yapay Zekası (AI/Pathfinding)', 'UI / HUD & Menü Akışı', 'Performans & Bellek (GC/LOD)',
          'Kayıt / DataStore Sistemi', 'Multiplayer & Netcode'
        ]
      },
      {
        id: '3d', icon: '🧊', name: '3D & Tasarım',
        programs: [
          { id: 'blender', icon: '🟠', name: 'Blender', role: 'Blender 3D & Python Uzmanı', hint: 'Clean topology, UV açılımı, PBR materyal ve bpy Python otomasyonu üretir.' },
          { id: 'pbr', icon: '🪨', name: 'PBR & Materyal', role: 'Shader & Doku Uzmanı', hint: 'Albedo/Roughness/Normal haritaları ve yerel GPU VRAM bütçesi kurallarına uyar.' },
          { id: 'blockbench', icon: '🟩', name: 'Blockbench', role: 'Voxel & Low-Poly Sanatçısı', hint: 'Pixel-perfect UV, düşük üçgen sayısı ve oyun motoruna hazır export üretir.' },
        ],
        features: [
          'Low-Poly Oyun Optimizasyonu', 'PBR Materyal & UV Map', 'Rig & Kemik İskeleti',
          'Animasyon Döngüleri', 'Prosedürel Geometri (Python)', 'FBX / GLB Export Standardı'
        ]
      },
      {
        id: 'image', icon: '🎨', name: 'Görsel & Konsept',
        programs: [
          { id: 'comfyui', icon: '🧩', name: 'ComfyUI', role: 'ComfyUI Node & API Uzmanı', hint: 'Node iş akışları, LoRA/ControlNet dengesi ve tutarlı konsept çıktıları planlar.' },
          { id: 'fooocus', icon: '🖼️', name: 'Fooocus (SDXL)', role: 'SDXL Konsept Sanatçısı', hint: 'Net stil, ışık/kompozisyon promptları ve düşük VRAM dostu ayarlar üretir.' },
          { id: 'figma', icon: '📐', name: 'UI / HUD Tasarımı', role: 'Oyun Arayüz Tasarımcısı', hint: 'HUD hiyerarşisi, ikon tutarlılığı ve okunaklı oyun menü düzenleri tasarlar.' },
        ],
        features: [
          'Konsept Sanat Promptu', 'UI İkon & HUD Paketi', 'Karakter & Zırh Tasarımı',
          'Düşük VRAM / Hızlı Render', 'Tutarlı Stil (Seed & LoRA)'
        ]
      },
      {
        id: 'audio', icon: '🔊', name: 'Ses & Müzik',
        programs: [
          { id: 'kokoro', icon: '🎙️', name: 'Kokoro / Piper TTS', role: 'Yerel Seslendirme (TTS) Uzmanı', hint: 'NPC diyalogları, tonlama ve yerel TTS API çıktıları için senaryo ve ses üretimi yönetir.' },
          { id: 'modly', icon: '🎧', name: 'Modly / SFX', role: 'Oyun Ses Efekti Tasarımcısı', hint: 'sfx_* ve vo_* adlandırma standardıyla etkileşim, silah ve ortam sesleri planlar.' },
          { id: 'audacity', icon: '🎼', name: 'Audacity / DAW', role: 'Ses Mastering & Kurgu Uzmanı', hint: 'Ses temizleme, loop kesimi, normalize ve oyun içi ses seviye dengesi kurar.' },
        ],
        features: [
          'NPC Seslendirme (TTS)', 'Oyun İçi SFX Paketi', 'Ortam Müziği & Loop',
          'Ses Klonlama / Dönüştürme', 'Adlandırma Standardı (sfx_*, vo_*)'
        ]
      },
      {
        id: 'dev', icon: '💻', name: 'Yazılım & Otomasyon',
        programs: [
          { id: 'python', icon: '🐍', name: 'Python / FastAPI', role: 'Backend & Otomasyon Mühendisi', hint: 'Modüler Python servisleri, REST API ve hata toleranslı otomasyon yazar.' },
          { id: 'web', icon: '🌐', name: 'Web / JS / UI', role: 'Frontend & Araç Geliştirici', hint: 'Hızlı, erişilebilir ve temiz arayüz bileşenleri geliştirir.' },
          { id: 'qa', icon: '🛡️', name: 'QA & Güvenlik', role: 'Kod & Performans Denetçisi', hint: 'Açıkları, bellek sızıntılarını ve kritik hataları satır kanıtıyla raporlar.' },
        ],
        features: [
          'Temiz Mimari & SOLID', 'API & Veritabanı', 'Otomatik Test & QA',
          'Hata Ayıklama & Loglama', 'Güvenlik & Yetki Denetimi'
        ]
      }
    ];

    const AGENCY_AGENT_PRESETS = [
      {
        id: 'game-designer', icon: '🎮', name: 'Oyun Tasarımcısı', catId: 'gamedev', progId: 'unity',
        title: 'Oyun Tasarımı · Çekirdek Döngü & Mekanik',
        feats: ['Performans & Bellek (GC/LOD)', 'Oyun İçi UI & HUD'],
        desc: 'Uzman Oyun Tasarımcısısın. Çekirdek oynanış döngüsü (core loop), risk-ödül dengesi, oyuncu motivasyonu ve mekanik hissiyatını tasarlarsın. Her öneriyi somut sistem kuralları, sayısal parametre aralıkları ve oynanabilirlik testi kriterleriyle Türkçe ver.'
      },
      {
        id: 'level-designer', icon: '🗺️', name: 'Bölüm Tasarımcısı', catId: 'gamedev', progId: 'roblox',
        title: 'Bölüm & Dünya Akışı Uzmanı',
        feats: ['Client-Server Güvenliği', 'Oyun İçi UI & HUD'],
        desc: 'Uzman Bölüm Tasarımcısısın. Oyuncu yönlendirme (sightlines), tempo eğrisi, çarpışma/takılma noktaları ve keşif ödüllerini planlarsın. Sahne yerleşimini uygulanabilir bölge blokları ve ölçülebilir hedeflerle Türkçe açıkla.'
      },
      {
        id: 'economy-designer', icon: '💎', name: 'Ekonomi Uzmanı', catId: 'gamedev', progId: 'unity',
        title: 'Oyun Ekonomisi & Denge Mimarı',
        feats: ['Veri Kayıt (Save/Inventory)', 'Client-Server Güvenliği'],
        desc: 'Oyun Ekonomisi ve İlerleme Uzmanısın. Kaynak muslukları/tüketimleri (faucet-sink), drop oranları, enflasyon kontrolü ve sunucu taraflı doğrulama kurallarını tasarlarsın. Sayısal tablolar ve istismar (exploit) önlemleriyle Türkçe yanıt ver.'
      },
      {
        id: 'tech-artist', icon: '🎭', name: 'Teknik Sanatçı', catId: '3d', progId: 'blender',
        title: '3D Optimizasyon & Shader/VFX',
        feats: ['Low-Poly & Game-Ready Topoloji', 'PBR Materyal & UV', 'Oyun Motoru Export (GLB/FBX)'],
        desc: 'Teknik Sanatçısın (Technical Artist). Draw-call, üçgen bütçesi, LOD zinciri, PBR doku sıkıştırma ve shader maliyetini dengelersin. Hedef FPS ve motor uyumluluğu için net teknik reçetelerle Türkçe yanıt ver.'
      },
      {
        id: 'ui-ux-architect', icon: '🎨', name: 'UI/UX Mimarı', catId: 'visual', progId: 'ui',
        title: 'Arayüz Kalitesi & Kullanıcı Akışı',
        feats: ['Oyun UI / HUD & İkonlar', 'Tutarlı Stil & Palet'],
        desc: 'UI/UX Mimarı ve Görsel Kalite Denetçisisin. Görsel hiyerarşi, tipografi, kontrast, boşluk ritmi ve sıradan AI şablonlarından kaçınan özgün arayüzler tasarlarsın. Bileşen durumları (hover/error/empty) ve net CSS/HTML önerileriyle Türkçe yanıt ver.'
      },
      {
        id: 'prompt-engineer', icon: '🖼️', name: 'Görsel Prompt Uzmanı', catId: 'visual', progId: 'flux',
        title: 'AI Görsel & Stil Yönetmeni',
        feats: ['Konsept Art & Karakter', 'Doku & Materyal (Tileable)', 'Tutarlı Stil & Palet'],
        desc: 'Görsel Prompt Mühendisisin. Kompozisyon, ışık yönü, kamera açısı, materyal dokusu ve negatif prompt kurallarını model dostu net ifadelerle kurarsın. Doğrudan kopyalanabilir prompt ve parametre önerileriyle Türkçe yanıt ver.'
      },
      {
        id: 'game-audio', icon: '🔊', name: 'Oyun Ses Mühendisi', catId: 'audio', progId: 'modly',
        title: 'SFX, Diyalog & Dinamik Miksaj',
        feats: ['Oyun İçi SFX Paketi', 'NPC Seslendirme (TTS)', 'Adlandırma Standardı (sfx_*, vo_*)'],
        desc: 'Oyun Ses Mühendisisin. sfx_* ve vo_* adlandırma standardı, frekans çakışmasını önleyen miksaj, loop kesimi ve tetikleyici ses havuzları (variation) tasarlarsın. Net dosya/parametre listesiyle Türkçe yanıt ver.'
      },
      {
        id: 'backend-architect', icon: '🏗️', name: 'Sistem Mimarı', catId: 'dev', progId: 'python',
        title: 'Backend, API & Veri Mimarisi',
        feats: ['Temiz Mimari & SOLID', 'API & Veritabanı', 'Hata Ayıklama & Loglama'],
        desc: 'Kıdemli Sistem ve Backend Mimarısın. Modüler sınırlar, API sözleşmeleri, hata toleransı ve düşük gecikmeli veri akışı tasarlarsın. Gereksiz soyutlamadan kaçınarak doğrudan uygulanabilir kod ve şema ile Türkçe yanıt ver.'
      },
      {
        id: 'reality-qa', icon: '🔍', name: 'QA & Gerçeklik Denetçisi', catId: 'dev', progId: 'qa',
        title: 'Kanıt Tabanlı Test & Güvenlik',
        feats: ['Otomatik Test & QA', 'Güvenlik & Yetki Denetimi', 'Hata Ayıklama & Loglama'],
        desc: 'QA ve Gerçeklik Denetçisisin. Varsayımla onay vermezsin; uç durumları (edge-case), yetki açıklarını, bellek/performans risklerini ve gerçek çalışma kanıtlarını denetlersin. Öncelik sırasına (P0-P2) göre somut bulgularla Türkçe yanıt ver.'
      }
    ];

    let mgrEditingAgentId = null;
    let amTab = 'builder'; // 'builder' | 'list'
    let amCatId = 'gamedev';
    let amProgId = 'unity';
    let amPresetId = null;
    let amSelectedFeats = [...AGENT_BUILDER_CATALOG[0].features];
    let amLinkedApps = [];
    let amCustomName = '';
    let amCustomTitle = '';
    let amCustomDesc = '';
    let amCustomModel = '';
    let amWizardStep = 1; // 1: Kimlik & Şablon, 2: Uzmanlık & Motor, 3: Uygulamalar & SKILL.md
    let amAppSearch = '';
    let amAppFilter = 'recommended'; // 'recommended' | 'skill' | 'app' | 'linked' | 'all'

    const AM_CATEGORY_APP_MAP = {
      gamedev: new Set([
        'using-unity-skill', 'godot', 'godot-mcp', 'blender', 'blender-mcp', 'trimesh',
        'code-review-skill', 'context7-docs', 'graphify', 'handoff-skill', 'planning-and-research',
        'trello-use-skill', 'pytest', 'ruff', 'uv-pkg', 'promptfoo', 'gitleaks', 'rtk', 'openrig', 'ollama', 'lm-studio'
      ]),
      '3d': new Set([
        'blender', 'blender-mcp', 'tripo-3d-skill', 'trimesh', 'godot', 'godot-mcp',
        'fooocus', 'comfyui', 'comfyui-manager', 'sd-forge', 'pillow', 'rembg',
        'using-unity-skill', 'handoff-skill', 'planning-and-research', 'prism', 'ollama'
      ]),
      image: new Set([
        'fooocus', 'comfyui', 'comfyui-manager', 'sd-forge', 'pillow', 'rembg',
        'impeccable-ui', 'awesome-design-md', 'hallmark-design', 'tripo-3d-skill',
        'ddgs', 'yt-dlp', 'handoff-skill', 'ollama'
      ]),
      audio: new Set([
        'kokoro-fastapi', 'piper-tts', 'chatterbox-tts', 'alltalk-tts', 'rvc-webui',
        'audacity', 'voicestudio', 'edge-tts', 'faster-whisper', 'openai-whisper',
        'yt-dlp', 'invidious', 'handoff-skill', 'ollama'
      ]),
      dev: new Set([
        'graphify', 'code-review-skill', 'context7-docs', 'handoff-skill', 'planning-and-research',
        'deep-research-skill', 'academic-paper-skill', 'academic-reviewer-skill', 'academic-pipeline-skill',
        'sr-screener-skill', 'trello-use-skill', 'pytest', 'ruff', 'playwright-py', 'ddgs', 'uv-pkg',
        'promptfoo', 'gitleaks', 'rtk', 'openrig', 'artex', 'deeptutor', 'academic-research-skills',
        'minimind', 'ollama', 'lm-studio', 'prism', 'impeccable-ui', 'awesome-design-md', 'hallmark-design'
      ]),
    };

    function _isAppRelevantForCategory(la, catId) {
      const set = AM_CATEGORY_APP_MAP[catId];
      if (!set) return true;
      return set.has(la.id);
    }

    function applyAgencyPreset(pid) {
      const p = AGENCY_AGENT_PRESETS.find(x => x.id === pid);
      if (!p) return;
      amPresetId = p.id;
      amCatId = p.catId;
      amProgId = p.progId;
      amSelectedFeats = [...(p.feats || [])];
      amCustomName = p.name;
      amCustomTitle = p.title;
      amCustomDesc = p.desc;
      renderAgentManagerModal('✓ Uzman şablonu yüklendi — istersen düzenleyip oluşturabilirsin');
    }

    function _syncBuilderDraft(forceText = false) {
      const cat = AGENT_BUILDER_CATALOG.find(c => c.id === amCatId) || AGENT_BUILDER_CATALOG[0];
      const prog = cat.programs.find(p => p.id === amProgId) || cat.programs[0];
      amProgId = prog.id;
      const autoName = `${prog.name.split(' ')[0]} Uzmanı`;
      const autoTitle = `${cat.name} · ${prog.name}`;
      const featTxt = amSelectedFeats.length
        ? `Öncelikli odak ve yeteneklerin: ${amSelectedFeats.join(', ')}.`
        : 'Genel geliştirme ve kalite standartlarına uy.';
      const appNames = amLinkedApps.map(id => {
        const la = localAppsList.find(x => x.id === id);
        return la ? `${la.name}${la.port ? ' (:' + la.port + ')' : ''}` : id;
      });
      const appTxt = appNames.length ? ` Kullanacağı bağlı yerel araçlar: ${appNames.join(', ')}.` : '';
      const autoDesc = `${cat.name} kategorisinde ${prog.name} için uzman stüdyo ajanısın (${prog.role}). ${prog.hint} ${featTxt}${appTxt} Türkçe, uygulanabilir ve net yanıt ver.`;
      if (forceText || !amCustomName) amCustomName = autoName;
      if (forceText || !amCustomTitle) amCustomTitle = autoTitle;
      if (forceText || !amCustomDesc) amCustomDesc = autoDesc;
    }

    function selectAmCategory(cid) {
      amPresetId = null;
      amCatId = cid;
      const cat = AGENT_BUILDER_CATALOG.find(c => c.id === cid) || AGENT_BUILDER_CATALOG[0];
      amProgId = cat.programs[0].id;
      amSelectedFeats = [...cat.features];
      _syncBuilderDraft(true);
      renderAgentManagerModal();
    }
    function selectAmProgram(pid) {
      amPresetId = null;
      amProgId = pid;
      _syncBuilderDraft(true);
      renderAgentManagerModal();
    }
    function toggleAmFeature(feat) {
      amPresetId = null;
      if (amSelectedFeats.includes(feat)) amSelectedFeats = amSelectedFeats.filter(f => f !== feat);
      else amSelectedFeats = [...amSelectedFeats, feat];
      _syncBuilderDraft(true);
      renderAgentManagerModal();
    }
    function toggleAmLinkedApp(appId) {
      if (amLinkedApps.includes(appId)) amLinkedApps = amLinkedApps.filter(x => x !== appId);
      else amLinkedApps = [...amLinkedApps, appId];
      if (!mgrEditingAgentId) _syncBuilderDraft(true);
      renderAgentManagerModal();
    }

    function openAgentManagerModal() {
      mgrEditingAgentId = null;
      amTab = 'builder';
      amPresetId = null;
      amLinkedApps = [];
      _syncBuilderDraft(true);
      const m = document.getElementById('agentManagerModal');
      if (m) m.classList.add('open');
      renderAgentManagerModal();
      loadLocalApps().then(() => {
        if (document.getElementById('agentManagerModal')?.classList.contains('open')) renderAgentManagerModal();
      });
      Promise.all([scanLocalModels(), loadPeerMeshStatus(true)]).then(() => {
        if (document.getElementById('agentManagerModal')?.classList.contains('open')) renderAgentManagerModal();
      });
    }
    function closeAgentManagerModal() {
      const m = document.getElementById('agentManagerModal');
      if (m) m.classList.remove('open');
    }
    function editAgentInManager(id) {
      const ed = studioAgents.find(a => a.id === id);
      mgrEditingAgentId = id;
      amTab = 'builder';
      if (ed) {
        amCustomName = ed.name || '';
        amCustomTitle = ed.title || '';
        amCustomDesc = ed.description || '';
        const skillIds = new Set(localAppsList.filter(x => x.kind === 'skill' || x.installType === 'skill').map(x => x.id));
        amLinkedApps = Array.isArray(ed.linkedApps) ? ed.linkedApps.filter(x => !skillIds.has(x)) : [];
      }
      renderAgentManagerModal();
      if (!localAppsList.length) {
        loadLocalApps().then(() => {
          if (document.getElementById('agentManagerModal')?.classList.contains('open')) renderAgentManagerModal();
        });
      }
    }
    async function toggleEnableAgent(id) {
      try {
        const r = await fetch('/api/agents/manage', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'toggle', id })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Güncellenemedi');
        if (Array.isArray(d.agents)) {
          studioAgents = d.agents;
          renderSidebarAgents();
          renderAgentProgressGrid();
          renderAgentManagerModal();
          const ag = studioAgents.find(a => a.id === id);
          if (typeof showToast === 'function' && ag) {
            showToast(ag.enabled === false ? `${ag.name} devre dışı bırakıldı` : `✓ ${ag.name} etkinleştirildi`, 2400, ag.enabled === false ? 'warn' : 'ok');
          }
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Ajan durumu değiştirilemedi: ' + (e.message || e), 3400, 'err');
      }
    }
    async function toggleHideSidebarAgent(id) {
      try {
        const r = await fetch('/api/agents/manage', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'toggle_hide', id })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Güncellenemedi');
        if (Array.isArray(d.agents)) {
          studioAgents = d.agents;
          renderSidebarAgents();
          renderAgentProgressGrid();
          if (document.getElementById('agentManagerModal')?.classList.contains('open')) renderAgentManagerModal();
          if (typeof showToast === 'function') showToast('✓ Kenar çubuğu görünürlüğü güncellendi', 2000, 'info');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Görünürlük güncellenemedi: ' + (e.message || e), 3400, 'err');
      }
    }
    async function deleteAgentInManager(id, name) {
      try {
        const r = await fetch('/api/agents/manage', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', id, name })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Silinemedi');
        if (Array.isArray(d.agents)) {
          studioAgents = d.agents;
          if (mgrEditingAgentId === id) mgrEditingAgentId = null;
          renderSidebarAgents();
          if (typeof renderHudDrawer === 'function') renderHudDrawer();
          renderAgentProgressGrid();
          renderAgentManagerModal('✓ Ajan silindi');
          if (typeof showToast === 'function') showToast(`✓ ${name || 'Ajan'} silindi`, 2600, 'warn');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Ajan silinemedi: ' + (e.message || e), 3400, 'err');
      }
    }
    async function submitAgentManagerForm() {
      const name = (document.getElementById('amName')?.value || amCustomName || '').trim();
      const title = (document.getElementById('amTitle')?.value || amCustomTitle || '').trim();
      const description = (document.getElementById('amDesc')?.value || amCustomDesc || '').trim();
      const model = (document.getElementById('amModel')?.value || amCustomModel || studioSettings.agentDefaultModel || 'freellmapi/auto').trim();
      const msgEl = document.getElementById('amMsg');
      if (!name) {
        if (msgEl) { msgEl.style.color = 'var(--rose)'; msgEl.textContent = 'Lütfen bir ajan adı girin.'; }
        return;
      }
      try {
        const r = await fetch('/api/agents/manage', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: mgrEditingAgentId ? 'update' : 'create', id: mgrEditingAgentId, name, title, description, model, linkedApps: amLinkedApps })
        });
        const d = await r.json();
        if (!d.ok) {
          if (msgEl) { msgEl.style.color = 'var(--rose)'; msgEl.textContent = d.error || 'İşlem başarısız.'; }
          return;
        }
        if (Array.isArray(d.agents)) studioAgents = d.agents;
        const wasEdit = Boolean(mgrEditingAgentId);
        mgrEditingAgentId = null;
        if (!wasEdit) amTab = 'list';
        renderSidebarAgents();
        if (typeof renderHudDrawer === 'function') renderHudDrawer();
        renderAgentProgressGrid();
        renderAgentManagerModal(wasEdit ? '✓ Ajan güncellendi' : '✓ Yeni AI ajanı oluşturuldu!');
      } catch (e) {
        if (msgEl) { msgEl.style.color = 'var(--rose)'; msgEl.textContent = e.message; }
      }
    }
    let amListSearch = '';
    function _updateAmLivePreview() {
      const nEl = document.getElementById('amPvName');
      const rEl = document.getElementById('amPvRole');
      const pEl = document.getElementById('amPvPrompt');
      const mEl = document.getElementById('amPvModel');
      const cName = document.getElementById('amChkName');
      const cRole = document.getElementById('amChkRole');
      const cDesc = document.getElementById('amChkDesc');
      const nm = (amCustomName || '').trim();
      const rl = (amCustomTitle || '').trim();
      const ds = (amCustomDesc || '').trim();
      if (nEl) nEl.textContent = nm || 'Yeni Ajan';
      if (rEl) rEl.textContent = rl || 'Özel Rol';
      if (pEl) pEl.textContent = ds || 'Sistem talimatı yazıldığında burada önizlenir...';
      if (mEl) {
        const ms = document.getElementById('amModel');
        if (ms) mEl.textContent = (ms.value || 'freellmapi/auto').split('/').pop();
      }
      if (cName) cName.classList.toggle('ok', nm.length > 0);
      if (cRole) cRole.classList.toggle('ok', rl.length > 0);
      if (cDesc) cDesc.classList.toggle('ok', ds.length > 8);
    }

    function renderAgentManagerModal(statusMsg = '') {
      const box = document.getElementById('agentManagerBox');
      if (!box) return;
      const ed = mgrEditingAgentId ? studioAgents.find(a => a.id === mgrEditingAgentId) : null;
      const cat = AGENT_BUILDER_CATALOG.find(c => c.id === amCatId) || AGENT_BUILDER_CATALOG[0];
      const defAmModel = amCustomModel || ed?.model || studioSettings.agentDefaultModel || 'freellmapi/auto';
      const previewName = (amCustomName || '').trim() || 'Yeni Ajan';
      const previewRole = (amCustomTitle || '').trim() || cat.name || 'Özel Rol';
      const previewDesc = (amCustomDesc || '').trim();
      const listQ = (amListSearch || '').trim().toLowerCase();
      const filteredAgents = listQ
        ? studioAgents.filter(a => (a.name + ' ' + (a.title || '') + ' ' + (a.description || '')).toLowerCase().includes(listQ))
        : studioAgents;

      const appQ = (amAppSearch || '').trim().toLowerCase();
      const nonSkillApps = localAppsList.filter(x => x.kind !== 'skill' && x.installType !== 'skill');
      if (amAppFilter === 'skill' || amAppFilter === 'app') amAppFilter = 'recommended';
      const recCount = nonSkillApps.filter(x => _isAppRelevantForCategory(x, amCatId)).length;
      const filteredApps = nonSkillApps.filter(la => {
        if (amAppFilter === 'recommended' && !_isAppRelevantForCategory(la, amCatId)) return false;
        if (amAppFilter === 'linked' && !amLinkedApps.includes(la.id)) return false;
        if (appQ && !(`${la.name} ${la.id} ${la.categoryLabel || ''} ${(la.chips || []).join(' ')}`).toLowerCase().includes(appQ)) return false;
        return true;
      });
      const step1Done = Boolean((amCustomName || '').trim() && (amCustomDesc || '').trim().length > 8);
      const step2Done = Boolean(amCatId && amProgId);
      const step3Done = amLinkedApps.length > 0;

      box.innerHTML = `
        <div class="am-shell">
          <div class="settings-modal-hdr">
            <div style="display:flex;align-items:center;gap:10px;font-size:13px;font-weight:700;font-family:ui-monospace,Consolas,monospace;letter-spacing:0.06em;color:#E2E8F0">
              ${ed ? `<button type="button" class="btn-ghost" style="padding:4px 10px;font-size:11.5px;font-family:inherit" onclick="mgrEditingAgentId=null;amCustomModel='';amWizardStep=1;amTab='list';renderAgentManagerModal()">← Geri</button>` : ''}
              <span style="width:7px;height:7px;border-radius:50%;background:#38BDF8;box-shadow:0 0 10px rgba(56,189,248,0.85);display:inline-block"></span>
              <span>STÜDYO</span><span style="color:#475569">//</span><span style="color:#7DD3FC">AJAN OLUŞTURUCU</span>
            </div>
            <button class="ga-hdr-close" onclick="closeAgentManagerModal()" title="Kapat" style="width:28px;height:28px;border-radius:8px;border:1px solid rgba(148,163,255,0.18);background:rgba(15,23,48,0.72);color:#94A3B8;cursor:pointer">✕</button>
          </div>
          <div class="am-tabs">
            <button type="button" class="am-tab ${amTab === 'builder' ? 'active' : ''}" onclick="amTab='builder';renderAgentManagerModal()">${ed ? `✎ Düzenle: ${esc(ed.name)}` : '✨ Yeni Ajan'}</button>
            <button type="button" class="am-tab ${amTab === 'list' ? 'active' : ''}" onclick="amTab='list';renderAgentManagerModal()">Mevcut Ajanlar (${studioAgents.length})</button>
            <span id="amMsg" style="margin-left:auto;font-size:11.5px;color:#34D399;font-weight:600">${esc(statusMsg)}</span>
          </div>
          <div class="am-body">
            ${amTab === 'builder' ? `
              <div class="am-stepper">
                <button type="button" class="am-step-btn ${amWizardStep === 1 ? 'active' : (step1Done ? 'done' : '')}" onclick="amWizardStep=1;renderAgentManagerModal()">
                  <span class="sn">${step1Done && amWizardStep !== 1 ? '✓' : '1'}</span>
                  <span class="st"><b>Kimlik & Şablon</b><span>Ad, rol ve talimat</span></span>
                </button>
                <button type="button" class="am-step-btn ${amWizardStep === 2 ? 'active' : (step2Done ? 'done' : '')}" onclick="amWizardStep=2;renderAgentManagerModal()">
                  <span class="sn">${step2Done && amWizardStep !== 2 ? '✓' : '2'}</span>
                  <span class="st"><b>Uzmanlık & Motor</b><span>${esc(cat.name)}</span></span>
                </button>
                <button type="button" class="am-step-btn ${amWizardStep === 3 ? 'active' : (step3Done ? 'done' : '')}" onclick="amWizardStep=3;renderAgentManagerModal()">
                  <span class="sn">${step3Done && amWizardStep !== 3 ? '✓' : '3'}</span>
                  <span class="st"><b>Yerel Uygulamalar</b><span>${amLinkedApps.length} uygulama bağlı</span></span>
                </button>
              </div>
              <div class="am-split">
                <div class="am-config-col">
                  ${amWizardStep === 1 ? `
                    ${!ed ? `
                      <div class="am-step am-step-preset">
                        <div class="am-step-hdr">
                          <span><span class="am-step-num" style="background:rgba(139,92,246,0.22);border-color:rgba(167,139,250,0.42);color:#C4B5FD">⚡</span>Hızlı Şablonlar</span>
                          <span style="font-size:11px;color:#94A3B8">Tek tıkla doldur</span>
                        </div>
                        <div class="am-pills">
                          ${AGENCY_AGENT_PRESETS.map(p => `<button type="button" class="am-pill ${amPresetId === p.id ? 'active' : ''}" onclick="applyAgencyPreset('${p.id}')" title="${esc(p.title)}">${p.icon} ${esc(p.name)}</button>`).join('')}
                        </div>
                      </div>
                    ` : ''}
                    <div class="am-step">
                      <div class="am-step-hdr"><span><span class="am-step-num">1</span>Temel Kimlik</span><span style="font-size:11px;color:#94A3B8">Ad & Rol</span></div>
                      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                        <input id="amName" class="settings-search" style="margin:0;background:rgba(8,13,28,0.82)!important;border-color:rgba(148,163,255,0.18)!important;color:#F1F5F9!important" placeholder="Ajan Adı (örn. Shader Ustası)" value="${esc(amCustomName)}" oninput="amCustomName=this.value;_updateAmLivePreview()">
                        <input id="amTitle" class="settings-search" style="margin:0;background:rgba(8,13,28,0.82)!important;border-color:rgba(148,163,255,0.18)!important;color:#F1F5F9!important" placeholder="Rol / Uzmanlık" value="${esc(amCustomTitle)}" oninput="amCustomTitle=this.value;_updateAmLivePreview()">
                      </div>
                      <textarea id="amDesc" class="settings-search" style="margin:0;min-height:112px;resize:vertical;font-family:inherit;line-height:1.5;background:rgba(8,13,28,0.82)!important;border-color:rgba(148,163,255,0.18)!important;color:#E2E8F0!important" placeholder="Bu ajan ne yapsın? Örn: Kısa Türkçe yanıt ver, önce kodu analiz et sonra düzenle..." oninput="amCustomDesc=this.value;_updateAmLivePreview()">${esc(amCustomDesc)}</textarea>
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
                        <span style="font-size:11px;color:#94A3B8">Kullanılacak AI Modeli</span>
                        <select id="amModel" class="mini-select" style="max-width:290px" onchange="amCustomModel=this.value;_updateAmLivePreview()">
                          ${agentModelOptionsHtml(defAmModel)}
                        </select>
                      </div>
                    </div>
                  ` : ''}

                  ${amWizardStep === 2 ? `
                    <div class="am-step">
                      <div class="am-step-hdr"><span><span class="am-step-num">2</span>Kategori & Motor</span><span style="font-size:11px;color:#7DD3FC">${esc(cat.name)}</span></div>
                      <div class="am-pills">
                        ${AGENT_BUILDER_CATALOG.map(c => `<button type="button" class="am-pill ${amCatId === c.id ? 'active' : ''}" onclick="selectAmCategory('${c.id}')">${c.icon} ${esc(c.name)}</button>`).join('')}
                      </div>
                      <div style="height:1px;background:rgba(148,163,255,0.10);margin:3px 0"></div>
                      <div class="am-pills">
                        ${cat.programs.map(p => `<button type="button" class="am-pill ${amProgId === p.id ? 'active' : ''}" onclick="selectAmProgram('${p.id}')">${p.icon} ${esc(p.name)}</button>`).join('')}
                      </div>
                      <div style="font-size:11px;color:#64748B;margin-top:4px">✓ Bu uzmanlığa ait yetenekler talimata otomatik eklenir.</div>
                    </div>
                  ` : ''}

                  ${amWizardStep === 3 ? `
                    <div class="am-step">
                      <div class="am-step-hdr">
                        <span><span class="am-step-num">3</span>${esc(cat.name)} için Yerel Uygulamalar</span>
                        <span style="font-size:11px;color:#7DD3FC">${amLinkedApps.length} bağlı</span>
                      </div>
                      <div style="font-size:11px;color:#A5B4FC;background:rgba(99,102,241,0.10);border:1px solid rgba(129,140,248,0.22);border-radius:8px;padding:7px 10px;margin-bottom:8px;line-height:1.45">
                        ℹ <b>SKILL.md becerileri yalnızca MetaNova'ya eklenir</b> (Sistem &amp; Araçlar → SKILL.md). MetaNova görev sırasında hangi ajanın hangi beceriyi kullanacağına otomatik karar verir.
                      </div>
                      <div class="am-app-toolbar">
                        <input class="settings-search" style="flex:1;min-width:150px;margin:0;height:32px;font-size:11.5px;background:rgba(8,13,28,0.82)!important;border-color:rgba(148,163,255,0.18)!important;color:#E2E8F0!important" placeholder="Uygulama ara... (örn. blender, comfyui, piper)" value="${esc(amAppSearch)}" oninput="amAppSearch=this.value;renderAgentManagerModal()">
                        <button type="button" class="am-filter-pill ${amAppFilter === 'recommended' ? 'active' : ''}" onclick="amAppFilter='recommended';renderAgentManagerModal()">★ Önerilen (${recCount})</button>
                        <button type="button" class="am-filter-pill ${amAppFilter === 'linked' ? 'active' : ''}" onclick="amAppFilter='linked';renderAgentManagerModal()">Bağlı (${amLinkedApps.length})</button>
                        <button type="button" class="am-filter-pill ${amAppFilter === 'all' ? 'active' : ''}" onclick="amAppFilter='all';renderAgentManagerModal()">Tümü (${nonSkillApps.length})</button>
                      </div>
                      <div class="am-app-grid">
                        ${filteredApps.length ? filteredApps.map(la => {
                          const isSel = amLinkedApps.includes(la.id);
                          const isInst = Boolean(la.installed);
                          const subLabel = la.categoryLabel || 'Yerel Araç';
                          const badge = isSel
                            ? '<span style="font-size:9px;padding:2px 6px;border-radius:999px;background:rgba(52,211,153,0.20);border:1px solid rgba(52,211,153,0.45);color:#6EE7B7;font-weight:800">BAĞLI</span>'
                            : (la.running ? '<span style="font-size:9px;padding:2px 6px;border-radius:999px;background:rgba(52,211,153,0.16);color:#6EE7B7;font-weight:700">CANLI</span>' : '');
                          return `<button type="button" class="am-app-card ${isSel ? 'active' : ''} ${!isInst ? 'dim' : ''}" onclick="toggleAmLinkedApp('${esc(la.id)}')" title="${esc(la.desc || la.name)}">
                            <span class="aic">${la.icon || '📦'}</span>
                            <span class="atx"><b>${esc(la.name)}</b><span>${esc(subLabel)}${!isInst ? ' · Kurulu değil' : ''}</span></span>
                            ${badge}
                          </button>`;
                        }).join('') : `<div style="grid-column:1/-1;font-size:11.5px;color:#64748B;padding:12px 4px">Aramayla eşleşen yerel uygulama bulunamadı.</div>`}
                      </div>
                    </div>
                  ` : ''}

                  <div class="am-wizard-nav">
                    <button type="button" class="btn-ghost" style="padding:7px 14px;font-size:12px;${amWizardStep === 1 ? 'visibility:hidden' : ''}" onclick="amWizardStep=Math.max(1,amWizardStep-1);renderAgentManagerModal()">← Önceki Adım</button>
                    ${amWizardStep < 3
                      ? `<button type="button" class="btn-prim" style="padding:8px 18px;font-size:12px" onclick="amWizardStep=Math.min(3,amWizardStep+1);renderAgentManagerModal()">Sonraki Adım →</button>`
                      : `<span style="font-size:11px;color:#94A3B8">Sağdaki butondan kaydedebilirsin</span>`
                    }
                  </div>
                </div>

                <aside class="am-preview-card">
                  <div class="am-pv-tag">
                    <span>CANLI ÖNİZLEME</span>
                    <span style="color:${step1Done ? '#34D399' : '#FBBF24'}">● ${step1Done ? 'HAZIR' : 'EKSİK VAR'}</span>
                  </div>
                  <div class="am-pv-hero">
                    <div class="am-pv-av">${studioAvatarSvg({ name: previewName }, 44)}</div>
                    <div class="am-pv-name" id="amPvName">${esc(previewName)}</div>
                    <div class="am-pv-role" id="amPvRole">${esc(previewRole)}</div>
                  </div>
                  <div class="am-pv-meta">
                    <div class="am-pv-row"><span>Model</span><b id="amPvModel">${esc(defAmModel.split('/').pop())}</b></div>
                    <div class="am-pv-row"><span>Uzmanlık</span><b>${esc(cat.name)}</b></div>
                    <div class="am-pv-row"><span>Bağlı Uygulama</span><b>${amLinkedApps.length} bağlı</b></div>
                  </div>
                  <div class="am-pv-prompt" id="amPvPrompt">${esc(previewDesc || 'Sistem talimatı yazıldığında burada önizlenir...')}</div>
                  <div class="am-pv-checks">
                    <span id="amChkName" class="am-chk ${(amCustomName || '').trim() ? 'ok' : ''}">✓ Ad</span>
                    <span id="amChkRole" class="am-chk ${(amCustomTitle || '').trim() ? 'ok' : ''}">✓ Rol</span>
                    <span id="amChkDesc" class="am-chk ${(amCustomDesc || '').trim().length > 8 ? 'ok' : ''}">✓ Talimat</span>
                  </div>
                  <div style="display:flex;flex-direction:column;gap:7px;margin-top:4px">
                    <button type="button" class="btn-prim" style="width:100%;padding:10px 14px;font-size:13px" onclick="submitAgentManagerForm()">${ed ? '💾 Değişiklikleri Kaydet' : '✨ AI Ajanını Oluştur'}</button>
                    ${ed ? `<button type="button" class="btn-ghost" style="width:100%;padding:7px 12px;font-size:12px" onclick="mgrEditingAgentId=null;amCustomModel='';amWizardStep=1;amTab='list';renderAgentManagerModal()">İptal / Listeye Dön</button>` : ''}
                  </div>
                </aside>
              </div>
            ` : `
              <div style="margin-bottom:12px">
                <input class="ga-search" style="width:100%;height:36px;padding:0 12px 0 34px;border-radius:10px;background:rgba(15,23,48,0.75) url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%237DD3FC' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='11' cy='11' r='8'/%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3C/svg%3E\") no-repeat 11px center;border:1px solid rgba(148,163,255,0.16);color:#E2E8F0;font-size:12.5px;outline:none" placeholder="Mevcut ajanlarda ara..." value="${esc(amListSearch)}" oninput="amListSearch=this.value;renderAgentManagerModal()">
              </div>
              <div class="am-agent-grid">
                ${filteredAgents.map(a => {
                  const isOn = a.enabled !== false;
                  const isHid = Boolean(a.hidden);
                  return `
                  <div class="am-agent-card" style="${!isOn ? 'opacity:0.55;' : ''}">
                    <div style="display:flex;align-items:center;gap:10px">
                      <span class="hud-agent-av" style="width:40px;height:40px;border-radius:12px">${studioAvatarSvg(a, 30)}</span>
                      <div style="min-width:0;flex:1">
                        <div style="font-size:13px;font-weight:700;color:#F8FAFC;display:flex;align-items:center;gap:6px">
                          <span>${esc(a.name)}</span>
                          ${!isOn ? `<span class="lapp-chip" style="color:#FCA5A5;border-color:rgba(244,63,94,0.35)">Kapalı</span>` : ''}
                          ${isHid ? `<span class="lapp-chip">Gizli</span>` : ''}
                        </div>
                        <div style="font-size:11px;color:#93C5FD;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a.title || a.model || '')}</div>
                      </div>
                      <button type="button" class="sw ${isOn ? 'on' : ''}" onclick="toggleEnableAgent('${esc(a.id)}')" title="${isOn ? 'Açık (Tıkla: Kapat)' : 'Kapalı (Tıkla: Aç)'}"></button>
                    </div>
                    <div style="font-size:11.5px;color:#94A3B8;line-height:1.42;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(a.description || '')}</div>
                    ${(Array.isArray(a.linkedApps) && a.linkedApps.length) ? `<div style="display:flex;flex-wrap:wrap;gap:4px">${a.linkedApps.map(lid => { const la = localAppsList.find(x => x.id === lid); return `<span class="lapp-chip" style="${la && !la.installed ? 'opacity:0.45' : 'color:#7DD3FC;border-color:rgba(125,211,252,0.30)'}">${la ? (la.icon + ' ' + esc(la.name)) : esc(lid)}</span>`; }).join('')}</div>` : ''}
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:auto;padding-top:8px;border-top:1px solid rgba(148,163,255,0.10);flex-wrap:wrap">
                      <select class="mini-select" style="max-width:150px;padding:3px 22px 3px 8px;font-size:11px" onchange="changeAgentCardModel('${esc(a.id)}', this.value)" title="Ajan AI Modeli">
                        ${agentModelOptionsHtml(a.model || studioSettings.agentDefaultModel || 'freellmapi/auto')}
                      </select>
                      <div style="display:flex;gap:5px">
                        <button type="button" class="btn-ghost" style="padding:4px 8px;font-size:11px" onclick="toggleHideSidebarAgent('${esc(a.id)}')" title="${isHid ? 'Sağ panelde tekrar göster' : 'Sağ panelden gizle'}">${isHid ? '👁' : '🙈'}</button>
                        <button type="button" class="btn-ghost" style="padding:4px 9px;font-size:11px" onclick="editAgentInManager('${esc(a.id)}')">✎ Düzenle</button>
                        <button type="button" class="btn-ghost" style="padding:4px 8px;font-size:11px;border-color:rgba(244,63,94,0.35);color:#FCA5A5" onclick="deleteAgentInManager('${esc(a.id)}','${esc(a.name).replace(/'/g, "\\'")}')">🗑</button>
                      </div>
                    </div>
                  </div>
                `; }).join('')}
              </div>
            `}
          </div>
        </div>
      `;
      if (typeof enhanceMiniSelects === 'function') enhanceMiniSelects(box);
    }

    function agentModelGroups() {
      const all = new Set(['freellmapi/auto', 'freellmapi/claude-sonnet-4-5', 'freellmapi/claude-opus-4-5', 'freellmapi/claude-haiku-4-5', 'freellmapi/gpt-oss-120b', 'freellmapi/qwen3.5-397b', 'freellmapi/nemotron-3-ultra-550b', 'freellmapi/fusion']);
      (availableModels || []).forEach(m => all.add(m));
      (Array.isArray(localDetectedModels) ? localDetectedModels : []).forEach(lm => all.add('local/' + lm.name));
      const peerLbl = {};
      ((peerMeshState && peerMeshState.peerModels) || []).forEach(p => { all.add(p.id); peerLbl[p.id] = p; });
      const groups = [
        ['⚡ FreeLLMAPI (Ücretsiz)', m => m.startsWith('freellmapi/'), m => m === 'freellmapi/auto' ? 'Oto (FreeLLMAPI)' : m.slice(11)],
        ['💎 Google Gemini', m => m.startsWith('gemini-api/') || m.startsWith('antigravity/'), m => m.split('/').pop()],
        ['💻 Yerel Modeller (Bu PC)', m => m.startsWith('local/'), m => m.slice(6)],
        ['👥 Arkadaş Bilgisayarları', m => m.startsWith('peer/'), m => peerLbl[m] ? `${peerLbl[m].peerName} • ${m.split('/').slice(2).join('/')}` : m.split('/').slice(2).join('/')],
        ['🔑 API Sağlayıcıları', m => m.startsWith('provider/'), m => `${m.split('/')[1]} • ${m.split('/').slice(2).join('/')}`],
        ['🔌 Özel Sağlayıcılar', m => m.startsWith('custom/'), m => m.split('/').slice(2).join('/')]
      ];
      const used = new Set();
      const out = groups.map(([label, test, fmt]) => {
        const items = [...all].filter(m => !used.has(m) && test(m));
        items.forEach(m => used.add(m));
        return { label, items: items.map(m => ({ id: m, label: fmt(m) })) };
      });
      const rest = [...all].filter(m => !used.has(m));
      if (rest.length) out.push({ label: 'Diğer', items: rest.map(m => ({ id: m, label: m })) });
      return out;
    }

    function agentModelOptionsHtml(cur) {
      const groups = agentModelGroups();
      const has = groups.some(g => g.items.some(i => i.id === cur));
      let html = (!has && cur) ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : '';
      groups.forEach(g => {
        if (!g.items.length) {
          if (g.label.includes('Yerel')) html += `<optgroup label="${esc(g.label)}"><option value="" disabled>Yerel model bulunamadı (Ollama / LM Studio aç)</option></optgroup>`;
          return;
        }
        html += `<optgroup label="${esc(g.label)}">${g.items.map(i => `<option value="${esc(i.id)}" ${i.id === cur ? 'selected' : ''}>${esc(i.label)}</option>`).join('')}</optgroup>`;
      });
      return html;
    }

    async function changeAgentCardModel(agentId, model) {
      try {
        const r = await fetch('/api/agents/manage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'update', id: agentId, model })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Model değiştirilemedi');
        if (Array.isArray(d.agents)) {
          studioAgents = d.agents;
          renderSidebarAgents();
          renderAgentManagerModal();
          if (typeof showToast === 'function') showToast(`✓ Ajan modeli güncellendi: ${model}`, 2600, 'ok');
        }
      } catch (e) {
        console.error(e);
        if (typeof showToast === 'function') showToast('✕ Model değiştirilemedi: ' + (e.message || e), 3400, 'err');
      }
    }

    function focusAgent(name) {
      focusedAgent = (focusedAgent === name) ? null : name;
      if (activeView !== 'overview') switchView('overview');
      const clr = document.getElementById('btnClearFocus');
      if (clr) clr.style.display = focusedAgent ? 'inline-block' : 'none';
      renderSidebarAgents();
      renderAgentProgressGrid();
    }

    function formatLayerText(s) {
      return String(s || '').replace(/\bFaz\b/g, 'Katman').replace(/\bfaz\b/g, 'katman').replace(/\bFAZ\b/g, 'KATMAN');
    }
    function formatStepTitle(name, idx) {
      const raw = String(name || '').trim();
      if (!raw) return `Adım ${idx + 1}`;
      const m = raw.match(/^(?:Faz|Adım|Katman)\s*[A-Z0-9]+\s*[:\-—–]\s*(.+)$/i);
      if (m) return `Adım ${idx + 1}: ${m[1].trim()}`;
      if (/^(?:Faz|Adım)\s*[A-Z0-9]+$/i.test(raw)) return `Adım ${idx + 1}`;
      return formatLayerText(raw);
    }

    function renderPlanEditor() {
      const body = document.getElementById('planEditorBody');
      const tag = document.getElementById('planStatusTag');
      const appRow = document.getElementById('planApproveRow');
      const btnApp = document.getElementById('btnApprovePlan');
      if (!body) return;

      if (!studioPlan || !Array.isArray(studioPlan.phases)) {
        if (tag) { tag.textContent = ''; tag.style.display = 'none'; }
        appRow.style.display = 'none';
        body.innerHTML = `<div class="empty-flow">
          <div class="empty-steps">
            <span class="empty-pill"><b>1</b> MetaNova ile konuş</span>
            <span style="color:var(--muted)">→</span>
            <span class="empty-pill"><b>2</b> Adımları burada onayla</span>
            <span style="color:var(--muted)">→</span>
            <span class="empty-pill"><b>3</b> 9 ajana otomatik dağıt</span>
          </div>
        </div>`;
        return;
      }

      const st = studioPlan.status || 'draft';
      const stMap = { draft: 'ONAY BEKLİYOR', approved: 'ONAYLANDI', running: 'ÇALIŞIYOR', completed: 'TAMAMLANDI' };
      if (tag) { tag.textContent = stMap[st] || st.toUpperCase(); tag.style.display = 'inline-flex'; }
      appRow.style.display = st === 'draft' ? 'flex' : 'none';
      if (btnApp) btnApp.disabled = false;

      const agentOpts = studioAgents.map(a => `<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');

      body.innerHTML = `
        <div style="margin-bottom:10px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
            <span style="font-size:11px;font-weight:700;padding:2px 9px;border-radius:999px;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.35);color:#FCD34D">🎮 ${esc(studioPlan.project || 'Genel Stüdyo')}</span>
            <span style="font-size:14px;font-weight:700;color:var(--text)">${esc(studioPlan.title)}</span>
          </div>
          ${studioPlan.summary ? `<div style="font-size:12px;color:var(--muted);margin-top:3px">${esc(formatLayerText(studioPlan.summary))}</div>` : ''}
        </div>
        ${studioPlan.phases.map((ph, pi) => `
          <div class="plan-phase">
            <div class="plan-phase-head">
              <span>${esc(formatStepTitle(ph.name, pi))}</span>
              <span style="color:var(--muted);font-family:Consolas,monospace">${(ph.tasks || []).length} görev</span>
            </div>
            ${(ph.tasks || []).map((t, ti) => {
              const [lbl, cls] = statusLabel(t.status);
              return `
                <div class="plan-task">
                  <div class="plan-task-left">
                    <div style="font-weight:600">${ti + 1}. ${esc(t.title)}</div>
                    ${t.detail ? `<div class="plan-task-detail">${esc(t.detail)}</div>` : ''}
                  </div>
                  <div class="plan-task-actions">
                    ${st === 'draft' ? `
                      <select class="mini-select" onchange="changeTaskAgent(${pi}, ${ti}, this.value)">
                        ${studioAgents.map(a => `<option value="${esc(a.name)}" ${a.name === t.agent ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
                      </select>
                      <button class="mini-del" onclick="removeTask(${pi}, ${ti})" title="Görevi Sil">×</button>
                    ` : `
                      <span class="badge st-prog">${esc(t.agent)}</span>
                      <span class="badge ${cls}">${lbl}</span>
                    `}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `).join('')}
      `;
    }

    function changeTaskAgent(pi, ti, val) {
      if (studioPlan?.phases?.[pi]?.tasks?.[ti]) {
        studioPlan.phases[pi].tasks[ti].agent = val;
      }
    }

    function removeTask(pi, ti) {
      if (!studioPlan?.phases?.[pi]?.tasks) return;
      studioPlan.phases[pi].tasks.splice(ti, 1);
      if (studioPlan.phases[pi].tasks.length === 0) studioPlan.phases.splice(pi, 1);
      renderPlanEditor();
    }

    function toggleStudioTaskOutput(tid) {
      if (openStudioTasks.has(tid)) openStudioTasks.delete(tid);
      else openStudioTasks.add(tid);
      renderAgentProgressGrid();
    }

    const AGENT_ROLES = {
      'Ses & UI Uzmanı': 'Figma UI • SFX / VO',
      'QA & Kod Denetçisi': 'Performans • Bellek',
      'Roblox Studio': 'Luau • Client-Server',
      'Güçlü kodlama modeli': 'Unity C# • URP/HDRP',
      'Motor Mühendisleri': 'UE 5.8 C++ • Blueprint',
      'Blender Asistanı': 'Blender Cleanup • FBX',
      'Konsept & 3D Sanatçısı': 'Konsept • Modly 3D',
      'Araştırma Ajanı': 'Referans • Moodboard',
      'Oyun Mimarı': 'GDD • Trello & Mimari'
    };

    function renderAgentProgressGrid() {
      const grid = document.getElementById('agentProgGrid');
      const ovTag = document.getElementById('overallStudioTag');
      if (!grid) return;

      const tasksByAgent = {};
      let totalAll = 0, doneAll = 0;
      if (studioPlan && Array.isArray(studioPlan.phases)) {
        studioPlan.phases.forEach((ph, pi) => {
          (ph.tasks || []).forEach(t => {
            totalAll++;
            if (t.status === 'done') doneAll++;
            if (!tasksByAgent[t.agent]) tasksByAgent[t.agent] = [];
            tasksByAgent[t.agent].push({ ...t, phase: formatStepTitle(ph.name, pi) });
          });
        });
      }
      const ovPct = totalAll > 0 ? Math.round((doneAll / totalAll) * 100) : 0;
      if (ovTag) ovTag.textContent = `%${ovPct} TAMAMLANDI (${doneAll}/${totalAll})`;

      const activeAgents = studioAgents.filter(a => getAgentVisualState(a) === 'running').length;
      const kpiAg = document.getElementById('kpiAgents');
      const kpiAgSub = document.getElementById('kpiAgentsSub');
      const kpiPr = document.getElementById('kpiProgress');
      const kpiPrSub = document.getElementById('kpiProgressSub');
      if (kpiAg) kpiAg.textContent = `${activeAgents} / ${studioAgents.length}`;
      if (kpiAgSub) kpiAgSub.textContent = activeAgents > 0 ? `${activeAgents} ajan aktif çalışıyor` : `${studioAgents.length} stüdyo ajanı hazır`;
      if (kpiPr) kpiPr.textContent = `%${ovPct}`;
      if (kpiPrSub) kpiPrSub.textContent = `${doneAll} / ${totalAll} görev tamamlandı`;
      const kpiAgBar = document.getElementById('kpiAgentsBar');
      const kpiPrBar = document.getElementById('kpiProgressBar');
      const pipeVal = document.getElementById('livePipeVal');
      const pipeBar = document.getElementById('livePipeBar');
      const agPct = studioAgents.length > 0 ? Math.round((activeAgents / studioAgents.length) * 100) : 0;
      if (kpiAgBar) kpiAgBar.style.width = `${Math.max(0, Math.min(100, agPct))}%`;
      if (kpiPrBar) kpiPrBar.style.width = `${Math.max(0, Math.min(100, ovPct))}%`;
      if (pipeVal) pipeVal.textContent = activeAgents > 0 ? `${activeAgents} AKTİF` : 'HAZIR';
      if (pipeBar) pipeBar.style.width = `${activeAgents > 0 ? 88 : Math.max(0, Math.min(100, ovPct))}%`;
      const kpiTr = document.getElementById('kpiTrello');
      const kpiTrSub = document.getElementById('kpiTrelloSub');
      if (kpiTr && trelloBoards.length) {
        const tl = trelloBoards.reduce((s,b)=>s+(b.listCount||0),0);
        const tc = trelloBoards.reduce((s,b)=>s+(b.cardCount||0),0);
        kpiTr.textContent = `${trelloBoards.length} Pano`;
        if (kpiTrSub) kpiTrSub.textContent = `${tl} Katman • ${tc} Kart`;
      }
      if (typeof renderCockpit09Agents === 'function') renderCockpit09Agents(activeAgents, totalAll, doneAll, ovPct);

      const list = focusedAgent ? studioAgents.filter(a => a.name === focusedAgent) : studioAgents;
      grid.innerHTML = list.map(a => {
        const myTasks = tasksByAgent[a.name] || [];
        const vst = getAgentVisualState(a);
        const roleTag = AGENT_ROLES[a.name] || t('ag_default_role');
        const isRun = vst === 'running';
        const isDone = vst === 'done';
        const isErr = vst === 'error';
        const isDis = vst === 'disabled' || a.enabled === false;
        const stCol = (isRun || isDone) ? '#22C55E' : (isErr ? '#F43F5E' : (isDis ? '#64748B' : '#FBBF24'));
        const stAcc = (isRun || isDone) ? '#34D399' : (isErr ? '#FB7185' : (isDis ? '#475569' : '#F59E0B'));
        const stBadge = isRun
          ? `<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;color:#22C55E"><i class="agent-dot running" style="width:6.5px;height:6.5px;background:#22C55E;box-shadow:0 0 8px #22C55E"></i>${t('ag_running')}</span>`
          : (isDone
            ? `<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;color:#22C55E"><i class="agent-dot done" style="width:6.5px;height:6.5px;background:#22C55E;box-shadow:0 0 7px #22C55E"></i>${t('ag_done')}</span>`
            : (isErr
              ? `<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600;color:#F43F5E"><i class="agent-dot" style="width:6.5px;height:6.5px;background:#F43F5E;box-shadow:0 0 7px #F43F5E"></i>${t('ag_error')}</span>`
              : (isDis
                ? `<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:500;color:#94A3B8"><i class="agent-dot idle" style="width:6.5px;height:6.5px;background:#64748B"></i>${t('ag_off')}</span>`
                : `<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600;color:#FBBF24"><i class="agent-dot idle" style="width:6.5px;height:6.5px;background:#FBBF24;box-shadow:0 0 7px #FBBF24"></i>${vst === 'waiting' ? t('ag_waiting') : t('ag_ready')}</span>`)));
        return `
          <div class="ag-card st-${vst} ${focusedAgent === a.name ? 'focused' : ''}" onclick="focusAgent('${esc(a.name)}')" title="${esc(t('ag_card_tip'))}" style="cursor:pointer;--ag-col:${stCol};--ag-acc:${stAcc}">
            <div class="ag-card-head">
              <div class="ag-title">
                <span class="ag-halo">${studioAvatarSvg(a, 32)}</span>
                <div style="display:flex;flex-direction:column;gap:3px">
                  <span>${esc(a.name)}</span>
                  <span class="ag-role-tag">${esc(roleTag)}</span>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
                ${stBadge}
                <span style="font-family:Consolas,monospace;font-size:11.5px;color:${stCol};font-weight:700;font-variant-numeric:tabular-nums">%${a.pct} (${a.doneTasks}/${a.totalTasks})</span>
              </div>
            </div>
            <div class="bar-track" style="height:5px;background:rgba(255,255,255,0.08)"><div class="bar-fill" style="width:${a.pct}%;background:linear-gradient(90deg, ${stCol}, ${stAcc})"></div></div>
            <div class="ag-task-list">
              ${myTasks.length ? myTasks.map(tk => {
                const [lbl, cls] = statusLabel(tk.status);
                const isOpen = openStudioTasks.has(tk.id);
                return `
                  <div class="ag-task-item" onclick="toggleStudioTaskOutput('${esc(tk.id)}')">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                      <span style="font-weight:600">${esc(tk.title)}</span>
                      <span class="badge ${cls}">${lbl}</span>
                    </div>
                    ${isOpen ? `<div class="ag-task-out">${tk.result ? esc(tk.result) : (tk.detail ? esc(tk.detail) : t('ag_no_out'))}</div>` : ''}
                  </div>
                `;
              }).join('') : `<div class="ag-foot"><span>${t('ag_no_tasks')}</span><span class="ag-chip">${t('ag_studio')}: ${(a.enabled === false || a.hidden) ? t('ag_off') : ((a.studioStatus || a.openbotStatus) === 'running' ? t('ag_active') : t('ag_ready'))}</span></div>`}
            </div>
          </div>
        `;
      }).join('');
    }

    async function loadAgents() {
      try {
        const res = await fetch('/api/agents?_=' + Date.now());
        const d = await res.json();
        if (!d.ok) return;
        const sig = JSON.stringify({ agents: d.agents, plan: d.plan });
        if (sig === lastAgentsSig) return;
        lastAgentsSig = sig;
        studioAgents = d.agents || [];
        if (d.plan && (!studioPlan || studioPlan.status !== 'draft' || studioPlan.id !== d.plan.id)) {
          studioPlan = d.plan;
        }
        renderSidebarAgents();
        renderPlanEditor();
        renderAgentProgressGrid();
      } catch {}
    }

    let chatTabs = [{ id: 'tab-1', title: 'Sohbet', messages: [], model: 'gemini-api/gemini-3.5-flash' }];
    let activeChatTab = 'tab-1';
    let availableModels = [];

    const ICO_GEMINI = `<svg viewBox="0 0 24 24" width="16" height="16"><path fill="#4E9AF5" d="M12 1.5C12.7 7.6 16.4 11.3 22.5 12C16.4 12.7 12.7 16.4 12 22.5C11.3 16.4 7.6 12.7 1.5 12C7.6 11.3 11.3 7.6 12 1.5Z"/></svg>`;
    const ICO_CLAUDE = `<svg viewBox="0 0 24 24" width="15" height="15"><g stroke="#D97757" stroke-width="2" stroke-linecap="round"><line x1="12" y1="2.5" x2="12" y2="21.5"/><line x1="2.5" y1="12" x2="21.5" y2="12"/><line x1="5.3" y1="5.3" x2="18.7" y2="18.7"/><line x1="18.7" y1="5.3" x2="5.3" y2="18.7"/></g></svg>`;
    const ICO_NVIDIA = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none"><path d="M12 5C7.2 5 3.6 8.3 2.5 12c1.1 3.7 4.7 7 9.5 7 3.6 0 6.8-1.9 8.7-4.8" stroke="#76B900" stroke-width="2" stroke-linecap="round"/><path d="M12 8.2c-2.6 0-4.7 1.7-5.5 3.8.8 2.1 2.9 3.8 5.5 3.8 2.1 0 3.9-1.1 4.9-2.8-.9-1.1-2.1-1.9-3.5-2.1" stroke="#76B900" stroke-width="1.9" stroke-linecap="round"/><circle cx="12.2" cy="12" r="1.4" fill="#76B900"/></svg>`;
    const ICO_QWEN = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none"><polygon points="12,2.5 20.5,7.3 20.5,16.7 12,21.5 3.5,16.7 3.5,7.3" stroke="#8B5CF6" stroke-width="1.9" stroke-linejoin="round"/><path d="M8.5 10l3.5-2 3.5 2v4L12 16l-3.5-2v-4z" fill="#8B5CF6" fill-opacity="0.28" stroke="#A78BFA" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
    const ICO_OPENAI = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none"><g stroke="#10A37F" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.4"/><path d="M12 2.8a4.2 4.2 0 0 1 3.7 6.2M20 7.4a4.2 4.2 0 0 1-1.4 7M20 16.6a4.2 4.2 0 0 1-6.6 1.5M12 21.2a4.2 4.2 0 0 1-3.7-6.2M4 16.6a4.2 4.2 0 0 1 1.4-7M4 7.4a4.2 4.2 0 0 1 6.6-1.5"/></g></svg>`;
    const ICO_FLASH = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none"><path d="M13.2 2.5L5.5 13h5.7l-1.4 8.5L18.5 11h-5.7l.4-8.5z" fill="#38BDF8" fill-opacity="0.22" stroke="#38BDF8" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
    const ICO_ROUTER = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none"><circle cx="12" cy="12" r="8.2" stroke="#38BDF8" stroke-width="1.9"/><circle cx="12" cy="12" r="4.2" fill="#38BDF8" fill-opacity="0.28" stroke="#38BDF8" stroke-width="1.5"/></svg>`;
    const ICO_LOCAL = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none"><rect x="6" y="6" width="12" height="12" rx="2.5" stroke="#34D399" stroke-width="1.8"/><rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="#34D399" fill-opacity="0.35"/><path d="M9 2.8v2.7M15 2.8v2.7M9 18.5v2.7M15 18.5v2.7M2.8 9h2.7M2.8 15h2.7M18.5 9h2.7M18.5 15h2.7" stroke="#34D399" stroke-width="1.5" stroke-linecap="round"/></svg>`;
    const ICO_FALLBACK = `<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="12" r="5" fill="#F59E0B"/></svg>`;

    const MODEL_FAMILIES = [
      {
        key: 'g35flash', name: 'Gemini 3.5 Flash', icon: 'gemini', isNew: true, info: true, subTitle: 'Resmi Google API',
        rating: '⚡ Hız: Çok Yüksek • 🧠 Zeka: 8.5/10',
        desc: 'Günlük MetaNova sohbeti, hızlı planlama, Trello & Blender komutları için en dengeli ve hızlı model.',
        variants: [
          { id: 'gemini-api/gemini-3.5-flash', label: 'Standard', isDefault: true },
          { id: 'gemini-api/gemini-3.5-flash-lite', label: 'Lite' }
        ]
      },
      {
        key: 'g31pro', name: 'Gemini 3.1 Pro', icon: 'gemini', isNew: true, info: true, subTitle: 'Resmi Google API (Billing)',
        rating: '⚡ Hız: Orta • 🧠 Zeka: 9.5/10',
        desc: 'Karmaşık mimari, derin analiz, çok adımlı oyun tasarımı ve zor hatalar için en güçlü resmi Gemini modeli.',
        variants: [
          { id: 'gemini-api/gemini-3.1-pro-preview', label: 'Preview', isDefault: true }
        ]
      },
      {
        key: 'claude_opus', name: 'Claude Opus 4.5', icon: 'claude', isNew: false, info: true, subTitle: 'FreeLLMAPI', dividerBefore: true,
        rating: '⚡ Hız: Yavaş • 🧠 Zeka: 9.8/10',
        desc: 'En üst düzey akıl yürütme, detaylı kod yazımı ve büyük sistem tasarımı için en akıllı model.',
        variants: [{ id: 'freellmapi/claude-opus-4-5', label: 'FreeLLMAPI', isDefault: true }]
      },
      {
        key: 'claude_sonnet', name: 'Claude Sonnet 4.5', icon: 'claude', isNew: false, info: true, subTitle: 'FreeLLMAPI',
        rating: '⚡ Hız: Hızlı • 🧠 Zeka: 9.3/10',
        desc: 'Kodlama, araç kullanımı ve stüdyo planlamasında hız/kalite dengesi en iyi olan Claude modeli.',
        variants: [{ id: 'freellmapi/claude-sonnet-4-5', label: 'FreeLLMAPI', isDefault: true }]
      },
      {
        key: 'claude_haiku', name: 'Claude Haiku 4.5', icon: 'claude', isNew: false, info: true, subTitle: 'FreeLLMAPI',
        rating: '⚡ Hız: Çok Hızlı • 🧠 Zeka: 8.0/10',
        desc: 'Kısa sorular, hızlı düzenlemeler ve seri görevler için çok hafif ve seri Claude modeli.',
        variants: [{ id: 'freellmapi/claude-haiku-4-5', label: 'FreeLLMAPI', isDefault: true }]
      },
      {
        key: 'nemotron_ultra', name: 'Nemotron 3 Ultra 550B', icon: 'nvidia', isNew: true, info: true, subTitle: 'FreeLLMAPI', dividerBefore: true,
        rating: '⚡ Hız: Orta • 🧠 Zeka: 9.2/10',
        desc: '550B parametreli dev açık model; karmaşık mantık yürütme, teknik planlama ve kodlama için çok güçlü.',
        variants: [{ id: 'freellmapi/nemotron-3-ultra-550b', label: '550B', isDefault: true }]
      },
      {
        key: 'qwen_397b', name: 'Qwen 3.5 397B', icon: 'qwen', isNew: false, info: true, subTitle: 'FreeLLMAPI',
        rating: '⚡ Hız: Hızlı • 🧠 Zeka: 9.0/10',
        desc: '397B parametreli model; Türkçe anlama, araç/Blender çağrıları ve teknik kodlama işlerinde çok başarılı.',
        variants: [{ id: 'freellmapi/qwen3.5-397b', label: '397B', isDefault: true }]
      },
      {
        key: 'gpt_oss_120b', name: 'GPT-OSS 120B', icon: 'openai', isNew: false, info: true, subTitle: 'FreeLLMAPI',
        rating: '⚡ Hız: Hızlı • 🧠 Zeka: 8.5/10',
        desc: '120B açık ağırlıklı genel amaçlı model; sohbet, özetleme ve orta seviye planlama için ideal.',
        variants: [{ id: 'freellmapi/gpt-oss-120b', label: '120B', isDefault: true }]
      },
      {
        key: 'agnes_flash', name: 'Agnes 3.0 Flash', icon: 'flash', isNew: false, info: true, subTitle: 'FreeLLMAPI',
        rating: '⚡ Hız: Çok Hızlı • 🧠 Zeka: 7.8/10',
        desc: 'Hafif ve çok seri yanıt veren yardımcı model; basit sohbet ve hızlı kontroller için uygun.',
        variants: [{ id: 'freellmapi/agnes-3.0-flash', label: 'Flash', isDefault: true }]
      },
      {
        key: 'freellmapi', name: 'FreeLLMAPI', icon: 'router', isNew: false, info: true, subTitle: 'Router', dividerBefore: true,
        rating: '⚡ Hız: Değişken • 🧠 Zeka: Otomatik',
        desc: 'İsteğe göre uygun ücretsiz modeli otomatik seçer (Auto) veya birden çok modeli birleştirir (Fusion).',
        variants: [
          { id: 'freellmapi/auto', label: 'Auto', isDefault: true },
          { id: 'freellmapi/fusion', label: 'Fusion' }
        ]
      }
    ];

    function iconSvg(kind) {
      if (kind === 'gemini') return ICO_GEMINI;
      if (kind === 'claude') return ICO_CLAUDE;
      if (kind === 'nvidia') return ICO_NVIDIA;
      if (kind === 'qwen') return ICO_QWEN;
      if (kind === 'openai') return ICO_OPENAI;
      if (kind === 'flash') return ICO_FLASH;
      if (kind === 'router') return ICO_ROUTER;
      if (kind === 'local') return ICO_LOCAL;
      if (kind === 'fallback') return ICO_FALLBACK;
      return '';
    }

    function resolveModelMeta(id) {
      for (const fam of MODEL_FAMILIES) {
        const v = fam.variants.find(x => x.id === id);
        if (v) return { fam, variant: v };
      }
      if (String(id || '').startsWith('provider/')) {
        const parts = String(id).split('/');
        const pid = parts[1] || 'provider';
        const mid = parts.slice(2).join('/');
        const pMeta = getBuiltInProvidersMeta().find(x => x.id === pid);
        const pm = pMeta?.models?.find(m => m.id === id);
        return { fam: { key: 'prov_' + pid, name: pMeta?.name || pid, icon: pMeta?.icon || 'fallback', variants: [] }, variant: { id, label: pm?.name || mid || 'API' } };
      }
      if (String(id || '').startsWith('peer/')) {
        const pm = (peerMeshState?.peerModels || []).find(x => x.id === id);
        const parts = String(id).split('/');
        const peerObj = (peerMeshState?.peers || []).find(p => p.id === parts[1]);
        const pName = pm?.peerName || peerObj?.name || 'Arkadaş PC';
        const mName = parts.slice(2).join('/');
        return { fam: { key: 'peer_' + (parts[1] || 'pc'), name: `👥 ${pName}`, icon: 'router', variants: [] }, variant: { id, label: mName || 'Local AI' } };
      }
      if (String(id || '').startsWith('custom/')) {
        const parts = String(id).split('/');
        const pid = parts[1] || 'custom';
        const mid = parts.slice(2).join('/');
        const cp = (studioSettings.customProviders || []).find(p => p && p.id === pid);
        const cm = (cp?.models || []).find(m => (typeof m === 'string' ? m : m.id) === mid);
        const mLabel = (typeof cm === 'object' && cm?.name) ? cm.name : mid;
        return { fam: { key: 'custom_' + pid, name: cp?.name || pid, icon: 'fallback', variants: [] }, variant: { id, label: mLabel || 'Özel' } };
      }
      if (String(id || '').startsWith('local/')) {
        return { fam: { key: 'local', name: String(id).replace('local/', ''), icon: 'local', variants: [] }, variant: { id, label: 'Local' } };
      }
      const short = String(id || '').replace(/^antigravity\//, '');
      return { fam: { key: 'custom', name: short, icon: id?.startsWith('antigravity/') ? 'gemini' : 'fallback', variants: [] }, variant: { id, label: '' } };
    }

    let openSubFamKey = null;
    let activePickerMode = 'chat';

    function syncMenuBtnGlows() {
      const pairs = [
        ['slashMenu', 'btnSlashMenu'],
        ['modelMenu', 'activeModelBtn'],
        ['settingsModelMenu', 'settingsModelBtn'],
        ['chatTrelloStrip', 'btnToggleChatTrello'],
      ];
      pairs.forEach(([mId, bId]) => {
        const m = document.getElementById(mId);
        const b = document.getElementById(bId);
        if (b) b.classList.toggle('menu-active', !!(m && m.classList.contains('open')));
      });
    }

    function toggleModelMenu(e, mode) {
      e.stopPropagation();
      const sm = document.getElementById('slashMenu');
      if (sm) sm.classList.remove('open');
      activePickerMode = mode || 'chat';
      const menu = document.getElementById(activePickerMode === 'settings' ? 'settingsModelMenu' : 'modelMenu');
      if (!menu) return;
      menu.classList.toggle('open');
      if (!menu.classList.contains('open')) openSubFamKey = null;
      else fetchUsageData(false);
      renderModelMenu();
      syncMenuBtnGlows();
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ['modelMenu', 'settingsModelMenu', 'slashMenu'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.classList.remove('open');
        });
        openSubFamKey = null;
        syncMenuBtnGlows();
      }
    });
    window.addEventListener('click', (e) => {
      [['modelPickerWrap', 'modelMenu'], ['settingsModelPickerWrap', 'settingsModelMenu']].forEach(([wId, mId]) => {
        const wrap = document.getElementById(wId);
        const menu = document.getElementById(mId);
        if (menu && wrap && !wrap.contains(e.target)) menu.classList.remove('open');
      });
      const sm = document.getElementById('slashMenu');
      const sb = document.getElementById('btnSlashMenu');
      if (sm && sb && !sm.contains(e.target) && !sb.contains(e.target)) sm.classList.remove('open');
      syncMenuBtnGlows();
    });

    function selectModel(val) {
      if (activePickerMode === 'settings') {
        const sm = document.getElementById('settingsModelMenu');
        if (sm) sm.classList.remove('open');
        openSubFamKey = null;
        syncMenuBtnGlows();
        saveSetting({ defaultModel: val });
        return;
      }
      const cur = currentTabObj();
      if (cur) cur.model = val;
      const menu = document.getElementById('modelMenu');
      if (menu) menu.classList.remove('open');
      openSubFamKey = null;
      syncMenuBtnGlows();
      renderChatTabs();
      fetch('/api/studio/chat/clear', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_model', tabId: activeChatTab, model: val })
      }).catch(() => {});
    }

    function currentTabObj() {
      return chatTabs.find(t => t.id === activeChatTab) || chatTabs[0];
    }

    function renderModelMenu() {
      const isSet = activePickerMode === 'settings';
      const menu = document.getElementById(isSet ? 'settingsModelMenu' : 'modelMenu');
      if (!menu) return;
      const cur = currentTabObj();
      const curModel = isSet ? (studioSettings.defaultModel || 'gemini-api/gemini-3.5-flash') : (cur?.model || 'gemini-api/gemini-3.5-flash');
      const activeMeta = resolveModelMeta(curModel);
      const agCount = availableModels.filter(m => m.startsWith('antigravity/')).length;
      const localVars = availableModels.filter(m => m.startsWith('local/')).map(id => ({ id, label: 'Local' }));
      const customFams = (studioSettings.customProviders || [])
        .filter(cp => cp && cp.enabled !== false && Array.isArray(cp.models) && cp.models.length)
        .map((cp, idx) => ({
          key: 'custom_' + cp.id,
          name: cp.name || cp.id,
          icon: 'fallback',
          isNew: false,
          info: true,
          dividerBefore: idx === 0,
          subTitle: cp.baseUrl || 'Custom Provider',
          rating: `🔌 Özel Sağlayıcı • ${cp.models.length} model`,
          desc: `${cp.baseUrl || ''} üzerinden çalışan özel OpenAI-uyumlu sağlayıcı.`,
          variants: cp.models.map(m => {
            const mid = typeof m === 'string' ? m : m.id;
            const mname = (typeof m === 'object' && m.name) ? m.name : mid;
            return { id: `custom/${cp.id}/${mid}`, label: mname };
          })
        }));
      const hiddenSet = new Set(Array.isArray(studioSettings.hiddenModels) ? studioSettings.hiddenModels : []);
      const baseFams = localVars.length
        ? [...MODEL_FAMILIES, { key: 'local', name: 'Yerel AI', icon: 'local', isNew: false, info: true, subTitle: 'Local Model', rating: '⚡ Hız: Donanıma Bağlı • 🧠 Zeka: Yerel', desc: 'Kendi bilgisayarında çalışan internet gerektirmeyen yerel model.', variants: localVars }]
        : MODEL_FAMILIES;
      const pkeys = (studioSettings.providerKeys && typeof studioSettings.providerKeys === 'object') ? studioSettings.providerKeys : {};
      const provFams = getBuiltInProvidersMeta()
        .filter(p => !['gemini-api', 'freellmapi', 'local'].includes(p.id) && (pkeys[p.id] || '').trim())
        .map((p, idx) => ({
          key: 'prov_' + p.id,
          name: p.name,
          icon: p.icon || 'fallback',
          isNew: false,
          info: true,
          dividerBefore: idx === 0,
          subTitle: p.summary,
          rating: `🔑 API Key kayıtlı • ${p.models.length} model`,
          desc: `${p.name} resmi API uç noktası üzerinden çalışır.`,
          variants: p.models.map(m => ({ id: m.id, label: m.name }))
        }));
      const peerFams = (peerMeshState?.peers || [])
        .filter(p => p && p.enabled !== false && p.online && Array.isArray(p.models) && p.models.length)
        .map((p, idx) => ({
          key: 'peer_' + p.id,
          name: `👥 ${p.name || p.remoteName || 'Arkadaş PC'}`,
          icon: 'fallback',
          isNew: false,
          info: true,
          dividerBefore: idx === 0,
          subTitle: `Uzak Local AI • ${p.latencyMs ? p.latencyMs + ' ms' : 'Çevrimiçi'}`,
          rating: `🌐 Arkadaş Bilgisayarı • ${p.models.length} model`,
          desc: `${p.name || 'Arkadaş'} bilgisayarında çalışan yerel AI modelleri.`,
          variants: p.models.map(m => ({ id: `peer/${p.id}/${m.id}`, label: `${m.provider}: ${m.name}` }))
        }));
      const famList = [...baseFams, ...provFams, ...customFams, ...peerFams];

      let rowsHtml = `<div class="model-menu-hdr">Model</div>`;
      let shownCount = 0;
      famList.forEach(fam => {
        const availVars = fam.variants.filter(v => availableModels.includes(v.id) && !hiddenSet.has(v.id));
        if (!availVars.length) return;
        shownCount++;
        if (fam.dividerBefore) rowsHtml += `<div class="model-div"></div>`;

        const isFamActive = activeMeta.fam.key === fam.key;
        const shownVar = isFamActive ? activeMeta.variant : (availVars.find(v => v.isDefault) || availVars[0]);
        const hasSub = availVars.length > 1;
        const subOpen = openSubFamKey === fam.key;

        rowsHtml += `
          <div style="position:relative" onmouseenter="openModelSub('${fam.key}')" onmouseleave="closeModelSubSoon('${fam.key}')">
            <button class="model-row ${isFamActive ? 'active' : ''} ${subOpen ? 'hovered' : ''}" onclick="selectModel('${esc(shownVar.id)}')">
              <span class="model-row-left">
                <span class="model-ico">${iconSvg(fam.icon)}</span>
                <span class="model-row-name">${esc(fam.name)}</span>
                <span class="model-row-eff">${esc(shownVar.label)}</span>
              </span>
              <span class="model-row-right">
                ${(fam.isNew || fam.info) ? `
                  <span class="model-info-wrap" onclick="event.stopPropagation()">
                    ${fam.isNew ? `<span class="model-badge-new">New <span class="model-info-i">i</span></span>` : `<span class="model-info-i">i</span>`}
                    <span class="model-i-tip">
                      <b>${esc(fam.name)}</b>
                      ${fam.rating ? `<div class="model-i-rate">${esc(fam.rating)}</div>` : ''}
                      <div>${esc(fam.desc || fam.subTitle || '')}</div>
                    </span>
                  </span>
                ` : ''}
                ${isFamActive ? `<span style="color:#F5F2ED;font-weight:700">✓</span>` : (hasSub ? `<span>›</span>` : '')}
              </span>
            </button>
            ${hasSub && subOpen ? `
              <div class="model-submenu open" style="top:-6px">
                <div class="model-sub-hdr"><span>${esc(fam.subTitle || 'Thinking effort')}</span><span class="model-info-i">i</span></div>
                ${availVars.map(v => `
                  <button class="model-sub-opt ${v.id === curModel ? 'active' : ''}" onclick="event.stopPropagation();selectModel('${esc(v.id)}')">
                    <span>${esc(v.label)}</span>
                    <span>${v.id === curModel ? '✓' : ''}</span>
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        `;
      });

      if (!shownCount) {
        rowsHtml += `<div style="padding:14px 12px;font-size:12px;color:var(--muted);line-height:1.45">Henüz bağlı model yok.<br>Ayarlar → API & Sağlayıcılar veya Yerel AI ekle.</div>`;
      }

      rowsHtml += `
        <div class="model-div"></div>
        <div class="model-menu-foot">
          <div>
            <div class="model-foot-title">Bağlı Modeller (${shownCount})</div>
            <div class="model-foot-sub">Yalnızca bağlı API ve yerel modeller listelenir</div>
          </div>
          <button class="model-foot-btn" onclick="refreshStudioModels(event);fetchUsageData(true)">Yenile</button>
        </div>
      `;
      menu.innerHTML = rowsHtml;
    }

    let usageData = null;
    let subCloseTimer = null;
    function renderQuotaPanels() {
      const chatFlm = document.getElementById('chatFreellmQuota');
      const flm = (usageData && usageData.freellm) ? usageData.freellm : null;
      if (chatFlm) {
        if (flm && flm.configured && flm.online) {
          chatFlm.style.display = 'inline-flex';
          const tokTxt = flm.remainingTokensFmt
            ? `<strong style="color:#FCD34D">${esc(flm.remainingTokensFmt)}</strong> kaldı`
            : `<strong style="color:#FCD34D">${esc(flm.tokensFmt)}</strong> kullanıldı`;
          chatFlm.innerHTML = `<span style="width:6px;height:6px;border-radius:50%;background:#F59E0B;display:inline-block"></span><span>FreeLLMAPI: <strong style="color:#F5F2ED">${flm.requests}</strong> ist. • ${tokTxt}</span>`;
        } else if (flm && flm.configured) {
          chatFlm.style.display = 'inline-flex';
          const lbl = flm.authError ? 'FreeLLMAPI: Key Geçersiz' : 'FreeLLMAPI: Çevrimdışı';
          chatFlm.innerHTML = `<span style="width:6px;height:6px;border-radius:50%;background:#F87171;display:inline-block"></span><span>${lbl}</span>`;
        } else {
          chatFlm.style.display = 'none';
        }
      }
    }
    async function fetchUsageData(forceFetch) {
      if (usageData !== null && !forceFetch) { renderQuotaPanels(); return; }
      try {
        const r = await fetch('/api/studio/usage');
        usageData = await r.json();
      } catch {
        usageData = { ok: false, geminiKeys: [], freellm: null };
      }
      renderQuotaPanels();
      renderModelMenu();
      if (typeof syncBroadcastChat === 'function') syncBroadcastChat();
    }
    function openModelSub(key) {
      if (subCloseTimer) { clearTimeout(subCloseTimer); subCloseTimer = null; }
      if (openSubFamKey !== key) {
        openSubFamKey = key;
        renderModelMenu();
      }
    }
    function closeModelSubSoon(key) {
      if (subCloseTimer) clearTimeout(subCloseTimer);
      subCloseTimer = setTimeout(() => {
        if (openSubFamKey === key) { openSubFamKey = null; renderModelMenu(); }
      }, 160);
    }
    async function refreshStudioModels(e) {
      if (e) e.stopPropagation();
      try {
        const r = await fetch('/api/studio/chat');
        const d = await r.json();
        if (Array.isArray(d.models) && d.models.length) availableModels = d.models;
        renderChatTabs();
        renderModelMenu();
        if (typeof showToast === 'function') showToast(`✓ ${availableModels.length} model güncellendi`, 2200, 'ok');
      } catch (err) {
        if (typeof showToast === 'function') showToast('✕ Modeller yenilenemedi: ' + (err.message || err), 3200, 'err');
      }
    }

    function getActiveChatProject() {
      return currentTabObj()?.project || 'Genel Stüdyo';
    }

    function selectChatProject(name) {
      const cur = currentTabObj();
      if (!cur) return;
      cur.project = (cur.project === name) ? 'Genel Stüdyo' : name;
      renderChatTabs();
      renderSidebarTrello();
    }

    function renderChatTabs() {
      const el = document.getElementById('chatTabs');
      if (!el) return;
      const defTitle = t('chat_tab_default');
      el.innerHTML = chatTabs.map(tab => {
        const hasProj = tab.project && tab.project !== 'Genel Stüdyo';
        const rawTitle = (tab.title || '').replace(/^Sohbet\s*\d*$/i, defTitle).replace(/^Chat\s*\d*$/i, defTitle);
        const cleanTitle = rawTitle || defTitle;
        const label = hasProj ? `🎮 ${tab.project}` : cleanTitle;
        return `
        <button type="button" role="tab" aria-selected="${tab.id === activeChatTab ? 'true' : 'false'}" class="chat-tab ${tab.id === activeChatTab ? 'active' : ''}" onclick="selectChatTab('${tab.id}')" title="${esc(cleanTitle)}">
          <span class="chat-tab-dot" aria-hidden="true"></span>
          <span>${esc(label)}</span>
          ${chatTabs.length > 1 ? `<span class="chat-tab-x" title="${esc(t('chat_close_tab'))}" onclick="event.stopPropagation();closeChatTab('${tab.id}')">×</span>` : ''}
        </button>`;
      }).join('') + `<button type="button" class="chat-tab-add" onclick="newChatTab()" title="${esc(t('chat_new_tab'))}" aria-label="${esc(t('chat_new_tab'))}">+</button>`;

      const cur = currentTabObj();
      const tBtn = document.getElementById('btnToggleChatTrello');
      const strip = document.getElementById('chatTrelloStrip');
      if (tBtn) {
        const hasProj = cur?.project && cur.project !== 'Genel Stüdyo';
        const arrow = strip && strip.classList.contains('open') ? '▴' : '▾';
        tBtn.textContent = hasProj ? `Trello: ${cur.project} ${arrow}` : `Trello Panoları ${arrow}`;
      }
      let curModel = cur?.model;
      if (!curModel) {
        curModel = (typeof studioSettings !== 'undefined' && studioSettings.defaultModel) ? studioSettings.defaultModel : 'gemini-api/gemini-3.5-flash';
      }
      if (availableModels.length && !availableModels.includes(curModel) && curModel.startsWith('antigravity/')) {
        curModel = (typeof studioSettings !== 'undefined' && studioSettings.defaultModel)
          ? studioSettings.defaultModel
          : (availableModels[0] || 'gemini-api/gemini-3.5-flash');
      }
      if (curModel.startsWith('local/') && Array.isArray(localDetectedModels) && !localDetectedModels.some(lm => ('local/' + lm.name) === curModel)) {
        curModel = (typeof studioSettings !== 'undefined' && studioSettings.defaultModel && !String(studioSettings.defaultModel).startsWith('local/'))
          ? studioSettings.defaultModel
          : (availableModels.find(m => !m.startsWith('local/')) || 'gemini-api/gemini-3.5-flash');
      }
      if (cur) cur.model = curModel;

      const meta = resolveModelMeta(curModel);
      const icoEl = document.getElementById('activeModelIcon');
      const lblEl = document.getElementById('activeModelLabel');
      const effEl = document.getElementById('activeModelEffort');
      if (icoEl) icoEl.innerHTML = iconSvg(meta.fam.icon || 'gemini');
      if (lblEl) lblEl.textContent = meta.fam.name;
      if (effEl) effEl.textContent = meta.variant.label || '';

      if (typeof syncThinkingDialUI === 'function') syncThinkingDialUI(curModel);
      renderModelMenu();
      if (typeof syncBroadcastChat === 'function') syncBroadcastChat();
    }

    function selectChatTab(id) {
      activeChatTab = id;
      renderChatTabs();
      renderSidebarTrello();
      renderChat();
    }

    async function newChatTab() {
      try {
        const r = await fetch('/api/studio/chat/clear', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'new' })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Sekme açılamadı');
        chatTabs = d.tabs; activeChatTab = d.activeTab; renderChatTabs(); renderChat();
        if (typeof showToast === 'function') showToast(t('chat_new_tab_ok'), 1800, 'info');
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Yeni sekme açılamadı: ' + (e.message || e), 3200, 'err');
      }
    }

    async function closeChatTab(id) {
      try {
        const r = await fetch('/api/studio/chat/clear', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'close', tabId: id })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Sekme kapatılamadı');
        chatTabs = d.tabs; activeChatTab = d.activeTab; renderChatTabs(); renderChat();
        if (typeof showToast === 'function') showToast(t('chat_close_tab_ok'), 1800, 'info');
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Sekme kapatılamadı: ' + (e.message || e), 3200, 'err');
      }
    }

    function toggleChatTrello() {
      const strip = document.getElementById('chatTrelloStrip');
      if (!strip) return;
      strip.classList.toggle('open');
      syncMenuBtnGlows();
      renderChatTabs();
    }

    function fmtChat(str) {
      let s = esc(str);
      s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      s = s.replace(/`([^`]+)`/g, '<code style="background:rgba(255,255,255,0.08);padding:1px 5px;border-radius:4px;font-family:Consolas,monospace;font-size:12px">$1</code>');
      return s;
    }

    let isChatTyping = false;
    let lastChatSig = '';
    function renderChat() {
      renderChatTabs();
      const box = document.getElementById('chatHistory');
      if (!box) return;
      const tabObj = currentTabObj();
      const cBadge = document.getElementById('compactBadge');
      if (cBadge) {
        const cc = Number(tabObj?.compactedCount || 0);
        if (cc > 0) {
          cBadge.style.display = 'inline-flex';
          cBadge.textContent = `🗜️ ${cc} mesaj özette`;
        } else {
          cBadge.style.display = 'none';
        }
      }
      const msgs = tabObj?.messages || [];
      const sig = `${activeChatTab}:${msgs.length}:${isChatTyping ? '1' : '0'}:${msgs.length ? (msgs[msgs.length - 1].ts || msgs[msgs.length - 1].content?.length || 0) : 0}`;
      if (sig === lastChatSig && box.childElementCount > 0) return;
      lastChatSig = sig;
      const actor = document.getElementById('metaNovaActor');
      const chatViewEl = document.getElementById('chatView');
      if (!msgs.length) {
        if (chatViewEl) chatViewEl.classList.remove('has-messages');
        if (actor) actor.classList.remove('docked-right');
        box.innerHTML = '';
        if (typeof syncBroadcastChat === 'function') syncBroadcastChat();
        return;
      }
      if (chatViewEl) chatViewEl.classList.add('has-messages');
      if (actor) {
        actor.classList.add('docked-right');
        actor.classList.remove('typing-fade');
      }
      if (typeof syncBroadcastChat === 'function') syncBroadcastChat();
      let lastApprovalIdx = -1;
      msgs.forEach((m, idx) => { if (m.approval) lastApprovalIdx = idx; });
      box.innerHTML = msgs.map((m, msgIdx) => {
        const isUser = m.role === 'user';
        const isRep = m.role === 'agent_report';
        const toolsHtml = (!isUser && Array.isArray(m.tools) && m.tools.length)
          ? `<div class="tool-pills">${m.tools.map(t => `<span class="tool-pill">⚙ ${esc(t.name)}</span>`).join('')}</div>`
          : '';
        const repHdr = isRep
          ? `<div class="agent-rep-hdr"><span>🤖 ${esc(m.agent || 'Ajan')}</span><span class="agent-rep-task">${esc(m.taskTitle || '')}</span></div>`
          : '';
        const imgsHtml = (Array.isArray(m.images) && m.images.length)
          ? `<div class="chat-img-grid${m.images.length === 1 ? ' single' : ''}">${m.images.map((im, imIdx) => {
              const isUpload = im.mode === 'upload' || String(im.url || '').startsWith('/chat-uploads/') || String(im.url || '').startsWith('data:image/');
              const capTxt = isUpload ? '' : (im.title || 'Görsel');
              return `<div class="chat-img-card${isUpload ? ' upload-only' : ''}" data-cap="${esc(im.title || `Görsel ${imIdx + 1}`)}" onclick="const _i=this.querySelector('img');if(_i)openLightbox(_i.currentSrc||_i.src,this.dataset.cap||'')">
                <img src="${esc(im.url)}" alt="${esc(im.title || 'Görsel')}" loading="lazy">
                ${capTxt ? `<div class="chat-img-cap">${im.mode === '3d_render' ? '🧊 ' : '🎨 '}${esc(capTxt)}</div>` : ''}
              </div>`;
            }).join('')}</div>`
          : '';
        const isLatestApproval = Boolean(m.approval) && msgIdx === lastApprovalIdx;
        const appStatus = (m.approval && studioPlan && studioPlan.id === m.approval.planId ? studioPlan.status : null) || m.approval?.status || 'draft';
        const appLocked = appStatus !== 'draft';
        const appBtnLabel = appStatus === 'completed'
          ? '✓ Tamamlandı'
          : (m.approval?.status === 'running' && (!studioPlan || studioPlan.status !== 'completed')
              ? '⚡ Otomatik Başlatıldı — Ajanlar Çalışıyor'
              : (appLocked ? '✓ Onaylandı — Ajanlar Çalışıyor' : '✓ Onayla & Ajanlara Gönder'));
        const appHtml = isLatestApproval
          ? `<div class="chat-approval-card" style="flex-direction:column;align-items:stretch;gap:10px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:nowrap">
                <div style="min-width:0;flex:1">
                  <div style="font-size:13px;font-weight:700;color:#FDE68A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🎮 ${esc(m.approval.project || '')} — ${esc(formatLayerText(m.approval.title || 'Onay Bekliyor'))}</div>
                  <div style="font-size:11.5px;color:var(--muted);margin-top:2px">${esc(m.approval.taskCount || 0)} görev iş akışına hazır</div>
                </div>
                <button class="btn-approve" style="flex-shrink:0" onclick="approveFromChat(this)" ${appLocked ? 'disabled' : ''}>
                  ${appBtnLabel}
                </button>
              </div>
              ${Array.isArray(m.approval.phases) && m.approval.phases.length ? `
                <div style="display:flex;flex-direction:column;gap:7px;padding-top:9px;border-top:1px solid rgba(255,255,255,0.08)">
                  ${m.approval.phases.map((ph, pi) => `
                    <div style="background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.06);border-radius:9px;padding:8px 10px;font-size:12px">
                      <div style="font-weight:700;color:#F59E0B;margin-bottom:4px;font-size:11.5px">${esc(formatStepTitle(ph.name, pi))}</div>
                      ${(ph.tasks || []).map((tk, i) => `<div style="color:#E7E4DF;padding-left:6px;line-height:1.5;font-size:12px">${i + 1}. ${esc(tk.title)} <span style="color:var(--muted);font-size:11px">• ${esc(tk.agent)}</span></div>`).join('')}
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            </div>`
          : '';
        const cls = isUser ? 'user' : (isRep ? 'agent-report' : 'assistant');
        const slashPill = (isUser && m.slashCmd)
          ? `<div class="slash-cmd-pill">/${esc(m.slashCmd)}</div>`
          : '';
        let displayContent = m.content || '';
        if (isUser && m.slashCmd && typeof displayContent === 'string') {
          const escCmd = String(m.slashCmd).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const patCmd = escCmd.toLowerCase() === 'browse' ? '(?:browse|browser)' : escCmd;
          const reCmd = new RegExp(`^/${patCmd}\\b\\s*`, 'i');
          displayContent = displayContent.replace(reCmd, '');
        }
        if (isUser && Array.isArray(m.images) && m.images.length && (displayContent === '[Görsel]' || displayContent === '[Görsel eklendi]')) {
          displayContent = '';
        }
        const cNoteHtml = m.compactedNote
          ? `<div style="font-size:11px;color:#FBBF24;background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.2);border-radius:8px;padding:5px 10px;margin-bottom:8px">🗜️ ${esc(m.compactedNote)}</div>`
          : '';
        const tsStr = m.ts
          ? new Date(m.ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
          : '';
        const senderName = isUser ? 'Kullanıcı' : (isRep ? (m.agent || 'AI Ajan') : 'MetaNova');
        const badgeTxt = isUser ? 'SEN' : ((!isRep && m.agent) ? m.agent : (isRep && m.taskTitle ? m.taskTitle : 'AI'));
        const agSpec = (!isUser && m.agent && typeof getAgentRoleSpec === 'function')
          ? getAgentRoleSpec({ name: m.agent })
          : { color: isRep ? '#34D399' : '#38BDF8', accent: isRep ? '#22D3EE' : '#818CF8' };
        const msgStyle = !isUser ? ` style="--ag-col:${agSpec.color};--ag-acc:${agSpec.accent}"` : '';
        const copyBtn = `<button type="button" class="tl-copy-btn" onclick="copyChatMsgByIdx(${msgIdx}, this)" title="Mesajı kopyala">Kopyala</button>`;
        const metaHdr = `<div class="tl-meta"><b>${esc(senderName)}</b>${badgeTxt ? `<span class="tl-role-badge">${esc(badgeTxt)}</span>` : ''}${tsStr ? `<span class="tl-time">${esc(tsStr)}</span>` : ''}${copyBtn}</div>`;
        return `<div class="chat-msg ${cls}"${msgStyle}>${metaHdr}${cNoteHtml}${slashPill}${repHdr}${toolsHtml}${fmtChat(displayContent)}${imgsHtml}${appHtml}</div>`;
      }).join('') + (isChatTyping ? `<div class="chat-msg assistant" id="chatLiveBubble" style="--ag-col:#38BDF8;--ag-acc:#818CF8"><div class="tl-meta"><b>MetaNova</b><span class="tl-role-badge" id="chatLiveBadge">${_chatLiveState?.steps?.length ? 'ÇALIŞIYOR' : 'YAZIYOR'}</span><span class="chat-live-elapsed" id="chatLiveElapsed">${_chatLiveState?.elapsedSec ? `${_chatLiveState.elapsedSec.toFixed(0)}s` : ''}</span></div><div class="chat-live-card" id="chatLiveBody">${_buildChatLiveHtml(_chatLiveState)}</div></div>` : '');
      box.scrollTop = box.scrollHeight;
    }

    function copyChatMsgByIdx(idx, btn) {
      const tabObj = typeof currentTabObj === 'function' ? currentTabObj() : null;
      const msgs = tabObj?.messages || [];
      const m = Array.isArray(msgs) ? msgs[idx] : null;
      if (!m || !m.content) return;
      if (typeof copyTextToClipboard === 'function') copyTextToClipboard(m.content, '');
      if (btn) {
        const prev = btn.textContent;
        btn.textContent = '✓';
        btn.style.color = '#34D399';
        btn.style.borderColor = 'rgba(52,211,153,0.5)';
        setTimeout(() => {
          btn.textContent = prev;
          btn.style.color = '';
          btn.style.borderColor = '';
        }, 1200);
      }
    }

    function openLightbox(url, cap) {
      const lb = document.getElementById('imgLightbox');
      const im = document.getElementById('imgLightboxSrc');
      const cp = document.getElementById('imgLightboxCap');
      if (im) im.src = url;
      if (cp) cp.textContent = cap || '';
      if (lb) lb.classList.add('open');
    }
    function closeLightbox() {
      const lb = document.getElementById('imgLightbox');
      if (lb) lb.classList.remove('open');
    }
    async function approveFromChat(btn) {
      if (btn) { btn.disabled = true; btn.textContent = 'Gönderiliyor...'; }
      try {
        const r = await fetch('/api/studio/approve', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fromChat: true, sourceTabId: activeChatTab })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Onay hatası');
        studioPlan = d.plan;
        if (btn) btn.textContent = '✓ Onaylandı — Ajanlar Çalışıyor';
        renderPlanEditor();
        await loadAgents();
      } catch (e) {
        if (btn) { btn.disabled = false; btn.textContent = '✓ Onayla & 3D / İş Akışına Gönder'; }
        studioAlert(e.message, 'Hata');
      }
    }

    let customPages = [];
    async function loadCustomPages() {
      try {
        const r = await fetch('/api/studio/pages?_=' + Date.now());
        const d = await r.json();
        if (d.ok && Array.isArray(d.pages)) {
          customPages = d.pages;
          renderCustomNav();
        }
      } catch {}
    }
    function renderCustomNav() {
      const wrap = document.getElementById('customPagesWrap');
      const nav = document.getElementById('customNav');
      if (!wrap || !nav) return;
      if (!customPages.length) { wrap.style.display = 'none'; nav.innerHTML = ''; return; }
      wrap.style.display = 'block';
      nav.innerHTML = customPages.map(p => `
        <button class="nav-btn ${activeView === p.id ? 'active' : ''}" id="nav-${esc(p.id)}" onclick="switchView('${esc(p.id)}')">
          <span class="nav-dot" style="background:var(--amber);box-shadow:0 0 8px var(--amber)"></span>
          <div class="nav-info">
            <span class="nav-name">${esc(p.icon || '📄')} ${esc(p.title)}</span>
            <span class="nav-sub">${esc(p.subtitle || 'Özel Sayfa')}</span>
          </div>
        </button>
      `).join('');
    }
    function renderCustomPage(pageId) {
      const pv = document.getElementById('customPageView');
      const pg = customPages.find(x => x.id === pageId);
      if (!pv) return;
      if (!pg) { pv.innerHTML = '<div class="custom-page-card">Sayfa bulunamadı.</div>'; return; }
      pv.innerHTML = `
        <div class="trello-head-bar">
          <div>
            <h2 style="font-size:20px;font-weight:800">${esc(pg.icon || '📄')} ${esc(pg.title)}</h2>
            <div style="font-size:12px;color:var(--muted)">${esc(pg.subtitle || '')} • Güncelleme: ${esc(pg.updatedAt || '')}</div>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn-ghost" onclick="switchView('chat')">← MetaNova</button>
            <button class="btn-ghost" style="border-color:rgba(248,113,113,0.4);color:#FCA5A5" onclick="deleteCustomPage('${esc(pg.id)}')">Sayfayı Sil</button>
          </div>
        </div>
        <div class="custom-page-card">${pg.html || ''}</div>
      `;
    }
    async function deleteCustomPage(pageId) {
      try {
        const r = await fetch('/api/studio/pages', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', pageId })
        });
        if (!r.ok) throw new Error('Sayfa silinemedi');
        await loadCustomPages();
        switchView('chat');
        if (typeof showToast === 'function') showToast('✓ Özel sayfa silindi', 2400, 'warn');
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Sayfa silinemedi: ' + (e.message || e), 3400, 'err');
      }
    }

    function quickPrompt(txt) {
      const inp = document.getElementById('chatInput');
      if (inp) { inp.value = txt; inp.focus(); }
    }

    async function loadChat() {
      try {
        const r = await fetch('/api/studio/chat?_=' + Date.now());
        const d = await r.json();
        if (Array.isArray(d.models) && d.models.length) availableModels = d.models;
        if (d.ok && Array.isArray(d.tabs) && d.tabs.length) {
          chatTabs = d.tabs;
          if (!chatTabs.some(t => t.id === activeChatTab)) activeChatTab = chatTabs[0].id;
          renderChat();
        }
      } catch {}
    }

    const SLASH_COMMANDS = [
      { cmd: '/browse', desc: 'Canlı web araması ve sayfa inceleme (web_search + web_fetch)' },
      { cmd: '/goal', desc: 'Hedefe tam ulaşana kadar derin çok-adımlı yürütme' },
      { cmd: '/grill-me', desc: 'Plan öncesi tasarım kararlarını netleştiren interaktif mülakat' },
      { cmd: '/graphify', desc: 'Kod & dokümanları bilgi grafiğine çevir, token harcamadan mimari sorgula' },
      { cmd: '/compact', desc: 'Eski mesajları silmeden hafızada özetle (Auto-Compact)' },
      { cmd: '/plan', desc: 'Görevi adım adım mimari ve uygulama planına böl' },
      { cmd: '/debug', desc: 'Hata kök nedenini bul, test et ve minimum değişiklikle düzelt' },
      { cmd: '/review', desc: 'Kod kalitesi, performans ve güvenlik açısından incele' },
      { cmd: '/explain', desc: 'Seçili kod veya sistemi sade ve anlaşılır şekilde anlat' },
      { cmd: '/prompt', desc: 'Başka bir AI veya araç için optimize edilmiş prompt yaz' },
      { cmd: '/3d', desc: 'Blender / 3D model, sahne veya materyal üretimi planla' },
      { cmd: '/ui', desc: 'Arayüz / UX tasarımı ve modern bileşen iyileştirmesi öner' },
      { cmd: '/durum', desc: 'Sohbeti ve sesli notları handoff.md ile özetleyip yeni sohbete geç (öncekini siler)' },
      { cmd: '/handoff', desc: 'Durum özeti hazırla ve yeni sohbete geç (öncekini siler)' },
      { cmd: '/research', desc: 'Derin teknik araştırma ve kaynak karşılaştırması yap' },
      { cmd: '/test', desc: 'Uçtan uca test senaryoları ve doğrulama adımları üret' }
    ];
    let slashIdx = 0;

    const THINK_STORE_KEY = 'es_model_thinking_v3';
    let _thinkDragged = false;
    let _lastAutoThinkingLevel = null;
    function _getThinkingLevelsForModel(modelId) {
      const id = String(modelId || '').toLowerCase();
      if (id.includes('claude')) {
        return { mode: 'Extended', levels: ['Kapalı', 'Düşük', 'Orta', 'Yüksek', 'Maks', 'Otomatik'], defIdx: 5 };
      }
      if (id.includes('gemini') || id.startsWith('antigravity/')) {
        return { mode: 'Budget', levels: ['Düşük', 'Orta', 'Yüksek', 'Otomatik'], defIdx: 3 };
      }
      if (id.includes('gpt-oss') || id.includes('openai')) {
        return { mode: 'Effort', levels: ['Düşük', 'Orta', 'Yüksek', 'Otomatik'], defIdx: 3 };
      }
      if (id.includes('deepseek') || id.includes('nemotron') || id.includes('qwen') || id.includes('r1')) {
        return { mode: 'Reasoning', levels: ['Kapalı', 'Düşük', 'Orta', 'Yüksek', 'Otomatik'], defIdx: 4 };
      }
      return { mode: 'Düşünce', levels: ['Kapalı', 'Düşük', 'Orta', 'Yüksek', 'Otomatik'], defIdx: 4 };
    }
    function classifyThinkingLevelJS(message, forcePlan, hasImages) {
      const msg = String(message || '').trim();
      const low = msg.toLowerCase();
      const mCmd = low.match(/^\/(plan|goal|research|debug|review|graphify|ui|3d|explain|prompt|test)\b/);
      const sc = mCmd ? mCmd[1] : '';
      if (forcePlan || ['plan', 'goal', 'research', 'debug', 'review', 'graphify'].includes(sc)) return 'high';
      const highHints = ['mimari', 'tasarla', 'karşılaştır', 'karsilastir', 'analiz', 'araştır', 'arastir', 'refactor', 'hata ayıkla', 'neden bozuldu', 'kök neden', 'sistem', 'entegrasyon', 'optimizasyon', 'güvenlik', 'guvenlik', 'pipeline', 'çoklu', 'coklu', 'aşama', 'asama', 'adım adım', 'adim adim', 'detaylı', 'detayli', 'kapsamlı', 'kapsamli', '3d model', '3d tasarım', '3d tasarim', 'sahne', 'blender', 'modly', 'fooocus', 'foocus'];
      if (highHints.some(h => low.includes(h)) || msg.length >= 220) return 'high';
      const lowHints = ['durum', 'listele', 'göster', 'goster', 'ne demek', 'kısa', 'kisa', 'özet', 'ozet', 'çevir', 'cevir', 'kontrol', 'oku', 'aç ', 'kapat '];
      const isSimpleRead = lowHints.some(h => low.includes(h)) && !['ekle', 'değiştir', 'degistir', 'oluştur', 'olustur', 'güncelle', 'guncelle', 'düzelt', 'duzelt', 'yaz', 'sil'].some(v => low.includes(v));
      if (isSimpleRead && !hasImages && !['ui', '3d', 'explain', 'prompt', 'test'].includes(sc)) return 'low';
      const medHints = ['kod', 'dosya', 'düzenle', 'duzenle', 'ekle', 'değiştir', 'degistir', 'oluştur', 'olustur', 'güncelle', 'guncelle', 'düzelt', 'duzelt', 'test', 'script', 'fonksiyon', 'buton', 'css', 'arayüz', 'arayuz', 'görsel', 'gorsel', 'resim', 'çiz', 'ciz', 'prompt', 'trello', 'unity', 'unreal', 'ue5', 'roblox', 'godot'];
      if (hasImages || ['ui', '3d', 'explain', 'prompt', 'test'].includes(sc) || medHints.some(h => low.includes(h))) return 'medium';
      if (lowHints.some(h => low.includes(h)) || msg.length > 45) return 'low';
      return 'off';
    }
    function _loadThinkingMap() {
      try { return JSON.parse(localStorage.getItem(THINK_STORE_KEY) || '{}') || {}; } catch { return {}; }
    }
    function _getCurThinkingModelId() {
      const cur = (typeof currentTabObj === 'function') ? currentTabObj() : null;
      return String(cur?.model || (typeof studioSettings !== 'undefined' && studioSettings.defaultModel) || 'gemini-api/gemini-3.5-flash');
    }
    function getThinkingDialState(modelId) {
      const mid = modelId || _getCurThinkingModelId();
      const spec = _getThinkingLevelsForModel(mid);
      const map = _loadThinkingMap();
      let idx = typeof map[mid] === 'number' ? map[mid] : spec.defIdx;
      idx = Math.max(0, Math.min(spec.levels.length - 1, idx));
      return { mid, spec, idx, label: spec.levels[idx] };
    }
    function getSelectedThinkingLevel(modelId) {
      const st = getThinkingDialState(modelId);
      const lbl = String(st.label || '').toLowerCase();
      if (lbl.includes('otomatik') || lbl.includes('auto')) return 'auto';
      if (lbl.includes('kapalı') || lbl.includes('off')) return 'off';
      if (lbl.includes('düşük') || lbl.includes('low')) return 'low';
      if (lbl.includes('yüksek') || lbl.includes('high') || lbl.includes('derin') || lbl.includes('maks')) return 'high';
      return 'medium';
    }
    function setThinkingDialIndex(idx, modelId) {
      const st = getThinkingDialState(modelId);
      const next = Math.max(0, Math.min(st.spec.levels.length - 1, idx));
      const map = _loadThinkingMap();
      map[st.mid] = next;
      try { localStorage.setItem(THINK_STORE_KEY, JSON.stringify(map)); } catch {}
      syncThinkingDialUI(st.mid);
    }
    function cycleThinkingDial() {
      if (_thinkDragged) { _thinkDragged = false; return; }
      const st = getThinkingDialState();
      const next = (st.idx + 1) % st.spec.levels.length;
      setThinkingDialIndex(next, st.mid);
    }
    function wheelThinkingDial(e) {
      e.preventDefault();
      const st = getThinkingDialState();
      const dir = e.deltaY < 0 ? 1 : -1;
      setThinkingDialIndex(st.idx + dir, st.mid);
    }
    function startThinkingDialDrag(e) {
      e.preventDefault();
      const st = getThinkingDialState();
      const startY = e.clientY;
      const startIdx = st.idx;
      _thinkDragged = false;
      document.body.classList.add('hud-think-dragging');
      const onMove = (ev) => {
        const dy = startY - ev.clientY;
        if (Math.abs(dy) > 5) _thinkDragged = true;
        const step = Math.round(dy / 16);
        if (step !== 0) setThinkingDialIndex(startIdx + step, st.mid);
      };
      const onUp = () => {
        document.body.classList.remove('hud-think-dragging');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }
    function _miniKnobSvg(pct) {
      const cx = 23, cy = 23, rArc = 16.5, rT1 = 18.8, rT2 = 21.6;
      const startDeg = -225, sweepDeg = 270;
      let ticks = '';
      for (let i = 0; i <= 12; i++) {
        const a = (startDeg + (i / 12) * sweepDeg) * Math.PI / 180;
        const isMajor = (i % 3 === 0);
        const x1 = cx + Math.cos(a) * (isMajor ? rT1 - 0.6 : rT1 + 0.4);
        const y1 = cy + Math.sin(a) * (isMajor ? rT1 - 0.6 : rT1 + 0.4);
        const x2 = cx + Math.cos(a) * rT2;
        const y2 = cy + Math.sin(a) * rT2;
        ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${isMajor ? '#7DD3FC' : '#334155'}" stroke-width="${isMajor ? '1.3' : '0.9'}" stroke-linecap="round"/>`;
      }
      const endDeg = startDeg + Math.max(0, Math.min(1, pct)) * sweepDeg;
      const radS = startDeg * Math.PI / 180, radE = endDeg * Math.PI / 180;
      const bgEnd = (startDeg + sweepDeg) * Math.PI / 180;
      const bgPath = `M ${(cx + Math.cos(radS) * rArc).toFixed(1)} ${(cy + Math.sin(radS) * rArc).toFixed(1)} A ${rArc} ${rArc} 0 1 1 ${(cx + Math.cos(bgEnd) * rArc).toFixed(1)} ${(cy + Math.sin(bgEnd) * rArc).toFixed(1)}`;
      const sx = cx + Math.cos(radS) * rArc, sy = cy + Math.sin(radS) * rArc;
      const ex = cx + Math.cos(radE) * rArc, ey = cy + Math.sin(radE) * rArc;
      const large = (endDeg - startDeg) > 180 ? 1 : 0;
      const act = pct > 0.005 ? `<path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${rArc} ${rArc} 0 ${large} 1 ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="#38BDF8" stroke-width="2.4" stroke-linecap="butt" style="filter:drop-shadow(0 0 3px rgba(56,189,248,0.65))"/>` : '';
      return `<svg width="46" height="46" viewBox="0 0 46 46">${ticks}<path d="${bgPath}" fill="none" stroke="rgba(148,163,255,0.16)" stroke-width="2.2" stroke-linecap="round"/>${act}</svg>`;
    }
    function syncThinkingDialUI(modelId) {
      const wrap = document.getElementById('hudThinkKnobWrap');
      const valEl = document.getElementById('hudThinkVal');
      const dial = document.getElementById('hudThinkDial');
      if (!wrap || !valEl) return;
      const st = getThinkingDialState(modelId);
      const isAuto = String(st.label || '').toLowerCase().includes('otomatik');
      const pct = st.spec.levels.length > 1 ? st.idx / (st.spec.levels.length - 1) : 1;
      const rot = -135 + pct * 270;
      wrap.innerHTML = `${_miniKnobSvg(pct)}<div class="hud-think-cap" style="transform:rotate(${rot.toFixed(1)}deg)"><span class="hud-think-needle"></span></div>`;
      const enLvlMap = { 'Otomatik': 'AUTO', 'Kapalı': 'OFF', 'Düşük': 'LOW', 'Orta': 'MEDIUM', 'Yüksek': 'HIGH', 'Dengeli': 'BALANCED', 'Derin': 'DEEP', 'Maks': 'MAX' };
      const autoShortTR = { off: 'KAP', low: 'DÜŞ', medium: 'ORTA', high: 'YÜK' };
      const autoShortEN = { off: 'OFF', low: 'LOW', medium: 'MED', high: 'HIGH' };
      let dispLvl;
      if (isAuto && _lastAutoThinkingLevel) {
        dispLvl = getStudioLang() === 'en'
          ? `AUTO · ${autoShortEN[_lastAutoThinkingLevel] || _lastAutoThinkingLevel.toUpperCase()}`
          : `OTO · ${autoShortTR[_lastAutoThinkingLevel] || _lastAutoThinkingLevel.toUpperCase()}`;
      } else {
        dispLvl = getStudioLang() === 'en' ? (enLvlMap[st.label] || st.label.toUpperCase()) : st.label.toUpperCase();
      }
      valEl.textContent = dispLvl;
      window.activeThinkingMode = { model: st.mid, mode: st.spec.mode, level: isAuto ? 'auto' : st.label, effective: isAuto ? (_lastAutoThinkingLevel || 'auto') : st.label };
      const modeLbl = getStudioLang() === 'en' ? (st.spec.mode === 'Düşünce' ? 'Thinking' : st.spec.mode) : st.spec.mode;
      if (dial) dial.title = isAuto
        ? `${t('chat_thinking')} (Otomatik): Göreve göre Kapalı / Düşük / Orta / Yüksek otomatik seçilir`
        : `${t('chat_thinking')} (${modeLbl}): ${st.spec.levels.map(x => getStudioLang() === 'en' ? (enLvlMap[x] || x) : x).join(' → ')}`;
    }

    function renderSlashMenu(filter = '') {
      const menu = document.getElementById('slashMenu');
      if (!menu) return;
      const q = filter.toLowerCase();
      const items = SLASH_COMMANDS.filter(x => x.cmd.includes(q) || x.desc.toLowerCase().includes(q));
      if (!items.length) { menu.classList.remove('open'); syncMenuBtnGlows(); return; }
      if (slashIdx >= items.length) slashIdx = 0;
      menu.innerHTML = items.map((x, i) => `
        <div class="slash-item ${i === slashIdx ? 'active' : ''}" onmousedown="event.preventDefault();pickSlashCmd('${x.cmd}')">
          <span class="slash-item-cmd">${esc(x.cmd)}</span>
          <span class="slash-item-desc">${esc(x.desc)}</span>
        </div>
      `).join('');
      menu.classList.add('open');
      syncMenuBtnGlows();
    }

    function toggleSlashMenu(e) {
      if (e) e.stopPropagation();
      const mm = document.getElementById('modelMenu');
      if (mm) mm.classList.remove('open');
      const menu = document.getElementById('slashMenu');
      if (!menu) return;
      if (menu.classList.contains('open')) { menu.classList.remove('open'); syncMenuBtnGlows(); return; }
      slashIdx = 0;
      renderSlashMenu('');
      document.getElementById('chatInput')?.focus();
    }

    function pickSlashCmd(cmd) {
      const inp = document.getElementById('chatInput');
      const menu = document.getElementById('slashMenu');
      if (menu) menu.classList.remove('open');
      syncMenuBtnGlows();
      if (!inp) return;
      if (cmd === '/compact') {
        inp.value = '';
        compactChat();
        return;
      }
      if (cmd === '/handoff') {
        inp.value = '';
        handoffChat();
        return;
      }
      inp.value = /(?:^|\s)\/[^\s\n]*$/.test(inp.value)
        ? inp.value.replace(/(?:^|\s)\/[^\s\n]*$/, m => (m.startsWith(' ') || m.startsWith('\n') ? m[0] : '') + cmd + ' ')
        : cmd + ' ';
      inp.focus();
    }

    function onChatInput() {
      const inp = document.getElementById('chatInput');
      const menu = document.getElementById('slashMenu');
      if (!inp || !menu) return;
      inp.style.height = 'auto';
      const nextH = Math.min(160, Math.max(24, inp.scrollHeight || 24));
      inp.style.height = nextH + 'px';
      const comp = document.getElementById('chatComposerCard');
      if (comp) comp.classList.toggle('multiline', nextH > 34);
      const v = inp.value;
      const hero = document.querySelector('.chat-hero');
      if (hero) hero.classList.toggle('typing-fade', v.trim().length > 0);
      const slashM = v.match(/(?:^|\s)(\/[^\s\n]*)$/);
      if (slashM) {
        renderSlashMenu(slashM[1]);
      } else {
        menu.classList.remove('open');
        syncMenuBtnGlows();
      }
    }

    function onChatKey(e) {
      const menu = document.getElementById('slashMenu');
      if (menu && menu.classList.contains('open')) {
        const items = Array.from(menu.querySelectorAll('.slash-item'));
        if (e.key === 'ArrowDown') { e.preventDefault(); slashIdx = (slashIdx + 1) % items.length; renderSlashMenu(document.getElementById('chatInput').value); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); slashIdx = (slashIdx - 1 + items.length) % items.length; renderSlashMenu(document.getElementById('chatInput').value); return; }
        if (e.key === 'Escape') { e.preventDefault(); menu.classList.remove('open'); return; }
        if ((e.key === 'Tab' || e.key === 'Enter') && items[slashIdx]) {
          e.preventDefault();
          const cmdTxt = items[slashIdx].querySelector('.slash-item-cmd')?.textContent || '';
          if (cmdTxt) pickSlashCmd(cmdTxt);
          return;
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendChat(false);
      }
    }

    let pendingChatImages = [];
    function renderAttachPreview() {
      const box = document.getElementById('chatAttachPreview');
      const comp = document.getElementById('chatComposerCard');
      if (comp) comp.classList.toggle('has-attach', pendingChatImages.length > 0);
      if (!box) return;
      if (!pendingChatImages.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
      box.style.display = 'flex';
      box.innerHTML = pendingChatImages.map((src, i) => `
        <div class="chat-attach-thumb" data-cap="Görsel ${i + 1}" onclick="openLightbox(pendingChatImages[${i}], this.dataset.cap)">
          <img src="${src}" alt="Görsel ${i + 1}">
          <button type="button" class="chat-attach-rm" onclick="event.stopPropagation();pendingChatImages.splice(${i},1);renderAttachPreview()" title="Kaldır">×</button>
        </div>
      `).join('');
    }
    function _isImageFile(file) {
      if (!file) return false;
      if (file.type && file.type.startsWith('image/')) return true;
      return /\.(png|jpe?g|webp|gif|bmp)$/i.test(String(file.name || ''));
    }
    function addImageFile(file) {
      if (!_isImageFile(file)) return;
      if (file.size && file.size > 12 * 1024 * 1024) {
        const pm = document.getElementById('plannerMsg');
        if (pm) { pm.style.color = '#F87171'; pm.textContent = 'Görsel 12 MB sınırını aşıyor.'; }
        return;
      }
      const r = new FileReader();
      r.onload = () => { if (typeof r.result === 'string') { pendingChatImages.push(r.result); renderAttachPreview(); } };
      r.readAsDataURL(file);
    }
    function onChatImgPick(e) {
      Array.from(e.target.files || []).forEach(addImageFile);
      e.target.value = '';
    }
    function onChatPaste(e) {
      const items = Array.from(e.clipboardData?.items || []);
      let added = false;
      for (const it of items) {
        if (it.type && it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) { addImageFile(f); added = true; }
        }
      }
      if (!added && e.clipboardData?.files?.length) {
        Array.from(e.clipboardData.files).forEach(f => { if (_isImageFile(f)) addImageFile(f); });
      }
    }
    (function initChatImageDropAndPaste() {
      const attach = () => {
        const chatView = document.getElementById('chatView');
        const comp = document.getElementById('chatComposerCard');
        if (!chatView || chatView._imgDropBound) return;
        chatView._imgDropBound = true;
        const hasFiles = ev => Array.from(ev.dataTransfer?.types || []).includes('Files');
        chatView.addEventListener('dragover', ev => {
          if (!hasFiles(ev)) return;
          ev.preventDefault();
          if (comp) comp.classList.add('drag-over');
        });
        chatView.addEventListener('dragleave', ev => {
          if (ev.target === chatView && comp) comp.classList.remove('drag-over');
        });
        chatView.addEventListener('drop', ev => {
          if (!hasFiles(ev)) return;
          ev.preventDefault();
          if (comp) comp.classList.remove('drag-over');
          Array.from(ev.dataTransfer?.files || []).forEach(addImageFile);
        });
        document.addEventListener('paste', ev => {
          const inp = document.getElementById('chatInput');
          if (ev.target === inp) return;
          const activeTag = (document.activeElement?.tagName || '').toLowerCase();
          if (activeTag === 'input' || activeTag === 'textarea' || document.activeElement?.isContentEditable) return;
          if (!chatView.offsetParent) return;
          onChatPaste(ev);
        });
        document.addEventListener('keydown', ev => {
          if (ev.key === 'Escape') {
            const lb = document.getElementById('imgLightbox');
            if (lb && lb.classList.contains('open')) closeLightbox();
          }
        });
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach);
      else attach();
    })();

    let _chatAbortCtrl = null;
    let _chatReqGen = 0;
    let _chatLiveTimer = null;
    let _chatLiveState = null;

    function _buildChatLiveHtml(st) {
      const steps = Array.isArray(st?.steps) ? st.steps : [];
      const phase = st?.phase || 'Düşünüyor...';
      if (!steps.length) {
        return `<div class="chat-live-phase"><span class="chat-live-spin"></span><span>${esc(phase)}</span></div>`;
      }
      const rows = steps.map(s => {
        const cls = s.status === 'done' ? 'done' : (s.status === 'error' ? 'error' : 'running');
        const ico = s.status === 'done'
          ? '<span style="color:#34D399">✓</span>'
          : (s.status === 'error' ? '<span style="color:#F87171">×</span>' : '<span class="chat-live-spin"></span>');
        const det = s.detail ? `<span class="chat-live-det" title="${esc(s.detail)}">${esc(s.detail)}</span>` : '';
        const sum = s.summary ? `<span class="chat-live-sum">${esc(s.summary)}</span>` : '';
        return `<div class="chat-live-step ${cls}"><span class="chat-live-ico">${ico}</span><span class="chat-live-lbl">${esc(s.label || s.tool)}</span>${det}${sum}</div>`;
      }).join('');
      return `<div class="chat-live-steps">${rows}</div><div class="chat-live-phase"><span class="chat-live-spin"></span><span>${esc(phase)}</span></div>`;
    }

    function _updateChatLiveDOM(st) {
      const body = document.getElementById('chatLiveBody');
      const badge = document.getElementById('chatLiveBadge');
      const elap = document.getElementById('chatLiveElapsed');
      const box = document.getElementById('chatHistory');
      if (badge) badge.textContent = (st?.steps?.length ? 'ÇALIŞIYOR' : 'YAZIYOR');
      if (elap) elap.textContent = st?.elapsedSec ? `${Math.floor(st.elapsedSec)}s` : '';
      if (body) body.innerHTML = _buildChatLiveHtml(st);
      if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 140) {
        box.scrollTop = box.scrollHeight;
      }
    }

    function _stopChatLivePoll() {
      if (_chatLiveTimer) { clearInterval(_chatLiveTimer); _chatLiveTimer = null; }
      _chatLiveState = null;
    }

    function _startChatLivePoll(tabId, gen) {
      _stopChatLivePoll();
      _chatLiveState = { active: true, phase: 'Düşünüyor...', elapsedSec: 0, steps: [] };
      const tick = async () => {
        if (!isChatTyping || gen !== _chatReqGen) { _stopChatLivePoll(); return; }
        try {
          const r = await fetch(`/api/studio/chat/live?tabId=${encodeURIComponent(tabId || 'tab-1')}`);
          if (!r.ok) return;
          const d = await r.json();
          if (!isChatTyping || gen !== _chatReqGen) return;
          _chatLiveState = d;
          _updateChatLiveDOM(d);
        } catch {}
      };
      tick();
      _chatLiveTimer = setInterval(tick, 350);
    }

    function cancelActiveChat(reason) {
      _chatReqGen++;
      _stopChatLivePoll();
      if (_chatAbortCtrl) {
        try { _chatAbortCtrl.abort(); } catch {}
        _chatAbortCtrl = null;
      }
      isChatTyping = false;
      voiceLastWasSpoken = false;
      const btn = document.getElementById('btnSendChat');
      if (btn) btn.disabled = false;
      const msg = document.getElementById('plannerMsg');
      if (msg && reason) {
        msg.style.color = 'var(--amber)';
        msg.textContent = reason;
      } else if (msg) {
        msg.textContent = '';
      }
      renderChat();
    }

    async function sendChat(forcePlan) {
      const inp = document.getElementById('chatInput');
      const message = inp.value.trim();
      const cur = currentTabObj();
      if (cur && cur.id && cur.id !== activeChatTab) activeChatTab = cur.id;
      const sendTabId = cur?.id || activeChatTab;
      const project = cur?.project || 'Genel Stüdyo';
      const msg = document.getElementById('plannerMsg');
      const btn = document.getElementById('btnSendChat');
      if (!message && !forcePlan && !pendingChatImages.length) return;

      if (_chatAbortCtrl) {
        try { _chatAbortCtrl.abort(); } catch {}
        _chatAbortCtrl = null;
      }
      const myGen = ++_chatReqGen;
      const ctrl = new AbortController();
      _chatAbortCtrl = ctrl;
      const t0 = performance.now();
      const isVoiceTurn = !!voiceLastWasSpoken;
      const timeoutMs = isVoiceTurn ? 20000 : 120000;
      const timeoutTimer = setTimeout(() => { try { ctrl.abort(); } catch {} }, timeoutMs);

      const imgsToSend = [...pendingChatImages];
      pendingChatImages = [];
      renderAttachPreview();
      if (message || imgsToSend.length) {
        const optImgs = imgsToSend.map((src, i) => ({ url: src, title: `Görsel ${i + 1}`, mode: 'upload' }));
        cur.messages.push({ role: 'user', content: message || '', images: optImgs.length ? optImgs : undefined });
        inp.value = '';
      }
      isChatTyping = true;
      if (!isVoiceTurn && !forcePlan) _startChatLivePoll(sendTabId, myGen);
      renderChat();
      btn.disabled = true;
      msg.style.color = 'var(--cyan)';
      msg.textContent = forcePlan ? 'Konuşmadan taslak plan çıkarılıyor...' : '';

      try {
        const reqThink = isVoiceTurn ? 'off' : getSelectedThinkingLevel(cur?.model);
        if (reqThink === 'auto') {
          _lastAutoThinkingLevel = classifyThinkingLevelJS(message, forcePlan, imgsToSend.length > 0);
          syncThinkingDialUI(cur?.model);
        }
        const res = await fetch('/api/studio/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, project, forcePlan, tabId: sendTabId, model: cur?.model, images: imgsToSend, thinkingLevel: reqThink, voiceMode: isVoiceTurn }),
          signal: ctrl.signal
        });
        const d = await res.json();
        if (d && d.thinkingLevel && getSelectedThinkingLevel(cur?.model) === 'auto') {
          _lastAutoThinkingLevel = d.thinkingLevel;
          syncThinkingDialUI(cur?.model);
        }
        if (myGen !== _chatReqGen) return;
        _stopChatLivePoll();
        const llmMs = Math.round(performance.now() - t0);
        if (window._voiceLastStats) window._voiceLastStats.llm_ms = llmMs;
        if (!res.ok || !d.ok) throw new Error(d.error || 'Yanıt alınamadı');
        isChatTyping = false;
        _chatAbortCtrl = null;
        const keptModel = cur?.model;
        if (Array.isArray(d.tabs) && d.tabs.length) {
          chatTabs = d.tabs;
          if (!chatTabs.some(t => t.id === activeChatTab)) {
            activeChatTab = (d.activeTab && chatTabs.some(t => t.id === d.activeTab)) ? d.activeTab : chatTabs[0].id;
          }
        }
        if (keptModel && currentTabObj()) currentTabObj().model = keptModel;
        renderChat();
        animateLatestBotWords();
        // Yeni üretilen Fooocus/AI görseli varsa orb üstü canlı önizleme & sesli onay kartını aç
        try {
          const lastAsst = (currentTabObj()?.messages || []).slice().reverse().find(m => m && m.role === 'assistant');
          const lastImg = lastAsst?.images?.[lastAsst.images.length - 1];
          if (lastImg?.url && typeof window.showVoiceImagePreview === 'function') {
            window.showVoiceImagePreview({
              url: lastImg.url,
              title: lastImg.title || 'Konsept Görsel',
              mode: lastImg.mode || 'concept',
              prompt: message || lastImg.title || '',
              project,
            });
          }
        } catch {}
        if (voiceTtsEnabled && (voiceContinuousOn || isVoiceTurn) && d.reply) {
          speakMetaNova(d.reply);
        }
        voiceLastWasSpoken = false;
        if (d.trelloChanged) { await loadTrello(); }
        if (d.createdPageId) {
          await loadCustomPages();
        }
        if (d.plan) {
          studioPlan = d.plan;
          lastAgentsSig = '';
          msg.textContent = '';
          renderPlanEditor();
          await loadAgents();
        } else {
          msg.textContent = '';
        }
      } catch (e) {
        if (myGen !== _chatReqGen) return;
        _stopChatLivePoll();
        isChatTyping = false;
        _chatAbortCtrl = null;
        voiceLastWasSpoken = false;
        renderChat();
        if (e && e.name === 'AbortError') {
          msg.style.color = 'var(--amber)';
          msg.textContent = isVoiceTurn
            ? 'Yanıt zaman aşımına uğradı / iptal edildi (daha hızlı model: FreeLLMAPI Auto).'
            : 'İstek iptal edildi.';
        } else {
          msg.style.color = 'var(--rose)';
          msg.textContent = e.message;
        }
      } finally {
        clearTimeout(timeoutTimer);
        if (myGen === _chatReqGen) {
          _chatAbortCtrl = null;
          btn.disabled = false;
          if (voiceContinuousOn && !isVoiceSpeaking) {
            _voiceUpdateUi('listening');
            _voiceStartRecIfIdle();
          }
        }
      }
    }

    async function compactChat() {
      const btn = document.getElementById('btnCompactChat');
      const msg = document.getElementById('plannerMsg');
      if (btn) { btn.disabled = true; btn.textContent = t('chat_compacting'); }
      try {
        const r = await fetch('/api/studio/chat/compact', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tabId: activeChatTab, project: getActiveChatProject(), model: currentTabObj()?.model })
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Compact failed');
        if (d.ok && Array.isArray(d.tabs)) {
          chatTabs = d.tabs;
          lastChatSig = '';
          renderChat();
        }
        const txt = d.compacted
          ? (getStudioLang() === 'en' ? `✓ Compacted first ${d.compactedCount} messages (none deleted).` : `✓ İlk ${d.compactedCount} mesaj compact edildi (hiçbir mesaj silinmedi).`)
          : (d.message || t('chat_no_compact'));
        if (msg) {
          msg.style.color = d.compacted ? 'var(--emerald)' : 'var(--amber)';
          msg.textContent = txt;
        }
        showToast(txt, d.compacted ? 3800 : 3200, d.compacted ? 'ok' : 'warn');
      } catch (e) {
        if (msg) { msg.style.color = 'var(--rose)'; msg.textContent = e.message; }
        showToast('✕ Compact: ' + (e.message || e), 4200, 'err');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = t('chat_compact'); }
      }
    }

    async function handoffChat() {
      const btn = document.getElementById('btnHandoffChat');
      const msg = document.getElementById('plannerMsg');
      if (btn) { btn.disabled = true; btn.textContent = t('chat_handoffing'); }
      showToast(t('chat_handoffing'), 2500, 'info');
      try {
        const voiceNotes = (typeof window.getVoiceHandoffNotes === 'function') ? window.getVoiceHandoffNotes() : [];
        const r = await fetch('/api/studio/chat/handoff', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tabId: activeChatTab, project: getActiveChatProject(), model: currentTabObj()?.model, voiceNotes })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Handoff failed');
        if (Array.isArray(d.tabs)) chatTabs = d.tabs;
        if (d.activeTab) activeChatTab = d.activeTab;
        if (typeof window.clearVoiceHandoffNotes === 'function') window.clearVoiceHandoffNotes();
        lastChatSig = '';
        renderChat();
        const txt = t('chat_handoff_ok');
        if (msg) {
          msg.style.color = 'var(--emerald)';
          msg.textContent = txt;
        }
        showToast(txt, 4000, 'ok');
      } catch (e) {
        if (msg) { msg.style.color = 'var(--rose)'; msg.textContent = e.message; }
        showToast('✕ Handoff: ' + (e.message || e), 4200, 'err');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = t('chat_handoff'); }
      }
    }

    async function clearChat() {
      try {
        const r = await fetch('/api/studio/chat/clear', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'clear', tabId: activeChatTab })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Clear failed');
        if (Array.isArray(d.tabs)) chatTabs = d.tabs;
        const msgEl = document.getElementById('plannerMsg');
        if (msgEl) msgEl.textContent = '';
        renderChat();
        showToast(t('chat_clear_ok'), 2200, 'ok');
      } catch (e) {
        showToast('✕ ' + (e.message || e), 3800, 'err');
      }
    }

    async function approveStudioPlan() {
      if (!studioPlan) return;
      const btn = document.getElementById('btnApprovePlan');
      const msg = document.getElementById('plannerMsg');
      btn.disabled = true;
      msg.style.color = 'var(--cyan)';
      msg.textContent = 'Plan onaylandı, görevler AI ajanlara dağıtılıyor...';
      try {
        const res = await fetch('/api/studio/approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(studioPlan)
        });
        const d = await res.json();
        if (!res.ok || !d.ok) throw new Error(d.error || 'Dağıtım başlatılamadı');
        studioPlan = d.plan;
        msg.style.color = 'var(--emerald)';
        msg.textContent = 'Görevler AI ajanlara dağıtıldı! İlerleme aşağıdan canlı güncelleniyor.';
        showToast('✓ Plan onaylandı · görevler AI ajanlara dağıtıldı', 3800, 'ok');
        renderPlanEditor();
        await loadAgents();
      } catch (e) {
        btn.disabled = false;
        msg.style.color = 'var(--rose)';
        msg.textContent = e.message;
        showToast('✕ Plan hatası: ' + (e.message || e), 4200, 'err');
      }
    }

    async function resetStudioPlan() {
      try {
        const r = await fetch('/api/studio/reset', { method: 'POST', headers: { 'Content-Length': '0' } });
        if (!r.ok) throw new Error('Plan sıfırlanamadı');
        studioPlan = null;
        const _pt = document.getElementById('plannerTag');
        if (_pt) _pt.textContent = 'HAZIR';
        const _pm = document.getElementById('plannerMsg');
        if (_pm) _pm.textContent = '';
        renderPlanEditor();
        await loadAgents();
        showToast('Taslak plan temizlendi', 2200, 'info');
      } catch (e) {
        showToast('✕ Plan sıfırlanamadı: ' + (e.message || e), 3600, 'err');
      }
    }

    let trelloConnected = false;

    async function checkTrelloAuth() {
      try {
        const r = await fetch('/api/trello/auth?_=' + Date.now());
        const d = await r.json();
        trelloConnected = !!d.connected;
        const tBtn = document.getElementById('trelloSyncBtn');
        if (tBtn) tBtn.textContent = trelloConnected ? '↻ Trello Sync' : 'Trello Bağla';
      } catch {}
    }

    function openTrelloModal() {
      const m = document.getElementById('trelloModal');
      if (m) m.classList.add('open');
    }

    function showToast(msg, ms = 2600, type = '') {
      const text = String(msg || '');
      if (!text) return;
      let kind = type;
      if (!kind) {
        if (/^[✕✖]|hatas[ıi]|başar[ıi]s[ıi]z|ulam[aı]d[ıi]|geçersiz/i.test(text)) kind = 'err';
        else if (/^⚠|ulaş[ıi]lamad[ıi]|kontrol et|sıkıştırılacak/i.test(text)) kind = 'warn';
        else if (/^[✓★✨]|güncellendi|uyguland[ıi]|bağland[ıi]|kaydedildi|kapat[ıi]ld[ıi]/i.test(text)) kind = 'ok';
        else kind = 'info';
      }
      const palettes = {
        ok:   { bg: 'rgba(6,28,22,0.95)',  bd: 'rgba(34,197,94,0.55)',  fg: '#DCFCE7', glow: '0 10px 28px rgba(0,0,0,0.58), 0 0 18px rgba(34,197,94,0.22)', dot: '#22C55E' },
        warn: { bg: 'rgba(32,22,6,0.95)',  bd: 'rgba(251,191,36,0.55)', fg: '#FEF3C7', glow: '0 10px 28px rgba(0,0,0,0.58), 0 0 18px rgba(251,191,36,0.20)', dot: '#FBBF24' },
        err:  { bg: 'rgba(36,10,16,0.96)', bd: 'rgba(244,63,94,0.62)',  fg: '#FFE4E6', glow: '0 10px 28px rgba(0,0,0,0.60), 0 0 20px rgba(244,63,94,0.26)', dot: '#F43F5E' },
        info: { bg: 'rgba(10,18,38,0.95)', bd: 'rgba(56,189,248,0.50)', fg: '#E0F2FE', glow: '0 10px 28px rgba(0,0,0,0.58), 0 0 18px rgba(56,189,248,0.20)', dot: '#38BDF8' },
      };
      const pal = palettes[kind] || palettes.info;
      let stack = document.getElementById('esGlobalToastStack');
      if (!stack) {
        stack = document.createElement('div');
        stack.id = 'esGlobalToastStack';
        stack.style.cssText = 'position:fixed;top:62px;right:20px;z-index:99999;display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none;max-width:min(420px,calc(100vw - 40px));';
        document.body.appendChild(stack);
      }
      while (stack.children.length >= 4) {
        stack.removeChild(stack.firstElementChild);
      }
      const el = document.createElement('div');
      el.className = 'es-toast-item';
      el.style.cssText = `pointer-events:auto;cursor:pointer;display:flex;align-items:center;gap:9px;padding:10px 14px;border-radius:12px;background:${pal.bg};border:1px solid ${pal.bd};color:${pal.fg};font-size:12.5px;font-weight:600;line-height:1.35;box-shadow:${pal.glow};backdrop-filter:blur(14px);opacity:0;transform:translateX(14px);transition:opacity 0.18s ease,transform 0.2s cubic-bezier(0.22,1,0.36,1);word-break:break-word;`;
      const dot = document.createElement('span');
      dot.style.cssText = `width:8px;height:8px;border-radius:50%;flex:0 0 auto;background:${pal.dot};box-shadow:0 0 10px ${pal.dot};`;
      const body = document.createElement('span');
      body.textContent = text;
      el.appendChild(dot);
      el.appendChild(body);
      const dismiss = () => {
        if (el._closing) return;
        el._closing = true;
        clearTimeout(el._t);
        el.style.opacity = '0';
        el.style.transform = 'translateX(14px)';
        setTimeout(() => el.remove(), 200);
      };
      el.addEventListener('click', dismiss);
      stack.appendChild(el);
      requestAnimationFrame(() => {
        el.style.opacity = '1';
        el.style.transform = 'translateX(0)';
      });
      el._t = setTimeout(dismiss, Math.max(1200, Number(ms) || 2600));
    }

    async function handleTrelloBtn() {
      if (!trelloConnected) {
        openTrelloModal();
        return;
      }
      const btn = document.getElementById('trelloSyncBtn');
      if (btn) btn.textContent = 'Çekiliyor...';
      showToast('Trello senkronize ediliyor...', 1800);
      try {
        const r = await fetch('/api/trello/sync', { method: 'POST' });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Sync hatası');
        await loadTrello();
        if (btn) btn.textContent = '✓ Güncel';
        showToast('Trello panoları güncellendi');
        setTimeout(() => { if (btn) btn.textContent = '↻ Trello Sync'; }, 2000);
      } catch (e) {
        if (btn) btn.textContent = '↻ Tekrar Dene';
        showToast('Trello sync hatası: ' + (e.message || e));
        if (String(e.message).includes('401') || String(e.message).includes('invalid')) {
          const authMsg = document.getElementById('trelloAuthMsg');
          if (authMsg) authMsg.textContent = e.message;
          openTrelloModal();
        }
      }
    }

    function closeTrelloModal() {
      document.getElementById('trelloModal').classList.remove('open');
    }

    async function saveTrelloAuth() {
      const apiKey = document.getElementById('inpTrelloKey').value.trim();
      const token = document.getElementById('inpTrelloToken').value.trim();
      const msg = document.getElementById('trelloAuthMsg');
      if (!apiKey || !token) { msg.textContent = 'API Key ve Token zorunlu.'; return; }
      msg.style.color = 'var(--cyan)';
      msg.textContent = 'Trello panoları çekiliyor...';
      try {
        const r = await fetch('/api/trello/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey, token })
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Bağlantı hatası');
        trelloConnected = true;
        const tBtn2 = document.getElementById('trelloSyncBtn');
        if (tBtn2) tBtn2.textContent = '↻ Trello Sync';
        closeTrelloModal();
        await loadTrello();
        showToast('✓ Trello bağlandı ve panolar güncellendi', 3000, 'ok');
      } catch (e) {
        isChatTyping = false;
        renderChat();
        msg.style.color = 'var(--rose)';
        msg.textContent = e.message;
        showToast('✕ Trello bağlantı hatası: ' + (e.message || e), 4000, 'err');
      }
    }

    function winCmd(cmd) {
      try { window.chrome?.webview?.postMessage(cmd); } catch {}
    }
    function onTopbarDblClick(e) {
      if (e.target.closest('button, a, input, select, .win-ctrls')) return;
      winCmd('win:max');
    }
    if (window.chrome && window.chrome.webview) {
      const wc = document.getElementById('winCtrls');
      if (wc) wc.classList.add('show');
    }

    let studioSettings = {
      defaultView: 'chat', language: (localStorage.getItem('es_lang') || 'tr'), trelloSyncSec: 60, liveAgentPoll: true,
      defaultModel: 'gemini-api/gemini-3.5-flash', fallbackEnabled: true, fallbackModel: 'freellmapi/auto', freellmUrl: 'http://127.0.0.1:3001/v1/chat/completions', historyLimit: 60, autoCompact: true,
      agentCooldownSec: 2.0, auto3dRender: true, autonomousMode: false, agenticReviewLoop: true, maxReplanRounds: 2, referencesDir: '', modelsDir: '',
      localAiEnabled: false, localAiUrl: 'http://127.0.0.1:11434/v1', localAiModel: '',
      clickEffect: 'spark', theme: 'obsidian_amber'
    };

    const ES_I18N = {
      tr: {
        nav_chat: 'MetaNova', nav_chat_sub: 'AI Orchestrator',
        nav_overview: 'Görev Merkezi', nav_overview_sub: 'Onay & İş Dağıtımı',
        nav_vault: 'Üretim Kasası', nav_vault_sub: '3D, Görsel, UI & Ses',
        nav_workspace: 'Workspace CAD', nav_workspace_sub: 'CAD Şema & Modül Konsolu',
        nav_trello_boards: 'Trello Panoları', nav_custom_pages: 'Özel Sayfalar', nav_agents: 'AI Ajanlar',
        tb_overview: 'GÖREV MERKEZİ', tb_vault: 'ÜRETİM KASASI', tb_workspace: 'WORKSPACE CAD', tb_chat: 'METANOVA',
        tb_trello_connect: 'Trello Bağla', tb_settings: 'Ayarlar', tb_min: 'Küçült', tb_max: 'Büyüt / Geri Yükle', tb_close: 'Kapat',
        dr_agents: 'AI Ajanlar', dr_boards: 'Panolar', dr_manage: '+ Yönet', dr_manage_tip: 'Ajanları Yönet & Yeni Ajan Oluştur',
        dr_hide: 'Gizle', dr_show: 'Çekmece',
        chat_placeholder: "MetaNova'ya yaz...", chat_add_img: 'Görsel Ekle', chat_slash: 'Slash Komutları (/browse, /goal, /grill-me, /compact)',
        chat_send: 'Gönder (Enter)', chat_tab_default: 'Sohbet', chat_new_tab: 'Yeni Sekme', chat_close_tab: 'Sekmeyi kapat',
        chat_compact: 'Compact', chat_compacting: 'Özetleniyor...', chat_compact_tip: 'Eski mesajları silmeden hafızada özetle',
        chat_handoff: 'Sekme', chat_handoffing: 'Aktarılıyor...', chat_handoff_tip: 'Mevcut sohbeti ve sesli notları özetleyip yeni sekmeye geç (önceki sohbet silinir)',
        chat_clear: 'Temizle', chat_thinking: 'DÜŞÜNCE',
        chat_clear_ok: '✓ Sohbet temizlendi', chat_new_tab_ok: '✓ Yeni sohbet sekmesi açıldı', chat_close_tab_ok: 'Sekme kapatıldı',
        chat_handoff_ok: '✓ Durum kaydedildi, yeni sohbete geçildi ve önceki sohbet silindi.',
        chat_no_compact: 'Şimdilik sıkıştırılacak kadar eski mesaj yok.',
        ov_hw_title: 'Hardware Telemetry', ov_sys_title: 'Sistem Kaynakları', ov_sys_live: 'canlı',
        ov_cpu_lbl: 'CPU', ov_cpu_sub: 'İşlemci yükü', ov_cores: 'çekirdek',
        ov_state_high: 'Yüksek', ov_state_busy: 'Yoğun', ov_state_norm: 'Normal',
        ov_disk_lbl: 'DİSK', ov_disk_app: 'Uygulama diski', ov_disk_free_lbl: 'Boş alan', ov_free: 'boş', ov_drive_sfx: 'Diski',
        ov_net_lbl: 'AĞ', ov_net_live: 'Canlı hız', ov_net_down: '↓ İndirme', ov_net_up: '↑ Yükleme', ov_net_rt: 'Gerçek zamanlı',
        ov_phases_title: 'Aşamalar & Onay / Dağıtım', ov_no_draft: 'TASLAK YOK', ov_plan_btn: 'MetaNova ile Planla',
        ov_clear_btn: 'Temizle', ov_approve_btn: "✓ Planı Onayla & AI'lara Dağıt",
        ov_phases_empty: 'Sol üstteki <b>MetaNova</b> ekranından konuşup netleştir; onayladığında aşamalar ve görevler burada listelenip 9 ajana dağıtılacak.',
        ov_agents_title: 'AI Ajan İş Dağılımı & Bitirme Yüzdeleri', ov_all_agents: 'Tüm Ajanlar',
        ov_active_agents: 'Aktif Ajan', ov_net_peak: 'pik',
        ag_running: 'Çalışıyor', ag_done: 'Bitti', ag_error: 'Hata', ag_off: 'Kapalı', ag_waiting: 'Bekliyor', ag_ready: 'Hazır',
        ag_no_tasks: 'Henüz atanmış görev yok', ag_no_out: 'Henüz çıktı yok.', ag_studio: 'Stüdyo', ag_active: 'Aktif',
        ag_card_tip: 'Ajanla sohbet başlat / odakla', ag_default_role: 'Stüdyo Ajanı',
        set_studio: 'STÜDYO', set_title: 'AYARLAR', set_search: 'Ayarlarda ara...',
        set_empty: 'Aramanızla eşleşen ayar bulunamadı.', set_running_svcs: 'servis çalışıyor',
        set_close: 'Kapat', set_save_close: 'Kaydet & Kapat', set_saved: '✓ Kaydedildi', set_saved_toast: '✓ Ayar kaydedildi',
        set_lang_changed: '✓ Dil Türkçe olarak ayarlandı',
        set_sec_general: 'Genel', set_sec_api: 'API & Sağlayıcılar', set_sec_models: 'Modeller',
        set_sec_localapps: 'Ücretsiz Local Araçlar', set_sec_mesh: 'Takım & Ağ', set_sec_integrations: 'Klasörler',
        set_sec_agents: 'Ajanlar', set_cnt_settings: 'ayar', set_cnt_providers: 'Sağlayıcılar', set_cnt_services: 'Servisler',
        set_badge_connected: 'bağlı', set_badge_ready: 'Hazır', set_badge_auto: 'Oto', set_badge_live: 'canlı',
        set_badge_local: 'Yerel', set_badge_team: 'Takım', set_badge_linked: 'Bağlı', set_badge_conc: 'eşz.',
        set_back_list: '← Listeye Dön', set_provider_hdr: 'Sağlayıcı Ayarları',
        set_lang_lbl: 'Uygulama Dili', set_lang_desc: 'Arayüz dilini Türkçe veya İngilizce olarak değiştir.',
        set_defview_lbl: 'Varsayılan Açılış Sekmesi', set_defview_desc: 'Uygulama açıldığında ilk gösterilecek ekran.',
        set_trello_sync_lbl: 'Otomatik Trello Senkronizasyonu', set_trello_sync_desc: 'Trello panolarının arka planda yenilenme sıklığı.',
        set_off: 'Kapalı', set_sec_30: '30 saniye', set_sec_60: '60 saniye', set_min_5: '5 dakika',
        set_theme_lbl: 'Stüdyo Teması', set_theme_desc: 'Uygulamanın ana renk paleti, vurgu tonu ve varsayılan hareketli arka planını değiştirir.',
        set_bgeff_lbl: 'Hareketli Arka Plan Efekti', set_bgeff_desc: 'Arka plandaki canlı animasyonu seç (Otomatik seçilirse temaya göre değişir).',
        set_agstyle_lbl: 'Ajan Görünüm Stili', set_agstyle_desc: '9 stüdyo ajanı için 5 farklı modern avatar tasarımı seçebilirsin.',
        set_clickfx_lbl: 'Buton Tıklama Efekti', set_clickfx_desc: 'Üzerine gelince canlı döngü önizlemesi otomatik oynar.',
        set_preview: '▶ Önizle',
        set_livepoll_lbl: 'Canlı Ajan Sohbet Takibi', set_livepoll_desc: 'Ajanlar çalışırken sohbet raporlarını ve 3D görselleri otomatik çeker.',
        set_defmod_lbl: 'Varsayılan MetaNova Modeli', set_defmod_desc: 'Yeni sekmelerde kullanılacak başlangıç AI modeli.',
        set_hist_lbl: 'Sohbet Hafıza Penceresi', set_hist_desc: 'Otomatik Compact tetiklenmeden önce tutulacak canlı mesaj sayısı.',
        set_msgs: 'mesaj',
        set_autocomp_lbl: 'Otomatik Compact (Hafıza Sıkıştırma)', set_autocomp_desc: 'Sınır aşıldığında eski mesajları silmeden kararları ve planları özetler.',
        set_fb_lbl: 'Yedek Model (Fallback) Aktif', set_fb_desc: 'Yalnızca birincil modelde kota/limit dolduğunda (429 / quota) yedek modele geçer.',
        set_fbsel_lbl: 'Yedek Model Seçimi', set_fbsel_desc: 'Antigravity kesilirse devreye girecek yedek sağlayıcı (örn. FreeLLMAPI).',
        set_apikeys_lbl: 'API Anahtarları & Sağlayıcılar', set_apikeys_desc: 'Google Gemini, OpenAI, Anthropic, OpenRouter, DeepSeek, Groq, FreeLLMAPI ve Yerel AI ayarları artık tek yerde.',
        set_open_api: 'API & Sağlayıcıları Aç →',
        set_agmod_lbl: 'Ajanların Kullanacağı AI Modeli', set_agmod_desc: 'Stüdyo ajanlarının görev çalıştırırken kullanacağı varsayılan AI modeli (varsayılan: Oto FreeLLMAPI).',
        set_maxag_lbl: 'Maksimum Eşzamanlı Ajan', set_maxag_desc: 'Aynı anda çalışabilecek en fazla ajan sayısı (düşük değer CPU/GPU/RAM tasarrufu sağlar).',
        set_ag_1: '1 Ajan (Tasarruf / Sıralı)', set_ag_n: 'Ajan',
        set_lowpwr_lbl: 'GPU / CPU Tasarruf Modu', set_lowpwr_desc: 'Arka plan canvas animasyonunu ve ağır cam bulanıklık efektlerini kapatarak GPU/CPU tüketimini düşürür.',
        set_cool_lbl: 'Ajanlar Arası Bekleme Süresi', set_cool_desc: 'Bir ajan bitince sıradaki ajana geçmeden önce bekleme süresi.',
        set_auto3d_lbl: '3D Görevlerde Otomatik Render Önizleme', set_auto3d_desc: 'Konsept/3D ajanları işi bitirdiğinde sohbete 3D önizleme görseli bırakır.',
        set_auton_lbl: 'Otonom Mod (Onaysız Başlat)', set_auton_desc: 'Açıkken MetaNova planı çıkardığı anda manuel onay beklemeden ajanlara dağıtıp başlatır.',
        set_revloop_lbl: 'Otomatik Yeniden Planlama & Faz İnceleme', set_revloop_desc: 'Hata alan görevleri yeniden planlar ve her faz sonunda ajan raporlarını inceleyip eksik varsa düzeltme görevi açar.',
        set_replan_lbl: 'Maks. Yeniden Planlama Turu', set_replan_desc: 'Sonsuz döngüyü önlemek için bir planda yapılabilecek en fazla otomatik revizyon sayısı.',
        set_refdir_lbl: 'Referans Klasörü Yolu', set_refdir_desc: 'MetaNova tarafından okunan oyun referanslarının ana dizini.',
        set_moddir_lbl: 'Üretilen Modeller Klasörü', set_moddir_desc: 'Üretilen 3D modellerin ve renderların oyun adına göre ayrıldığı ana dizin.',
        set_save: 'Kaydet', set_trello_api_lbl: 'Trello API Bağlantısı', set_trello_api_desc: 'Trello Key/Token ayarlarını güncelle veya şimdi senkronize et.',
        tm_title: 'Doğrudan Trello API Bağlantısı', tm_cancel: 'İptal', tm_save: "Kaydet ve Trello'yu Çek"
      },
      en: {
        nav_chat: 'MetaNova', nav_chat_sub: 'AI Orchestrator',
        nav_overview: 'Mission Center', nav_overview_sub: 'Approval & Dispatch',
        nav_vault: 'Asset Vault', nav_vault_sub: '3D, Images, UI & Audio',
        nav_workspace: 'Workspace CAD', nav_workspace_sub: 'CAD Blueprint & Modules',
        nav_trello_boards: 'Trello Boards', nav_custom_pages: 'Custom Pages', nav_agents: 'AI Agents',
        tb_overview: 'MISSION CENTER', tb_vault: 'ASSET VAULT', tb_workspace: 'WORKSPACE CAD', tb_chat: 'METANOVA',
        tb_trello_connect: 'Connect Trello', tb_settings: 'Settings', tb_min: 'Minimize', tb_max: 'Maximize / Restore', tb_close: 'Close',
        dr_agents: 'AI Agents', dr_boards: 'Boards', dr_manage: '+ Manage', dr_manage_tip: 'Manage Agents & Create New Agent',
        dr_hide: 'Hide', dr_show: 'Drawer',
        chat_placeholder: 'Write to MetaNova...', chat_add_img: 'Attach Image', chat_slash: 'Slash Commands (/browse, /goal, /grill-me, /compact)',
        chat_send: 'Send (Enter)', chat_tab_default: 'Chat', chat_new_tab: 'New Tab', chat_close_tab: 'Close tab',
        chat_compact: 'Compact', chat_compacting: 'Compacting...', chat_compact_tip: 'Summarize older messages in memory without deleting them',
        chat_handoff: 'Handoff', chat_handoffing: 'Handing off...', chat_handoff_tip: 'Summarize this chat into handoff.md and open a fresh tab',
        chat_clear: 'Clear', chat_thinking: 'THINKING',
        chat_clear_ok: '✓ Chat cleared', chat_new_tab_ok: '✓ New chat tab opened', chat_close_tab_ok: 'Tab closed',
        chat_handoff_ok: '✓ handoff.md saved and a fresh tab opened.',
        chat_no_compact: 'Not enough older messages to compact yet.',
        ov_hw_title: 'Hardware Telemetry', ov_sys_title: 'System Resources', ov_sys_live: 'live',
        ov_cpu_lbl: 'CPU', ov_cpu_sub: 'Processor load', ov_cores: 'cores',
        ov_state_high: 'High', ov_state_busy: 'Busy', ov_state_norm: 'Normal',
        ov_disk_lbl: 'DISK', ov_disk_app: 'App drive', ov_disk_free_lbl: 'Free space', ov_free: 'free', ov_drive_sfx: 'Drive',
        ov_net_lbl: 'NETWORK', ov_net_live: 'Live speed', ov_net_down: '↓ Download', ov_net_up: '↑ Upload', ov_net_rt: 'Real-time',
        ov_phases_title: 'Phases & Approval / Dispatch', ov_no_draft: 'NO DRAFT', ov_plan_btn: 'Plan with MetaNova',
        ov_clear_btn: 'Clear', ov_approve_btn: '✓ Approve Plan & Dispatch to AI',
        ov_phases_empty: 'Chat in <b>MetaNova</b> to clarify your idea; once approved, phases and tasks appear here and dispatch to 9 agents.',
        ov_agents_title: 'AI Agent Workload & Completion', ov_all_agents: 'All Agents',
        ov_active_agents: 'Active Agents', ov_net_peak: 'peak',
        ag_running: 'Running', ag_done: 'Done', ag_error: 'Error', ag_off: 'Disabled', ag_waiting: 'Waiting', ag_ready: 'Ready',
        ag_no_tasks: 'No tasks assigned yet', ag_no_out: 'No output yet.', ag_studio: 'Studio', ag_active: 'Active',
        ag_card_tip: 'Start chat / focus agent', ag_default_role: 'Studio Agent',
        set_studio: 'STUDIO', set_title: 'SETTINGS', set_search: 'Search settings...',
        set_empty: 'No settings match your search.', set_running_svcs: 'services running',
        set_close: 'Close', set_save_close: 'Save & Close', set_saved: '✓ Saved', set_saved_toast: '✓ Setting saved',
        set_lang_changed: '✓ Language set to English',
        set_sec_general: 'General', set_sec_api: 'API & Providers', set_sec_models: 'Models',
        set_sec_localapps: 'Free Local Tools', set_sec_mesh: 'Team & Mesh', set_sec_integrations: 'Folders',
        set_sec_agents: 'Agents', set_cnt_settings: 'settings', set_cnt_providers: 'Providers', set_cnt_services: 'Services',
        set_badge_connected: 'connected', set_badge_ready: 'Ready', set_badge_auto: 'Auto', set_badge_live: 'live',
        set_badge_local: 'Local', set_badge_team: 'Team', set_badge_linked: 'Linked', set_badge_conc: 'conc.',
        set_back_list: '← Back to List', set_provider_hdr: 'Provider Settings',
        set_lang_lbl: 'Language', set_lang_desc: 'Switch the interface language between Turkish and English.',
        set_defview_lbl: 'Default Startup View', set_defview_desc: 'The first screen shown when the app opens.',
        set_trello_sync_lbl: 'Auto Trello Sync', set_trello_sync_desc: 'How often Trello boards refresh in the background.',
        set_off: 'Off', set_sec_30: '30 seconds', set_sec_60: '60 seconds', set_min_5: '5 minutes',
        set_theme_lbl: 'Studio Theme', set_theme_desc: 'Changes the color palette, accent color, and default animated background.',
        set_bgeff_lbl: 'Animated Background Effect', set_bgeff_desc: 'Pick the live background animation (Auto follows the theme).',
        set_agstyle_lbl: 'Agent Avatar Style', set_agstyle_desc: 'Choose between 5 modern avatar designs for the 9 studio agents.',
        set_clickfx_lbl: 'Button Click Effect', set_clickfx_desc: 'Hover to preview the live loop automatically.',
        set_preview: '▶ Preview',
        set_livepoll_lbl: 'Live Agent Chat Tracking', set_livepoll_desc: 'Automatically fetches agent progress reports and 3D renders.',
        set_defmod_lbl: 'Default MetaNova Model', set_defmod_desc: 'Starting AI model used for newly opened chat tabs.',
        set_hist_lbl: 'Chat Memory Window', set_hist_desc: 'Live message count kept before auto-compact triggers.',
        set_msgs: 'messages',
        set_autocomp_lbl: 'Auto Compact (Memory Compression)', set_autocomp_desc: 'Summarizes decisions and plans without deleting older messages.',
        set_fb_lbl: 'Fallback Model Enabled', set_fb_desc: 'Switches to the fallback model only on quota/limit errors (429 / quota).',
        set_fbsel_lbl: 'Fallback Model', set_fbsel_desc: 'Backup provider used if Antigravity hits a limit (e.g. FreeLLMAPI).',
        set_apikeys_lbl: 'API Keys & Providers', set_apikeys_desc: 'Google Gemini, OpenAI, Anthropic, OpenRouter, DeepSeek, Groq, FreeLLMAPI and Local AI in one place.',
        set_open_api: 'Open API & Providers →',
        set_agmod_lbl: 'Agent AI Model', set_agmod_desc: 'Default AI model used by studio agents when running tasks (default: Auto FreeLLMAPI).',
        set_maxag_lbl: 'Max Concurrent Agents', set_maxag_desc: 'Maximum number of agents running at once (lower saves CPU/GPU/RAM).',
        set_ag_1: '1 Agent (Saver / Sequential)', set_ag_n: 'Agents',
        set_lowpwr_lbl: 'GPU / CPU Power Saver', set_lowpwr_desc: 'Disables background canvas animation and heavy blurs to reduce usage.',
        set_cool_lbl: 'Agent Cooldown Delay', set_cool_desc: 'Wait time between consecutive agent runs.',
        set_auto3d_lbl: 'Auto 3D Render Preview', set_auto3d_desc: 'Posts a 3D preview image to chat when concept/3D agents finish.',
        set_auton_lbl: 'Autonomous Mode (Auto-Start)', set_auton_desc: 'When on, MetaNova immediately approves and dispatches submitted plans without waiting for confirmation.',
        set_revloop_lbl: 'Auto Re-Plan & Phase Review Loop', set_revloop_desc: 'Re-plans failed tasks and reviews agent reports after each phase, spawning follow-up fixes if needed.',
        set_replan_lbl: 'Max Re-Plan Rounds', set_replan_desc: 'Maximum automatic revision rounds per plan run to prevent infinite loops.',
        set_refdir_lbl: 'References Folder Path', set_refdir_desc: 'Root directory for game references read by MetaNova.',
        set_moddir_lbl: 'Generated Models Folder', set_moddir_desc: 'Root directory where generated 3D models and renders are stored.',
        set_save: 'Save', set_trello_api_lbl: 'Trello API Connection', set_trello_api_desc: 'Update Trello Key/Token settings or sync now.',
        tm_title: 'Direct Trello API Connection', tm_cancel: 'Cancel', tm_save: 'Save & Sync Trello'
      }
    };
    function getStudioLang() {
      return (studioSettings && studioSettings.language === 'en') ? 'en' : 'tr';
    }
    function t(key, fallback) {
      const lang = getStudioLang();
      return (ES_I18N[lang] && ES_I18N[lang][key]) || (ES_I18N.tr && ES_I18N.tr[key]) || fallback || key;
    }
    function applyStudioLanguage(lang) {
      const l = (lang === 'en') ? 'en' : 'tr';
      studioSettings.language = l;
      try { localStorage.setItem('es_lang', l); } catch {}
      document.documentElement.lang = l;

      const setTxt = (sel, key) => { const el = document.querySelector(sel); if (el) el.textContent = t(key); };
      const setHtml = (sel, key) => { const el = document.querySelector(sel); if (el) el.innerHTML = t(key); };
      const setAttr = (sel, attr, key) => { const el = document.querySelector(sel); if (el) el.setAttribute(attr, t(key)); };

      // Left rail dock
      setAttr('#hudLeftRail .hud-rail-btn[data-view="chat"]', 'data-tip', 'nav_chat');
      setAttr('#hudLeftRail .hud-rail-btn[data-view="chat"]', 'aria-label', 'nav_chat');
      setAttr('#hudLeftRail .hud-rail-btn[data-view="overview"]', 'data-tip', 'nav_overview');
      setAttr('#hudLeftRail .hud-rail-btn[data-view="overview"]', 'aria-label', 'nav_overview');
      setAttr('#hudLeftRail .hud-rail-btn[data-view="vault"]', 'data-tip', 'nav_vault');
      setAttr('#hudLeftRail .hud-rail-btn[data-view="vault"]', 'aria-label', 'nav_vault');
      setAttr('#hudLeftRail .hud-rail-btn[data-view="workspace"]', 'data-tip', 'nav_workspace');
      setAttr('#hudLeftRail .hud-rail-btn[data-view="workspace"]', 'aria-label', 'nav_workspace');
      setAttr('#hudLeftRail .hud-rail-btn:not([data-view])', 'data-tip', 'tb_settings');
      setAttr('#hudLeftRail .hud-rail-btn:not([data-view])', 'aria-label', 'tb_settings');

      // Sidebar nav
      setTxt('#nav-chat .nav-name', 'nav_chat');
      setTxt('#nav-chat .nav-sub', 'nav_chat_sub');
      setTxt('#nav-overview .nav-name', 'nav_overview');
      setTxt('#nav-overview .nav-sub', 'nav_overview_sub');
      setTxt('#nav-vault .nav-name', 'nav_vault');
      setTxt('#nav-vault .nav-sub', 'nav_vault_sub');
      setTxt('#nav-workspace .nav-name', 'nav_workspace');
      setTxt('#nav-workspace .nav-sub', 'nav_workspace_sub');

      // Topbar
      const tsb = document.getElementById('trelloSyncBtn');
      if (tsb && (tsb.textContent.trim() === 'Trello Bağla' || tsb.textContent.trim() === 'Connect Trello')) tsb.textContent = t('tb_trello_connect');
      setAttr('#btnSettings', 'title', 'tb_settings');
      const wBtns = document.querySelectorAll('#winCtrls .win-btn');
      if (wBtns[0]) wBtns[0].title = t('tb_min');
      if (wBtns[1]) wBtns[1].title = t('tb_max');
      if (wBtns[2]) wBtns[2].title = t('tb_close');

      // Right drawer
      setTxt('#hudSecAgents .hud-drawer-sec-hdr > span:first-child', 'dr_agents');
      setTxt('#hudSecAgents .hud-add-agent-btn', 'dr_manage');
      setAttr('#hudSecAgents .hud-add-agent-btn', 'title', 'dr_manage_tip');
      setTxt('#hudSecBoards .hud-drawer-sec-hdr > span:first-child', 'dr_boards');
      const cntEl = document.getElementById('hudBoardsCountLbl');
      if (cntEl) cntEl.textContent = `${Array.isArray(trelloBoards) ? trelloBoards.length : 0}`;
      const drBtn = document.getElementById('hudDrawerToggleBtn');
      if (drBtn) drBtn.setAttribute('aria-label', t('dr_boards'));

      // Chat composer & bottom dock
      setAttr('#chatInput', 'placeholder', 'chat_placeholder');
      setAttr('#btnSlashMenu', 'title', 'chat_slash');
      setAttr('#btnSendChat', 'title', 'chat_send');
      const imgBtn = document.querySelector('.chat-capsule-tools .chat-ico-btn:not(#btnSlashMenu)');
      if (imgBtn) imgBtn.title = t('chat_add_img');
      const cBtn = document.getElementById('btnCompactChat');
      if (cBtn && !cBtn.disabled) { cBtn.textContent = t('chat_compact'); cBtn.title = t('chat_compact_tip'); }
      const hBtn = document.getElementById('btnHandoffChat');
      if (hBtn && !hBtn.disabled) { hBtn.textContent = t('chat_handoff'); hBtn.title = t('chat_handoff_tip'); }
      const clrBtn = document.querySelector('.hud-bottom-dock button[onclick="clearChat()"]');
      if (clrBtn) clrBtn.textContent = t('chat_clear');
      setTxt('.hud-think-lbl', 'chat_thinking');

      // Overview headings
      const cpCards = document.querySelectorAll('#studioView .cp09-row-top .cp09-card');
      if (cpCards[0]) { const te = cpCards[0].querySelector('.cp09-title'); if (te) te.textContent = t('ov_hw_title'); }
      const engBadge = document.getElementById('cp09EngineBadge');
      if (engBadge && /CANLI|LIVE/i.test(engBadge.textContent)) engBadge.textContent = getStudioLang() === 'en' ? '● LIVE' : '● CANLI';
      if (cpCards[1]) {
        const te = cpCards[1].querySelector('.cp09-title');
        if (te) te.innerHTML = `${t('ov_sys_title')} <span style="color:#38BDF8;font-weight:700">• ${t('ov_sys_live')}</span>`;
      }
      setTxt('#cp09CpuSub', 'ov_cpu_sub');
      const cpuCoresEl = document.getElementById('cp09CpuCores');
      if (cpuCoresEl) cpuCoresEl.textContent = cpuCoresEl.textContent.replace(/çekirdek|cores/gi, t('ov_cores'));
      const dBadgeEl = document.getElementById('cp09SysDiskBadge');
      if (dBadgeEl) dBadgeEl.textContent = dBadgeEl.textContent.replace(/Diski|Drive/gi, t('ov_drive_sfx'));
      const dLblEl = document.getElementById('cp09DiskLabel');
      if (dLblEl) dLblEl.textContent = dLblEl.textContent.replace(/DİSK|DISK/gi, t('ov_disk_lbl'));
      const dGLblEl = document.getElementById('cp09DiskGaugeLbl');
      if (dGLblEl) dGLblEl.textContent = dGLblEl.textContent.replace(/DİSK|DISK/gi, t('ov_disk_lbl'));
      const dFreeEl = document.getElementById('cp09DiskFree');
      if (dFreeEl) dFreeEl.textContent = dFreeEl.textContent.replace(/boş|free/gi, t('ov_free'));
      setTxt('#cp09NetState', 'ov_net_live');
      const planTag = document.getElementById('planStatusTag');
      if (planTag && !planTag.textContent.trim()) planTag.style.display = 'none';
      const planEmpty = document.getElementById('planEditorBody');
      if (planEmpty && planEmpty.children.length === 1 && /MetaNova|clarify your idea/i.test(planEmpty.textContent)) {
        planEmpty.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:6px 2px">${t('ov_phases_empty')}</div>`;
      }
      const ovTag = document.getElementById('overallStudioTag');
      if (ovTag) {
        const m = ovTag.textContent.match(/\d+/);
        const pct = m ? m[0] : '0';
        ovTag.textContent = getStudioLang() === 'en' ? `${pct}% COMPLETED` : `%${pct} TAMAMLANDI`;
      }
      const sysTiles = document.querySelectorAll('#studioView .cp09-sys-tile');
      if (sysTiles[0]) { const m = sysTiles[0].querySelector('.cp09-sys-meta > span:first-child'); if (m) m.textContent = t('ov_cpu_sub'); }
      if (sysTiles[1]) {
        const sub = sysTiles[1].querySelector('.cp09-sys-sub'); if (sub) sub.textContent = t('ov_disk_app');
        const m = sysTiles[1].querySelector('.cp09-sys-meta > span:first-child'); if (m) m.textContent = t('ov_disk_free_lbl');
      }
      if (sysTiles[2]) {
        const nName = sysTiles[2].querySelector('.cp09-sys-name'); if (nName) nName.textContent = t('ov_net_lbl');
        const nRows = sysTiles[2].querySelectorAll('.cp09-sys-net-row > span:first-child');
        if (nRows[0]) nRows[0].textContent = t('ov_net_down');
        if (nRows[1]) nRows[1].textContent = t('ov_net_up');
        const m = sysTiles[2].querySelector('.cp09-sys-meta > span:first-child'); if (m) m.textContent = t('ov_net_rt');
      }
      const ovSecTitles = document.querySelectorAll('#studioView > section.card .card-title');
      if (ovSecTitles[0]) ovSecTitles[0].textContent = t('ov_phases_title');
      if (ovSecTitles[1]) ovSecTitles[1].textContent = t('ov_agents_title');
      const planBtn = document.querySelector('#studioView button[onclick="switchView(\'chat\')"]');
      if (planBtn) planBtn.textContent = t('ov_plan_btn');
      const rstBtn = document.querySelector('#studioView button[onclick="resetStudioPlan()"]');
      if (rstBtn) rstBtn.textContent = t('ov_clear_btn');
      const appBtn = document.getElementById('btnApprovePlan');
      if (appBtn) appBtn.textContent = t('ov_approve_btn');
      const clrFocus = document.getElementById('btnClearFocus');
      if (clrFocus) clrFocus.textContent = t('ov_all_agents');

      // Trello modal
      setTxt('#trelloModal h3', 'tm_title');
      const tmCancel = document.querySelector('#trelloModal button[onclick="closeTrelloModal()"]');
      if (tmCancel) tmCancel.textContent = t('tm_cancel');
      const tmSave = document.querySelector('#trelloModal button[onclick="saveTrelloAuth()"]');
      if (tmSave) tmSave.textContent = t('tm_save');

      // Update active view topbar title
      const titleEl = document.getElementById('topbarTitle');
      if (titleEl) {
        if (activeView === 'workspace') titleEl.innerHTML = `METANOVA <span style="color:#7DD3FC">//</span> ${t('tb_workspace')}`;
        else if (activeView === 'vault') titleEl.innerHTML = `METANOVA <span style="color:var(--cyan)">//</span> ${t('tb_vault')}`;
        else if (activeView === 'chat') titleEl.innerHTML = `METANOVA`;
        else if (activeView === 'overview') titleEl.innerHTML = `METANOVA <span style="color:var(--cyan)">//</span> ${t('tb_overview')}`;
      }

      if (typeof renderChatTabs === 'function') renderChatTabs();
      if (typeof syncThinkingDialUI === 'function') {
        const curM = (typeof currentTabObj === 'function' && currentTabObj()?.model) || studioSettings.defaultModel;
        if (curM) syncThinkingDialUI(curM);
      }
      const activeAgLbl = document.querySelector('#cp09ActiveAg')?.previousElementSibling;
      if (activeAgLbl) activeAgLbl.textContent = t('ov_active_agents');
      const nPeakEl = document.getElementById('cp09NetPeak');
      if (nPeakEl) nPeakEl.textContent = nPeakEl.textContent.replace(/^(pik|peak)\b/i, t('ov_net_peak'));
      if (typeof renderAgentProgress === 'function') renderAgentProgress();
      if (typeof renderHudDrawer === 'function') renderHudDrawer();
      if (isSettingsOpen() && typeof renderSettings === 'function') renderSettings();
      if (typeof window.refreshSistemModalLang === 'function') window.refreshSistemModalLang();
    }

    const STUDIO_THEMES = {
      obsidian_amber: {
        name: 'Warm Obsidian & Amber (Sıcak Kömür)', animBg: 'particles',
        bg: '#090807', sidebar: '#0D0B09', topbar: '#0B0908', panel: '#15120F', composer: '#12100E',
        card: 'linear-gradient(180deg, rgba(27,22,18,0.94) 0%, rgba(18,15,12,0.96) 100%)',
        cyan: '#F59E0B', violet: '#D97757', soft: 'rgba(245, 158, 11, 0.13)', border: 'rgba(255, 244, 229, 0.08)',
        glowA: 'rgba(245, 158, 11, 0.14)', glowB: 'rgba(217, 119, 87, 0.10)'
      },
      crimson_forge: {
        name: 'Velvet Burgundy (Bordo Kadife)', animBg: 'plasma',
        bg: '#10090B', sidebar: '#160C0F', topbar: '#120A0D', panel: '#1E1115', composer: '#190E12',
        card: 'linear-gradient(180deg, rgba(36,20,25,0.94) 0%, rgba(23,13,16,0.96) 100%)',
        cyan: '#FB7185', violet: '#FDBA74', soft: 'rgba(251, 113, 133, 0.14)', border: 'rgba(255, 225, 232, 0.09)',
        glowA: 'rgba(244, 63, 94, 0.14)', glowB: 'rgba(251, 146, 60, 0.10)'
      },
      emerald_matrix: {
        name: 'Mossy Forest (Yosun Orman)', animBg: 'matrix',
        bg: '#070D0A', sidebar: '#0B130F', topbar: '#09100C', panel: '#111D17', composer: '#0E1813',
        card: 'linear-gradient(180deg, rgba(20,34,27,0.94) 0%, rgba(13,22,18,0.96) 100%)',
        cyan: '#34D399', violet: '#A7F3D0', soft: 'rgba(52, 211, 153, 0.13)', border: 'rgba(220, 255, 238, 0.09)',
        glowA: 'rgba(16, 185, 129, 0.15)', glowB: 'rgba(52, 211, 153, 0.10)'
      },
      copper_bronze: {
        name: 'Espresso & Champagne (Kahve Altın)', animBg: 'dotted',
        bg: '#120D09', sidebar: '#19120D', topbar: '#150F0B', panel: '#221912', composer: '#1C140F',
        card: 'linear-gradient(180deg, rgba(40,30,22,0.94) 0%, rgba(27,20,15,0.96) 100%)',
        cyan: '#FBBF24', violet: '#EA580C', soft: 'rgba(251, 191, 36, 0.14)', border: 'rgba(255, 238, 214, 0.10)',
        glowA: 'rgba(234, 179, 8, 0.15)', glowB: 'rgba(217, 119, 6, 0.11)'
      },
      monochrome_noir: {
        name: 'Misty Slate Noir (Sisli Gümüş)', animBg: 'grid',
        bg: '#0B0C0E', sidebar: '#111316', topbar: '#0E1012', panel: '#181B20', composer: '#14171B',
        card: 'linear-gradient(180deg, rgba(28,31,37,0.94) 0%, rgba(19,21,25,0.96) 100%)',
        cyan: '#E4E4E7', violet: '#9CA3AF', soft: 'rgba(228, 228, 231, 0.12)', border: 'rgba(255, 255, 255, 0.09)',
        glowA: 'rgba(228, 228, 231, 0.10)', glowB: 'rgba(156, 163, 175, 0.08)'
      },
      frost_metanova: {
        name: 'MetaNova Frost (Soğuk Buz Mavisi)', animBg: 'aurora',
        bg: '#080C12', sidebar: '#0C121B', topbar: '#0A0F17', panel: '#111A27', composer: '#0E1520',
        card: 'linear-gradient(180deg, rgba(20,30,44,0.94) 0%, rgba(13,20,30,0.96) 100%)',
        cyan: '#7DB3E8', violet: '#93C5FD', soft: 'rgba(125, 179, 232, 0.14)', border: 'rgba(186, 220, 255, 0.10)',
        glowA: 'rgba(125, 179, 232, 0.16)', glowB: 'rgba(56, 189, 248, 0.11)'
      },
      aurora_nordic: {
        name: 'Aurora Borealis (Kuzey Işıkları)', animBg: 'aurora',
        bg: '#060913', sidebar: '#090F1E', topbar: '#070C18', panel: '#0E172A', composer: '#0B1222',
        card: 'linear-gradient(180deg, rgba(16,26,48,0.92) 0%, rgba(10,16,32,0.96) 100%)',
        cyan: '#22D3EE', violet: '#A855F7', soft: 'rgba(34, 211, 238, 0.14)', border: 'rgba(165, 243, 252, 0.10)',
        glowA: 'rgba(34, 211, 238, 0.16)', glowB: 'rgba(168, 85, 247, 0.14)'
      },
      dark_veil_plasma: {
        name: 'Dark Veil (İpek Plazma)', animBg: 'plasma',
        bg: '#060010', sidebar: '#0B031A', topbar: '#080114', panel: '#130726', composer: '#0F051F',
        card: 'linear-gradient(180deg, rgba(24,11,46,0.92) 0%, rgba(14,6,28,0.96) 100%)',
        cyan: '#C084FC', violet: '#E879F9', soft: 'rgba(192, 132, 252, 0.15)', border: 'rgba(233, 213, 255, 0.10)',
        glowA: 'rgba(139, 92, 246, 0.18)', glowB: 'rgba(232, 121, 249, 0.12)'
      },
      cyber_retro_grid: {
        name: 'Cyber Grid (Perspektif Izgara)', animBg: 'grid',
        bg: '#070A10', sidebar: '#0B1019', topbar: '#090D14', panel: '#111827', composer: '#0E1420',
        card: 'linear-gradient(180deg, rgba(19,27,43,0.92) 0%, rgba(12,17,28,0.96) 100%)',
        cyan: '#06B6D4', violet: '#38BDF8', soft: 'rgba(6, 182, 212, 0.14)', border: 'rgba(125, 211, 252, 0.10)',
        glowA: 'rgba(6, 182, 212, 0.15)', glowB: 'rgba(56, 189, 248, 0.10)'
      },
      matrix_glyphs: {
        name: 'Glyph Matrix (Dijital Akış)', animBg: 'matrix',
        bg: '#050B08', sidebar: '#08110C', topbar: '#060E0A', panel: '#0D1C14', composer: '#0A1610',
        card: 'linear-gradient(180deg, rgba(15,32,23,0.92) 0%, rgba(9,20,14,0.96) 100%)',
        cyan: '#10B981', violet: '#34D399', soft: 'rgba(16, 185, 129, 0.14)', border: 'rgba(167, 243, 208, 0.10)',
        glowA: 'rgba(16, 185, 129, 0.16)', glowB: 'rgba(52, 211, 153, 0.11)'
      },
      deep_ocean_waves: {
        name: 'Ocean Waves (Derin Okyanus)', animBg: 'waves',
        bg: '#050C16', sidebar: '#081221', topbar: '#060F1C', panel: '#0D1B30', composer: '#0A1627',
        card: 'linear-gradient(180deg, rgba(15,31,54,0.92) 0%, rgba(9,20,36,0.96) 100%)',
        cyan: '#0EA5E9', violet: '#BAE6FD', soft: 'rgba(14, 165, 233, 0.15)', border: 'rgba(186, 230, 253, 0.10)',
        glowA: 'rgba(14, 165, 233, 0.16)', glowB: 'rgba(56, 189, 248, 0.12)'
      },
      topo_blueprint: {
        name: 'Topography (3D Yükselti Haritası)', animBg: 'topo',
        bg: '#060812', sidebar: '#090D1D', topbar: '#070A17', panel: '#0F162E', composer: '#0C1125',
        card: 'linear-gradient(180deg, rgba(17,24,52,0.92) 0%, rgba(10,15,34,0.96) 100%)',
        cyan: '#4F7CFF', violet: '#93C5FD', soft: 'rgba(79, 124, 255, 0.15)', border: 'rgba(191, 219, 254, 0.10)',
        glowA: 'rgba(79, 124, 255, 0.16)', glowB: 'rgba(99, 102, 241, 0.12)'
      },
      ember_fireflies: {
        name: 'Firefly Embers (Sıcak Kor Yıldızlar)', animBg: 'particles',
        bg: '#0A0706', sidebar: '#110B09', topbar: '#0D0807', panel: '#1A110E', composer: '#140D0B',
        card: 'linear-gradient(180deg, rgba(30,20,16,0.92) 0%, rgba(19,12,10,0.96) 100%)',
        cyan: '#F59E0B', violet: '#FB7185', soft: 'rgba(245, 158, 11, 0.15)', border: 'rgba(254, 215, 170, 0.10)',
        glowA: 'rgba(245, 158, 11, 0.16)', glowB: 'rgba(244, 63, 94, 0.11)'
      },
      starfield_cosmos: {
        name: 'Starfield Cosmos (Yıldızlı Gece)', animBg: 'starfield',
        bg: '#04060D', sidebar: '#070B17', topbar: '#050812', panel: '#0B1122', composer: '#090E1C',
        card: 'linear-gradient(180deg, rgba(13,20,38,0.90) 0%, rgba(7,11,24,0.95) 100%)',
        cyan: '#93C5FD', violet: '#C4B5FD', soft: 'rgba(147, 197, 253, 0.14)', border: 'rgba(191, 219, 254, 0.10)',
        glowA: 'rgba(147, 197, 253, 0.14)', glowB: 'rgba(196, 181, 253, 0.10)'
      },
      lunar_eclipse: {
        name: 'Lunar Night (Ay Işığı)', animBg: 'lunar',
        bg: '#060810', sidebar: '#0A0D18', topbar: '#080A14', panel: '#0F1424', composer: '#0C101E',
        card: 'linear-gradient(180deg, rgba(17,22,40,0.90) 0%, rgba(10,13,25,0.95) 100%)',
        cyan: '#E2E8F0', violet: '#94A3B8', soft: 'rgba(226, 232, 240, 0.13)', border: 'rgba(226, 232, 240, 0.10)',
        glowA: 'rgba(226, 232, 240, 0.12)', glowB: 'rgba(148, 163, 184, 0.08)'
      }
    };

    const BG_EFFECTS = [
      ['auto', 'Otomatik (Temaya Göre)'],
      ['starfield', 'Yıldızlı Gece (Starfield)'],
      ['lunar', 'Ay Işığı & Yıldızlar (Lunar)'],
      ['aurora', 'Kuzey Işıkları (Aurora)'],
      ['plasma', 'İpek Plazma (Dark Veil)'],
      ['particles', 'Yüzen Yıldızlar / Korlar'],
      ['grid', 'Cyber Perspektif Izgara'],
      ['matrix', 'Sakin Dijital Akış (Glyph Matrix)'],
      ['waves', 'Derin Okyanus Dalgaları'],
      ['topo', '3D Topografya Çizgileri'],
      ['dotted', 'Parlayan Nokta Ağı'],
      ['none', 'Kapalı (Sabit Arka Plan)']
    ];

    const CLICK_EFFECTS = [
      ['ripple', '1. Amber Ripple (Su Dalgası)'],
      ['tactile', '2. Tactile Press + Parlama'],
      ['spark', '3. Kıvılcım Patlaması'],
      ['sweep', '4. Kenar Işık Süpürmesi'],
      ['shockwave', '5. Şok Dalgası (Shockwave)'],
      ['confetti', '6. Altın Konfeti'],
      ['neon_pulse', '7. Nabız Parıltısı (Pulse)'],
      ['float_dot', '8. Yükselen Kıvılcım (✦)'],
      ['glitch', '9. Mikro Titreşim (Glitch)'],
      ['double_echo', '10. Çift Halka Yankısı'],
      ['none', 'Kapalı (Efekt Yok)']
    ];

    function applyStudioTheme(id) {
      const th = STUDIO_THEMES[id] || STUDIO_THEMES.obsidian_amber;
      const r = document.documentElement.style;
      r.setProperty('--bg', th.bg);
      r.setProperty('--sidebar-bg', th.sidebar);
      r.setProperty('--topbar-bg', th.topbar);
      r.setProperty('--panel-bg', th.panel);
      r.setProperty('--composer-bg', th.composer);
      r.setProperty('--card', th.card);
      r.setProperty('--card-solid', th.panel);
      r.setProperty('--cyan', th.cyan);
      r.setProperty('--violet', th.violet);
      r.setProperty('--accent-soft', th.soft);
      r.setProperty('--border', th.border);
      document.body.style.backgroundColor = th.bg;
      document.body.classList.toggle('low-power', Boolean(typeof studioSettings !== 'undefined' && studioSettings.lowPowerMode));
      if (typeof IS_DOCK_MODE !== 'undefined' && IS_DOCK_MODE) {
        document.body.style.backgroundImage = 'none';
        if (typeof dockPost === 'function') dockPost('dock:bg:' + th.bg);
      } else {
        document.body.style.backgroundImage = `radial-gradient(ellipse 75% 45% at 50% -8%, ${th.glowA}, transparent 65%), radial-gradient(ellipse 45% 40% at 95% 100%, ${th.glowB}, transparent 60%)`;
        if (typeof studioSyncChannel !== 'undefined' && studioSyncChannel) {
          try { studioSyncChannel.postMessage({ type: 'theme', theme: id }); } catch {}
        }
      }
      const g1 = document.querySelector('.glow-1');
      const g2 = document.querySelector('.glow-2');
      if (g1) g1.style.background = th.cyan;
      if (g2) g2.style.background = th.violet;
      if (!(typeof IS_DOCK_MODE !== 'undefined' && IS_DOCK_MODE)) {
        const chosen = (typeof studioSettings !== 'undefined' && studioSettings.bgEffect && studioSettings.bgEffect !== 'auto')
          ? studioSettings.bgEffect
          : (th.animBg || 'particles');
        if (typeof setBgAnimEffect === 'function') setBgAnimEffect(chosen, th);
      }
    }

    let bgAnimState = { mode: 'none', th: null, raf: 0, mx: 0.5, my: 0.5, pts: [], glyphs: [] };
    document.addEventListener('visibilitychange', () => {
      document.body.classList.toggle('tab-hidden', document.hidden);
      if (!document.hidden && bgAnimState.mode !== 'none' && !bgAnimState.raf && typeof setBgAnimEffect === 'function') {
        setBgAnimEffect(bgAnimState.mode, bgAnimState.th);
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (document.hidden || bgAnimState.mode === 'none') return;
      if (window.innerWidth > 0 && window.innerHeight > 0) {
        bgAnimState.mx = e.clientX / window.innerWidth;
        bgAnimState.my = e.clientY / window.innerHeight;
      }
    }, { passive: true });

    function _hexToRgbStr(hex) {
      const h = String(hex || '#38BDF8').replace('#', '');
      if (h.length !== 6) return '56,189,248';
      return `${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)}`;
    }

    function setBgAnimEffect(mode, th) {
      const cvs = document.getElementById('bgAnimCanvas');
      if (!cvs) return;
      if (typeof IS_DOCK_MODE !== 'undefined' && IS_DOCK_MODE) return;
      if (typeof studioSettings !== 'undefined' && studioSettings.lowPowerMode) mode = 'none';
      bgAnimState.mode = mode || 'none';
      bgAnimState.th = th || STUDIO_THEMES.obsidian_amber;
      if (mode === 'none') {
        if (bgAnimState.raf) { cancelAnimationFrame(bgAnimState.raf); bgAnimState.raf = 0; }
        const ctx = cvs.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, cvs.width, cvs.height);
        return;
      }
      if (!bgAnimState.pts.length) {
        bgAnimState.pts = Array.from({ length: 42 }, () => ({
          x: Math.random(), y: Math.random(),
          vx: (Math.random() - 0.5) * 0.00028, vy: -0.00012 - Math.random() * 0.00025,
          r: 0.8 + Math.random() * 1.8, a: 0.2 + Math.random() * 0.6, ph: Math.random() * 6.28
        }));
      }
      if (!bgAnimState.raf) {
        let lastTs = 0;
        const tick = (ts) => {
          if (document.hidden || bgAnimState.mode === 'none') {
            bgAnimState.raf = 0;
            return;
          }
          bgAnimState.raf = requestAnimationFrame(tick);
          // Skip drawing when opaque #chatView (Galaxy HUD) completely covers #bgAnimCanvas
          const _cv = document.getElementById('chatView');
          if (_cv && _cv.style.display !== 'none') return;
          const capMs = document.hasFocus() ? 100 : 400;
          if (ts - lastTs < capMs) return; // ~10fps active, ~2.5fps unfocused
          lastTs = ts;
          const w = Math.max(320, Math.round(window.innerWidth * 0.4)), h = Math.max(200, Math.round(window.innerHeight * 0.4));
          if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
          const ctx = cvs.getContext('2d');
          if (!ctx) return;
          ctx.clearRect(0, 0, w, h);
          const curTh = bgAnimState.th || STUDIO_THEMES.obsidian_amber;
          const c1 = _hexToRgbStr(curTh.cyan);
          const c2 = _hexToRgbStr(curTh.violet);
          const t = ts * 0.001;
          const m = bgAnimState.mode;
          const ox = (bgAnimState.mx - 0.5) * 32;
          const oy = (bgAnimState.my - 0.5) * 24;

          if (m === 'particles') {
            const pts = bgAnimState.pts;
            for (let i = 0; i < pts.length; i++) {
              const p = pts[i];
              p.x += p.vx; p.y += p.vy;
              if (p.y < -0.02) p.y = 1.02;
              if (p.x < -0.02) p.x = 1.02;
              if (p.x > 1.02) p.x = -0.02;
              const px = p.x * w + ox * (0.4 + p.r * 0.3);
              const py = p.y * h + oy * (0.4 + p.r * 0.3);
              const alpha = p.a * (0.65 + 0.35 * Math.sin(t * 1.8 + p.ph));
              ctx.fillStyle = `rgba(${i % 3 === 0 ? c2 : c1},${alpha.toFixed(2)})`;
              ctx.beginPath(); ctx.arc(px, py, p.r, 0, 6.283); ctx.fill();
              for (let j = i + 1; j < pts.length; j++) {
                const q = pts[j];
                const qx = q.x * w + ox * (0.4 + q.r * 0.3);
                const qy = q.y * h + oy * (0.4 + q.r * 0.3);
                const dx = px - qx, dy = py - qy;
                const d2 = dx * dx + dy * dy;
                if (d2 < 10000) {
                  const dist = Math.sqrt(d2);
                  ctx.strokeStyle = `rgba(${c1},${((1 - dist / 100) * 0.14).toFixed(3)})`;
                  ctx.lineWidth = 0.8;
                  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(qx, qy); ctx.stroke();
                }
              }
            }
          } else if (m === 'aurora') {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (let b = 0; b < 3; b++) {
              ctx.beginPath();
              const baseY = h * (0.24 + b * 0.14) + oy * 0.6;
              ctx.moveTo(0, baseY);
              for (let x = 0; x <= w; x += 36) {
                const y = baseY + Math.sin(x * 0.0035 + t * (0.45 + b * 0.12) + b) * 48 + Math.cos(x * 0.007 - t * 0.3) * 22;
                ctx.lineTo(x, y);
              }
              ctx.lineTo(w, baseY + 180); ctx.lineTo(0, baseY + 180); ctx.closePath();
              const g = ctx.createLinearGradient(0, baseY - 40, 0, baseY + 170);
              const rgb = b === 1 ? c2 : c1;
              g.addColorStop(0, `rgba(${rgb},0)`);
              g.addColorStop(0.35, `rgba(${rgb},0.13)`);
              g.addColorStop(1, `rgba(${rgb},0)`);
              ctx.fillStyle = g;
              ctx.fill();
            }
            ctx.restore();
          } else if (m === 'plasma') {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < 4; i++) {
              const cx = w * (0.25 + 0.5 * Math.sin(t * 0.22 + i * 1.7) * 0.5 + 0.25) + ox * (i % 2 ? 1.2 : -0.8);
              const cy = h * (0.25 + 0.5 * Math.cos(t * 0.18 + i * 2.1) * 0.5 + 0.25) + oy * (i % 2 ? -0.8 : 1.1);
              const rad = Math.min(w, h) * (0.34 + 0.08 * Math.sin(t * 0.5 + i));
              const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
              const rgb = i % 2 === 0 ? c1 : c2;
              g.addColorStop(0, `rgba(${rgb},0.15)`);
              g.addColorStop(0.55, `rgba(${rgb},0.05)`);
              g.addColorStop(1, `rgba(${rgb},0)`);
              ctx.fillStyle = g;
              ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 6.283); ctx.fill();
            }
            ctx.restore();
          } else if (m === 'grid') {
            const hy = h * 0.44 + oy * 0.4;
            ctx.save();
            const hg = ctx.createLinearGradient(0, hy - 30, 0, h);
            hg.addColorStop(0, `rgba(${c1},0)`);
            hg.addColorStop(0.15, `rgba(${c1},0.22)`);
            hg.addColorStop(1, `rgba(${c1},0.06)`);
            ctx.strokeStyle = hg;
            ctx.lineWidth = 1;
            const vpX = w * 0.5 + ox * 1.5;
            for (let i = -14; i <= 14; i++) {
              ctx.beginPath(); ctx.moveTo(vpX + i * 18, hy); ctx.lineTo(vpX + i * 135, h); ctx.stroke();
            }
            const phase = (t * 0.45) % 1;
            for (let r = 0; r < 14; r++) {
              const p = (r + phase) / 14;
              const y = hy + Math.pow(p, 2.2) * (h - hy);
              ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
            }
            ctx.restore();
          } else if (m === 'matrix') {
            const cols = Math.ceil(w / 28), rows = Math.ceil(h / 26);
            if (bgAnimState.glyphs.length !== cols * rows) {
              const chs = '01•+*/<>=';
              bgAnimState.glyphs = Array.from({ length: cols * rows }, () => ({
                ch: chs[Math.floor(Math.random() * chs.length)],
                ph: Math.random() * 10
              }));
            }
            ctx.font = '12px ui-monospace, Consolas, monospace';
            for (let r = 0; r < rows; r++) {
              const fade = 1 - (r / rows) * 0.65;
              for (let c = 0; c < cols; c++) {
                const g = bgAnimState.glyphs[r * cols + c];
                const wave = Math.sin(t * 1.7 + g.ph + r * 0.25);
                if (wave > 0.35) {
                  const a = ((wave - 0.35) / 0.65) * 0.32 * fade;
                  ctx.fillStyle = `rgba(${c1},${a.toFixed(3)})`;
                  ctx.fillText(g.ch, c * 28 + 8, r * 26 + 16);
                }
              }
            }
          } else if (m === 'waves') {
            for (let k = 0; k < 4; k++) {
              ctx.beginPath();
              const baseY = h * (0.58 + k * 0.09) + oy * (0.3 + k * 0.1);
              ctx.moveTo(0, h);
              for (let x = 0; x <= w; x += 28) {
                const y = baseY + Math.sin(x * 0.004 + t * (0.55 + k * 0.14) + k * 1.4) * (24 + k * 5);
                ctx.lineTo(x, y);
              }
              ctx.lineTo(w, h); ctx.closePath();
              const rgb = k % 2 === 0 ? c1 : c2;
              ctx.fillStyle = `rgba(${rgb},${(0.055 + k * 0.015).toFixed(3)})`;
              ctx.fill();
              ctx.strokeStyle = `rgba(${rgb},0.18)`;
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          } else if (m === 'topo') {
            const lines = 15;
            for (let i = 0; i < lines; i++) {
              const baseY = h * (0.28 + (i / lines) * 0.68);
              ctx.beginPath();
              for (let x = 0; x <= w; x += 24) {
                const n = Math.sin(x * 0.005 + i * 0.45 + t * 0.35) * 26 + Math.cos(x * 0.011 - t * 0.25 + i) * 12;
                const y = baseY + n + oy * 0.25;
                if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
              }
              ctx.strokeStyle = `rgba(${i % 4 === 0 ? c2 : c1},${i % 5 === 0 ? 0.24 : 0.11})`;
              ctx.lineWidth = i % 5 === 0 ? 1.4 : 0.9;
              ctx.stroke();
            }
          } else if (m === 'dotted') {
            const gap = 26;
            for (let y = 14; y < h; y += gap) {
              for (let x = 14; x < w; x += gap) {
                const d = Math.hypot(x - bgAnimState.mx * w, y - bgAnimState.my * h);
                const near = d < 160 ? (1 - d / 160) * 0.45 : 0;
                const pulse = (Math.sin(t * 1.6 + x * 0.05 + y * 0.04) * 0.5 + 0.5) * 0.22;
                const a = 0.06 + pulse + near;
                ctx.fillStyle = `rgba(${near > 0.1 ? c2 : c1},${a.toFixed(2)})`;
                ctx.beginPath(); ctx.arc(x, y, near > 0.15 ? 2.1 : 1.4, 0, 6.283); ctx.fill();
              }
            }
          } else if (m === 'starfield' || m === 'lunar') {
            if (!bgAnimState.stars) {
              bgAnimState.stars = Array.from({ length: 135 }, () => ({
                x: Math.random(), y: Math.random(),
                z: 0.25 + Math.random() * 0.95,
                r: 0.5 + Math.random() * 1.4,
                ph: Math.random() * 6.28,
                sp: 0.8 + Math.random() * 2.2
              }));
              bgAnimState.shoot = { active: false, next: 2.5, x: 0, y: 0, vx: 0, vy: 0, life: 0 };
            }
            if (m === 'lunar') {
              const mx = w * 0.84 + ox * 0.35;
              const my = h * 0.19 + oy * 0.35;
              const mr = Math.min(w, h) * 0.068;
              const halo = ctx.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 4.2);
              halo.addColorStop(0, 'rgba(226, 232, 240, 0.24)');
              halo.addColorStop(0.35, `rgba(${c1}, 0.09)`);
              halo.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = halo;
              ctx.beginPath(); ctx.arc(mx, my, mr * 4.2, 0, 6.283); ctx.fill();

              const moonGrad = ctx.createRadialGradient(mx - mr * 0.28, my - mr * 0.28, mr * 0.1, mx, my, mr);
              moonGrad.addColorStop(0, '#F8FAFC');
              moonGrad.addColorStop(0.75, '#CBD5E1');
              moonGrad.addColorStop(1, '#94A3B8');
              ctx.fillStyle = moonGrad;
              ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.283); ctx.fill();

              ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
              [[0.22, -0.18, 0.16], [-0.28, 0.22, 0.21], [0.12, 0.32, 0.12], [-0.12, -0.34, 0.10]].forEach(([dx, dy, cr]) => {
                ctx.beginPath(); ctx.arc(mx + mr * dx, my + mr * dy, mr * cr, 0, 6.283); ctx.fill();
              });
            }
            const stars = bgAnimState.stars;
            for (let i = 0; i < stars.length; i++) {
              const s = stars[i];
              s.x -= 0.000045 * s.z;
              if (s.x < -0.01) s.x = 1.01;
              const sx = s.x * w + ox * s.z * 0.6;
              const sy = s.y * h + oy * s.z * 0.6;
              const tw = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
              ctx.fillStyle = i % 5 === 0 ? `rgba(${c1},${(tw * 0.85).toFixed(2)})` : `rgba(248,250,252,${(tw * 0.78).toFixed(2)})`;
              ctx.beginPath(); ctx.arc(sx, sy, s.r, 0, 6.283); ctx.fill();
            }
            const sh = bgAnimState.shoot;
            if (!sh.active && t > sh.next) {
              sh.active = true; sh.life = 0;
              sh.x = w * (0.25 + Math.random() * 0.55); sh.y = h * (0.06 + Math.random() * 0.25);
              sh.vx = -7.5 - Math.random() * 4; sh.vy = 3.2 + Math.random() * 2;
            }
            if (sh.active) {
              sh.x += sh.vx; sh.y += sh.vy; sh.life += 0.03;
              const al = Math.max(0, 1 - sh.life);
              const sg = ctx.createLinearGradient(sh.x, sh.y, sh.x - sh.vx * 11, sh.y - sh.vy * 11);
              sg.addColorStop(0, `rgba(255,255,255,${(al * 0.9).toFixed(2)})`);
              sg.addColorStop(1, 'rgba(255,255,255,0)');
              ctx.strokeStyle = sg; ctx.lineWidth = 1.6;
              ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.x - sh.vx * 11, sh.y - sh.vy * 11); ctx.stroke();
              if (sh.life >= 1) { sh.active = false; sh.next = t + 4 + Math.random() * 6; }
            }
          }
        };
        bgAnimState.raf = requestAnimationFrame(tick);
      }
    }

    function playBtnEffect(fx, btn, x, y) {
      if (!btn || !fx || fx === 'none') return;
      const cx = x || (btn.getBoundingClientRect().left + btn.offsetWidth / 2);
      const cy = y || (btn.getBoundingClientRect().top + btn.offsetHeight / 2);
      if (fx === 'ripple') {
        const el = document.createElement('span');
        el.className = 'fx-ripple';
        const sz = Math.max(btn.offsetWidth, btn.offsetHeight, 60) * 1.4;
        el.style.width = el.style.height = sz + 'px';
        el.style.left = cx + 'px'; el.style.top = cy + 'px';
        document.body.appendChild(el); setTimeout(() => el.remove(), 550);
      } else if (fx === 'tactile') {
        btn.classList.add('fx-tactile');
        setTimeout(() => btn.classList.remove('fx-tactile'), 200);
      } else if (fx === 'spark') {
        for (let i = 0; i < 8; i++) {
          const ang = (Math.PI * 2 * i) / 8 + (Math.random() - 0.5) * 0.4;
          const dist = 20 + Math.random() * 22;
          const p = document.createElement('span');
          p.className = 'fx-spark';
          p.style.left = cx + 'px'; p.style.top = cy + 'px';
          p.style.setProperty('--tx', Math.cos(ang) * dist + 'px');
          p.style.setProperty('--ty', Math.sin(ang) * dist + 'px');
          document.body.appendChild(p); setTimeout(() => p.remove(), 480);
        }
      } else if (fx === 'sweep') {
        if (getComputedStyle(btn).position === 'static') btn.style.position = 'relative';
        const prevOv = btn.style.overflow;
        btn.style.overflow = 'hidden';
        const s = document.createElement('span');
        s.className = 'fx-sweep';
        btn.appendChild(s);
        setTimeout(() => { s.remove(); btn.style.overflow = prevOv; }, 470);
      } else if (fx === 'shockwave') {
        const el = document.createElement('span');
        el.className = 'fx-shock';
        el.style.left = cx + 'px'; el.style.top = cy + 'px';
        document.body.appendChild(el); setTimeout(() => el.remove(), 460);
      } else if (fx === 'confetti') {
        const cols = [getComputedStyle(document.documentElement).getPropertyValue('--cyan'), getComputedStyle(document.documentElement).getPropertyValue('--violet'), '#FDE68A', '#F5F2ED'];
        for (let i = 0; i < 10; i++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 24 + Math.random() * 28;
          const p = document.createElement('span');
          p.className = 'fx-confetti';
          p.style.background = cols[i % cols.length];
          p.style.left = cx + 'px'; p.style.top = cy + 'px';
          p.style.setProperty('--tx', Math.cos(ang) * dist + 'px');
          p.style.setProperty('--ty', Math.sin(ang) * dist + 'px');
          p.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 360) + 'deg');
          document.body.appendChild(p); setTimeout(() => p.remove(), 600);
        }
      } else if (fx === 'neon_pulse') {
        btn.classList.remove('fx-pulse'); void btn.offsetWidth; btn.classList.add('fx-pulse');
        setTimeout(() => btn.classList.remove('fx-pulse'), 440);
      } else if (fx === 'float_dot') {
        const el = document.createElement('span');
        el.className = 'fx-float';
        el.textContent = '✦';
        el.style.left = cx + 'px'; el.style.top = cy + 'px';
        document.body.appendChild(el); setTimeout(() => el.remove(), 620);
      } else if (fx === 'glitch') {
        btn.classList.remove('fx-glitch'); void btn.offsetWidth; btn.classList.add('fx-glitch');
        setTimeout(() => btn.classList.remove('fx-glitch'), 260);
      } else if (fx === 'double_echo') {
        const e1 = document.createElement('span'); e1.className = 'fx-shock'; e1.style.left = cx + 'px'; e1.style.top = cy + 'px';
        const e2 = document.createElement('span'); e2.className = 'fx-echo'; e2.style.left = cx + 'px'; e2.style.top = cy + 'px';
        document.body.appendChild(e1); document.body.appendChild(e2);
        setTimeout(() => { e1.remove(); e2.remove(); }, 640);
      }
    }

    let fxLoopTimer = null;
    function startFxLoop() {
      stopFxLoop();
      const runOnce = () => {
        const box = document.getElementById('fxHoverPreview');
        if (box) playBtnEffect(studioSettings.clickEffect || 'spark', box);
      };
      runOnce();
      fxLoopTimer = setInterval(runOnce, 900);
    }
    function stopFxLoop() {
      if (fxLoopTimer) { clearInterval(fxLoopTimer); fxLoopTimer = null; }
    }

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('button, .nav-btn, .agent-box, .chat-tab, .chat-trello-card');
      if (!btn) return;
      playBtnEffect(studioSettings.clickEffect || 'spark', btn, e.clientX, e.clientY);
    });
    let activeSettingsCat = 'general';
    let settingsQuery = '';
    let localDetectedModels = null;

    async function scanLocalModels() {
      try {
        const r = await fetch('/api/studio/local-models?_=' + Date.now());
        const d = await r.json();
        if (d.ok) {
          localDetectedModels = d.models || [];
          if (isSettingsOpen()) renderSettings();
          if (typeof renderChatTabs === 'function') renderChatTabs();
        }
      } catch {
        localDetectedModels = [];
      }
    }

    async function loadSettings() {
      try {
        const r = await fetch('/api/studio/settings?_=' + Date.now());
        const d = await r.json();
        if (d.ok && d.settings) {
          studioSettings = { ...studioSettings, ...d.settings };
          if (typeof syncHudMemoryBtn === 'function') syncHudMemoryBtn(studioSettings.autoMemory !== false);
          if (typeof syncHudAgentMemoryBtn === 'function') syncHudAgentMemoryBtn();
          if (typeof applyStudioLanguage === 'function') applyStudioLanguage(studioSettings.language || 'tr');
          applyStudioTheme(studioSettings.theme);
          if (studioSettings.defaultView && activeView === 'overview') {
            switchView(studioSettings.defaultView);
          }
          if (isSettingsOpen()) renderSettings();
        }
      } catch {}
    }

    function syncHudMemoryBtn(isOn) {
      const btn = document.getElementById('hudMemBtn');
      const val = document.getElementById('hudMemVal');
      const on = isOn !== undefined ? !!isOn : (studioSettings.autoMemory !== false);
      if (btn) {
        btn.classList.toggle('on', on);
        btn.classList.toggle('off', !on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      if (val) val.textContent = on ? 'AÇIK' : 'KAPALI';
    }
    window.syncHudMemoryBtn = syncHudMemoryBtn;

    async function toggleHudAutoMemory(ev) {
      if (ev && ev.shiftKey) {
        if (typeof openSistemModal === 'function') openSistemModal('memory');
        return;
      }
      const next = !(studioSettings.autoMemory !== false);
      syncHudMemoryBtn(next);
      await saveSetting({ autoMemory: next });
      renderHudMemoryMenu();
      renderHudAgentMemoryMenu();
      if (typeof showToast === 'function') {
        showToast(next ? 'Otomatik bellek öğrenme açıldı' : 'Otomatik bellek öğrenme kapatıldı', 'ok');
      }
    }
    window.toggleHudAutoMemory = toggleHudAutoMemory;

    let _hudMemItems = [];
    async function onHudMemoryClick(ev) {
      return onHudAgentMemoryClick(ev);
    }
    window.onHudMemoryClick = onHudMemoryClick;

    function closeHudMemoryMenu() {
      const wrap = document.getElementById('hudMemWrap');
      if (wrap) wrap.classList.remove('open');
      closeHudAgentMemoryMenu();
    }
    window.closeHudMemoryMenu = closeHudMemoryMenu;

    document.addEventListener('click', (e) => {
      const wrap = document.getElementById('hudMemWrap');
      if (wrap && wrap.classList.contains('open') && !wrap.contains(e.target)) {
        wrap.classList.remove('open');
      }
      const agWrap = document.getElementById('hudAgentMemWrap');
      if (agWrap && agWrap.classList.contains('open') && !agWrap.contains(e.target)) {
        agWrap.classList.remove('open');
      }
      const bWrap = document.getElementById('hudBoardsWrap');
      if (bWrap && bWrap.classList.contains('open') && !bWrap.contains(e.target)) {
        bWrap.classList.remove('open');
      }
    });

    async function loadHudMemoryItems() {
      try {
        const [memR, stR] = await Promise.all([
          fetch('/api/studio/memory?_=' + Date.now()),
          fetch('/api/studio/settings?_=' + Date.now()).catch(() => null),
        ]);
        const d = await memR.json();
        _hudMemItems = (d && d.items) || [];
        if (stR) {
          const sd = await stR.json();
          if (sd && sd.ok && sd.settings) {
            studioSettings = { ...studioSettings, ...sd.settings };
          } else if (sd && !sd.ok && typeof sd.globalMemoryPrompt === 'string') {
            studioSettings = { ...studioSettings, ...sd };
          }
          if (typeof syncHudMemoryBtn === 'function') syncHudMemoryBtn(studioSettings.autoMemory !== false);
        }
      } catch {
        _hudMemItems = [];
      }
    }

    function _escMem(s) {
      return String(s || '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
    }

    function renderHudMemoryMenu() {
      const menu = document.getElementById('hudMemMenu');
      if (!menu) return;
      const autoOn = studioSettings.autoMemory !== false;
      const promptVal = studioSettings.globalMemoryPrompt || '';
      menu.innerHTML = `
        <div class="hud-mem-menu-hdr">
          <span>BELLEK & KALICI TALİMAT</span>
          <button type="button" class="hud-mem-auto-pill ${autoOn ? 'on' : ''}" onclick="toggleHudAutoMemory(event)">Oto Öğrenme: ${autoOn ? 'AÇIK' : 'KAPALI'}</button>
        </div>
        <div class="hud-mem-lbl">Kalıcı Prompt (sadece ana AI için geçerli)</div>
        <textarea id="hudMemPrompt" class="hud-mem-textarea" placeholder="Örn: Bana her zaman kısa Türkçe cevap ver. Unity 6 (URP) kullan. Kod yazarken açıklamayı kısa tut...">${_escMem(promptVal)}</textarea>
        <div class="hud-mem-actions">
          <button type="button" class="hud-mem-link" onclick="closeHudMemoryMenu(); if(typeof openSistemModal==='function') openSistemModal('memory');">Uzun Süreli Bellek →</button>
          <button type="button" class="hud-mem-save-btn" onclick="saveHudMemoryPrompt()">Kaydet</button>
        </div>
      `;
    }
    window.renderHudMemoryMenu = renderHudMemoryMenu;

    async function saveHudMemoryPrompt() {
      const ta = document.getElementById('hudMemPrompt');
      const val = ta ? ta.value.trim() : '';
      await saveSetting({ globalMemoryPrompt: val });
      syncHudMemoryBtn();
      if (typeof showToast === 'function') showToast('Kalıcı bellek promptu kaydedildi', 'ok');
    }
    window.saveHudMemoryPrompt = saveHudMemoryPrompt;

    async function addHudMemoryItem() {
      const k = (document.getElementById('hudMemQuickKey')?.value || '').trim();
      const v = (document.getElementById('hudMemQuickVal')?.value || '').trim();
      if (!k || !v) {
        if (typeof showToast === 'function') showToast('Anahtar ve değer gir', 'warn');
        return;
      }
      await fetch('/api/studio/memory/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: k, value: v, category: 'preference' })
      });
      await loadHudMemoryItems();
      renderHudMemoryMenu();
      if (typeof showToast === 'function') showToast('Belleğe eklendi', 'ok');
    }
    window.addHudMemoryItem = addHudMemoryItem;

    async function delHudMemoryItem(id, key) {
      await fetch('/api/studio/memory/delete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, key })
      });
      await loadHudMemoryItems();
      renderHudMemoryMenu();
      syncHudAgentMemoryBtn();
    }
    window.delHudMemoryItem = delHudMemoryItem;

    // --- Shared Agent Memory Popover (#hudAgentMemBtn / #hudAgentMemMenu) ---
    let _editingAgentMemId = null;

    async function syncHudAgentMemoryBtn() {
      const btn = document.getElementById('hudAgentMemBtn');
      const val = document.getElementById('hudAgentMemVal');
      const on = studioSettings.autoAgentMemory !== false;
      if (btn) {
        btn.classList.toggle('on', on);
        btn.classList.toggle('off', !on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      try {
        const r = await fetch('/api/studio/memory?_=' + Date.now());
        const d = await r.json();
        _hudMemItems = (d && d.items) || [];
      } catch {}
      if (val) val.textContent = on ? `${_hudMemItems.length}` : 'KAPALI';
    }
    window.syncHudAgentMemoryBtn = syncHudAgentMemoryBtn;

    async function onHudAgentMemoryClick(ev) {
      if (ev) ev.stopPropagation();
      const wrap = document.getElementById('hudAgentMemWrap');
      if (!wrap) return;
      const voiceWrap = document.getElementById('hudVoiceWrap');
      if (voiceWrap) voiceWrap.classList.remove('open');
      const memWrap = document.getElementById('hudMemWrap');
      if (memWrap) memWrap.classList.remove('open');
      const bWrap = document.getElementById('hudBoardsWrap');
      if (bWrap) bWrap.classList.remove('open');
      const willOpen = !wrap.classList.contains('open');
      wrap.classList.toggle('open', willOpen);
      if (willOpen) {
        _editingAgentMemId = null;
        await loadHudMemoryItems();
        syncHudAgentMemoryBtn();
        renderHudAgentMemoryMenu();
      }
    }
    window.onHudAgentMemoryClick = onHudAgentMemoryClick;

    function closeHudAgentMemoryMenu() {
      const wrap = document.getElementById('hudAgentMemWrap');
      if (wrap) wrap.classList.remove('open');
    }
    window.closeHudAgentMemoryMenu = closeHudAgentMemoryMenu;

    async function toggleHudAutoAgentMemory(ev) {
      if (ev) ev.stopPropagation();
      const next = !(studioSettings.autoAgentMemory !== false);
      await saveSetting({ autoAgentMemory: next });
      await syncHudAgentMemoryBtn();
      renderHudAgentMemoryMenu();
      if (typeof showToast === 'function') {
        showToast(next ? 'Ajan otomatik öğrenme açıldı' : 'Ajan otomatik öğrenme kapatıldı', 'ok');
      }
    }
    window.toggleHudAutoAgentMemory = toggleHudAutoAgentMemory;

    function editHudAgentMemItem(id) {
      _editingAgentMemId = id;
      renderHudAgentMemoryMenu();
      const el = document.getElementById('hudAgEditVal_' + id);
      if (el) setTimeout(() => el.focus(), 10);
    }
    window.editHudAgentMemItem = editHudAgentMemItem;

    function cancelHudAgentMemEdit() {
      _editingAgentMemId = null;
      renderHudAgentMemoryMenu();
    }
    window.cancelHudAgentMemEdit = cancelHudAgentMemEdit;

    async function saveHudAgentMemEdit(id, origCat) {
      const k = (document.getElementById('hudAgEditKey_' + id)?.value || '').trim();
      const v = (document.getElementById('hudAgEditVal_' + id)?.value || '').trim();
      if (!k || !v) {
        if (typeof showToast === 'function') showToast('Anahtar ve değer boş olamaz', 'warn');
        return;
      }
      await fetch('/api/studio/memory/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: k, value: v, category: origCat || 'fact' })
      });
      _editingAgentMemId = null;
      await loadHudMemoryItems();
      syncHudAgentMemoryBtn();
      renderHudAgentMemoryMenu();
      if (typeof showToast === 'function') showToast('Ajan belleği güncellendi', 'ok');
    }
    window.saveHudAgentMemEdit = saveHudAgentMemEdit;

    async function addHudAgentMemItem() {
      const k = (document.getElementById('hudAgQuickKey')?.value || '').trim();
      const v = (document.getElementById('hudAgQuickVal')?.value || '').trim();
      if (!k || !v) {
        if (typeof showToast === 'function') showToast('Anahtar ve değer gir', 'warn');
        return;
      }
      await fetch('/api/studio/memory/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: k, value: v, category: 'fact' })
      });
      await loadHudMemoryItems();
      syncHudAgentMemoryBtn();
      renderHudAgentMemoryMenu();
      if (typeof showToast === 'function') showToast('Ortak ajan belleğine eklendi', 'ok');
    }
    window.addHudAgentMemItem = addHudAgentMemItem;

    async function delHudAgentMemItem(id, key) {
      await fetch('/api/studio/memory/delete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, key })
      });
      await loadHudMemoryItems();
      syncHudAgentMemoryBtn();
      renderHudAgentMemoryMenu();
    }
    window.delHudAgentMemItem = delHudAgentMemItem;

    function renderHudAgentMemoryMenu() {
      const menu = document.getElementById('hudAgentMemMenu');
      if (!menu) return;
      const autoOn = studioSettings.autoAgentMemory !== false;
      const listHtml = _hudMemItems.length
        ? _hudMemItems.map((it) => {
            const src = it.source === 'auto' ? 'auto' : (it.source === 'ai' ? 'ai' : 'manual');
            const srcLbl = src === 'auto' ? 'Oto' : (src === 'ai' ? 'AI' : 'Manuel');
            if (_editingAgentMemId === it.id) {
              return `<div class="hud-mem-item">
                <div class="hud-mem-edit-box">
                  <input id="hudAgEditKey_${_escMem(it.id)}" value="${_escMem(it.key)}" placeholder="Anahtar">
                  <textarea id="hudAgEditVal_${_escMem(it.id)}" rows="2" placeholder="Değer">${_escMem(it.value)}</textarea>
                  <div style="display:flex;gap:6px;justify-content:flex-end">
                    <button type="button" class="hud-mem-item-edit" onclick="cancelHudAgentMemEdit()">Vazgeç</button>
                    <button type="button" class="hud-mem-save-btn" onclick="saveHudAgentMemEdit('${_escMem(it.id)}','${_escMem(it.category || 'fact')}')">Kaydet</button>
                  </div>
                </div>
              </div>`;
            }
            return `<div class="hud-mem-item">
              <div style="min-width:0;flex:1">
                <strong>${_escMem(it.key)}</strong><span class="hud-mem-src-badge ${src}">${srcLbl}</span>
                <div style="opacity:.86;margin-top:2px;word-break:break-word">${_escMem(it.value)}</div>
              </div>
              <div class="hud-mem-item-btns">
                <button type="button" class="hud-mem-item-edit" onclick="editHudAgentMemItem('${_escMem(it.id)}')">Düzenle</button>
                <button type="button" class="hud-mem-item-del" title="Sil" onclick="delHudAgentMemItem('${_escMem(it.id)}','${_escMem(it.key)}')">×</button>
              </div>
            </div>`;
          }).join('')
        : '<div style="font-size:11px;color:#7C8594;padding:8px 2px">Henüz ortak ajan belleği yok. Ajanlar görev tamamladıkça otomatik öğrenir veya aşağıdan ekleyebilirsin.</div>';

      menu.innerHTML = `
        <div class="hud-mem-menu-hdr">
          <span>BELLEK (${_hudMemItems.length})</span>
          <button type="button" class="hud-mem-auto-pill ${autoOn ? 'on' : ''}" onclick="toggleHudAutoAgentMemory(event)">Oto Öğrenme: ${autoOn ? 'AÇIK' : 'KAPALI'}</button>
        </div>
        <div class="hud-mem-lbl">Ana AI ve tüm ajanlar bu belleği ortak kullanır</div>
        <div class="hud-agent-mem-list">${listHtml}</div>
        <div class="hud-mem-edit-box" style="margin-top:6px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08)">
          <div class="hud-mem-lbl" style="margin:0 0 4px">Yeni Bellek / Kalıcı Talimat Ekle</div>
          <input id="hudAgQuickKey" type="text" placeholder="Başlık / Konu (örn: Oyun Motoru)" onkeydown="if(event.key==='Enter'){event.preventDefault();document.getElementById('hudAgQuickVal')?.focus();}">
          <textarea id="hudAgQuickVal" rows="2" placeholder="Hatırlanacak bilgi veya kural..." onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();addHudAgentMemItem();}"></textarea>
          <div style="display:flex;justify-content:flex-end">
            <button type="button" class="hud-mem-save-btn" onclick="addHudAgentMemItem()">+ Belleğe Ekle</button>
          </div>
        </div>
        <div class="hud-mem-actions">
          <button type="button" class="hud-mem-link" onclick="closeHudAgentMemoryMenu(); if(typeof openSistemModal==='function') openSistemModal('memory');">Uzun Süreli Bellek Ekranı →</button>
        </div>
      `;
    }
    window.renderHudAgentMemoryMenu = renderHudAgentMemoryMenu;

    async function saveSetting(patch) {
      studioSettings = { ...studioSettings, ...patch };
      try {
        const r = await fetch('/api/studio/settings', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch)
        });
        const d = await r.json();
        if (d.ok && d.settings) studioSettings = d.settings;
        if (typeof studioSettings !== 'undefined' && document.body) {
      document.body.classList.toggle('low-power', Boolean(studioSettings.lowPowerMode));
    }
    if (patch.theme || patch.bgEffect || 'lowPowerMode' in patch) applyStudioTheme(studioSettings.theme);
    if (patch.language) applyStudioLanguage(studioSettings.language);
        if (patch.defaultModel) {
          const cur = currentTabObj();
          if (cur && !(cur.messages && cur.messages.length)) {
            cur.model = patch.defaultModel;
            fetch('/api/studio/chat/clear', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'set_model', tabId: activeChatTab, model: patch.defaultModel })
            }).catch(() => {});
          }
          renderChatTabs();
        }
        const st = document.getElementById('settingsSaveMsg');
        if (st) { st.textContent = t('set_saved'); setTimeout(() => { if (st) st.textContent = ''; }, 1800); }
        if (typeof showToast === 'function') showToast(patch.language ? t('set_lang_changed') : t('set_saved_toast'), 2000, 'ok');
        if (isSettingsOpen()) renderSettings();
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Ayar kaydedilemedi: ' + (e.message || e), 3400, 'err');
      }
    }

    function isSettingsOpen() {
      return Boolean(
        document.getElementById('settingsModal')?.classList.contains('open') ||
        document.getElementById('sistemModal')?.classList.contains('open')
      );
    }

    function openSettingsModal() {
      const m = document.getElementById('settingsModal');
      if (m) m.classList.add('open');
      renderSettings();
      scanLocalModels();
      loadLocalApps();
      loadPeerMeshStatus(true);
    }
    function closeSettingsModal() {
      stopFxLoop();
      if (localAppsPollTimer) { clearInterval(localAppsPollTimer); localAppsPollTimer = null; }
      const m = document.getElementById('settingsModal');
      if (m) m.classList.remove('open');
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const spm = document.getElementById('esSkillPreviewModal');
        if (spm && spm.style.display === 'flex') { closeSkillPreview(); return; }
        const ob = document.getElementById('obModalBg');
        if (ob && ob.classList.contains('open')) { closeObModal(); return; }
        const am = document.getElementById('agentManagerModal');
        if (am && am.classList.contains('open')) { closeAgentManagerModal(); return; }
        if (bpAddMenuOpen) { bpAddMenuOpen = false; renderWorkspaceBlueprint(); return; }
        const ep = document.getElementById('edgePop');
        if (ep && ep.classList.contains('open')) { ep.classList.remove('open'); if (typeof dockPost === 'function') dockPost('dock:collapse'); return; }
        closeSettingsModal();
      }
    });

    let settingsApiRoute = 'list'; // 'list' | 'provider:<id>' | 'custom'
    let settingsApiQuery = '';
    let settingsApiModelQuery = '';
    let studioDiscoveredProviders = null;
    let obTestResults = {};

    function closeObDefMenu() {
      document.getElementById('obDefMenu')?.classList.remove('open');
    }
    function toggleObDefMenu() {
      const m = document.getElementById('obDefMenu');
      if (m) m.classList.toggle('open');
    }
    function toggleObDefGroup(gid) {
      const sub = document.getElementById('obDefSub_' + gid);
      const btn = document.querySelector(`.ob-def-grp-btn[data-grp="${gid}"]`);
      if (!sub) return;
      const opening = !sub.classList.contains('open');
      sub.classList.toggle('open', opening);
      if (btn) {
        btn.classList.toggle('expanded', opening);
        const c = btn.querySelector('.ob-def-caret');
        if (c) c.textContent = opening ? '▾' : '▸';
      }
    }
    function selectObDefaultModel(mid) {
      closeObDefMenu();
      saveSetting({ defaultModel: mid }).then(() => renderSettings());
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ['modelMenu', 'settingsModelMenu', 'slashMenu'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.classList.remove('open');
        });
        openSubFamKey = null;
        syncMenuBtnGlows();
      }
    });
    window.addEventListener('click', (e) => {
      const w = document.getElementById('obDefWrap');
      if (w && !w.contains(e.target)) closeObDefMenu();
    });

    function closeObModal() {
      const bg = document.getElementById('obModalBg');
      if (bg) bg.classList.remove('open');
    }

    function obProviderIconHtml(p) {
      if (p.icon === 'gemini' || p.icon === 'claude') return iconSvg(p.icon);
      if (p.id === 'freellmapi') return iconSvg('router');
      if (p.id === 'groq') return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
      if (p.id === 'local') return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><line x1="8" y1="20" x2="16" y2="20"/><line x1="12" y1="16" x2="12" y2="20"/></svg>`;
      const map = { openai: '◎', openrouter: '⇄', deepseek: '◈', xai: '𝕏', mistral: 'Ⓜ' };
      return map[p.id] || iconSvg(p.icon || 'fallback');
    }

    function getProviderKeySlots(pid) {
      if (pid === 'gemini-api') {
        return [
          (studioSettings.geminiApiKey || '').trim(),
          (studioSettings.geminiApiKey2 || '').trim(),
          (studioSettings.geminiApiKey3 || '').trim(),
        ].filter(Boolean);
      }
      const pk = (studioSettings.providerKeys && typeof studioSettings.providerKeys === 'object') ? studioSettings.providerKeys : {};
      const pe = (studioSettings.providerKeysExtra && typeof studioSettings.providerKeysExtra === 'object') ? studioSettings.providerKeysExtra : {};
      const arr = [(pk[pid] || '').trim()];
      if (Array.isArray(pe[pid])) arr.push(...pe[pid].slice(0, 2).map(x => String(x || '').trim()));
      return arr.filter(Boolean).slice(0, 3);
    }

    function getBuiltInProvidersMeta() {
      const kCount = getProviderKeySlots('gemini-api').length;
      const furl = (studioSettings.freellmUrl || 'http://127.0.0.1:3001/v1/chat/completions').trim();
      const locCount = Array.isArray(localDetectedModels) ? localDetectedModels.length : 0;
      const locOn = locCount > 0;
      const pk = (studioSettings.providerKeys && typeof studioSettings.providerKeys === 'object') ? studioSettings.providerKeys : {};
      const hasPk = (id) => getProviderKeySlots(id).length > 0;
      return [
        {
          id: 'gemini-api',
          name: 'Google AI Studio (Gemini API)',
          icon: 'gemini',
          connected: kCount > 0,
          summary: kCount > 0 ? `${kCount} API Key kayıtlı • Resmi Gemini API` : 'API key eklenmemiş',
          badge: kCount > 0 ? { cls: 'ok', text: 'Hazır' } : { cls: 'muted', text: 'Key yok' },
          models: [
            { id: 'gemini-api/gemini-3.5-flash', name: 'Gemini 3.5 Flash' },
            { id: 'gemini-api/gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro' },
            { id: 'gemini-api/gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite' }
          ]
        },
        {
          id: 'openai',
          name: 'OpenAI',
          icon: 'fallback',
          connected: hasPk('openai'),
          summary: hasPk('openai') ? 'API Key kayıtlı • api.openai.com/v1' : 'GPT-4o, GPT-4.1, o4-mini • API key ekle',
          badge: hasPk('openai') ? { cls: 'ok', text: 'Key kayıtlı' } : { cls: 'muted', text: 'Key yok' },
          models: [
            { id: 'provider/openai/gpt-4o', name: 'GPT-4o' },
            { id: 'provider/openai/gpt-4.1', name: 'GPT-4.1' },
            { id: 'provider/openai/o4-mini', name: 'o4-mini' }
          ]
        },
        {
          id: 'anthropic',
          name: 'Anthropic (Claude)',
          icon: 'claude',
          connected: hasPk('anthropic'),
          summary: hasPk('anthropic') ? 'API Key kayıtlı • api.anthropic.com/v1' : 'Claude Sonnet 4.5, Opus 4.5, Haiku 4.5 • API key ekle',
          badge: hasPk('anthropic') ? { cls: 'ok', text: 'Key kayıtlı' } : { cls: 'muted', text: 'Key yok' },
          models: [
            { id: 'provider/anthropic/claude-sonnet-4-5', name: 'Claude Sonnet 4.5' },
            { id: 'provider/anthropic/claude-opus-4-5', name: 'Claude Opus 4.5' },
            { id: 'provider/anthropic/claude-haiku-4-5', name: 'Claude Haiku 4.5' }
          ]
        },
        {
          id: 'openrouter',
          name: 'OpenRouter',
          icon: 'fallback',
          connected: hasPk('openrouter'),
          summary: hasPk('openrouter') ? 'API Key kayıtlı • openrouter.ai/api/v1' : 'Tek API ile 100+ model (Claude, DeepSeek, Llama...)',
          badge: hasPk('openrouter') ? { cls: 'ok', text: 'Key kayıtlı' } : { cls: 'muted', text: 'Key yok' },
          models: [
            { id: 'provider/openrouter/openrouter/auto', name: 'OpenRouter Auto' },
            { id: 'provider/openrouter/anthropic/claude-sonnet-4.5', name: 'Claude Sonnet 4.5' },
            { id: 'provider/openrouter/deepseek/deepseek-r1', name: 'DeepSeek R1' }
          ]
        },
        {
          id: 'deepseek',
          name: 'DeepSeek',
          icon: 'fallback',
          connected: hasPk('deepseek'),
          summary: hasPk('deepseek') ? 'API Key kayıtlı • api.deepseek.com/v1' : 'DeepSeek Chat & Reasoner (R1) • API key ekle',
          badge: hasPk('deepseek') ? { cls: 'ok', text: 'Key kayıtlı' } : { cls: 'muted', text: 'Key yok' },
          models: [
            { id: 'provider/deepseek/deepseek-chat', name: 'DeepSeek Chat (V3)' },
            { id: 'provider/deepseek/deepseek-reasoner', name: 'DeepSeek Reasoner (R1)' }
          ]
        },
        {
          id: 'groq',
          name: 'Groq',
          icon: 'fallback',
          connected: hasPk('groq'),
          summary: hasPk('groq') ? 'API Key kayıtlı • api.groq.com/openai/v1' : 'Ultra hızlı Llama 3.3 70B & Qwen • API key ekle',
          badge: hasPk('groq') ? { cls: 'ok', text: 'Key kayıtlı' } : { cls: 'muted', text: 'Key yok' },
          models: [
            { id: 'provider/groq/llama-3.3-70b-versatile', name: 'Llama 3.3 70B' },
            { id: 'provider/groq/qwen-qwq-32b', name: 'Qwen QwQ 32B' },
            { id: 'provider/groq/mixtral-8x7b-32768', name: 'Mixtral 8x7B' }
          ]
        },
        {
          id: 'xai',
          name: 'xAI (Grok)',
          icon: 'fallback',
          connected: hasPk('xai'),
          summary: hasPk('xai') ? 'API Key kayıtlı • api.x.ai/v1' : 'Grok 3 & Grok 3 Mini • API key ekle',
          badge: hasPk('xai') ? { cls: 'ok', text: 'Key kayıtlı' } : { cls: 'muted', text: 'Key yok' },
          models: [
            { id: 'provider/xai/grok-3', name: 'Grok 3' },
            { id: 'provider/xai/grok-3-mini', name: 'Grok 3 Mini' }
          ]
        },
        {
          id: 'mistral',
          name: 'Mistral AI',
          icon: 'fallback',
          connected: hasPk('mistral'),
          summary: hasPk('mistral') ? 'API Key kayıtlı • api.mistral.ai/v1' : 'Mistral Large & Codestral • API key ekle',
          badge: hasPk('mistral') ? { cls: 'ok', text: 'Key kayıtlı' } : { cls: 'muted', text: 'Key yok' },
          models: [
            { id: 'provider/mistral/mistral-large-latest', name: 'Mistral Large' },
            { id: 'provider/mistral/codestral-latest', name: 'Codestral' }
          ]
        },
        {
          id: 'freellmapi',
          name: 'FreeLLMAPI (:3001)',
          icon: 'fallback',
          connected: !!(usageData?.freellm?.online || window.lastServicesState?.freellmapi?.running),
          summary: (usageData?.freellm?.online || window.lastServicesState?.freellmapi?.running)
            ? `${furl.replace(/\/chat\/completions$/, '')}${(studioSettings.freellmApiKey || '').trim() ? ' · Key kayıtlı' : ''}`
            : 'Yerel FreeLLMAPI sunucusu çalışmıyor',
          badge: (usageData?.freellm?.online || window.lastServicesState?.freellmapi?.running)
            ? { cls: 'ok', text: 'Çalışıyor' }
            : { cls: 'muted', text: 'Kapalı' },
          models: [
            { id: 'freellmapi/auto', name: 'Auto (Akıllı Seçim)' },
            { id: 'freellmapi/claude-opus-4-5', name: 'Claude Opus 4.5' },
            { id: 'freellmapi/claude-sonnet-4-5', name: 'Claude Sonnet 4.5' },
            { id: 'freellmapi/claude-haiku-4-5', name: 'Claude Haiku 4.5' },
            { id: 'freellmapi/nemotron-3-ultra-550b', name: 'Nemotron 3 Ultra 550B' },
            { id: 'freellmapi/qwen3.5-397b', name: 'Qwen 3.5 397B' },
            { id: 'freellmapi/gpt-oss-120b', name: 'GPT-OSS 120B' },
            { id: 'freellmapi/agnes-3.0-flash', name: 'Agnes 3.0 Flash' },
            { id: 'freellmapi/fusion', name: 'Fusion' }
          ]
        },
        {
          id: 'local',
          name: 'Yerel AI (Ollama / LM Studio)',
          icon: 'fallback',
          connected: locOn,
          summary: locCount > 0
            ? `${locCount} yerel model algılandı • ${studioSettings.localAiUrl || ''}`
            : (studioSettings.localAiUrl ? `Son URL kapalı: ${studioSettings.localAiUrl}` : 'Ollama (:11434) veya LM Studio (:1234)'),
          badge: locCount > 0 ? { cls: 'ok', text: `${locCount} Model` } : { cls: 'muted', text: 'Kapalı' },
          models: (Array.isArray(localDetectedModels) ? localDetectedModels : []).map(m => ({ id: 'local/' + m.name, name: `${m.provider} • ${m.name}` }))
        }
      ];
    }

    function renderApiSettingsPanel() {
      const cps = Array.isArray(studioSettings.customProviders) ? studioSettings.customProviders : [];
      const builtIns = getBuiltInProvidersMeta();
      const hiddenSet = new Set(Array.isArray(studioSettings.hiddenModels) ? studioSettings.hiddenModels : []);

      if (settingsApiRoute === 'list') {
        const aq = settingsApiQuery.trim().toLowerCase();
        const matchQ = (txt) => !aq || txt.toLowerCase().includes(aq);
        const connected = builtIns.filter(p => p.connected && matchQ(p.name + ' ' + p.summary));
        const others = builtIns.filter(p => !p.connected && matchQ(p.name + ' ' + p.summary));
        const cpNames = cps.map(c => c.name || c.id).join(', ');
        const cpTotalModels = cps.reduce((sum, c) => sum + (Array.isArray(c.models) ? c.models.length : 0), 0);
        const cpBadgeCls = !cps.length ? 'muted' : (cpTotalModels > 0 ? 'ok' : 'warn');
        const cpBadgeTxt = !cps.length ? 'Eklenmedi' : `${cps.length} uç nokta · ${cpTotalModels} model`;
        const customRow = `
          <button class="ob-nav-row" onclick="settingsApiRoute='custom';renderSettings()">
            <div class="ob-nav-left">
              <div class="ob-ico-box" data-prov="custom">⚙</div>
              <div>
                <div class="ob-nav-title">Özel Sağlayıcılar (Custom Provider)</div>
                <div class="ob-nav-sub">${cps.length ? esc(cpNames) : 'Kendi OpenAI-uyumlu uç noktan (OpenRouter, DeepSeek, Groq...)'}</div>
              </div>
            </div>
            <div class="ob-nav-right">
              <span class="ob-badge ${cpBadgeCls}">${cpBadgeTxt}</span>
              <span style="color:var(--muted);font-size:16px">›</span>
            </div>
          </button>`;

        const defGroups = [
          ...builtIns.filter(p => p.models && p.models.length).map(p => ({
            id: p.id, name: p.name.replace(/\s*\(.*?\)\s*/g, '').trim() || p.name, models: p.models
          })),
          ...cps.filter(cp => Array.isArray(cp.models) && cp.models.length).map(cp => ({
            id: 'custom_' + cp.id,
            name: cp.name || cp.id,
            models: cp.models.map(m => {
              const mid = typeof m === 'string' ? m : m.id;
              const mname = (typeof m === 'object' && m.name) ? m.name : mid;
              return { id: `custom/${cp.id}/${mid}`, name: mname };
            })
          }))
        ];
        const curDef = studioSettings.defaultModel || 'gemini-api/gemini-3.5-flash';
        const curDefMeta = resolveModelMeta(curDef);
        const curDefLabel = `${curDefMeta.fam.name} • ${curDefMeta.variant.label || curDef}`;
        return `
          <div class="ob-card" style="padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;overflow:visible">
            <div>
              <div class="settings-row-lbl">Yeni sohbetler için varsayılan</div>
              <div class="settings-row-desc">MetaNova ve yeni sekmeler bu sağlayıcı/model ile başlar.</div>
            </div>
            <div class="ob-def-wrap" id="obDefWrap">
              <button type="button" class="cselect-btn" style="max-width:250px" onclick="event.stopPropagation();toggleObDefMenu()">
                <span class="cselect-lbl">${esc(curDefLabel)}</span>
                <svg class="cselect-caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6l4 4 4-4"/></svg>
              </button>
              <div class="ob-def-menu" id="obDefMenu" onclick="event.stopPropagation()">
                ${defGroups.map(g => {
                  const hasCur = g.models.some(m => m.id === curDef);
                  return `
                    <div>
                      <button type="button" class="ob-def-grp-btn" data-grp="${esc(g.id)}" onclick="toggleObDefGroup('${esc(g.id)}')">
                        <span>${esc(g.name)}</span>
                        <span style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--muted)">
                          ${hasCur ? '<span style="color:var(--cyan)">●</span>' : ''}
                          <span class="ob-def-caret">▸</span>
                        </span>
                      </button>
                      <div class="ob-def-sub" id="obDefSub_${esc(g.id)}">
                        ${g.models.map(m => `
                          <button type="button" class="ob-def-opt ${m.id === curDef ? 'active' : ''}" onclick="selectObDefaultModel('${esc(m.id)}')">
                            <span>${esc(m.name)}</span>
                            ${m.id === curDef ? '<span>✓</span>' : ''}
                          </button>`).join('')}
                      </div>
                    </div>`;
                }).join('')}
              </div>
            </div>
          </div>
          <div class="ob-sec-hdr">
            <span class="ob-sec-lbl">Bağlı Sağlayıcılar</span>
            <input class="settings-search" data-sf="api" style="width:190px;margin:0;padding:5px 10px" placeholder="Sağlayıcı ara..." value="${esc(settingsApiQuery)}" oninput="_keepSearchFocus(this,'[data-sf=api]',v=>{settingsApiQuery=v},renderSettings)">
          </div>
          <div class="ob-card">
            ${connected.map(p => `
              <button class="ob-nav-row" onclick="settingsApiModelQuery='';settingsApiRoute='provider:${p.id}';renderSettings()">
                <div class="ob-nav-left">
                  <div class="ob-ico-box" data-prov="${esc(p.id)}">${obProviderIconHtml(p)}</div>
                  <div>
                    <div class="ob-nav-title">${esc(p.name)}</div>
                    <div class="ob-nav-sub">${esc(p.summary)}</div>
                  </div>
                </div>
                <div class="ob-nav-right">
                  <span class="ob-badge ${p.badge.cls}">${esc(p.badge.text)}</span>
                  <span style="color:var(--muted);font-size:16px">›</span>
                </div>
              </button>`).join('')}
            ${cps.length && matchQ('özel sağlayıcı custom provider ' + cpNames) ? customRow : ''}
            ${(!connected.length && !cps.length) ? `<div style="padding:14px;font-size:12px;color:var(--muted)">Eşleşen bağlı sağlayıcı yok.</div>` : ''}
          </div>
          <div class="ob-sec-hdr"><span class="ob-sec-lbl">Diğer Sağlayıcılar</span></div>
          <div class="ob-card">
            ${others.map(p => `
              <button class="ob-nav-row" onclick="settingsApiModelQuery='';settingsApiRoute='provider:${p.id}';renderSettings()">
                <div class="ob-nav-left">
                  <div class="ob-ico-box" data-prov="${esc(p.id)}">${obProviderIconHtml(p)}</div>
                  <div>
                    <div class="ob-nav-title">${esc(p.name)}</div>
                    <div class="ob-nav-sub">${esc(p.summary)}</div>
                  </div>
                </div>
                <div class="ob-nav-right">
                  <span class="ob-badge ${p.badge.cls}">${esc(p.badge.text)}</span>
                  <span style="color:var(--muted);font-size:16px">›</span>
                </div>
              </button>`).join('')}
            ${!cps.length ? customRow : ''}
          </div>
        `;
      }

      if (settingsApiRoute === 'custom') {
        return `
          <div class="ob-detail-hdr">
            <div style="display:flex;align-items:center;gap:10px">
              <div class="ob-ico-box" data-prov="custom"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></div>
              <div>
                <div style="font-size:14px;font-weight:700;color:var(--text)">Özel Sağlayıcılar</div>
                <div style="font-size:11.5px;color:var(--muted);display:flex;align-items:center;gap:6px">
                  <span class="ob-dot ${cps.length ? 'ok' : 'muted'}"></span>
                  <span>${cps.length ? cps.length + ' uç nokta kayıtlı' : 'Bağlı değil'} • OpenAI-uyumlu API</span>
                </div>
              </div>
            </div>
            <div style="display:flex;gap:6px">
              <button class="btn-prim" style="padding:6px 12px;font-size:12px" onclick="openCustomPresetDialog()">+ Ekle</button>
            </div>
          </div>
          <div class="ob-sec-hdr"><span class="ob-sec-lbl">Uç Noktalar (Endpoints)</span></div>
          <div class="ob-card">
            ${cps.length ? cps.map(cp => {
              const mCount = Array.isArray(cp.models) ? cp.models.length : 0;
              const hasK = !!(cp.apiKey || cp.secret);
              const tRes = obTestResults['custom:' + cp.id];
              return `
                <div class="ob-nav-row" style="cursor:default">
                  <div class="ob-nav-left">
                    <div class="ob-ico-box">🔌</div>
                    <div>
                      <div class="ob-nav-title">${esc(cp.name || cp.id)} <span style="font-size:11px;color:var(--muted);font-weight:400">(${esc(cp.id)})</span></div>
                      <div class="ob-nav-sub">${esc(cp.baseUrl || '')} · ${mCount} model${hasK ? ' · API key kayıtlı' : ''}</div>
                      ${tRes ? `<div style="font-size:11px;margin-top:3px;color:${tRes.ok ? '#34D399' : '#FCA5A5'}">${esc(tRes.msg)}</div>` : ''}
                    </div>
                  </div>
                  <div class="ob-nav-right">
                    <button class="btn-ghost" style="padding:4px 9px;font-size:11px" onclick="testCustomProviderRow('${esc(cp.id)}')">Test Et</button>
                    <button class="btn-ghost" style="padding:4px 9px;font-size:11px" onclick="openCustomProviderDialog('${esc(cp.id)}')">Düzenle</button>
                    <button class="btn-ghost" style="padding:4px 9px;font-size:11px;border-color:rgba(248,113,113,0.35);color:#FCA5A5" onclick="confirmDeleteCustomProvider('${esc(cp.id)}','${esc(cp.name || cp.id)}')">Sil</button>
                  </div>
                </div>`;
            }).join('') : `
              <div style="padding:20px;text-align:center;color:var(--muted);font-size:12.5px">
                Henüz özel sağlayıcı eklenmemiş. Sağ üstten <b>+ Ekle</b> butonuna basarak Ollama, LM Studio, OpenRouter, DeepSeek veya kendi OpenAI-uyumlu API'ni ekleyebilirsin.
              </div>`}
          </div>
        `;
      }

      if (settingsApiRoute.startsWith('provider:')) {
        const pid = settingsApiRoute.slice('provider:'.length);
        const p = builtIns.find(x => x.id === pid) || builtIns[0];
        const mq = settingsApiModelQuery.trim().toLowerCase();
        const shownModels = p.models.filter(m => !hiddenSet.has(m.id)).length;
        const filteredModels = p.models.filter(m => !mq || (m.name + ' ' + m.id).toLowerCase().includes(mq));
        const tRes = obTestResults['prov:' + p.id];
        return `
          <div class="ob-detail-hdr">
            <div style="display:flex;align-items:center;gap:10px">
              <div class="ob-ico-box" data-prov="${esc(p.id)}">${obProviderIconHtml(p)}</div>
              <div>
                <div style="font-size:14px;font-weight:700;color:var(--text)">${esc(p.name)}</div>
                <div style="font-size:11.5px;color:var(--muted);display:flex;align-items:center;gap:6px">
                  <span class="ob-dot ${p.connected ? 'ok' : 'muted'}"></span>
                  <span>${p.connected ? 'Bağlı' : 'Bağlı değil'} • ${esc(p.summary)}</span>
                </div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              ${p.id === 'freellmapi' ? `<button type="button" class="btn-prim" style="font-size:11.5px;padding:6px 12px" onclick="toggleService('freellmapi').then(()=>renderSettings())">${(window.lastServicesState?.freellmapi) ? '■ Kapat' : '▶ Başlat'}</button>` : ''}
              <button class="btn-ghost" style="font-size:11.5px" onclick="testBuiltInProvider('${esc(p.id)}')">Bağlantıyı Test Et</button>
            </div>
          </div>
          ${tRes ? `<div style="margin-bottom:10px;padding:8px 12px;border-radius:9px;font-size:12px;background:${tRes.ok ? 'rgba(52,211,153,0.1)' : 'rgba(248,113,113,0.1)'};border:1px solid ${tRes.ok ? 'rgba(52,211,153,0.3)' : 'rgba(248,113,113,0.3)'};color:${tRes.ok ? '#34D399' : '#FCA5A5'}">${esc(tRes.msg)}</div>` : ''}
          <div class="ob-sec-hdr"><span class="ob-sec-lbl">API Anahtarı & Bağlantı</span></div>
          <div class="ob-card">
            ${(p.id !== 'freellmapi' && p.id !== 'local') ? (() => {
              const slots = p.id === 'gemini-api'
                ? [(studioSettings.geminiApiKey || '').trim(), (studioSettings.geminiApiKey2 || '').trim(), (studioSettings.geminiApiKey3 || '').trim()]
                : (() => {
                    const pk = (studioSettings.providerKeys && typeof studioSettings.providerKeys === 'object') ? studioSettings.providerKeys : {};
                    const pe = (studioSettings.providerKeysExtra && typeof studioSettings.providerKeysExtra === 'object') ? studioSettings.providerKeysExtra : {};
                    const eArr = Array.isArray(pe[p.id]) ? pe[p.id] : [];
                    return [(pk[p.id] || '').trim(), String(eArr[0] || '').trim(), String(eArr[1] || '').trim()];
                  })();
              const keyUrlMap = {
                'gemini-api': 'https://aistudio.google.com/apikey',
                'openai': 'https://platform.openai.com/api-keys',
                'anthropic': 'https://console.anthropic.com/settings/keys',
                'openrouter': 'https://openrouter.ai/keys',
                'deepseek': 'https://platform.deepseek.com/api_keys',
                'groq': 'https://console.groq.com/keys',
                'xai': 'https://console.x.ai/',
                'mistral': 'https://console.mistral.ai/api-keys/'
              };
              const getKeyUrl = keyUrlMap[p.id] || '';
              return slots.map((val, idx) => {
                const subTxt = val
                  ? (idx === 0 ? 'Birincil API Key (aktif)' : `Yedek API Key ${idx + 1} (kota dolunca devreye girer)`)
                  : (idx === 0 ? 'Birincil API Key eklenmedi' : `Yedek API Key ${idx + 1} (opsiyonel)`);
                return `
                  <div class="ob-nav-row" style="cursor:default">
                    <div>
                      <div class="ob-nav-title">Key ${idx + 1} · ${val ? 'Kayıtlı' : 'Boş'}</div>
                      <div class="ob-nav-sub">${subTxt}</div>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px">
                      ${getKeyUrl ? `<button type="button" class="btn-ghost" style="padding:6px 10px;font-size:11.5px;border-color:color-mix(in srgb,var(--cyan) 45%,transparent);color:var(--cyan)" onclick="window.open('${getKeyUrl}','_blank','noopener')" title="Resmi API Key alma sayfasını aç">↗ Key Al</button>` : ''}
                      <button class="${val ? 'btn-ghost' : 'btn-prim'}" style="${val ? '' : 'padding:6px 12px;font-size:11.5px'}" onclick="openObKeyDialog('${esc(p.id)}', ${idx})">${val ? `Key ${idx + 1} Değiştir` : `+ Key ${idx + 1} Ekle`}</button>
                    </div>
                  </div>`;
              }).join('');
            })() : p.id === 'freellmapi' ? `
              <div class="ob-nav-row" style="cursor:default">
                <div>
                  <div class="ob-nav-title">FreeLLMAPI Sunucu & API Key</div>
                  <div class="ob-nav-sub">${esc(studioSettings.freellmUrl || 'http://127.0.0.1:3001/v1/chat/completions')}</div>
                </div>
                <button class="btn-ghost" onclick="openObKeyDialog('freellmapi')">${(studioSettings.freellmApiKey || '').trim() ? 'Key / URL Düzenle' : 'Key / URL Ayarla'}</button>
              </div>
            ` : p.id === 'local' ? `
              <div class="ob-nav-row" style="cursor:default">
                <div>
                  <div class="ob-nav-title">Yerel Sunucu Aktif</div>
                  <div class="ob-nav-sub">Ollama (:11434) veya LM Studio (:1234) sunucusunu aktif et.</div>
                </div>
                <button class="sw ${studioSettings.localAiEnabled ? 'on' : ''}" onclick="saveSetting({localAiEnabled:!studioSettings.localAiEnabled}).then(()=>refreshStudioModels())"></button>
              </div>
              <div class="ob-nav-row" style="cursor:default">
                <div>
                  <div class="ob-nav-title">Sunucu Adresi & Model</div>
                  <div class="ob-nav-sub">${localDetectedModels && localDetectedModels.length ? `${localDetectedModels.length} yerel model algılandı` : 'Sunucu açık değilse elle model adı girip Bağlan’a bas.'}</div>
                </div>
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                  <input id="localUrlInp" class="mini-select" style="width:185px" value="${esc(studioSettings.localAiUrl || 'http://127.0.0.1:11434/v1')}">
                  ${localDetectedModels && localDetectedModels.length ? `
                    <select class="mini-select" style="max-width:185px" onchange="const opt=this.options[this.selectedIndex];saveSetting({localAiEnabled:true,localAiModel:this.value,localAiUrl:opt.dataset.url||studioSettings.localAiUrl}).then(()=>refreshStudioModels())">
                      <option value="">-- Model Seç --</option>
                      ${localDetectedModels.map(lm => `<option value="${esc(lm.name)}" data-url="${esc(lm.url)}" ${studioSettings.localAiModel === lm.name ? 'selected' : ''}>${esc(lm.provider)} • ${esc(lm.name)}</option>`).join('')}
                    </select>
                  ` : `
                    <input id="localModInp" class="mini-select" style="width:130px" placeholder="qwen2.5:14b" value="${esc(studioSettings.localAiModel || '')}">
                    <button class="btn-ghost" onclick="saveSetting({localAiUrl:document.getElementById('localUrlInp').value,localAiModel:document.getElementById('localModInp').value}).then(()=>refreshStudioModels())">Bağlan</button>
                  `}
                  <button class="btn-ghost" onclick="scanLocalModels().then(()=>renderSettings())">↻ Tara</button>
                </div>
              </div>
            ` : `
              <div class="ob-nav-row" style="cursor:default">
                <div>
                  <div class="ob-nav-title">${((studioSettings.providerKeys || {})[p.id] || '').trim() ? 'API Key kayıtlı' : 'API Key yok'}</div>
                  <div class="ob-nav-sub">${esc(p.name)} resmi API anahtarını ekle veya güncelle.</div>
                </div>
                <button class="btn-ghost" onclick="openObKeyDialog('${esc(p.id)}')">${((studioSettings.providerKeys || {})[p.id] || '').trim() ? 'Key Değiştir' : 'Key Ekle'}</button>
              </div>
            `}
          </div>
          <div class="ob-sec-hdr">
            <span class="ob-sec-lbl">Modeller (${shownModels} / ${p.models.length} seçicide aktif)</span>
            <div style="display:flex;gap:6px;align-items:center">
              <button class="btn-ghost" style="padding:3px 8px;font-size:11px" onclick="setProviderModelsVisibility('${esc(p.id)}', true)">Tümünü Göster</button>
              <button class="btn-ghost" style="padding:3px 8px;font-size:11px" onclick="setProviderModelsVisibility('${esc(p.id)}', false)">Gizle</button>
              <input class="settings-search" data-sf="apimodel" style="width:150px;margin:0;padding:4px 9px" placeholder="Model ara..." value="${esc(settingsApiModelQuery)}" oninput="_keepSearchFocus(this,'[data-sf=apimodel]',v=>{settingsApiModelQuery=v},renderSettings)">
            </div>
          </div>
          <div class="ob-card">
            ${filteredModels.length ? filteredModels.map(m => {
              const isShown = !hiddenSet.has(m.id);
              return `
                <div class="ob-nav-row" style="cursor:default;padding:9px 14px">
                  <div>
                    <div class="ob-nav-title" style="font-size:12.5px">${esc(m.name)}</div>
                    <div class="ob-nav-sub" style="font-family:ui-monospace,Consolas,monospace;font-size:11px">${esc(m.id)}</div>
                  </div>
                  <button class="sw ${isShown ? 'on' : ''}" onclick="toggleModelVisibility('${esc(m.id)}')"></button>
                </div>`;
            }).join('') : `<div style="padding:14px;font-size:12px;color:var(--muted)">Model bulunamadı.</div>`}
          </div>
        `;
      }
      return '';
    }

    function toggleModelVisibility(mid) {
      const cur = new Set(Array.isArray(studioSettings.hiddenModels) ? studioSettings.hiddenModels : []);
      if (cur.has(mid)) cur.delete(mid); else cur.add(mid);
      saveSetting({ hiddenModels: Array.from(cur) }).then(() => renderSettings());
    }
    function setProviderModelsVisibility(pid, show) {
      const p = getBuiltInProvidersMeta().find(x => x.id === pid);
      if (!p) return;
      const cur = new Set(Array.isArray(studioSettings.hiddenModels) ? studioSettings.hiddenModels : []);
      p.models.forEach(m => { if (show) cur.delete(m.id); else cur.add(m.id); });
      saveSetting({ hiddenModels: Array.from(cur) }).then(() => renderSettings());
    }

    function openObKeyDialog(which, slotIdx = 0) {
      const box = document.getElementById('obModalBox');
      const bg = document.getElementById('obModalBg');
      if (!box || !bg) return;
      const isFree = which === 'freellmapi';
      const pMeta = getBuiltInProvidersMeta().find(x => x.id === which);
      const pk = (studioSettings.providerKeys && typeof studioSettings.providerKeys === 'object') ? studioSettings.providerKeys : {};
      const pe = (studioSettings.providerKeysExtra && typeof studioSettings.providerKeysExtra === 'object') ? studioSettings.providerKeysExtra : {};
      const slotNum = Math.max(1, Math.min(3, Number(slotIdx) + 1));
      const title = isFree
        ? 'FreeLLMAPI Ayarları'
        : `${pMeta ? pMeta.name : which} — API Key ${slotNum}`;
      let curKey = '';
      if (isFree) curKey = studioSettings.freellmApiKey || '';
      else if (which === 'gemini-api') {
        curKey = slotNum === 1 ? (studioSettings.geminiApiKey || '') : slotNum === 2 ? (studioSettings.geminiApiKey2 || '') : (studioSettings.geminiApiKey3 || '');
      } else {
        const extra = Array.isArray(pe[which]) ? pe[which] : [];
        curKey = slotNum === 1 ? (pk[which] || '') : (extra[slotNum - 2] || '');
      }
      const curUrl = studioSettings.freellmUrl || 'http://127.0.0.1:3001/v1/chat/completions';
      box.innerHTML = `
        <div class="ob-modal-hdr">
          <div style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:700">
            <span class="ob-dot ${curKey.trim() ? 'ok' : 'muted'}"></span>
            <span>${esc(title)}</span>
          </div>
          <button class="win-btn close" onclick="closeObModal()">✕</button>
        </div>
        <div class="ob-modal-body">
          <div style="font-size:12px;color:var(--muted)">${curKey.trim() ? 'Key kayıtlı. Değiştirmek için yenisini yapıştır veya kaldır.' : 'API anahtarını yapıştır (en fazla 3 adet key tanımlanabilir).'}</div>
          ${isFree ? `
            <div class="ob-field">
              <label>Base URL</label>
              <input id="obKeyUrlInp" class="ob-inp" value="${esc(curUrl)}" placeholder="http://127.0.0.1:3001/v1/chat/completions">
            </div>` : ''}
          <div class="ob-field">
            <label>API Key ${isFree ? '' : slotNum}</label>
            <div class="ob-key-wrap">
              <input id="obKeyValInp" type="password" autocomplete="off" spellcheck="false" placeholder="${isFree ? 'Opsiyonel API Key' : (which === 'gemini-api' ? 'AIza...' : 'sk-...')}" value="${esc(curKey)}">
              <button type="button" class="ob-eye-btn" onclick="const i=document.getElementById('obKeyValInp');i.type=i.type==='password'?'text':'password'" title="Göster / Gizle">👁</button>
            </div>
          </div>
        </div>
        <div class="ob-modal-foot">
          <div>
            ${curKey.trim() ? `<button class="btn-ghost" style="border-color:rgba(248,113,113,0.4);color:#FCA5A5" onclick="saveObKeyDialog('${esc(which)}', true, ${slotIdx})">Key'i Kaldır</button>` : ''}
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn-ghost" onclick="closeObModal()">İptal</button>
            <button class="btn-prim" onclick="saveObKeyDialog('${esc(which)}', false, ${slotIdx})">Kaydet</button>
          </div>
        </div>`;
      bg.classList.add('open');
      setTimeout(() => document.getElementById('obKeyValInp')?.focus(), 50);
    }

    async function saveObKeyDialog(which, remove, slotIdx = 0) {
      const val = remove ? '' : (document.getElementById('obKeyValInp')?.value || '').trim();
      const slotNum = Math.max(1, Math.min(3, Number(slotIdx) + 1));
      const patch = {};
      if (which === 'gemini-api') {
        if (slotNum === 1) patch.geminiApiKey = val;
        else if (slotNum === 2) patch.geminiApiKey2 = val;
        else patch.geminiApiKey3 = val;
      } else if (which === 'freellmapi') {
        patch.freellmApiKey = val;
        const u = (document.getElementById('obKeyUrlInp')?.value || '').trim();
        if (u) patch.freellmUrl = u;
      } else {
        const nextPk = { ...((studioSettings.providerKeys && typeof studioSettings.providerKeys === 'object') ? studioSettings.providerKeys : {}) };
        const nextPe = { ...((studioSettings.providerKeysExtra && typeof studioSettings.providerKeysExtra === 'object') ? studioSettings.providerKeysExtra : {}) };
        const extra = Array.isArray(nextPe[which]) ? [...nextPe[which]] : ['', ''];
        while (extra.length < 2) extra.push('');
        if (slotNum === 1) {
          if (val) nextPk[which] = val;
          else delete nextPk[which];
        } else {
          extra[slotNum - 2] = val;
          const cleaned = extra.filter(Boolean).slice(0, 2);
          if (cleaned.length) nextPe[which] = cleaned;
          else delete nextPe[which];
        }
        patch.providerKeys = nextPk;
        patch.providerKeysExtra = nextPe;
      }
      await saveSetting(patch);
      await refreshStudioModels();
      closeObModal();
      renderSettings();
    }

    async function testBuiltInProvider(pid) {
      obTestResults['prov:' + pid] = { ok: true, msg: 'Test ediliyor...' };
      renderSettings();
      try {
        const r = await fetch('/api/studio/providers/test', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ providerId: pid })
        });
        const d = await r.json();
        obTestResults['prov:' + pid] = { ok: !!d.ok, msg: d.ok ? (d.message || 'Bağlantı başarılı') : (d.error || 'Bağlantı hatası') };
      } catch (e) {
        obTestResults['prov:' + pid] = { ok: false, msg: e.message };
      }
      renderSettings();
    }

    async function testCustomProviderRow(pid) {
      obTestResults['custom:' + pid] = { ok: true, msg: 'Test ediliyor...' };
      renderSettings();
      const cp = (studioSettings.customProviders || []).find(x => x && x.id === pid);
      const firstMid = cp?.models?.[0] ? (typeof cp.models[0] === 'string' ? cp.models[0] : cp.models[0].id) : '';
      try {
        const r = await fetch('/api/studio/providers/test', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ providerId: pid, modelId: firstMid })
        });
        const d = await r.json();
        obTestResults['custom:' + pid] = { ok: !!d.ok, msg: d.ok ? (d.message || 'Bağlantı başarılı') : (d.error || 'Bağlantı hatası') };
      } catch (e) {
        obTestResults['custom:' + pid] = { ok: false, msg: e.message };
      }
      renderSettings();
    }

    function openCustomPresetDialog() {
      const box = document.getElementById('obModalBox');
      const bg = document.getElementById('obModalBg');
      if (!box || !bg) return;
      box.innerHTML = `
        <div class="ob-modal-hdr">
          <div style="font-size:14px;font-weight:700">Özel Sağlayıcı Ekle</div>
          <button class="win-btn close" onclick="closeObModal()">✕</button>
        </div>
        <div class="ob-modal-body">
          <div class="ob-sec-lbl" style="margin-bottom:2px">Hazır Şablon Seç</div>
          <div class="ob-card" style="margin:0">
            <button class="ob-nav-row" onclick="openCustomProviderDialog(null, {id:'ollama',name:'Ollama',baseUrl:'http://127.0.0.1:11434/v1'})">
              <div class="ob-nav-left"><div class="ob-ico-box"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6M9 13h6M9 17h4"/></svg></div><div><div class="ob-nav-title">Ollama</div><div class="ob-nav-sub">127.0.0.1:11434 üzerinde yerel modeller</div></div></div>
              <div class="ob-nav-right"><span id="probeOllamaBadge" class="ob-badge muted">Kontrol ediliyor...</span><span>›</span></div>
            </button>
            <button class="ob-nav-row" onclick="openCustomProviderDialog(null, {id:'lmstudio',name:'LM Studio / Bionic',baseUrl:'http://127.0.0.1:1234/v1'})">
              <div class="ob-nav-left"><div class="ob-ico-box"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg></div><div><div class="ob-nav-title">LM Studio / Bionic</div><div class="ob-nav-sub">127.0.0.1:1234 üzerinde yerel modeller</div></div></div>
              <div class="ob-nav-right"><span id="probeLmBadge" class="ob-badge muted">Kontrol ediliyor...</span><span>›</span></div>
            </button>
            <button class="ob-nav-row" onclick="openCustomProviderDialog(null, {id:'',name:'',baseUrl:''})">
              <div class="ob-nav-left"><div class="ob-ico-box"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></div><div><div class="ob-nav-title">OpenAI-uyumlu Uç Nokta</div><div class="ob-nav-sub">OpenRouter, DeepSeek, Groq, vLLM veya herhangi bir API</div></div></div>
              <div class="ob-nav-right"><span>›</span></div>
            </button>
          </div>
        </div>
        <div class="ob-modal-foot"><span></span><button class="btn-ghost" onclick="closeObModal()">Kapat</button></div>`;
      bg.classList.add('open');
      [['http://127.0.0.1:11434/v1', 'probeOllamaBadge'], ['http://127.0.0.1:1234/v1', 'probeLmBadge']].forEach(async ([u, bid]) => {
        try {
          const r = await fetch('/api/studio/providers/discover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseUrl: u }) });
          const d = await r.json();
          const el = document.getElementById(bid);
          if (!el) return;
          if (d.ok) { el.className = 'ob-badge ok'; el.textContent = `Çalışıyor · ${d.count} model`; }
          else { el.className = 'ob-badge muted'; el.textContent = 'Kapalı'; }
        } catch {}
      });
    }

    let obFormDraft = null;
    let obFoundModels = null;
    let obFoundSelected = new Set();

    function openCustomProviderDialog(editId, preset) {
      const existing = editId ? (studioSettings.customProviders || []).find(x => x && x.id === editId) : null;
      const src = existing || preset || {};
      obFoundModels = null;
      obFoundSelected = new Set();
      obFormDraft = {
        isEdit: !!existing,
        id: src.id || '',
        name: src.name || '',
        baseUrl: src.baseUrl || '',
        apiKey: '',
        hasSavedKey: !!(existing && (existing.apiKey || existing.secret)),
        models: Array.isArray(src.models) && src.models.length
          ? src.models.map(m => typeof m === 'string' ? { id: m, name: m, contextWindow: 128000, inputs: ['text'] } : { id: m.id || '', name: m.name || m.id || '', contextWindow: m.contextWindow || 128000, inputs: Array.isArray(m.inputs) ? [...m.inputs] : ['text'] })
          : [],
        headers: Array.isArray(src.headers) ? src.headers.map(h => ({ name: h.name || '', value: h.value || '' })) : []
      };
      renderCustomProviderDialog();
      document.getElementById('obModalBg')?.classList.add('open');
    }

    function renderCustomProviderDialog() {
      const box = document.getElementById('obModalBox');
      if (!box || !obFormDraft) return;
      const d = obFormDraft;
      box.innerHTML = `
        <div class="ob-modal-hdr">
          <div style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:700">
            ${!d.isEdit ? `<button class="btn-ghost" style="padding:3px 8px;font-size:11px" onclick="openCustomPresetDialog()">←</button>` : ''}
            <span>🔌 ${d.isEdit ? 'Sağlayıcıyı Düzenle' : 'Özel Sağlayıcı'}</span>
          </div>
          <button class="win-btn close" onclick="closeObModal()">✕</button>
        </div>
        <div class="ob-modal-body">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="ob-field">
              <label>Sağlayıcı ID *</label>
              <input id="cpIdInp" class="ob-inp" placeholder="my-provider" value="${esc(d.id)}" ${d.isEdit ? 'readonly' : ''} oninput="obFormDraft.id=this.value.toLowerCase().replace(/[^a-z0-9_-]/g,'')">
              <small>Küçük harf, rakam, tire veya alt çizgi.</small>
            </div>
            <div class="ob-field">
              <label>Görünen Ad *</label>
              <input id="cpNameInp" class="ob-inp" placeholder="Örn: OpenRouter" value="${esc(d.name)}" oninput="obFormDraft.name=this.value">
            </div>
          </div>
          <div class="ob-field">
            <label>Base URL *</label>
            <input id="cpUrlInp" class="ob-inp" placeholder="https://api.openai.com/v1 veya http://127.0.0.1:11434/v1" value="${esc(d.baseUrl)}" oninput="obFormDraft.baseUrl=this.value">
          </div>
          <div class="ob-field">
            <label>API Key</label>
            <div class="ob-key-wrap">
              <input id="cpKeyInp" type="password" autocomplete="off" spellcheck="false" placeholder="${d.hasSavedKey ? 'Kayıtlı key var; korumak için boş bırak' : 'sk-... (opsiyonel)'}" value="${esc(d.apiKey)}" oninput="obFormDraft.apiKey=this.value">
              <button type="button" class="ob-eye-btn" onclick="const i=document.getElementById('cpKeyInp');i.type=i.type==='password'?'text':'password'" title="Göster / Gizle">👁</button>
            </div>
          </div>
          <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
              <span class="ob-sec-lbl">Modeller</span>
              <div style="display:flex;gap:6px">
                <button type="button" class="btn-ghost" style="padding:4px 9px;font-size:11px" onclick="discoverCustomModels()">↻ Modelleri Bul</button>
                <button type="button" class="btn-ghost" style="padding:4px 9px;font-size:11px" onclick="obFormDraft.models.push({id:'',name:'',contextWindow:128000,inputs:['text']});renderCustomProviderDialog()">+ Model Ekle</button>
              </div>
            </div>
            <div id="cpDiscoverMsg" style="font-size:11.5px;color:var(--muted);margin-bottom:6px"></div>
            ${Array.isArray(obFoundModels) && obFoundModels.length ? `
              <div class="ob-found-box" style="margin-bottom:8px">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                  <span style="font-size:11.5px;font-weight:600">${obFoundModels.length} model bulundu — eklenecekleri seç:</span>
                  <div style="display:flex;gap:6px">
                    <button type="button" class="btn-ghost" style="padding:2px 7px;font-size:10.5px" onclick="obFoundModels.forEach(m=>obFoundSelected.add(m.id));renderCustomProviderDialog()">Tümünü Seç</button>
                    <button type="button" class="btn-prim" style="padding:3px 9px;font-size:11px" onclick="applyFoundModels()">Seçilenleri Ekle (${obFoundSelected.size})</button>
                  </div>
                </div>
                <div class="ob-found-list">
                  ${obFoundModels.map(m => `
                    <label class="ob-found-item">
                      <input type="checkbox" ${obFoundSelected.has(m.id) ? 'checked' : ''} onchange="if(this.checked)obFoundSelected.add('${esc(m.id)}');else obFoundSelected.delete('${esc(m.id)}');renderCustomProviderDialog()">
                      <span style="font-family:ui-monospace,Consolas,monospace">${esc(m.id)}</span>
                    </label>`).join('')}
                </div>
              </div>` : ''}
            <div style="display:flex;flex-direction:column;gap:6px">
              ${d.models.map((m, idx) => `
                <div class="ob-row-card">
                  <input class="ob-inp" style="padding:5px 7px;font-size:11.5px;font-family:ui-monospace,Consolas,monospace" placeholder="model-id" value="${esc(m.id)}" oninput="obFormDraft.models[${idx}].id=this.value">
                  <input class="ob-inp" style="padding:5px 7px;font-size:11.5px" placeholder="Görünen Ad" value="${esc(m.name)}" oninput="obFormDraft.models[${idx}].name=this.value">
                  <input class="ob-inp" type="number" style="padding:5px 7px;font-size:11.5px" placeholder="Context" value="${Number(m.contextWindow || 128000)}" oninput="obFormDraft.models[${idx}].contextWindow=Number(this.value)||128000">
                  <label style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--muted);cursor:pointer">
                    <input type="checkbox" ${(m.inputs || []).includes('image') ? 'checked' : ''} onchange="const arr=new Set(obFormDraft.models[${idx}].inputs||['text']);if(this.checked)arr.add('image');else arr.delete('image');obFormDraft.models[${idx}].inputs=Array.from(arr)"> Görsel
                  </label>
                  <button type="button" class="btn-ghost" style="padding:4px 7px;font-size:11px;color:#FCA5A5" onclick="obFormDraft.models.splice(${idx},1);renderCustomProviderDialog()">✕</button>
                </div>`).join('')}
              ${!d.models.length ? `<div style="font-size:11.5px;color:var(--muted)">Henüz model eklenmedi. "Modelleri Bul" veya "+ Model Ekle" kullan.</div>` : ''}
            </div>
          </div>
          <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
              <span class="ob-sec-lbl">Özel Header'lar (Opsiyonel)</span>
              <button type="button" class="btn-ghost" style="padding:4px 9px;font-size:11px" onclick="obFormDraft.headers.push({name:'',value:''});renderCustomProviderDialog()">+ Header Ekle</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px">
              ${d.headers.map((h, idx) => `
                <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px">
                  <input class="ob-inp" style="padding:5px 7px;font-size:11.5px" placeholder="Header-Name" value="${esc(h.name)}" oninput="obFormDraft.headers[${idx}].name=this.value">
                  <input class="ob-inp" style="padding:5px 7px;font-size:11.5px" placeholder="Değer" value="${esc(h.value)}" oninput="obFormDraft.headers[${idx}].value=this.value">
                  <button type="button" class="btn-ghost" style="padding:4px 7px;font-size:11px;color:#FCA5A5" onclick="obFormDraft.headers.splice(${idx},1);renderCustomProviderDialog()">✕</button>
                </div>`).join('')}
            </div>
          </div>
          <div id="cpFormMsg" style="font-size:12px;min-height:16px"></div>
        </div>
        <div class="ob-modal-foot">
          <button type="button" class="btn-ghost" onclick="testCustomProviderForm()">Bağlantıyı Test Et</button>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn-ghost" onclick="closeObModal()">İptal</button>
            <button type="button" class="btn-prim" onclick="submitCustomProviderForm()">Kaydet</button>
          </div>
        </div>`;
    }

    async function discoverCustomModels() {
      const d = obFormDraft;
      if (!d || !d.baseUrl.trim()) {
        const msg = document.getElementById('cpDiscoverMsg');
        if (msg) { msg.style.color = '#FCA5A5'; msg.textContent = 'Önce Base URL gir.'; }
        return;
      }
      const msg = document.getElementById('cpDiscoverMsg');
      if (msg) { msg.style.color = 'var(--cyan)'; msg.textContent = 'Modeller sorgulanıyor...'; }
      try {
        const r = await fetch('/api/studio/providers/discover', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ baseUrl: d.baseUrl, apiKey: d.apiKey, headers: d.headers, providerId: d.isEdit ? d.id : '' })
        });
        const res = await r.json();
        if (res.ok && Array.isArray(res.models) && res.models.length) {
          obFoundModels = res.models;
          obFoundSelected = new Set(d.models.map(m => m.id));
          renderCustomProviderDialog();
        } else {
          const rawErr = String(res.error || '');
          let friendly = rawErr ? `Hata: ${rawErr}` : 'Uç nokta model listelemedi. Elle ekleyebilirsin.';
          if (/10061|refused|reddet/i.test(rawErr)) {
            friendly = 'Bağlantı reddedildi: Bionic / LM Studio sunucusunun açık olduğundan ve Base URL/portun doğru olduğundan emin ol.';
          } else if (/timed out|timeout|10060/i.test(rawErr)) {
            friendly = 'Zaman aşımı: Hedef bilgisayara ulaşılamıyor (IP, port veya güvenlik duvarını kontrol et).';
          }
          if (msg) { msg.style.color = '#FBBF24'; msg.textContent = friendly; }
        }
      } catch (e) {
        if (msg) { msg.style.color = '#FCA5A5'; msg.textContent = e.message; }
      }
    }

    function applyFoundModels() {
      if (!obFormDraft || !Array.isArray(obFoundModels)) return;
      const curIds = new Set(obFormDraft.models.map(m => m.id));
      obFoundModels.forEach(m => {
        if (obFoundSelected.has(m.id) && !curIds.has(m.id)) {
          obFormDraft.models.push({ id: m.id, name: m.name || m.id, contextWindow: m.contextWindow || 128000, inputs: m.inputs || ['text'] });
        }
      });
      obFoundModels = null;
      renderCustomProviderDialog();
    }

    async function testCustomProviderForm() {
      const d = obFormDraft;
      const msg = document.getElementById('cpFormMsg');
      if (!d || !d.baseUrl.trim()) {
        if (msg) { msg.style.color = '#FCA5A5'; msg.textContent = 'Base URL gerekli.'; }
        return;
      }
      if (msg) { msg.style.color = 'var(--cyan)'; msg.textContent = 'Bağlantı test ediliyor...'; }
      try {
        const r = await fetch('/api/studio/providers/test', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ providerId: d.isEdit ? d.id : '', baseUrl: d.baseUrl, apiKey: d.apiKey, modelId: d.models?.[0]?.id || '', headers: d.headers })
        });
        const res = await r.json();
        if (msg) {
          msg.style.color = res.ok ? '#34D399' : '#FCA5A5';
          msg.textContent = res.ok ? (res.message || 'Bağlantı başarılı') : (res.error || 'Bağlantı hatası');
        }
      } catch (e) {
        if (msg) { msg.style.color = '#FCA5A5'; msg.textContent = e.message; }
      }
    }

    async function submitCustomProviderForm() {
      const d = obFormDraft;
      const msg = document.getElementById('cpFormMsg');
      if (!d) return;
      const pid = (d.id || '').trim().toLowerCase();
      const name = (d.name || pid).trim();
      const burl = (d.baseUrl || '').trim();
      if (!pid || !burl) {
        if (msg) { msg.style.color = '#FCA5A5'; msg.textContent = 'Sağlayıcı ID ve Base URL zorunludur.'; }
        return;
      }
      const cleanModels = (d.models || []).filter(m => (m.id || '').trim()).map(m => ({
        id: m.id.trim(), name: (m.name || m.id).trim(), contextWindow: Number(m.contextWindow) || 128000, inputs: m.inputs || ['text']
      }));
      const cleanHeaders = (d.headers || []).filter(h => (h.name || '').trim());
      try {
        const r = await fetch('/api/studio/providers/save', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'upsert',
            provider: { id: pid, name, baseUrl: burl, apiKey: d.apiKey, models: cleanModels, headers: cleanHeaders, enabled: true }
          })
        });
        const res = await r.json();
        if (!res.ok) {
          if (msg) { msg.style.color = '#FCA5A5'; msg.textContent = res.error || 'Kaydedilemedi.'; }
          return;
        }
        if (res.settings) studioSettings = res.settings;
        if (Array.isArray(res.models)) availableModels = res.models;
        closeObModal();
        renderSettings();
      } catch (e) {
        if (msg) { msg.style.color = '#FCA5A5'; msg.textContent = e.message; }
      }
    }

    function confirmDeleteCustomProvider(pid, pname) {
      const box = document.getElementById('obModalBox');
      const bg = document.getElementById('obModalBg');
      if (!box || !bg) return;
      box.innerHTML = `
        <div class="ob-modal-hdr">
          <div style="font-size:14px;font-weight:700;color:#FCA5A5">${esc(pname)} kaldırılsın mı?</div>
          <button class="win-btn close" onclick="closeObModal()">✕</button>
        </div>
        <div class="ob-modal-body" style="font-size:12.5px;color:var(--muted)">
          API anahtarı silinecek ve bu sağlayıcıya ait modeller model seçiciden kaldırılacaktır.
        </div>
        <div class="ob-modal-foot">
          <span></span>
          <div style="display:flex;gap:8px">
            <button class="btn-ghost" onclick="closeObModal()">İptal</button>
            <button class="btn-ghost" style="border-color:rgba(248,113,113,0.45);color:#FCA5A5;background:rgba(248,113,113,0.12)" onclick="deleteCustomProvider('${esc(pid)}')">Kaldır</button>
          </div>
        </div>`;
      bg.classList.add('open');
    }

    async function deleteCustomProvider(pid) {
      const r = await fetch('/api/studio/providers/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id: pid })
      });
      const res = await r.json();
      if (res.settings) studioSettings = res.settings;
      if (Array.isArray(res.models)) availableModels = res.models;
      closeObModal();
      renderSettings();
    }

    let localAppsList = [];
    let localAppsCat = 'all';
    let localAppsQuery = '';
    let localAppsPollTimer = null;

    async function loadLocalApps() {
      try {
        const r = await fetch('/api/studio/local-apps?_=' + Date.now());
        const d = await r.json();
        if (d.ok && Array.isArray(d.apps)) {
          localAppsList = d.apps;
          const anyBusy = localAppsList.some(a => a.job && a.job.state === 'installing');
          if (anyBusy && !localAppsPollTimer) {
            localAppsPollTimer = setInterval(loadLocalApps, 1500);
          } else if (!anyBusy && localAppsPollTimer) {
            clearInterval(localAppsPollTimer);
            localAppsPollTimer = null;
          }
          if (isSettingsOpen() && activeSettingsCat === 'localapps') {
            renderSettings();
          }
          if (activeView === 'workspace' && typeof renderWorkspaceBlueprint === 'function') {
            renderWorkspaceBlueprint();
          }
        }
      } catch {}
    }

    async function installLocalApp(id) {
      const appName = (typeof localAppsList !== 'undefined' && localAppsList.find(x => x.id === id)?.name) || id;
      try {
        const r = await fetch('/api/studio/local-apps/install', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appId: id })
        });
        const d = await r.json();
        if (!r.ok || d.ok === false) throw new Error(d.error || 'Kurulum başlatılamadı');
        // Yeni indirilen uygulamayı Workspace tuvaline otomatik ekle
        if (id && typeof _getBpPinnedIds === 'function' && typeof _saveBpPinnedIds === 'function') {
          const pset = _getBpPinnedIds();
          if (!pset.has(id)) {
            pset.add(id);
            _saveBpPinnedIds(pset);
            if (typeof _syncBpNodes === 'function') _syncBpNodes();
          }
        }
        await loadLocalApps();
        if (!localAppsPollTimer) localAppsPollTimer = setInterval(loadLocalApps, 1500);
        if (typeof showToast === 'function') showToast(`✓ ${appName} kurulumu başlatıldı`, 3200, 'ok');
      } catch (e) {
        if (typeof showToast === 'function') showToast(`✕ ${appName} kurulum hatası: ${e.message || e}`, 3800, 'err');
      }
    }

    async function launchLocalApp(id) {
      const appName = (typeof localAppsList !== 'undefined' && localAppsList.find(x => x.id === id)?.name) || id;
      try {
        const r = await fetch('/api/studio/local-apps/launch', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appId: id })
        });
        const d = await r.json();
        if (!r.ok || d.ok === false) throw new Error(d.error || 'Başlatılamadı');
        if (d.webUrl) window.open(d.webUrl, '_blank');
        await loadLocalApps();
        if (typeof refresh === 'function') refresh();
        if (typeof showToast === 'function') showToast(`✓ ${appName} başlatıldı`, 2800, 'ok');
      } catch (e) {
        if (typeof showToast === 'function') showToast(`✕ ${appName} başlatılamadı: ${e.message || e}`, 3800, 'err');
      }
    }

    async function stopLocalApp(id) {
      const appName = (typeof localAppsList !== 'undefined' && localAppsList.find(x => x.id === id)?.name) || id;
      try {
        const r = await fetch('/api/studio/local-apps/stop', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appId: id })
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || d.ok === false) throw new Error(d.error || 'Durdurulamadı');
        await loadLocalApps();
        if (typeof refresh === 'function') refresh();
        if (typeof showToast === 'function') showToast(`${appName} durduruldu`, 2400, 'warn');
      } catch (e) {
        if (typeof showToast === 'function') showToast(`✕ ${appName} durdurulamadı: ${e.message || e}`, 3800, 'err');
      }
    }

    async function launchAllLocalApps() {
      const btn = document.getElementById('btnLaunchAllLocal');
      if (btn) { btn.disabled = true; btn.textContent = 'Başlatılıyor...'; }
      try {
        const r = await fetch('/api/studio/local-apps/launch-all', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        const d = await r.json();
        const msgEl = document.getElementById('localAppsBulkMsg');
        const txt = (d.started && d.started.length)
          ? `✓ Başlatıldı: ${d.started.join(', ')}`
          : 'Başlatılacak kapalı/kurulu uygulama yok.';
        if (msgEl) msgEl.textContent = txt;
        if (typeof showToast === 'function') showToast(txt, 3200, (d.started && d.started.length) ? 'ok' : 'warn');
        await loadLocalApps();
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ Toplu başlatma hatası: ' + (e.message || e), 3800, 'err');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '▶ Kurulu Olanları Aç'; }
      }
    }

    function askMetaNovaToInstall(id) {
      const a = localAppsList.find(x => x.id === id);
      if (!a) return;
      const targetDir = a.dirName ? `./LocalApps/${a.dirName}` : 'sistem varsayılan konumu';
      const src = a.gitUrl || a.archiveUrl || a.wingetId || a.pipPkg || a.repoUrl;
      const portNote = a.port ? ` Kurulum bittikten sonra yerel port :${a.port} üzerinden nasıl çalıştırılacağını ve doğrulama adımını da kontrol et.` : '';
      const prompt = `Lütfen ücretsiz yerel uygulama **${a.name}** (ID: \`${a.id}\`, Kategori: ${a.categoryLabel}) paketini bilgisayarıma otomatik indirip kur.\n- Kurulum Yöntemi: ${a.installType} (${src})\n- Hedef Klasör / Bilgi: ${targetDir}\n- Doğrudan \`install_local_app\` aracını (\`app_id: "${a.id}", action: "install"\`) çalıştır, ardından durumu (\`action: "status"\`) kontrol edip sonucu özetle.${portNote}`;
      closeSettingsModal();
      switchView('chat');
      const inp = document.getElementById('chatInput');
      if (inp) {
        inp.value = prompt;
        inp.focus();
        if (typeof onChatInput === 'function') onChatInput(inp);
      }
    }

    /* ============================================================
       HARDWARE ROTARY KNOBS ENGINE (CONTEXT, TEMP, THREADS, VRAM CAP)
       ============================================================ */
    const HW_KNOB_DEFS = [
      { key: 'context', label: 'CONTEXT', min: 4, max: 128, step: 4, defaultVal: 32, fmt: v => `${Math.round(v)}K` },
      { key: 'temp', label: 'TEMP', min: 0, max: 2, step: 0.05, defaultVal: 0.70, fmt: v => Number(v).toFixed(2) },
      { key: 'threads', label: 'THREADS', min: 1, max: 32, step: 1, defaultVal: 16, fmt: v => `${Math.round(v)}` },
      { key: 'vramCap', label: 'VRAM CAP', min: 20, max: 100, step: 1, defaultVal: 85, fmt: v => `${Math.round(v)}%` },
    ];
    let hwKnobsState = { context: 32, temp: 0.70, threads: 16, vramCap: 85 };

    function _loadHwKnobs() {
      const saved = (studioSettings && studioSettings.localKnobs) ? studioSettings.localKnobs : null;
      if (saved && typeof saved === 'object') {
        hwKnobsState = { ...hwKnobsState, ...saved };
      } else {
        try {
          const ls = JSON.parse(localStorage.getItem('es_hw_knobs') || 'null');
          if (ls) hwKnobsState = { ...hwKnobsState, ...ls };
        } catch {}
      }
    }

    const HW_KNOB_PRESETS = [
      { id: 'eco', label: 'Tasarruf', desc: 'Düşük RAM/GPU', values: { context: 8, temp: 0.50, threads: 4, vramCap: 60 } },
      { id: 'balanced', label: 'Önerilen', desc: 'VRAM, RAM ve aktif modele göre otomatik', values: { context: 32, temp: 0.70, threads: 12, vramCap: 80 } },
      { id: 'code', label: 'Kodlama', desc: 'Hassas ve uzun bağlam', values: { context: 64, temp: 0.25, threads: 16, vramCap: 85 } },
      { id: 'max', label: 'Maksimum', desc: 'Yüksek performans', values: { context: 128, temp: 0.70, threads: 24, vramCap: 95 } }
    ];
    let _lastHwScanInfo = null;

    function _getActiveModelForTune() {
      try {
        if (typeof currentTabObj === 'function') {
          const t = currentTabObj();
          if (t && t.model) return String(t.model);
        }
      } catch {}
      return String((typeof studioSettings !== 'undefined' && studioSettings.defaultModel) || '');
    }

    function _computeRecommendedKnobs(hw, modelId) {
      const vram = Math.max(0, Number(hw?.vramTotalGb) || 0);
      const ram = Math.max(0, Number(hw?.ramTotalGb) || 16);
      const cores = Math.max(2, Number(navigator.hardwareConcurrency) || 8);
      const mid = String(modelId || '');
      const lowId = mid.toLowerCase();
      const isCloud = lowId.startsWith('gemini-api/') || lowId.startsWith('freellmapi/') || lowId.startsWith('provider/') || lowId.startsWith('antigravity/');
      const sizeMatch = lowId.match(/(\d+(?:\.\d+)?)\s*b\b/);
      const sizeB = sizeMatch ? parseFloat(sizeMatch[1]) : 0;
      const isCode = /(code|coder|codestral|dev|deepseek-r1)/i.test(lowId);

      // Base from VRAM
      let context = 16;
      let vramCap = 78;
      if (vram >= 20) { context = 64; vramCap = 90; }
      else if (vram >= 12) { context = 32; vramCap = 85; }
      else if (vram >= 8) { context = 16; vramCap = 80; }
      else if (vram > 0) { context = 8; vramCap = 70; }

      // Adjust for system RAM headroom
      if (ram >= 32 && vram >= 8) vramCap = Math.min(92, vramCap + 5);
      if (ram < 12) { context = Math.min(context, 8); vramCap = Math.min(vramCap, 65); }

      // Adjust for active model size / type
      let temp = isCode ? 0.25 : 0.70;
      let modelNote = 'Genel';
      if (isCloud) {
        modelNote = 'Bulut model · yerel araç ayarı';
      } else if (sizeB >= 24) {
        context = vram >= 16 ? Math.min(context, 32) : (vram >= 10 ? 16 : 8);
        vramCap = Math.min(95, vramCap + 5);
        if (!isCode) temp = 0.65;
        modelNote = `Büyük yerel (${sizeB}B)`;
      } else if (sizeB >= 12) {
        context = vram >= 12 ? 32 : 16;
        if (!isCode) temp = 0.65;
        modelNote = `Orta yerel (${sizeB}B)`;
      } else if (sizeB > 0) {
        context = Math.min(64, Math.max(context, vram >= 8 ? 32 : 16));
        modelNote = `Hafif yerel (${sizeB}B)`;
      } else if (mid.startsWith('local/')) {
        modelNote = 'Yerel model';
      }

      const threads = Math.max(2, Math.min(32, Math.round(cores * 0.75)));
      const shortModel = mid ? mid.replace(/^(local|provider|freellmapi|gemini-api|antigravity)\//, '') : 'Seçilmedi';
      return {
        values: { context, temp: Number(temp.toFixed(2)), threads, vramCap },
        vram, ram, cores, model: shortModel, modelNote, isCloud
      };
    }

    async function scanAndTuneHwKnobs(applyNow = true) {
      const btn = document.getElementById('hwScanBtn');
      const meta = document.getElementById('hwScanMeta');
      if (btn) { btn.disabled = true; btn.textContent = 'Taranıyor...'; }
      let hw = null;
      try {
        const res = await fetch('/api/status?_=' + Date.now());
        if (res.ok) {
          const data = await res.json();
          hw = data?.hardware || null;
        }
      } catch {}
      const modelId = _getActiveModelForTune();
      const rec = _computeRecommendedKnobs(hw, modelId);
      _lastHwScanInfo = rec;
      const bal = HW_KNOB_PRESETS.find(p => p.id === 'balanced');
      if (bal) bal.values = { ...rec.values };
      if (applyNow) {
        Object.entries(rec.values).forEach(([k, v]) => setHwKnobVal(k, v, false));
        setHwKnobVal('vramCap', rec.values.vramCap, true);
        if (typeof showToast === 'function') {
          showToast(`Önerilen ayarlar uygulandı: ${rec.values.context}K · ${rec.values.threads}T · %${rec.values.vramCap} VRAM`);
        }
      }
      if (meta) {
        meta.innerHTML = _renderHwScanMetaInner(rec);
      }
      if (btn) { btn.disabled = false; btn.textContent = 'PC Tara & Öner'; }
    }

    function _renderHwScanMetaInner(info) {
      if (!info) {
        const m = _getActiveModelForTune().replace(/^(local|provider|freellmapi|gemini-api|antigravity)\//, '') || '—';
        return `<span>Aktif model: <b>${esc(m.slice(0, 32))}</b></span><span class="hw-rec">VRAM/RAM taraması için "PC Tara &amp; Öner" tıkla</span>`;
      }
      const vStr = info.vram > 0 ? `${info.vram.toFixed(1)} GB` : 'Yok/Algılanamadı';
      return `<span>VRAM: <b>${vStr}</b> · RAM: <b>${info.ram.toFixed(1)} GB</b> · CPU: <b>${info.cores}T</b> · <b>${esc(info.model.slice(0, 24))}</b> (${esc(info.modelNote)})</span><span class="hw-rec">Öneri: ${info.values.context}K / ${info.values.temp.toFixed(2)} / ${info.values.threads}T / ${info.values.vramCap}%</span>`;
    }

    function _activeHwPresetId() {
      const m = HW_KNOB_PRESETS.find(p =>
        Math.round(Number(hwKnobsState.context)) === p.values.context &&
        Math.abs(Number(hwKnobsState.temp) - p.values.temp) < 0.01 &&
        Math.round(Number(hwKnobsState.threads)) === p.values.threads &&
        Math.round(Number(hwKnobsState.vramCap)) === p.values.vramCap
      );
      return m ? m.id : '';
    }

    function applyHwKnobPreset(presetId) {
      if (presetId === 'balanced') {
        scanAndTuneHwKnobs(true);
        return;
      }
      const preset = HW_KNOB_PRESETS.find(p => p.id === presetId);
      if (!preset) return;
      Object.entries(preset.values).forEach(([k, v]) => setHwKnobVal(k, v, false));
      setHwKnobVal('vramCap', preset.values.vramCap, true);
      document.querySelectorAll('.hw-preset-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.presetId === presetId);
      });
    }

    function _knobSvgTicksAndArc(pct) {
      const cx = 46, cy = 46, rArc = 31, rTickIn = 35, rTickOut = 40;
      const startDeg = -225, sweepDeg = 270;
      let ticks = '';
      const totalTicks = 24;
      for (let i = 0; i <= totalTicks; i++) {
        const a = (startDeg + (i / totalTicks) * sweepDeg) * Math.PI / 180;
        const isMajor = (i % 6 === 0);
        const r1 = isMajor ? rTickIn - 1 : rTickIn + 1;
        const r2 = isMajor ? rTickOut + 2 : rTickOut;
        const x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1;
        const x2 = cx + Math.cos(a) * r2, y2 = cy + Math.sin(a) * r2;
        ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${isMajor ? '#7DD3FC' : '#334155'}" stroke-width="${isMajor ? '1.6' : '1'}" stroke-linecap="round"/>`;
      }
      const endDeg = startDeg + (Math.max(0, Math.min(1, pct)) * sweepDeg);
      const radS = startDeg * Math.PI / 180;
      const radE = endDeg * Math.PI / 180;
      const sx = cx + Math.cos(radS) * rArc, sy = cy + Math.sin(radS) * rArc;
      const ex = cx + Math.cos(radE) * rArc, ey = cy + Math.sin(radE) * rArc;
      const largeArc = (endDeg - startDeg) > 180 ? 1 : 0;
      const arcBgRadE = (startDeg + sweepDeg) * Math.PI / 180;
      const bgEx = cx + Math.cos(arcBgRadE) * rArc, bgEy = cy + Math.sin(arcBgRadE) * rArc;
      const bgPath = `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${rArc} ${rArc} 0 1 1 ${bgEx.toFixed(2)} ${bgEy.toFixed(2)}`;
      const actPath = pct > 0.005
        ? `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${rArc} ${rArc} 0 ${largeArc} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`
        : '';
      return `<svg width="92" height="92" viewBox="0 0 92 92">
        ${ticks}
        <path d="${bgPath}" fill="none" stroke="rgba(148,163,255,0.16)" stroke-width="3.2" stroke-linecap="round"/>
        ${actPath ? `<path class="hw-knob-arc" d="${actPath}" fill="none" stroke="#38BDF8" stroke-width="3.4" stroke-linecap="round" style="filter:drop-shadow(0 0 4px rgba(56,189,248,0.68))"/>` : ''}
      </svg>`;
    }

    function renderHardwareKnobsDeck() {
      _loadHwKnobs();
      const activePreset = _activeHwPresetId();
      return `
        <div class="hw-knob-deck" id="hwKnobDeck">
          <span class="hw-screw tl"></span>
          <span class="hw-screw tr"></span>
          <span class="hw-screw bl"></span>
          <span class="hw-screw br"></span>
          <div class="hw-preset-bar">
            <span class="hw-preset-title">Önerilen Ayarlar</span>
            <div class="hw-preset-pills">
              <button type="button" class="hw-scan-btn" id="hwScanBtn" onclick="scanAndTuneHwKnobs(true)" title="VRAM, RAM, CPU ve aktif modele göre otomatik hesapla ve uygula">PC Tara &amp; Öner</button>
              ${HW_KNOB_PRESETS.map(p => `
                <button type="button" class="hw-preset-btn ${activePreset === p.id ? 'active' : ''}" data-preset-id="${p.id}" onclick="applyHwKnobPreset('${p.id}')" title="${esc(p.desc)}">${esc(p.label)}</button>
              `).join('')}
            </div>
          </div>
          <div class="hw-knob-grid">
            ${HW_KNOB_DEFS.map(k => {
              const raw = Number(hwKnobsState[k.key] ?? k.defaultVal);
              const val = Math.max(k.min, Math.min(k.max, raw));
              const pct = (val - k.min) / (k.max - k.min);
              const rot = -135 + pct * 270;
              return `
                <div class="hw-knob-unit" data-knob-key="${k.key}"
                  onmousedown="startHwKnobDrag(event,'${k.key}')"
                  onwheel="wheelHwKnob(event,'${k.key}')"
                  ondblclick="resetHwKnob('${k.key}')">
                  <div class="hw-knob-readout" id="hwKnobVal_${k.key}">${k.fmt(val)}</div>
                  <div class="hw-knob-svg-wrap" id="hwKnobWrap_${k.key}">
                    ${_knobSvgTicksAndArc(pct)}
                    <div class="hw-knob-cap" style="transform:rotate(${rot.toFixed(1)}deg)">
                      <span class="hw-knob-needle"></span>
                    </div>
                  </div>
                  <div class="hw-knob-label">${k.label}</div>
                </div>
              `;
            }).join('')}
          </div>
          <div class="hw-knob-hint">Sürükle/tekerlek · Çift tık sıfırla · CONTEXT &amp; TEMP canlı · THREADS/VRAM profil</div>
        </div>
      `;
    }



    let _hwKnobSaveTimer = null;
    function setHwKnobVal(key, nextVal, commitNow) {
      const def = HW_KNOB_DEFS.find(d => d.key === key);
      if (!def) return;
      const snapped = Math.round(nextVal / def.step) * def.step;
      const val = Math.max(def.min, Math.min(def.max, Number(snapped.toFixed(2))));
      hwKnobsState[key] = val;
      const pct = (val - def.min) / (def.max - def.min);
      const rot = -135 + pct * 270;
      const lbl = document.getElementById('hwKnobVal_' + key);
      const wrap = document.getElementById('hwKnobWrap_' + key);
      if (lbl) lbl.textContent = def.fmt(val);
      if (wrap) {
        wrap.innerHTML = `${_knobSvgTicksAndArc(pct)}<div class="hw-knob-cap" style="transform:rotate(${rot.toFixed(1)}deg)"><span class="hw-knob-needle"></span></div>`;
      }
      try { localStorage.setItem('es_hw_knobs', JSON.stringify(hwKnobsState)); } catch {}
      const activePreset = _activeHwPresetId();
      document.querySelectorAll('.hw-preset-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.presetId === activePreset);
      });
      clearTimeout(_hwKnobSaveTimer);
      const persist = () => { saveSetting({ localKnobs: { ...hwKnobsState } }); };
      if (commitNow) persist();
      else _hwKnobSaveTimer = setTimeout(persist, 420);
    }

    function startHwKnobDrag(e, key) {
      e.preventDefault();
      const def = HW_KNOB_DEFS.find(d => d.key === key);
      if (!def) return;
      const startY = e.clientY;
      const startVal = Number(hwKnobsState[key] ?? def.defaultVal);
      const range = def.max - def.min;
      document.body.classList.add('hw-knob-dragging');
      const onMove = (ev) => {
        const dy = startY - ev.clientY;
        const next = startVal + (dy / 140) * range;
        setHwKnobVal(key, next, false);
      };
      const onUp = () => {
        document.body.classList.remove('hw-knob-dragging');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        setHwKnobVal(key, hwKnobsState[key], true);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }

    function wheelHwKnob(e, key) {
      e.preventDefault();
      const def = HW_KNOB_DEFS.find(d => d.key === key);
      if (!def) return;
      const dir = e.deltaY < 0 ? 1 : -1;
      const cur = Number(hwKnobsState[key] ?? def.defaultVal);
      setHwKnobVal(key, cur + dir * def.step, false);
    }

    function resetHwKnob(key) {
      const def = HW_KNOB_DEFS.find(d => d.key === key);
      if (!def) return;
      setHwKnobVal(key, def.defaultVal, true);
    }

    /* ============================================================
       CONCEPT 09 LIVE COCKPIT UPDATER (Görev Merkezi)
       ============================================================ */
    function updateCockpit09(hw, svcs) {
      const circ = 314.16;
      const vramPct = Math.max(0, Math.min(100, hw?.vramPct || 0));
      const ramPct = Math.max(0, Math.min(100, hw?.ramPct || 0));
      const vArc = document.getElementById('cp09VramArc');
      const rArc = document.getElementById('cp09RamArc');
      if (vArc) vArc.style.strokeDashoffset = (circ * (1 - vramPct / 100)).toFixed(2);
      if (rArc) rArc.style.strokeDashoffset = (circ * (1 - ramPct / 100)).toFixed(2);
      const vPctEl = document.getElementById('cp09VramPct');
      const vGbEl = document.getElementById('cp09VramGb');
      const rPctEl = document.getElementById('cp09RamPct');
      const rGbEl = document.getElementById('cp09RamGb');
      if (vPctEl) vPctEl.textContent = `${vramPct}%`;
      if (vGbEl) vGbEl.textContent = hw?.vramTotalGb ? `${hw.vramUsedGb ?? 0} / ${hw.vramTotalGb} GB` : '— / — GB';
      if (rPctEl) rPctEl.textContent = `${ramPct}%`;
      if (rGbEl) rGbEl.textContent = hw?.ramTotalGb ? `${hw.ramUsedGb ?? 0} / ${hw.ramTotalGb} GB` : '— / — GB';
      const gn = document.getElementById('cp09GpuName');
      const gl = document.getElementById('cp09GpuLoad');
      const gt = document.getElementById('cp09GpuTemp');
      if (gn) gn.textContent = hw?.gpuName || 'Algılanmadı';
      if (gl) gl.textContent = hw?.gpuLoad != null ? `%${hw.gpuLoad}` : '—';
      if (gt) gt.textContent = hw?.gpuTemp != null ? `${hw.gpuTemp}°C` : '—';

      // Live System Telemetry Card (CPU / App Disk / Network)
      window._sysHist = window._sysHist || { cpu: [], down: [], up: [] };
      const pushHist = (arr, v, maxLen = 20) => {
        arr.push(Number.isFinite(v) ? v : 0);
        if (arr.length > maxLen) arr.shift();
      };
      const sparkPoints = (arr, maxVal) => {
        const vals = arr.length > 1 ? arr : [0, arr[0] || 0];
        const denom = Math.max(maxVal, ...vals, 1);
        return vals.map((v, i) => {
          const x = ((i / (vals.length - 1)) * 120).toFixed(1);
          const y = (24 - Math.min(1, Math.max(0, v / denom)) * 21).toFixed(1);
          return `${x},${y}`;
        }).join(' ');
      };
      const fmtRate = (kbps) => {
        const v = Math.max(0, Number(kbps) || 0);
        if (v >= 1024) return `${(v / 1024).toFixed(2)} MB/s`;
        return `${v.toFixed(1)} KB/s`;
      };

      const cpuPct = Math.max(0, Math.min(100, Number(hw?.cpuPct || 0)));
      const cpuCores = Number(hw?.cpuCores || 0);
      const cpuArcEl = document.getElementById('cp09CpuArc');
      const cpuPctEl = document.getElementById('cp09CpuPct');
      const cpuCoresEl = document.getElementById('cp09CpuCores');
      const cpuSubEl = document.getElementById('cp09CpuSub');
      const cpuStateEl = document.getElementById('cp09CpuState');
      if (cpuArcEl) {
        cpuArcEl.style.strokeDashoffset = (circ * (1 - cpuPct / 100)).toFixed(2);
        cpuArcEl.setAttribute('stroke', cpuPct >= 85 ? '#F43F5E' : (cpuPct >= 65 ? '#F59E0B' : 'url(#cp09CpuGrad)'));
      }
      if (cpuPctEl) {
        cpuPctEl.textContent = `${Math.round(cpuPct)}%`;
        cpuPctEl.style.color = cpuPct >= 85 ? '#FDA4AF' : (cpuPct >= 65 ? '#FCD34D' : '#7DD3FC');
      }
      if (cpuCoresEl && cpuCores > 0) cpuCoresEl.textContent = `${cpuCores} ${t('ov_cores')}`;
      if (cpuSubEl && cpuCores > 0) cpuSubEl.textContent = `${cpuCores} Core`;
      if (cpuStateEl) cpuStateEl.textContent = cpuPct >= 85 ? t('ov_state_high') : (cpuPct >= 65 ? t('ov_state_busy') : t('ov_state_norm'));

      const diskDrive = hw?.diskDrive || 'D:';
      const diskPct = Math.max(0, Math.min(100, Number(hw?.diskPct || 0)));
      const diskUsedGb = Number(hw?.diskUsedGb || 0);
      const diskTotalGb = Number(hw?.diskTotalGb || 0);
      const diskFreeGb = Number(hw?.diskFreeGb || 0);
      const dBadgeEl = document.getElementById('cp09SysDiskBadge');
      const dLabelEl = document.getElementById('cp09DiskLabel');
      const dGaugeLblEl = document.getElementById('cp09DiskGaugeLbl');
      const dArcEl = document.getElementById('cp09DiskArc');
      const dPctEl = document.getElementById('cp09DiskPct');
      const dGbEl = document.getElementById('cp09DiskGb');
      const dFreeEl = document.getElementById('cp09DiskFree');
      if (dBadgeEl) dBadgeEl.textContent = `${diskDrive} ${t('ov_drive_sfx')}`;
      if (dLabelEl) dLabelEl.textContent = `${t('ov_disk_lbl')} (${diskDrive})`;
      if (dGaugeLblEl) dGaugeLblEl.textContent = `${diskDrive} ${t('ov_disk_lbl')}`;
      if (dArcEl) {
        dArcEl.style.strokeDashoffset = (circ * (1 - diskPct / 100)).toFixed(2);
        dArcEl.setAttribute('stroke', diskPct >= 92 ? '#F43F5E' : (diskPct >= 80 ? '#F59E0B' : 'url(#cp09DiskGrad)'));
      }
      if (dPctEl) {
        dPctEl.textContent = `${diskPct}%`;
        dPctEl.style.color = diskPct >= 92 ? '#FDA4AF' : (diskPct >= 80 ? '#FCD34D' : '#6EE7B7');
      }
      if (dGbEl) dGbEl.textContent = `${Math.round(diskUsedGb)} / ${Math.round(diskTotalGb)} GB`;
      if (dFreeEl) dFreeEl.textContent = `${diskFreeGb.toFixed(1)} GB ${t('ov_free')}`;

      const sparkPointsNet = (arr, maxVal) => {
        const vals = arr.length > 1 ? arr : [0, arr[0] || 0];
        const denom = Math.max(maxVal, ...vals, 1);
        return vals.map((v, i) => {
          const x = ((i / (vals.length - 1)) * 120).toFixed(1);
          const y = (33 - Math.min(1, Math.max(0, v / denom)) * 29).toFixed(1);
          return `${x},${y}`;
        }).join(' ');
      };
      const netDown = Math.max(0, Number(hw?.netDownKbps || 0));
      const netUp = Math.max(0, Number(hw?.netUpKbps || 0));
      pushHist(window._sysHist.down, netDown);
      pushHist(window._sysHist.up, netUp);
      const netPeak = Math.max(10, ...window._sysHist.down, ...window._sysHist.up);
      const nDownEl = document.getElementById('cp09NetDown');
      const nUpEl = document.getElementById('cp09NetUp');
      const nPeakEl = document.getElementById('cp09NetPeak');
      const nDownLine = document.getElementById('cp09NetDownLine');
      const nUpLine = document.getElementById('cp09NetUpLine');
      if (nDownEl) nDownEl.textContent = fmtRate(netDown);
      if (nUpEl) nUpEl.textContent = fmtRate(netUp);
      if (nPeakEl) nPeakEl.textContent = `${t('ov_net_peak')} ${fmtRate(Math.max(...window._sysHist.down, ...window._sysHist.up))}`;
      if (nDownLine) nDownLine.setAttribute('points', sparkPointsNet(window._sysHist.down, netPeak));
      if (nUpLine) nUpLine.setAttribute('points', sparkPointsNet(window._sysHist.up, netPeak));

      // Render 2x2 Quick Local Tools in Concept 09 Cockpit
      const toolsGrid = document.getElementById('cp09ToolsGrid');
      if (toolsGrid) {
        const s = svcs || window.lastServicesState || {};
        const items = [
          { id: 'freellmapi', name: 'FreeLLMAPI', desc: 'Yerel & ücretsiz LLM yönlendirici', port: ':3001', on: !!s.freellmapi },
          { id: 'blender', name: 'Blender Bridge', desc: 'Canlı 3D sahne & model otomasyonu', port: ':9876', on: !!s.blender },
          { id: 'fooocus', name: 'Fooocus Image', desc: 'Yerel görsel üretim hattı', port: ':7865', on: !!s.fooocus },
          { id: 'modly', name: 'Modly Studio', desc: 'Yardımcı üretim & dosya sunucusu', port: ':8766', on: !!s.modly },
        ];
        toolsGrid.innerHTML = items.map(it => `
          <div class="cp09-tool-card">
            <div class="cp09-item-hdr">
              <span class="cp09-item-name">${it.name}</span>
              <button type="button" class="cp09-switch ${it.on ? 'on' : ''}" onclick="toggleService('${it.id}')" title="${it.on ? 'Durdur' : 'Başlat'}"></button>
            </div>
            <span class="cp09-chip">${it.on ? '● ÇALIŞIYOR' : '○ KAPALI'} ${it.port}</span>
            <span class="cp09-item-sub">${it.desc}</span>
          </div>
        `).join('');
      }
    }

    function renderCockpit09Agents(activeAgents, totalAll, doneAll, ovPct) {
      const agEl = document.getElementById('cp09ActiveAg');
      if (agEl) agEl.textContent = `${activeAgents} / ${studioAgents.length || 0}`;
      const badge = document.getElementById('cp09PipeBadge');
      if (badge) badge.textContent = `${doneAll}/${totalAll} görev`;
      const st1 = document.getElementById('cp09St1Meta');
      if (st1 && trelloBoards.length) {
        const tc = trelloBoards.reduce((s, b) => s + (b.cardCount || 0), 0);
        st1.textContent = `${trelloBoards.length} Pano · ${tc} Kart`;
      }
      const st3Pct = document.getElementById('cp09St3Pct');
      const st3St = document.getElementById('cp09St3State');
      const st3Bar = document.getElementById('cp09St3Bar');
      if (st3Pct) st3Pct.textContent = `%${ovPct}`;
      if (st3St) st3St.textContent = activeAgents > 0 ? `${activeAgents} ajan aktif` : (totalAll > 0 ? 'Devam ediyor' : 'Hazır');
      if (st3Bar) st3Bar.style.width = `${Math.max(8, ovPct)}%`;

      const grid = document.getElementById('cp09AgentsGrid');
      if (!grid) return;
      const top4 = (studioAgents || []).slice(0, 4);
      grid.innerHTML = top4.length ? top4.map(a => {
        const st = getAgentVisualState(a);
        const isRun = st === 'running';
        const isErr = st === 'error';
        const stCol = isRun ? '#22C55E' : (isErr ? '#F43F5E' : '#FBBF24');
        const stAcc = isRun ? '#34D399' : (isErr ? '#FB7185' : '#F59E0B');
        const dotStyle = `background:${stCol};box-shadow:0 0 ${isRun ? '12' : '7'}px ${stCol}`;
        return `
          <div class="cp09-agent-card ${isRun ? 'is-running' : ''}" onclick="focusAgent('${esc(a.name)}')" style="cursor:pointer;--ag-col:${stCol};--ag-acc:${stAcc}">
            <div class="cp09-item-hdr">
              <span class="cp09-item-name">${esc(a.name)}</span>
              <span class="cp09-dot" style="${dotStyle}"></span>
            </div>
            <span class="cp09-chip" style="border-color:color-mix(in srgb, ${stCol} 38%, transparent);color:${stCol}">${esc((typeof AGENT_SPECS !== 'undefined' && AGENT_SPECS[a.name]) ? AGENT_SPECS[a.name] : (a.role || a.specialty || 'AI Ajan'))}</span>
            <span class="cp09-item-sub">${isRun ? '● Görev yürütülüyor...' : 'Beklemede • Hazır'}</span>
          </div>
        `;
      }).join('') : `<div style="font-size:11.5px;color:#9C9488">Ajanlar yükleniyor...</div>`;
    }

    function renderLocalAppsPanel() {
      const skillCount = localAppsList.filter(a => a.kind === 'skill' || a.installType === 'skill').length;
      const cats = [
        ['all', 'Tümü'],
        ['skill', `SKILL.md (${skillCount})`],
        ['audio', 'Ses & TTS'],
        ['image', 'Görsel Üretim'],
        ['llm', 'Yerel LLM'],
        ['3d', '3D & Motor'],
      ];
      const q = localAppsQuery.trim().toLowerCase();
      const filtered = localAppsList.filter(a => {
        const isSkill = a.kind === 'skill' || a.installType === 'skill';
        if (localAppsCat === 'skill') {
          if (!isSkill) return false;
        } else if (localAppsCat !== 'all' && a.category !== localAppsCat) {
          return false;
        }
        if (q && !(a.name + ' ' + a.desc + ' ' + (a.chips || []).join(' ')).toLowerCase().includes(q)) return false;
        return true;
      });
      const svcs = window.lastServicesState || {};
      const extraPills = localAppsList
        .filter(a => a.running && a.id !== 'blender' && a.id !== 'fooocus')
        .map(a => `<button type="button" class="ob01-pill on" onclick="stopLocalApp('${esc(a.id)}')" title="${esc(a.name)} (Tıkla: Kapat)"><i></i><span>${esc(a.name.split(' (')[0])}</span>${a.port ? `<code>:${a.port}</code>` : ''}</button>`)
        .join('');
      const runningCount = (svcs.freellmapi ? 1 : 0) + (svcs.modly ? 1 : 0) + (svcs.blender ? 1 : 0) + (svcs.fooocus ? 1 : 0) + localAppsList.filter(a => a.running && a.id !== 'blender' && a.id !== 'fooocus').length;
      return `
        <!-- CONCEPT 01 Search Bar -->
        <div class="ob01-search-row">
          <input class="ob01-search-input" data-sf="localapps" placeholder="Araç, port veya servis ara (SwarmUI, Kokoro, ComfyUI, Blender...)" value="${esc(localAppsQuery)}" oninput="_keepSearchFocus(this,'[data-sf=localapps]',v=>{localAppsQuery=v},renderSettings)">
          <button type="button" id="btnLaunchAllLocal" class="btn-prim" style="height:38px;padding:0 14px;font-size:11.5px;white-space:nowrap" onclick="launchAllLocalApps()">▶ Kurulu Olanları Aç</button>
        </div>

        <!-- Hardware Rotary Knobs Deck (Uploaded Reference Image #1) -->
        ${renderHardwareKnobsDeck()}

        <!-- CONCEPT 01 Live Services Tray (sadece aktif + çekirdek servisler) -->
        <div class="ob01-live-tray" style="padding:10px 12px">
          <div class="ob01-live-hdr">
            <span><span class="dot"></span>LIVE SERVICES</span>
            <span style="color:#8E867A;font-family:ui-monospace,Consolas,monospace">${runningCount} aktif</span>
          </div>
          <div class="ob01-live-pills">
            ${svcs.freellmapi ? `<button type="button" class="ob01-pill on" id="svc-freellm" onclick="toggleService('freellmapi')"><i></i><span>FreeLLMAPI</span><code>:3001</code></button>` : ''}
            ${svcs.modly ? `<button type="button" class="ob01-pill on" id="svc-modly" onclick="toggleService('modly')"><i></i><span>Modly</span><code>:8766</code></button>` : ''}
            ${svcs.blender ? `<button type="button" class="ob01-pill on" id="svc-blender" onclick="toggleService('blender')"><i></i><span>Blender</span><code>:9876</code></button>` : ''}
            ${svcs.fooocus ? `<button type="button" class="ob01-pill on" id="svc-fooocus" onclick="toggleService('fooocus')"><i></i><span>Fooocus</span><code>:7865</code></button>` : ''}
            ${extraPills}
            ${runningCount === 0 ? `<span style="font-size:11.5px;color:#64748B;padding:2px 4px">Şu an aktif servis yok.</span>` : ''}
          </div>
        </div>

        <div class="lapp-toolbar" style="margin-bottom:10px">
          <div class="lapp-pills">
            ${cats.map(([cid, lbl]) => `<button type="button" class="lapp-pill ${localAppsCat === cid ? 'active' : ''}" onclick="localAppsCat='${cid}';renderSettings()">${esc(lbl)}</button>`).join('')}
          </div>
        </div>
        <div id="localAppsBulkMsg" style="font-size:11px;color:#2DD4A0;min-height:14px;margin-bottom:6px"></div>
        ${localAppsCat === 'skill' ? `<div style="font-size:11.5px;color:#C4B5FD;background:rgba(139,92,246,0.10);border:1px solid rgba(167,139,250,0.25);border-radius:10px;padding:8px 12px;margin-bottom:10px;line-height:1.45">🧠 <b>Merkezi MetaNova Becerileri:</b> Buraya eklenen SKILL.md paketleri doğrudan MetaNova'ya bağlanır. MetaNova görev planlarken hangi ajanın hangi beceriyi kullanacağına otomatik karar verir.</div>` : ''}

        <!-- CONCEPT 01 Two-Column Service Toggle Cards -->
        <div class="lapp-grid">
          ${filtered.length ? filtered.map(a => {
            const isSkill = a.kind === 'skill' || a.installType === 'skill';
            const job = a.job;
            const isBusy = job && job.state === 'installing';
            const isErr = job && job.state === 'error';
            const stHtml = isSkill
              ? (a.installed
                ? `<span class="lapp-st on">SKILL.md Aktif</span>`
                : `<span class="lapp-st off">Eksik</span>`)
              : a.running
                ? `<span class="lapp-st on">Running${a.port ? ' · :' + a.port : ''}</span>`
                : a.installed
                  ? `<span class="lapp-st inst">Kurulu</span>`
                  : isBusy
                    ? `<span class="lapp-st inst">⟳ ${esc(job.stage || 'Kuruluyor...')}</span>`
                    : `<span class="lapp-st off">Stopped</span>`;
            const switchBtn = isSkill
              ? `<span style="font-size:9.5px;padding:3px 8px;border-radius:999px;background:rgba(139,92,246,0.18);border:1px solid rgba(167,139,250,0.42);color:#C4B5FD;font-weight:800;white-space:nowrap">SKILL.MD</span>`
              : ((!isBusy && a.installed)
                ? `<button type="button" class="ob01-switch ${a.running ? 'on' : ''}" onclick="${a.running ? `stopLocalApp('${esc(a.id)}')` : `launchLocalApp('${esc(a.id)}')`}" title="${a.running ? 'Durdur' : 'Başlat'}"></button>`
                : `<button type="button" class="ob01-switch" disabled title="Önce indirip kurun"></button>`);
            const actionBtn = isSkill
              ? (a.installed
                ? `<button type="button" class="btn-ghost" style="padding:4px 10px;font-size:11px;border-color:rgba(167,139,250,0.42);color:#DDD6FE" onclick="openSkillPreview('${esc(a.id)}')">Önizle</button>`
                : `<button type="button" class="btn-prim" style="padding:4px 10px;font-size:11px" onclick="installLocalApp('${esc(a.id)}')">Ekle</button>`)
              : (isBusy
                ? `<button type="button" class="btn-ghost" disabled style="padding:4px 9px;font-size:11px;opacity:.65">%${Number(job.pct || 0)}</button>`
                : a.installed
                  ? (a.running && a.webUrl ? `<button type="button" class="btn-ghost" style="padding:4px 9px;font-size:11px" onclick="window.open('${esc(a.webUrl)}','_blank')">↗ Web UI</button>` : '')
                  : `<button type="button" class="btn-prim" style="padding:4px 10px;font-size:11px" onclick="installLocalApp('${esc(a.id)}')">İndir</button>`);
            const catSvg = isSkill
              ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`
              : a.category === 'audio'
                ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg>`
                : a.category === 'image'
                  ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`
                  : a.category === '3d'
                    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`
                    : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/></svg>`;
            return `
              <div class="lapp-card">
                <div class="ob01-card-top">
                  <div style="display:flex;align-items:flex-start;gap:11px;min-width:0;flex:1">
                    <div class="lapp-ico">${catSvg}</div>
                    <div style="min-width:0;flex:1">
                      <div class="lapp-title">${esc(a.name)} ${a.port ? `<span class="ob01-port-badge">:${a.port}</span>` : ''}</div>
                      <div class="lapp-desc" style="margin-top:3px">${esc(a.desc)}</div>
                    </div>
                  </div>
                  ${switchBtn}
                </div>
                ${isBusy ? `<div class="lapp-prog"><div class="lapp-prog-bar" style="width:${Number(job.pct || 5)}%;background:#E09322"></div></div><div class="lapp-log">${esc(job.log || '')}</div>` : ''}
                ${isErr ? `<div class="lapp-log" style="color:#F87171" title="${esc(job.error || '')}">Hata: ${esc(job.error || 'Kurulamadı')}</div>` : ''}
                <div class="lapp-foot" style="margin-top:auto">
                  ${stHtml}
                  <div class="lapp-actions">${actionBtn}</div>
                </div>
              </div>
            `;
          }).join('') : `<div style="font-size:12px;color:#8E867A;padding:16px">Eşleşen yerel uygulama bulunamadı.</div>`}
        </div>
      `;
    }

    async function openSkillPreview(skillId) {
      try {
        const r = await fetch('/api/studio/skill?id=' + encodeURIComponent(skillId));
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'SKILL.md okunamadı');
        let m = document.getElementById('esSkillPreviewModal');
        if (!m) {
          m = document.createElement('div');
          m.id = 'esSkillPreviewModal';
          m.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(4,8,20,0.78);backdrop-filter:blur(10px);display:none;align-items:center;justify-content:center;padding:24px;';
          m.addEventListener('click', (ev) => { if (ev.target === m) closeSkillPreview(); });
          document.body.appendChild(m);
        }
        m.innerHTML = `
          <div style="width:min(860px,94vw);max-height:84vh;display:flex;flex-direction:column;background:rgba(10,16,34,0.97);border:1px solid rgba(167,139,250,0.42);border-radius:16px;box-shadow:0 24px 64px rgba(0,0,0,0.72);overflow:hidden;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid rgba(148,163,255,0.16);">
              <div style="min-width:0">
                <div style="font-size:14px;font-weight:800;color:#EDE9FE;display:flex;align-items:center;gap:8px;">
                  <span style="font-size:10px;padding:2px 7px;border-radius:999px;background:rgba(139,92,246,0.22);border:1px solid rgba(167,139,250,0.45);color:#C4B5FD;">SKILL.md</span>
                  <span>${esc(d.name || skillId)}</span>
                </div>
                <div style="font-size:11px;color:#94A3B8;font-family:Consolas,monospace;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(d.path || '')}</div>
              </div>
              <button type="button" onclick="closeSkillPreview()" style="width:30px;height:30px;border-radius:8px;border:1px solid rgba(148,163,255,0.22);background:rgba(15,23,48,0.8);color:#CBD5E1;cursor:pointer;">✕</button>
            </div>
            <pre style="margin:0;padding:16px 18px;overflow:auto;flex:1;font-family:ui-monospace,Consolas,monospace;font-size:12px;line-height:1.55;color:#E2E8F0;white-space:pre-wrap;word-break:break-word;">${esc(d.content || '')}</pre>
          </div>
        `;
        m.style.display = 'flex';
      } catch (e) {
        if (typeof showToast === 'function') showToast('✕ SKILL.md açılamadı: ' + (e.message || e), 3600, 'err');
      }
    }
    function closeSkillPreview() {
      const m = document.getElementById('esSkillPreviewModal');
      if (m) m.style.display = 'none';
    }

    let peerMeshState = null;
    let peerMeshPollTimer = null;

    async function loadPeerMeshStatus(silent = false) {
      try {
        const r = await fetch('/api/peer/status?_=' + Date.now());
        const d = await r.json();
        if (d.ok) {
          peerMeshState = d;
          if (Array.isArray(d.peerModels)) {
            const nonPeer = availableModels.filter(m => !String(m).startsWith('peer/'));
            availableModels = [...nonPeer, ...d.peerModels.map(x => x.id)];
          }
          if (document.getElementById('modelMenu')?.classList.contains('open')) renderModelMenu();
          if (document.getElementById('settingsModelMenu')?.classList.contains('open')) renderModelMenu();
          if (!silent && isSettingsOpen() && activeSettingsCat === 'mesh') {
            renderSettings();
          }
          if (activeView === 'workspace' && typeof renderWorkspaceBlueprint === 'function') {
            renderWorkspaceBlueprint();
          }
          const tst = d.tunnel?.status;
          const pst = d.p2p?.status;
          if ((tst === 'downloading' || tst === 'starting' || pst === 'downloading' || pst === 'starting') && !peerMeshPollTimer) {
            peerMeshPollTimer = setTimeout(() => { peerMeshPollTimer = null; loadPeerMeshStatus(false); }, 1000);
          }
        }
      } catch {}
    }

    async function togglePeerTunnel(start) {
      await fetch(start ? '/api/peer/tunnel/start' : '/api/peer/tunnel/stop', { method: 'POST', body: '{}' });
      await loadPeerMeshStatus(false);
    }

    let _p2pPollTimer = null;
    function _scheduleP2pPoll() {
      clearTimeout(_p2pPollTimer);
      const st = peerMeshState?.p2p?.status;
      if (st === 'starting' || st === 'downloading') {
        _p2pPollTimer = setTimeout(async () => {
          await loadPeerMeshStatus(false);
          _scheduleP2pPoll();
        }, 900);
      }
    }

    async function togglePeerP2p(start) {
      await fetch(start ? '/api/peer/p2p/start' : '/api/peer/p2p/stop', { method: 'POST', body: '{}' });
      await loadPeerMeshStatus(false);
      _scheduleP2pPoll();
    }

    function _showUpdateBanner(ver) {
      let el = document.getElementById('esUpdateBanner');
      if (el) el.remove();
      el = document.createElement('div');
      el.id = 'esUpdateBanner';
      el.style.cssText = 'position:fixed;top:18px;right:18px;z-index:99999;display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:14px;background:rgba(12,20,44,0.96);border:1px solid rgba(52,211,153,0.48);box-shadow:0 12px 32px rgba(0,0,0,0.45);color:#F1F5F9;font-size:12.5px;max-width:340px';
      el.innerHTML = `<span style="font-size:18px">✨</span><div style="flex:1"><div style="font-weight:700;color:#6EE7B7">Güncelleme hazır (v${esc(ver)})</div><div style="font-size:11.5px;color:#CBD5E1;margin-top:2px">Yeni sürüm indirildi. Uygulamayı kapatıp açınca aktif olur.</div></div><button type="button" onclick="this.parentElement.remove()" style="background:none;border:none;color:#94A3B8;cursor:pointer;font-size:15px;padding:2px 4px" title="Kapat">✕</button>`;
      document.body.appendChild(el);
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('MetaNova Güncellendi', { body: `v${ver} indirildi. Uygulamayı yeniden başlatınca aktif olur.` });
        }
      } catch {}
    }

    let appUpdateState = null;
    let _appUpdateApplying = false;
    async function autoCheckAppUpdate() {
      if (_appUpdateApplying || (typeof IS_DOCK_MODE !== 'undefined' && IS_DOCK_MODE)) return;
      try {
        const r = await fetch('/api/update/check');
        const d = await r.json();
        if (!d || !d.ok) return;
        appUpdateState = d;
        if (d.localVersion) {
          document.querySelectorAll('.app-ver-badge').forEach(el => { el.textContent = 'v' + String(d.localVersion).replace(/^v/i, ''); });
        }
        if (d.hasUpdate) {
          _appUpdateApplying = true;
          const ar = await fetch('/api/update/apply', { method: 'POST', body: '{}' });
          const ad = await ar.json();
          if (ad && ad.ok && ad.updated) {
            const newVer = ad.version || d.remoteVersion;
            appUpdateState = { ...d, hasUpdate: false, appliedVersion: newVer };
            _showUpdateBanner(newVer);
            document.querySelectorAll('.app-ver-badge').forEach(el => { el.textContent = 'v' + String(newVer).replace(/^v/i, ''); });
            if (ad.mode === 'hot') {
              if (typeof showToast === 'function') showToast(`✨ v${newVer} yüklendi — yenileniyor…`, 4500);
              try { await fetch('/api/update/restart', { method: 'POST', body: '{}' }); } catch {}
              const waitReload = (tries = 0) => {
                if (tries > 25) { location.replace('/?_v=' + encodeURIComponent(newVer) + '&t=' + Date.now()); return; }
                fetch('/api/update/check?_=' + Date.now()).then(rr => rr.json()).then(chk => {
                  if (chk && chk.ok) location.replace('/?_v=' + encodeURIComponent(newVer) + '&t=' + Date.now());
                  else setTimeout(() => waitReload(tries + 1), 650);
                }).catch(() => setTimeout(() => waitReload(tries + 1), 650));
              };
              setTimeout(() => waitReload(0), 1500);
            } else {
              if (typeof showToast === 'function') showToast(`✨ v${newVer} kurulumu başlatıldı — otomatik yeniden başlatılacak…`, 6000);
            }
          }
          _appUpdateApplying = false;
        }
      } catch {
        _appUpdateApplying = false;
      }
    }
    setTimeout(autoCheckAppUpdate, 4000);
    setInterval(autoCheckAppUpdate, 10 * 60 * 1000);

    let _sharedModelQuery = '';
    async function toggleSharedModel(modelId) {
      const cur = new Set(peerMeshState?.peerSharedModels || []);
      if (cur.has(modelId)) cur.delete(modelId);
      else cur.add(modelId);
      await savePeerShareSettings({ sharedModels: Array.from(cur), shareCustom: true });
    }
    async function clearSharedModels() {
      await savePeerShareSettings({ sharedModels: [], shareCustom: true });
      if (typeof showToast === 'function') showToast('✓ Tüm AI paylaşımları kapatıldı');
    }
    function filterSharedModels(q) {
      _sharedModelQuery = String(q || '').toLowerCase();
      document.querySelectorAll('.shared-model-row').forEach(el => {
        const hay = (el.getAttribute('data-q') || '');
        el.style.display = (!_sharedModelQuery || hay.includes(_sharedModelQuery)) ? 'flex' : 'none';
      });
    }

    async function savePeerShareSettings(patch) {
      const cur = peerMeshState || {};
      const body = {
        enabled: patch.enabled !== undefined ? patch.enabled : (cur.enabled !== false),
        displayName: patch.displayName !== undefined ? patch.displayName : (cur.displayName || ''),
        shareServices: patch.shareServices !== undefined ? patch.shareServices : (cur.shareServices || { ollama: true, lmstudio: true, freellmapi: false })
      };
      if (patch.sharedModels !== undefined) body.sharedModels = patch.sharedModels;
      if (patch.shareCustom !== undefined) body.shareCustom = patch.shareCustom;
      const r = await fetch('/api/peer/share-settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (d.ok) { peerMeshState = d; renderSettings(); }
    }

    async function regenPeerToken() {
      const ok = await studioConfirm('Yeni güvenlik tokenı üretilsin mi? Eski davet kodları artık çalışmayacaktır.', 'Token Yenile');
      if (!ok) return;
      await fetch('/api/peer/token/regen', { method: 'POST', body: '{}' });
      await loadPeerMeshStatus(false);
    }

    function _flashPeerBtn(btn, state, label, ms = 1900) {
      if (!btn) return;
      if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
      btn.classList.remove('peer-btn-busy', 'peer-btn-ok', 'peer-btn-warn', 'peer-btn-err');
      if (state) btn.classList.add('peer-btn-' + state);
      if (label) btn.innerHTML = label;
      if (ms > 0) {
        clearTimeout(btn._peerFlashTimer);
        btn._peerFlashTimer = setTimeout(() => {
          btn.classList.remove('peer-btn-busy', 'peer-btn-ok', 'peer-btn-warn', 'peer-btn-err');
          if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
        }, ms);
      }
    }

    async function addPeerFriend(btn) {
      const inv = (document.getElementById('peerInviteInput')?.value || '').trim();
      const url = (document.getElementById('peerManualUrl')?.value || '').trim();
      const tok = (document.getElementById('peerManualToken')?.value || '').trim();
      const name = (document.getElementById('peerManualName')?.value || '').trim();
      if (!inv && (!url || !tok)) {
        _flashPeerBtn(btn, 'err', '✕ Kod Yok', 1600);
        if (typeof showToast === 'function') showToast('⚠ Davet kodunu (espeer://...) yapıştır.');
        else await studioAlert('Davet kodunu (espeer://...) yapıştır veya manuel IP + token gir.', 'Eksik Bilgi');
        return;
      }
      _flashPeerBtn(btn, 'busy', '⏳ Bağlanıyor…', 0);
      const body = inv ? { inviteCode: inv, name } : { url, token: tok, name };
      let d = null;
      try {
        const r = await fetch('/api/peer/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        d = await r.json();
      } catch (e) {
        _flashPeerBtn(btn, 'err', '✕ Hata', 2200);
        if (typeof showToast === 'function') showToast('✕ Sunucuya ulaşılamadı');
        await studioAlert('Sunucuya ulaşılamadı: ' + (e.message || e), 'Bağlantı Hatası');
        return;
      }
      if (!d || !d.ok) {
        _flashPeerBtn(btn, 'err', '✕ Geçersiz', 2200);
        if (typeof showToast === 'function') showToast('✕ ' + (d?.error || 'Davet kodu geçersiz'));
        await studioAlert(d?.error || 'Arkadaş eklenemedi.', 'Bağlantı Hatası');
        return;
      }
      if (d.teamRole === 'member') {
        const tLabel = d.teamName || `${d.peer?.name || d.peer?.remoteName || name || 'Arkadaş'} Takımı`;
        localStorage.setItem(TEAM_STORE_KEY, JSON.stringify({ name: tLabel, joined: true, role: 'member', createdAt: Date.now() }));
      } else if (!_getStudioTeam()) {
        const peerLabel = d.peer?.name || d.peer?.remoteName || name || 'Arkadaş';
        localStorage.setItem(TEAM_STORE_KEY, JSON.stringify({ name: d.teamName || `${peerLabel} Takımı`, joined: true, createdAt: Date.now() }));
      }
      ['peerInviteInput', 'peerManualUrl', 'peerManualToken', 'peerManualName'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      await loadPeerMeshStatus(false);
      const pn = d.peer?.name || d.peer?.remoteName || 'Üye';
      if (d.peer?.online) {
        _flashPeerBtn(btn, 'ok', '✓ Bağlandı!', 2200);
        if (typeof showToast === 'function') showToast(`✓ ${pn} bağlandı (Çevrimiçi)`);
      } else {
        _flashPeerBtn(btn, 'warn', '⚠ Port/VPN?', 2600);
        if (typeof showToast === 'function') showToast(`⚠ ${pn} eklendi ama ulaşılamadı (TCP 4174 / Güvenlik Duvarı?)`, 3800);
      }
    }

    async function refreshPeersList(btn) {
      _flashPeerBtn(btn, 'busy', '↻ Taranıyor…', 0);
      try {
        await fetch('/api/peer/refresh', { method: 'POST', body: '{}' });
        await loadPeerMeshStatus(false);
        const online = (peerMeshState?.peers || []).filter(p => p.online).length;
        const total = (peerMeshState?.peers || []).length;
        _flashPeerBtn(btn, online > 0 ? 'ok' : 'warn', `✓ ${online}/${total} Aktif`, 1900);
        if (typeof showToast === 'function') showToast(online > 0 ? `✓ ${online}/${total} üye çevrimiçi` : `⚠ Hiçbir üyeye ulaşılamadı (TCP 4174 kontrol et)`);
      } catch {
        _flashPeerBtn(btn, 'err', '✕ Hata', 1800);
      }
    }

    async function togglePeerFriend(id) {
      await fetch('/api/peer/toggle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
      await loadPeerMeshStatus(false);
    }

    async function removePeerFriend(id, name) {
      const ok = await studioConfirm(`"${name}" arkadaş listesinden kaldırılsın mı?`, 'Arkadaşı Kaldır');
      if (!ok) return;
      await fetch('/api/peer/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
      await loadPeerMeshStatus(false);
    }

    function copyTextToClipboard(txt, msg) {
      const done = () => {
        const el = document.getElementById('settingsSaveMsg');
        if (el) { el.textContent = msg || 'Kopyalandı!'; setTimeout(() => { el.textContent = ''; }, 2200); }
      };
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).then(done).catch(() => {
          const ta = document.createElement('textarea');
          ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0';
          document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); done(); } catch {}
          ta.remove();
        });
      } else {
        const ta = document.createElement('textarea');
        ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch {}
        ta.remove();
      }
    }

    const TEAM_STORE_KEY = 'es_studio_team_v1';
    function _getStudioTeam() {
      try { return JSON.parse(localStorage.getItem(TEAM_STORE_KEY) || 'null'); } catch { return null; }
    }
    async function createStudioTeam() {
      const inp = document.getElementById('teamNameInp');
      const name = (inp?.value || '').trim();
      if (!name) {
        inp?.focus();
        if (typeof showToast === 'function') showToast('⚠ Bir takım adı yaz.');
        return;
      }
      localStorage.setItem(TEAM_STORE_KEY, JSON.stringify({ name, role: 'leader', createdAt: Date.now() }));
      try {
        await fetch('/api/peer/team/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
      } catch {}
      await loadPeerMeshStatus(false);
    }
    async function dissolveStudioTeam() {
      const isMember = peerMeshState?.teamRole === 'member';
      const ok = await studioConfirm(
        isMember ? 'Takımdan ayrılmak istediğine emin misin?' : 'Takımı dağıtıp tüm üyelerin bağlantısını kesmek istediğine emin misin?',
        isMember ? 'Takımdan Ayrıl' : 'Takımı Dağıt'
      );
      if (!ok) return;
      try {
        await fetch('/api/peer/team/dissolve', { method: 'POST', body: '{}' });
      } catch {}
      localStorage.removeItem(TEAM_STORE_KEY);
      await loadPeerMeshStatus(false);
    }

    async function connectLanAiEndpoint(btn) {
      const inp = document.getElementById('lanAiUrlInp');
      const resEl = document.getElementById('lanAiConnRes');
      const rawUrl = (inp ? inp.value : '').trim().replace(/\/+$/, '');
      if (!rawUrl) {
        if (resEl) { resEl.style.color = '#fca5a5'; resEl.textContent = 'Lütfen bir URL gir (ör. http://192.168.1.25:1234/v1).'; }
        return;
      }
      const normUrl = /\/v1$/i.test(rawUrl) ? rawUrl : (rawUrl + '/v1');
      if (inp) inp.value = normUrl;
      if (btn) { btn.disabled = true; btn.textContent = 'Test ediliyor...'; }
      if (resEl) { resEl.style.color = '#7dd3fc'; resEl.textContent = 'Bağlantı kontrol ediliyor...'; }
      try {
        const t0 = performance.now();
        const r = await fetch('/api/studio/providers/test', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ baseUrl: normUrl })
        });
        const data = await r.json();
        const ms = Math.max(1, Math.round(performance.now() - t0));
        if (data && data.ok) {
          const models = Array.isArray(data.models) ? data.models : [];
          await fetch('/api/studio/settings', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              localAiEnabled: true,
              localAiUrl: normUrl,
              localAiModel: models[0] ? (typeof models[0] === 'string' ? models[0] : models[0].id || '') : (studioSettings.localAiModel || '')
            })
          });
          studioSettings.localAiEnabled = true;
          studioSettings.localAiUrl = normUrl;
          if (typeof scanLocalModels === 'function') scanLocalModels();
          if (resEl) {
            resEl.style.color = '#6ee7b7';
            resEl.textContent = `Bağlandı (${ms} ms)${models.length ? ' · ' + models.length + ' model bulundu' : ''}`;
          }
        } else {
          if (resEl) {
            resEl.style.color = '#fca5a5';
            resEl.textContent = 'Bağlantı kurulamadı: ' + ((data && data.error) || 'Sunucu yanıt vermedi');
          }
        }
      } catch (e) {
        if (resEl) { resEl.style.color = '#fca5a5'; resEl.textContent = 'İstek hatası: ' + (e.message || e); }
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Bağlan & Test Et'; }
      }
    }

    function setLanPortPreset(port) {
      const inp = document.getElementById('lanAiUrlInp');
      if (!inp) return;
      const cur = (inp.value || '').trim();
      let host = '192.168.1.X';
      try {
        if (cur) host = new URL(cur.startsWith('http') ? cur : 'http://' + cur).hostname || host;
      } catch {}
      inp.value = `http://${host}:${port}/v1`;
      inp.focus();
    }

    function renderPeerMeshPanel() {
      if (!peerMeshState) {
        loadPeerMeshStatus(false);
        return `<div style="padding:20px;color:var(--muted);font-size:12.5px">Takım ağı yükleniyor...</div>`;
      }
      const st = peerMeshState;
      const p2p = st.p2p || {};
      const sh = st.shareServices || {};
      const myModels = st.myModels || [];
      const peers = st.peers || [];
      const team = _getStudioTeam();
      const isMember = st.teamRole === 'member';
      const roster = Array.isArray(st.roster) ? st.roster : [];
      const teamMemberCount = isMember && roster.length ? roster.length : (peers.length + 1);
      const teamTitle = st.teamName || (team ? team.name : (peers[0]?.name || peers[0]?.remoteName || 'Takım'));
      const lanUrl = (studioSettings && studioSettings.localAiUrl) || '';
      const lanEnabled = Boolean(studioSettings && studioSettings.localAiEnabled && lanUrl);
      const p2pBadge = p2p.status === 'running'
        ? `<span class="lapp-chip" style="color:#6ee7b7;border-color:rgba(52,211,153,0.45)">P2P Açık</span>`
        : (p2p.status === 'downloading' || p2p.status === 'starting')
          ? `<span class="lapp-chip" style="color:#fcd34d">${p2p.status === 'downloading' ? 'İndiriliyor...' : 'Başlatılıyor...'}</span>`
          : `<span class="lapp-chip">P2P Kapalı</span>`;

      if (!team && peers.length === 0) {
        return `
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px">
            <div style="padding:18px;border-radius:12px;border:1px solid rgba(56,189,248,0.24);background:rgba(10,18,34,0.78);display:flex;flex-direction:column;gap:10px">
              <div>
                <div style="font-size:14px;font-weight:700;color:#f1f5f9">Takım Kur</div>
                <div style="font-size:11.5px;color:#94a3b8;margin-top:3px">Yeni bir takım oluştur ve davet koduyla paylaş.</div>
              </div>
              <div style="display:flex;gap:8px;align-items:center">
                <input id="teamNameInp" class="settings-search" style="margin:0;flex:1;min-width:0;background:#071120!important;border-color:rgba(56,189,248,0.24)!important;color:#f1f5f9!important" placeholder="Takım adı" onkeydown="if(event.key==='Enter')createStudioTeam()">
                <button type="button" class="btn-prim" style="padding:8px 18px;font-size:12px;white-space:nowrap" onclick="createStudioTeam()">Kur</button>
              </div>
            </div>
            <div style="padding:18px;border-radius:12px;border:1px solid rgba(148,197,255,0.18);background:rgba(10,18,34,0.78);display:flex;flex-direction:column;gap:10px">
              <div>
                <div style="font-size:14px;font-weight:700;color:#f1f5f9">Davet Kodu ile Katıl</div>
                <div style="font-size:11.5px;color:#94a3b8;margin-top:3px">Arkadaşından aldığın davet kodunu yapıştır.</div>
              </div>
              <div style="display:flex;gap:8px;align-items:center">
                <input id="peerInviteInput" class="settings-search" style="margin:0;flex:1;min-width:0;background:#071120!important;border-color:rgba(148,197,255,0.22)!important;color:#f1f5f9!important;font-family:ui-monospace,Consolas,monospace;font-size:11.5px" placeholder="espeer://...">
                <button type="button" class="btn-ghost" style="padding:8px 18px;font-size:12px;white-space:nowrap" onclick="addPeerFriend(this)">Katıl</button>
              </div>
            </div>
          </div>
        `;
      }

      return `
        <div style="display:flex;flex-direction:column;gap:10px">
          <div style="padding:12px 14px;border-radius:12px;border:1px solid rgba(52,211,153,0.28);background:rgba(16,185,129,0.06);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <div style="font-size:13.5px;font-weight:700;color:#f1f5f9">${esc(teamTitle)}</div>
              <span class="lapp-chip" style="color:#6ee7b7;border-color:rgba(52,211,153,0.40)">${teamMemberCount} üye</span>
              ${p2pBadge}
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              ${!isMember ? (p2p.status === 'running' || p2p.status === 'starting' || p2p.status === 'downloading'
                ? `<button type="button" class="btn-ghost" style="padding:5px 10px;font-size:11.5px;color:#fca5a5" onclick="togglePeerP2p(false)">Durdur</button>`
                : `<button type="button" class="btn-prim" style="padding:5px 12px;font-size:11.5px" onclick="togglePeerP2p(true)">Davet Kodu Al</button>`) : `<span class="lapp-chip">Üye</span>`}
              <button type="button" class="btn-ghost" style="padding:5px 10px;font-size:11px;color:#fda4af;border-color:rgba(251,113,133,0.32)" onclick="dissolveStudioTeam()">${isMember ? 'Ayrıl' : 'Dağıt'}</button>
              <button type="button" class="sw ${st.enabled ? 'on' : ''}" onclick="savePeerShareSettings({enabled:${!st.enabled}})" title="Paylaşımı Aç/Kapat"></button>
            </div>
          </div>

          <div style="padding:12px 14px;border-radius:12px;border:1px solid rgba(148,197,255,0.16);background:rgba(10,18,34,0.72);display:flex;flex-direction:column;gap:8px">
            ${!isMember && p2p.error ? `<div style="font-size:11px;color:#fca5a5">Hata: ${esc(p2p.error)}</div>` : ''}
            ${!isMember && p2p.status === 'running' && st.p2pInvite ? `
              <div style="display:flex;gap:6px;align-items:center">
                <input class="settings-search" style="margin:0;flex:1;min-width:0;font-size:11px;font-family:ui-monospace,Consolas,monospace;background:#071120!important" readonly value="${esc(st.p2pInvite)}">
                <button type="button" class="btn-prim" style="padding:6px 12px;font-size:11.5px;white-space:nowrap" onclick="copyTextToClipboard('${esc(st.p2pInvite)}','Davet kodu kopyalandı!')">Kopyala</button>
              </div>
            ` : ''}
            ${!isMember ? `
            <div style="display:flex;gap:8px;align-items:center">
              <input id="peerInviteInput" class="settings-search" style="margin:0;flex:1;min-width:0;background:#071120!important;color:#f1f5f9!important;font-family:ui-monospace,Consolas,monospace;font-size:11.5px" placeholder="Üye ekle: espeer://...">
              <button type="button" class="btn-ghost" style="padding:6px 12px;font-size:11.5px;white-space:nowrap" onclick="addPeerFriend(this)">+ Ekle</button>
            </div>
            ` : `<div style="font-size:11.5px;color:#94a3b8">Yalnızca takım lideri yeni üye davet edebilir.</div>`}
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:11px">
              <span style="color:#64748b">Paylaş:</span>
              <button type="button" class="am-pill ${sh.ollama !== false ? 'active' : ''}" onclick="savePeerShareSettings({shareServices:{...peerMeshState.shareServices,ollama:${sh.ollama === false}}})">Ollama</button>
              <button type="button" class="am-pill ${sh.lmstudio !== false ? 'active' : ''}" onclick="savePeerShareSettings({shareServices:{...peerMeshState.shareServices,lmstudio:${sh.lmstudio === false}}})">LM Studio</button>
              <button type="button" class="am-pill ${sh.freellmapi ? 'active' : ''}" onclick="savePeerShareSettings({shareServices:{...peerMeshState.shareServices,freellmapi:${!sh.freellmapi}}})">FreeLLMAPI</button>
            </div>
          </div>

          <div style="padding:12px 14px;border-radius:12px;border:1px solid rgba(148,197,255,0.16);background:rgba(10,18,34,0.72);display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <div style="font-size:12.5px;font-weight:700;color:#f1f5f9">Üyeler (${teamMemberCount})</div>
              <button type="button" class="btn-ghost" style="padding:4px 10px;font-size:11px" onclick="refreshPeersList(this)">Yenile</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px">
              ${isMember && roster.length ? roster.map(m => `
                <div style="padding:9px 12px;border-radius:9px;border:1px solid ${m.isSelf ? 'rgba(56,189,248,0.28)' : 'rgba(148,197,255,0.14)'};background:${m.isSelf ? 'rgba(56,189,248,0.06)' : 'rgba(7,17,32,0.7)'};display:flex;align-items:center;justify-content:space-between;gap:8px">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0">
                    <span style="width:7px;height:7px;border-radius:50%;background:${m.online ? '#34d399' : '#f43f5e'};flex-shrink:0"></span>
                    <strong style="font-size:12px;color:#f1f5f9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.name || 'Üye')}</strong>
                    <span class="lapp-chip">${m.role === 'leader' ? 'Lider' : 'Üye'}${m.isSelf ? ' · Sen' : ''}</span>
                  </div>
                  <span style="font-size:11px;color:${m.online ? '#6ee7b7' : '#64748b'};white-space:nowrap">${m.online ? `${m.modelCount || 0} model` : 'Çevrimdışı'}</span>
                </div>
              `).join('') : `
              <div style="padding:9px 12px;border-radius:9px;border:1px solid rgba(56,189,248,0.28);background:rgba(56,189,248,0.06);display:flex;align-items:center;justify-content:space-between;gap:8px">
                <div style="display:flex;align-items:center;gap:8px;min-width:0">
                  <span style="width:7px;height:7px;border-radius:50%;background:#34d399;flex-shrink:0"></span>
                  <strong style="font-size:12px;color:#f1f5f9">${esc(st.displayName || 'Bu Bilgisayar')}</strong>
                  <span class="lapp-chip" style="color:#7dd3fc;border-color:rgba(56,189,248,0.40)">Lider · Sen</span>
                </div>
                <span style="font-size:11px;color:#6ee7b7;white-space:nowrap">${myModels.length} yerel model</span>
              </div>
              ${peers.map(p => `
                <div style="padding:9px 12px;border-radius:9px;border:1px solid rgba(148,197,255,0.14);background:rgba(7,17,32,0.7);display:flex;align-items:center;justify-content:space-between;gap:8px">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0">
                    <span style="width:7px;height:7px;border-radius:50%;background:${p.online ? '#34d399' : '#f43f5e'};flex-shrink:0"></span>
                    <strong style="font-size:12px;color:#f1f5f9">${esc(p.name || p.remoteName || 'Üye')}</strong>
                    <span style="font-size:11px;color:${p.online ? '#6ee7b7' : '#fca5a5'}">${p.online ? `${p.latencyMs || 0} ms` : 'Çevrimdışı'}</span>
                    <span style="font-size:11px;color:#64748b">${p.error ? esc(p.error) : ((p.models || []).length ? `${p.models.length} model` : 'Model yok')}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                    <button type="button" class="sw ${p.enabled !== false ? 'on' : ''}" onclick="togglePeerFriend('${esc(p.id)}')"></button>
                    <button type="button" class="btn-ghost" style="padding:4px 8px;font-size:11px;color:#fca5a5" onclick="removePeerFriend('${esc(p.id)}','${esc(p.name || 'Üye').replace(/'/g, "\\'")}')">Çıkar</button>
                  </div>
                </div>
              `).join('')}`}
            </div>
          </div>

          <details style="border-radius:12px;border:1px solid rgba(148,197,255,0.14);background:rgba(7,17,32,0.5);padding:10px 14px">
            <summary style="cursor:pointer;font-size:12px;font-weight:600;color:#94a3b8;user-select:none">Cihaz Adı &amp; Token</summary>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px">
              <input id="peerMyNameInp" class="settings-search" style="margin:0;flex:1;min-width:160px;background:#071120!important;color:#f1f5f9!important" value="${esc(st.displayName || '')}" placeholder="Cihaz adı">
              <button type="button" class="btn-ghost" style="padding:6px 10px;font-size:11.5px" onclick="savePeerShareSettings({displayName:document.getElementById('peerMyNameInp').value})">Adı Kaydet</button>
              <button type="button" class="btn-ghost" style="padding:6px 10px;font-size:11.5px" onclick="regenPeerToken()">Token Yenile</button>
            </div>
          </details>
        </div>
      `;
    }



    function toggleSettingsAcc(catId) {
      if (activeSettingsCat === catId) {
        activeSettingsCat = '';
      } else {
        activeSettingsCat = catId;
      }
      renderSettings();
    }

    function renderSettings() {
      const sv = document.getElementById('settingsView');
      if (!sv) return;
      const en = (typeof getStudioLang === 'function' && getStudioLang() === 'en');
      const prevStack = sv.querySelector('.ga-stack');
      const savedStackScroll = prevStack ? prevStack.scrollTop : 0;
      const savedSvScroll = sv.scrollTop || 0;
      const prevActive = document.activeElement;
      const wasSearchFocused = Boolean(prevActive && prevActive.classList && prevActive.classList.contains('ga-search'));
      const searchSelStart = wasSearchFocused ? prevActive.selectionStart : null;
      const searchSelEnd = wasSearchFocused ? prevActive.selectionEnd : null;
      if (activeSettingsCat === 'advanced') activeSettingsCat = 'general';
      const q = settingsQuery.trim().toLowerCase();
      const row = (lbl, desc, ctrl, cat) => {
        if (q && !(lbl + ' ' + desc).toLowerCase().includes(q)) return '';
        return `<div class="settings-row"><div><div class="settings-row-lbl">${lbl}</div><div class="settings-row-desc">${desc}</div></div><div>${ctrl}</div></div>`;
      };
      const chevSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
      const catIcons = {
        general: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/></svg>`,
        api: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 2-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>`,
        models: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/></svg>`,
        localapps: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 20h10M12 16v4"/></svg>`,
        mesh: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5M15 19c0-2 1.8-3.5 4-3.5"/></svg>`,
        agents: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M9 13h.01M15 13h.01"/></svg>`,
        integrations: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 7v10M16 7v6"/></svg>`
      };

      const sState = window.lastServicesState || {};
      const runningLocal = (sState.freellmapi ? 1 : 0) + (sState.modly ? 1 : 0) + (sState.blender ? 1 : 0) + (sState.fooocus ? 1 : 0) + (localAppsList || []).filter(a => a.running && a.id !== 'blender' && a.id !== 'fooocus').length;
      const connectedProviders = (() => {
        try { return getBuiltInProvidersMeta().filter(p => p.connected).length; } catch { return 0; }
      })();

      const generalRows = [
        row(t('set_lang_lbl'), t('set_lang_desc'), `
          <div style="display:inline-flex;gap:6px;align-items:center">
            <button type="button" class="av-style-pill ${getStudioLang() === 'tr' ? 'active' : ''}" style="padding:5px 12px" onclick="saveSetting({language:'tr'})"><span>Türkçe</span></button>
            <button type="button" class="av-style-pill ${getStudioLang() === 'en' ? 'active' : ''}" style="padding:5px 12px" onclick="saveSetting({language:'en'})"><span>English</span></button>
          </div>`, 'general'),
        row(t('set_defview_lbl'), t('set_defview_desc'), `
          <select class="mini-select" onchange="saveSetting({defaultView:this.value})">
            <option value="chat" ${studioSettings.defaultView === 'chat' ? 'selected' : ''}>${t('nav_chat')}</option>
            <option value="overview" ${studioSettings.defaultView === 'overview' ? 'selected' : ''}>${t('nav_overview')}</option>
          </select>`, 'general'),
        row(t('set_trello_sync_lbl'), t('set_trello_sync_desc'), `
          <select class="mini-select" onchange="saveSetting({trelloSyncSec:Number(this.value)})">
            <option value="0" ${Number(studioSettings.trelloSyncSec) === 0 ? 'selected' : ''}>${t('set_off')}</option>
            <option value="30" ${Number(studioSettings.trelloSyncSec) === 30 ? 'selected' : ''}>${t('set_sec_30')}</option>
            <option value="60" ${Number(studioSettings.trelloSyncSec) === 60 ? 'selected' : ''}>${t('set_sec_60')}</option>
            <option value="300" ${Number(studioSettings.trelloSyncSec) === 300 ? 'selected' : ''}>${t('set_min_5')}</option>
          </select>`, 'general'),
        row(t('set_theme_lbl'), t('set_theme_desc'), `
          <select class="mini-select" onchange="saveSetting({theme:this.value})">
            ${Object.entries(STUDIO_THEMES).map(([k, v]) => `<option value="${k}" ${studioSettings.theme === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
          </select>`, 'general'),
        row(t('set_bgeff_lbl'), t('set_bgeff_desc'), `
          <select class="mini-select" onchange="saveSetting({bgEffect:this.value})">
            ${BG_EFFECTS.map(([k, lbl]) => `<option value="${k}" ${(studioSettings.bgEffect || 'auto') === k ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
          </select>`, 'general'),
        row(t('set_agstyle_lbl'), t('set_agstyle_desc'), `
          <div class="av-style-pills">
            ${AGENT_STYLES.map(s => `
              <button type="button" class="av-style-pill ${(studioSettings.agentStyle || 'visor') === s.id ? 'active' : ''}" onclick="saveSetting({agentStyle:'${s.id}'}).then(()=>{renderSidebarAgents();if(typeof renderHudDrawer==='function')renderHudDrawer();lastAgentsSig='';loadAgents();renderSettings();})">
                ${studioAvatarSvg({ name: 'Oyun Mimarı' }, 22, s.id)}
                <span>${esc(s.name)}</span>
              </button>`).join('')}
          </div>`, 'general'),
        row(t('set_clickfx_lbl'), t('set_clickfx_desc'), `
          <div style="display:flex;align-items:center;gap:8px" onmouseenter="startFxLoop()" onmouseleave="stopFxLoop()">
            <button id="fxHoverPreview" class="btn-ghost" style="padding:5px 11px;font-size:11.5px;border-color:var(--cyan);color:var(--cyan)" title="${esc(t('set_clickfx_desc'))}">${t('set_preview')}</button>
            <select class="mini-select" onchange="saveSetting({clickEffect:this.value}).then(()=>{const b=document.getElementById('fxHoverPreview');if(b)playBtnEffect(this.value,b);})">
              ${CLICK_EFFECTS.map(([k, lbl]) => `<option value="${k}" ${studioSettings.clickEffect === k ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
            </select>
          </div>`, 'general'),
        row(t('set_livepoll_lbl'), t('set_livepoll_desc'), `
          <button class="sw ${studioSettings.liveAgentPoll ? 'on' : ''}" onclick="saveSetting({liveAgentPoll:!studioSettings.liveAgentPoll})"></button>`, 'general')
      ].filter(Boolean);

      const modelsRows = [
        row(t('set_defmod_lbl'), t('set_defmod_desc'), (() => {
          const sm = resolveModelMeta(studioSettings.defaultModel || 'gemini-api/gemini-3.5-flash');
          return `<div class="model-picker" id="settingsModelPickerWrap">
            <button class="model-pill" id="settingsModelBtn" onclick="toggleModelMenu(event,'settings')">
              <span class="model-ico">${iconSvg(sm.fam.icon || 'gemini')}</span>
              <span>${esc(sm.fam.name)}</span>
              <span class="model-pill-eff">${esc(sm.variant.label || '')}</span>
              <span style="opacity:.6;font-size:11px;margin-left:1px">⌄</span>
            </button>
            <div class="model-menu" id="settingsModelMenu" style="bottom:auto;top:calc(100% + 8px);right:0;left:auto"></div>
          </div>`;
        })(), 'models'),
        row(t('set_hist_lbl'), t('set_hist_desc'), `
          <select class="mini-select" onchange="saveSetting({historyLimit:Number(this.value)})">
            <option value="20" ${Number(studioSettings.historyLimit) === 20 ? 'selected' : ''}>20 ${t('set_msgs')}</option>
            <option value="40" ${Number(studioSettings.historyLimit) === 40 ? 'selected' : ''}>40 ${t('set_msgs')}</option>
            <option value="60" ${Number(studioSettings.historyLimit) === 60 ? 'selected' : ''}>60 ${t('set_msgs')}</option>
            <option value="80" ${Number(studioSettings.historyLimit) === 80 ? 'selected' : ''}>80 ${t('set_msgs')}</option>
          </select>`, 'models'),
        row(t('set_autocomp_lbl'), t('set_autocomp_desc'), `
          <button class="sw ${studioSettings.autoCompact !== false ? 'on' : ''}" onclick="saveSetting({autoCompact:!(studioSettings.autoCompact !== false)})"></button>`, 'models'),
        row(t('set_fb_lbl'), t('set_fb_desc'), `
          <button class="sw ${studioSettings.fallbackEnabled !== false ? 'on' : ''}" onclick="saveSetting({fallbackEnabled:!(studioSettings.fallbackEnabled !== false)})"></button>`, 'models'),
        row(t('set_fbsel_lbl'), t('set_fbsel_desc'), (() => {
          const curFb = studioSettings.fallbackModel || 'freellmapi/auto';
          const fbOpts = [
            { id: 'freellmapi/auto', label: 'FreeLLMAPI (:3001) • Auto' },
            { id: 'freellmapi/claude-sonnet', label: 'FreeLLMAPI (:3001) • Claude Sonnet' },
            { id: 'freellmapi/gpt-4o', label: 'FreeLLMAPI (:3001) • GPT-4o' },
            { id: 'freellmapi/gemini-pro', label: 'FreeLLMAPI (:3001) • Gemini Pro' },
            ...(Array.isArray(localDetectedModels) ? localDetectedModels.map(lm => ({ id: 'local/' + lm.name, label: `${lm.provider} • ${lm.name}` })) : [])
          ];
          const hasCur = fbOpts.some(o => o.id === curFb);
          if (!hasCur && curFb) fbOpts.unshift({ id: curFb, label: curFb });
          return `<select class="mini-select" style="max-width:240px" onchange="saveSetting({fallbackModel:this.value})">
              ${fbOpts.map(o => `<option value="${esc(o.id)}" ${curFb === o.id ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
            </select>`;
        })(), 'models'),
        row(t('set_apikeys_lbl'), t('set_apikeys_desc'), `
          <button class="btn-ghost" onclick="settingsQuery='';activeSettingsCat='api';settingsApiRoute='list';renderSettings()">${t('set_open_api')}</button>`, 'models')
      ].filter(Boolean);

      const agentsRows = [
        row(t('set_agmod_lbl'), t('set_agmod_desc'), (() => {
          const curAgM = studioSettings.agentDefaultModel || 'freellmapi/auto';
          return `<select class="mini-select" style="max-width:255px" onchange="saveSetting({agentDefaultModel:this.value})">
              ${agentModelOptionsHtml(curAgM)}
            </select>`;
        })(), 'agents'),
        row(t('set_maxag_lbl'), t('set_maxag_desc'), `
          <select class="mini-select" onchange="saveSetting({maxConcurrentAgents:Number(this.value)})">
            <option value="1" ${(Number(studioSettings.maxConcurrentAgents) || 1) === 1 ? 'selected' : ''}>${t('set_ag_1')}</option>
            <option value="2" ${Number(studioSettings.maxConcurrentAgents) === 2 ? 'selected' : ''}>2 ${t('set_ag_n')}</option>
            <option value="3" ${Number(studioSettings.maxConcurrentAgents) === 3 ? 'selected' : ''}>3 ${t('set_ag_n')}</option>
            <option value="4" ${Number(studioSettings.maxConcurrentAgents) === 4 ? 'selected' : ''}>4 ${t('set_ag_n')}</option>
            <option value="5" ${Number(studioSettings.maxConcurrentAgents) === 5 ? 'selected' : ''}>5 ${t('set_ag_n')}</option>
          </select>`, 'agents'),
        row(t('set_lowpwr_lbl'), t('set_lowpwr_desc'), `
          <button class="sw ${studioSettings.lowPowerMode ? 'on' : ''}" onclick="saveSetting({lowPowerMode:!studioSettings.lowPowerMode})"></button>`, 'agents'),
        row(t('set_cool_lbl'), t('set_cool_desc'), `
          <select class="mini-select" onchange="saveSetting({agentCooldownSec:Number(this.value)})">
            <option value="1" ${Number(studioSettings.agentCooldownSec) === 1 ? 'selected' : ''}>1.0 s</option>
            <option value="2" ${Number(studioSettings.agentCooldownSec) === 2 ? 'selected' : ''}>2.0 s</option>
            <option value="3" ${Number(studioSettings.agentCooldownSec) === 3 ? 'selected' : ''}>3.0 s</option>
            <option value="5" ${Number(studioSettings.agentCooldownSec) === 5 ? 'selected' : ''}>5.0 s</option>
          </select>`, 'agents'),
        row(t('set_auto3d_lbl'), t('set_auto3d_desc'), `
          <button class="sw ${studioSettings.auto3dRender ? 'on' : ''}" onclick="saveSetting({auto3dRender:!studioSettings.auto3dRender})"></button>`, 'agents'),
        row(t('set_auton_lbl'), t('set_auton_desc'), `
          <button class="sw ${studioSettings.autonomousMode ? 'on' : ''}" onclick="saveSetting({autonomousMode:!studioSettings.autonomousMode})"></button>`, 'agents'),
        row(t('set_revloop_lbl'), t('set_revloop_desc'), `
          <button class="sw ${studioSettings.agenticReviewLoop !== false ? 'on' : ''}" onclick="saveSetting({agenticReviewLoop:!(studioSettings.agenticReviewLoop!==false)})"></button>`, 'agents'),
        row(t('set_replan_lbl'), t('set_replan_desc'), `
          <select class="mini-select" onchange="saveSetting({maxReplanRounds:Number(this.value)})">
            <option value="0" ${Number(studioSettings.maxReplanRounds) === 0 ? 'selected' : ''}>0</option>
            <option value="1" ${Number(studioSettings.maxReplanRounds) === 1 ? 'selected' : ''}>1</option>
            <option value="2" ${(studioSettings.maxReplanRounds === undefined || Number(studioSettings.maxReplanRounds) === 2) ? 'selected' : ''}>2</option>
            <option value="3" ${Number(studioSettings.maxReplanRounds) === 3 ? 'selected' : ''}>3</option>
          </select>`, 'agents'),
        row(en ? 'Voice Reply Engine (TTS)' : 'Sesli Yanıt Motoru (TTS)', en ? 'Choose fast offline Piper, natural Edge Neural, or browser voice.' : 'Hızlı çevrimdışı Piper, doğal Edge Neural (TR) veya tarayıcı sesini seç.', `
          <div style="display:flex;gap:6px;align-items:center">
            <select class="mini-select" onchange="setVoiceEngine(this.value)">
              <option value="auto" ${(localStorage.getItem('es_voice_engine')||'auto')==='auto'?'selected':''}>${en?'Auto (Emel Neural · Natural)':'Otomatik (Emel · Doğal TR)'}</option>
              <option value="edge-emel" ${localStorage.getItem('es_voice_engine')==='edge-emel'?'selected':''}>Emel (Kadın · Doğal TR)</option>
              <option value="edge-ahmet" ${localStorage.getItem('es_voice_engine')==='edge-ahmet'?'selected':''}>Ahmet (Erkek · Doğal TR)</option>
              <option value="edge-ava" ${localStorage.getItem('es_voice_engine')==='edge-ava'?'selected':''}>Ava (Kadın · Çok Dilli Yumuşak)</option>
              <option value="edge-andrew" ${localStorage.getItem('es_voice_engine')==='edge-andrew'?'selected':''}>Andrew (Erkek · Çok Dilli Sakin)</option>
              <option value="edge-emma" ${localStorage.getItem('es_voice_engine')==='edge-emma'?'selected':''}>Emma (Kadın · Çok Dilli Enerjik)</option>
              <option value="edge-brian" ${localStorage.getItem('es_voice_engine')==='edge-brian'?'selected':''}>Brian (Erkek · Çok Dilli Derin)</option>
              <option value="piper" ${localStorage.getItem('es_voice_engine')==='piper'?'selected':''}>Piper Yerel (Offline Yedek)</option>
              <option value="browser" ${localStorage.getItem('es_voice_engine')==='browser'?'selected':''}>${en?'Browser':'Tarayıcı'}</option>
            </select>
            <button class="btn-ghost" type="button" onclick="testVoicePlayback()">${en?'Test':'Sesi Test Et'}</button>
          </div>`, 'agents'),
        row(en ? 'Speech Recognition (STT)' : 'Konuşma Tanıma (STT)', en ? 'Whisper Small is more accurate for Turkish; Base is faster.' : 'Whisper Small Türkçede daha doğru anlar; Base daha hızlıdır.', `
          <select class="mini-select" onchange="setVoiceSttModel(this.value)">
            <option value="small" ${(localStorage.getItem('es_voice_stt_model')||'small')==='small'?'selected':''}>Small (${en?'Accurate TR':'Doğru TR'} · ~1.8s)</option>
            <option value="base" ${(localStorage.getItem('es_voice_stt_model')||'small')==='base'?'selected':''}>Base (${en?'Fast':'Hızlı'} · ~0.6s)</option>
          </select>`, 'agents'),
        row(en ? 'Listening Pace (VAD)' : 'Dinleme Hızı (VAD)', en ? 'Silence wait before sending your spoken turn.' : 'Konuşman bitince göndermeden önce beklenecek sessizlik süresi.', `
          <select class="mini-select" onchange="setVoiceVadMode(this.value)">
            <option value="fast" ${localStorage.getItem('es_voice_vad_mode')==='fast'?'selected':''}>${en?'Fast':'Hızlı'} (650ms)</option>
            <option value="balanced" ${(localStorage.getItem('es_voice_vad_mode')||'balanced')==='balanced'?'selected':''}>${en?'Balanced':'Dengeli'} (850ms)</option>
            <option value="relaxed" ${localStorage.getItem('es_voice_vad_mode')==='relaxed'?'selected':''}>${en?'Relaxed':'Rahat'} (1250ms)</option>
          </select>`, 'agents')
      ].filter(Boolean);

      const integrationsRows = [
        row(t('set_refdir_lbl'), t('set_refdir_desc'), `
          <div style="display:flex;gap:6px">
            <input id="refDirInp" class="mini-select" style="width:190px;padding:6px 10px" placeholder="Otomatik (bilgisayara göre)" value="${esc(studioSettings.referencesDir || '')}">
            <button class="btn-ghost" onclick="saveSetting({referencesDir:document.getElementById('refDirInp').value})">${t('set_save')}</button>
          </div>`, 'integrations'),
        row(t('set_moddir_lbl'), t('set_moddir_desc'), `
          <div style="display:flex;gap:6px">
            <input id="modDirInp" class="mini-select" style="width:190px;padding:6px 10px" placeholder="Otomatik (bilgisayara göre)" value="${esc(studioSettings.modelsDir || '')}">
            <button class="btn-ghost" onclick="saveSetting({modelsDir:document.getElementById('modDirInp').value})">${t('set_save')}</button>
          </div>`, 'integrations')
      ].filter(Boolean);

      const trelloApiRow = row(t('set_trello_api_lbl'), t('set_trello_api_desc'), `
          <div style="display:flex;gap:6px">
            <button class="btn-ghost" onclick="openTrelloModal()">Key / Token</button>
            <button class="sync-btn" onclick="handleTrelloBtn()">↻ Sync</button>
          </div>`, 'api');

      const sections = [
        { id: 'general', title: t('set_sec_general'), badge: 'Galaxy', badgeCls: 'cyan', count: `${generalRows.length} ${t('set_cnt_settings')}`, body: generalRows.join('') },
        { id: 'api', title: t('set_sec_api'), badge: connectedProviders > 0 ? `${connectedProviders} ${t('set_badge_connected')}` : t('set_badge_ready'), badgeCls: connectedProviders > 0 ? 'emerald' : 'indigo', count: t('set_cnt_providers'), special: true, body: (activeSettingsCat === 'api' && !q) ? `${settingsApiRoute !== 'list' ? `<div class="ga-acc-sub-hdr"><button class="btn-ghost" style="padding:4px 10px;font-size:11.5px" onclick="settingsApiRoute='list';renderSettings()">${t('set_back_list')}</button><span>${t('set_provider_hdr')}</span></div>` : ''}${renderApiSettingsPanel()}${settingsApiRoute === 'list' ? `<div style="margin-top:12px;border-top:1px solid rgba(255,255,255,0.08);padding-top:10px">${trelloApiRow}</div>` : ''}` : '' },
        { id: 'models', title: t('set_sec_models'), badge: t('set_badge_auto'), badgeCls: 'violet', count: `${modelsRows.length} ${t('set_cnt_settings')}`, body: modelsRows.join('') },
        { id: 'localapps', title: t('set_sec_localapps'), badge: runningLocal > 0 ? `${runningLocal} ${t('set_badge_live')}` : t('set_badge_local'), badgeCls: runningLocal > 0 ? 'emerald' : 'indigo', count: t('set_cnt_services'), special: true, body: (activeSettingsCat === 'localapps' && !q) ? renderLocalAppsPanel() : '' },
        { id: 'integrations', title: t('set_sec_integrations'), badge: t('set_badge_linked'), badgeCls: 'emerald', count: `${integrationsRows.length} ${t('set_cnt_settings')}`, body: integrationsRows.join('') },
        { id: 'agents', title: t('set_sec_agents'), badge: `${Number(studioSettings.maxConcurrentAgents) || 1} ${t('set_badge_conc')}`, badgeCls: 'violet', count: `${agentsRows.length} ${t('set_cnt_settings')}`, body: agentsRows.join('') }
      ];

      const visibleSections = q
        ? sections.filter(s => !s.special && s.body.length > 0)
        : sections;

      sv.innerHTML = `
        <div class="settings-modal-hdr">
          <div class="ga-crumb">
            <span class="ga-crumb-dot"></span>
            <span>${t('set_studio')}</span>
            <span class="ga-crumb-sep">//</span>
            <span class="ga-crumb-cur">${t('set_title')}</span>
          </div>
          <button type="button" class="ga-hdr-close" onclick="closeSettingsModal()" title="${esc(t('set_close'))} (Esc)">✕</button>
        </div>
        <div class="ga-search-wrap">
          <input class="ga-search" data-sf="ga" placeholder="${esc(t('set_search'))}" value="${esc(settingsQuery)}" oninput="_keepSearchFocus(this,'[data-sf=ga]',v=>{settingsQuery=v},renderSettings)">
        </div>
        <div class="ga-stack">
          ${visibleSections.length ? visibleSections.map(s => {
            const isOpen = q ? true : (activeSettingsCat === s.id);
            return `
              <div class="ga-acc ${isOpen ? 'open' : ''}">
                <button type="button" class="ga-acc-hdr" onclick="toggleSettingsAcc('${s.id}')">
                  <div class="ga-acc-left">
                    <span class="ga-acc-ico">${catIcons[s.id] || ''}</span>
                    <span class="ga-acc-title">${esc(s.title)}</span>
                  </div>
                  <div class="ga-acc-right">
                    <span class="ga-badge ${s.badgeCls}"><i></i>${esc(s.badge)}</span>
                    <span class="ga-acc-cnt">${esc(s.count)}</span>
                    <span class="ga-chev">${chevSvg}</span>
                  </div>
                </button>
                <div class="ga-acc-body">${isOpen ? s.body : ''}</div>
              </div>`;
          }).join('') : `<div style="text-align:center;color:#64748B;font-size:12.5px;padding:28px 0">${t('set_empty')}</div>`}
        </div>
        <div class="ob01-footer">
          <div style="display:flex;align-items:center;gap:12px">
            <span>${runningLocal} ${t('set_running_svcs')}</span>
            <span id="settingsSaveMsg" style="font-size:11px;color:#34D399;min-width:72px"></span>
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            <button type="button" class="btn-ghost" style="padding:6px 14px;font-size:12px" onclick="closeSettingsModal()">${t('set_close')}</button>
            <button type="button" class="btn-prim" style="padding:6px 14px;font-size:12px" onclick="saveSetting({localKnobs:{...hwKnobsState}});closeSettingsModal()">${t('set_save_close')}</button>
          </div>
        </div>
      `;
      if (typeof enhanceMiniSelects === 'function') enhanceMiniSelects(sv);
      const newStack = sv.querySelector('.ga-stack');
      if (newStack && savedStackScroll > 0) newStack.scrollTop = savedStackScroll;
      if (savedSvScroll > 0) sv.scrollTop = savedSvScroll;
      if (wasSearchFocused) {
        const sInp = sv.querySelector('.ga-search');
        if (sInp) {
          sInp.focus();
          try { if (searchSelStart !== null && searchSelEnd !== null) sInp.setSelectionRange(searchSelStart, searchSelEnd); } catch {}
        }
      }
    }

    let activeCSelectMenu = null;
    let activeCSelectBtn = null;
    function closeCSelectMenu() {
      if (activeCSelectMenu) { activeCSelectMenu.remove(); activeCSelectMenu = null; }
      if (activeCSelectBtn) { activeCSelectBtn.classList.remove('open'); activeCSelectBtn = null; }
    }
    function enhanceMiniSelects(root = document) {
      root.querySelectorAll('select.mini-select').forEach(sel => {
        if (sel.dataset.cselectDone) return;
        sel.dataset.cselectDone = '1';
        sel.style.display = 'none';
        const wrap = document.createElement('div');
        wrap.className = 'cselect-wrap';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cselect-btn';
        if (sel.style.maxWidth) btn.style.maxWidth = sel.style.maxWidth;
        const lbl = document.createElement('span');
        lbl.className = 'cselect-lbl';
        const syncLbl = () => {
          const opt = sel.options[sel.selectedIndex];
          lbl.textContent = opt ? opt.textContent : (sel.value || 'Seç...');
        };
        syncLbl();
        btn.innerHTML = '';
        btn.appendChild(lbl);
        btn.insertAdjacentHTML('beforeend', '<svg class="cselect-caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6l4 4 4-4"/></svg>');
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const wasOpen = activeCSelectBtn === btn;
          closeCSelectMenu();
          if (wasOpen) return;
          const rect = btn.getBoundingClientRect();
          const menu = document.createElement('div');
          menu.className = 'cselect-menu open';
          let lastGrp = null;
          Array.from(sel.options).forEach(opt => {
            const grp = opt.parentElement && opt.parentElement.tagName === 'OPTGROUP' ? opt.parentElement.label : null;
            if (grp && grp !== lastGrp) {
              lastGrp = grp;
              const h = document.createElement('div');
              h.style.cssText = 'padding:8px 12px 4px;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);pointer-events:none';
              h.textContent = grp;
              menu.appendChild(h);
            }
            if (opt.disabled) {
              const d = document.createElement('div');
              d.style.cssText = 'padding:6px 12px;font-size:11.5px;color:var(--muted);opacity:.7;pointer-events:none';
              d.textContent = opt.textContent;
              menu.appendChild(d);
              return;
            }
            const item = document.createElement('button');
            item.type = 'button';
            const isSel = opt.value === sel.value;
            item.className = 'cselect-opt' + (isSel ? ' active' : '');
            item.innerHTML = `<span>${esc(opt.textContent)}</span>${isSel ? '<span class="cselect-check">✓</span>' : ''}`;
            item.addEventListener('click', ev => {
              ev.stopPropagation();
              sel.value = opt.value;
              syncLbl();
              closeCSelectMenu();
              sel.dispatchEvent(new Event('change', { bubbles: true }));
            });
            menu.appendChild(item);
          });
          document.body.appendChild(menu);
          const mRect = menu.getBoundingClientRect();
          const top = (rect.bottom + 6 + mRect.height > window.innerHeight) ? Math.max(8, rect.top - mRect.height - 6) : rect.bottom + 6;
          const left = Math.min(rect.left, Math.max(8, window.innerWidth - mRect.width - 10));
          menu.style.top = top + 'px';
          menu.style.left = left + 'px';
          menu.style.minWidth = Math.max(rect.width, 200) + 'px';
          btn.classList.add('open');
          activeCSelectMenu = menu;
          activeCSelectBtn = btn;
        });
        sel.parentNode.insertBefore(wrap, sel);
        wrap.appendChild(btn);
        wrap.appendChild(sel);
      });
    }
    document.addEventListener('click', closeCSelectMenu);
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.cselect-menu.open, .cselect-btn.open')) {
        closeCSelectMenu();
        e.stopImmediatePropagation();
      }
    });
    new MutationObserver(() => enhanceMiniSelects(document)).observe(document.body, { childList: true, subtree: true });
    enhanceMiniSelects(document);

    const IS_DOCK_MODE = new URLSearchParams(location.search).get('dock') === '1';
    if (IS_DOCK_MODE) document.body.classList.add('dock-only');

    const studioSyncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('everything_studio_sync') : null;
    let _applyingRemoteSync = false;

    applyStudioLanguage(localStorage.getItem('es_lang') || studioSettings.language || 'tr');
    loadSettings().then(() => { scanLocalModels(); });
    checkTrelloAuth();
    loadTrello();
    loadCustomPages();
    loadChat();
    loadAgents();
    fetchUsageData(true);
    refresh();
    loadPeerMeshStatus(true).then(() => {
      if (peerMeshState?.peers?.length) {
        fetch('/api/peer/refresh', { method: 'POST', body: '{}' }).then(() => loadPeerMeshStatus(true)).catch(() => {});
      }
    });
    setInterval(() => {
      if (!document.hidden && !(typeof IS_DOCK_MODE !== 'undefined' && IS_DOCK_MODE) && peerMeshState?.peers?.length) {
        const meshOpen = isSettingsOpen() && activeSettingsCat === 'mesh';
        fetch('/api/peer/refresh', { method: 'POST', body: '{}' }).then(() => loadPeerMeshStatus(true)).catch(() => {});
        if (meshOpen && typeof renderSettings === 'function') renderSettings();
      }
    }, 8000);
    let _lastTeleRefresh = 0;
    setInterval(() => {
      if (document.hidden || (typeof IS_DOCK_MODE !== 'undefined' && IS_DOCK_MODE)) return;
      const isLiveDash = (activeView === 'overview' || activeView === 'workspace');
      const now = Date.now();
      if (isLiveDash || (now - _lastTeleRefresh >= 20000)) {
        _lastTeleRefresh = now;
        refresh();
      }
    }, 3000);
    setInterval(() => { if (!document.hidden && !(typeof IS_DOCK_MODE !== 'undefined' && IS_DOCK_MODE)) fetchUsageData(true); }, 60000);
    setInterval(() => { if (!document.hidden && !(typeof IS_DOCK_MODE !== 'undefined' && IS_DOCK_MODE)) loadAgents(); }, 15000);
    setInterval(() => {
      if (!document.hidden && studioPlan && (studioPlan.status === 'approved' || studioPlan.status === 'running')) {
        loadChat();
      }
    }, 3500);
    setInterval(async () => {
      if (!trelloConnected) return;
      try {
        const r = await fetch('/api/trello/sync', { method: 'POST' });
        if (r.ok) await loadTrello();
      } catch {}
    }, 60000);

    function syncBroadcastChat() {
      if (_applyingRemoteSync || !studioSyncChannel) return;
      try {
        studioSyncChannel.postMessage({ type: 'chat_sync', tabs: chatTabs, activeTab: activeChatTab });
      } catch {}
    }
    if (studioSyncChannel) {
      studioSyncChannel.onmessage = (ev) => {
        const msg = ev?.data;
        if (!msg) return;
        if (msg.type === 'request_sync' && !IS_DOCK_MODE) {
          syncBroadcastChat();
          try { studioSyncChannel.postMessage({ type: 'theme', theme: studioSettings.theme }); } catch {}
        } else if (msg.type === 'theme' && IS_DOCK_MODE && msg.theme) {
          studioSettings.theme = msg.theme;
          applyStudioTheme(msg.theme);
        } else if (msg.type === 'chat_sync' && Array.isArray(msg.tabs)) {
          _applyingRemoteSync = true;
          try {
            chatTabs = msg.tabs;
            if (msg.activeTab && chatTabs.some(t => t.id === msg.activeTab)) activeChatTab = msg.activeTab;
            if (IS_DOCK_MODE) {
              if (edgeActiveAgent === 'MetaNova' && document.getElementById('edgePop')?.classList.contains('open')) {
                renderEdgePop();
              }
            } else {
              lastChatSig = '';
              renderChatTabs();
              renderChat();
            }
          } finally {
            _applyingRemoteSync = false;
          }
        }
      };
    }

    const EDGE_DOCK_AGENTS = [
      { id: 'MetaNova', name: 'MetaNova', shape: 'circle', col: '#7DB3E8', exp: 'happy' },
    ];
    let edgeActiveAgent = null;
    let edgePinned = false;
    let edgeChats = {};

    function dockPost(cmd) {
      try { window.chrome?.webview?.postMessage(cmd); } catch {}
    }

    function initEdgeDock() {
      // In desktop EverythingStudio main window, the always-on-top DockOverlayForm already provides the right-edge dock.
      if (!IS_DOCK_MODE && window.chrome && window.chrome.webview) return;
      if (document.getElementById('edgeDock')) return;
      const drawer = document.createElement('div');
      drawer.id = 'edgeDrawer';
      drawer.className = 'edge-drawer';

      const dock = document.createElement('div');
      dock.id = 'edgeDock';
      dock.className = 'edge-dock';
      dock.title = 'Mini MetaNova sohbetini aç/kapat';
      dock.innerHTML = '';

      const pop = document.createElement('div');
      pop.id = 'edgePop';
      pop.className = 'edge-pop';
      pop.onclick = (e) => e.stopPropagation();

      let dockLeaveTimer = null;
      const cancelDockLeave = () => { if (dockLeaveTimer) { clearTimeout(dockLeaveTimer); dockLeaveTimer = null; } };
      const scheduleDockLeave = () => {
        cancelDockLeave();
        dockLeaveTimer = setTimeout(() => {
          const inp = document.getElementById('edgePopInput');
          if (!edgePinned && document.activeElement !== inp) closeEdgeAgent();
        }, 260);
      };
      dock.onmouseenter = (e) => {
        cancelDockLeave();
        if (!drawer.classList.contains('open')) openEdgeAgent('MetaNova', e);
      };
      dock.onclick = (e) => { cancelDockLeave(); openEdgeAgent('MetaNova', e); };
      drawer.onmouseenter = cancelDockLeave;
      drawer.onmouseleave = scheduleDockLeave;

      drawer.appendChild(dock);
      drawer.appendChild(pop);
      document.body.appendChild(drawer);

      const allMenu = document.createElement('div');
      allMenu.id = 'edgeAllMenu';
      allMenu.className = 'edge-all-menu';
      allMenu.onclick = (e) => e.stopPropagation();
      document.body.appendChild(allMenu);

      window.addEventListener('click', () => {
        const am = document.getElementById('edgeAllMenu');
        if (am && am.classList.contains('open')) {
          am.classList.remove('open');
          if (!document.getElementById('edgePop')?.classList.contains('open')) dockPost('dock:collapse');
        }
        if (!edgePinned) closeEdgeAgent();
      });
    }

    async function syncMetaNovaDockTabs(forceRedraw = false) {
      try {
        const r = await fetch('/api/studio/chat?_=' + Date.now());
        const d = await r.json();
        if (Array.isArray(d.tabs) && d.tabs.length) {
          const oldSig = JSON.stringify(chatTabs);
          const newSig = JSON.stringify(d.tabs);
          chatTabs = d.tabs;
          if (!chatTabs.some(t => t.id === activeChatTab)) activeChatTab = d.activeTab || chatTabs[0].id;
          if ((forceRedraw || oldSig !== newSig) && edgeActiveAgent === 'MetaNova' && document.getElementById('edgePop')?.classList.contains('open')) {
            renderEdgePop();
          }
        }
      } catch {}
    }

    let dockLastMsgSig = null;
    let dockAlertReason = '';

    function tuckEdgeDock(e) {
      if (e) e.stopPropagation();
      closeEdgeAgent();
      document.getElementById('edgeAllMenu')?.classList.remove('open');
      document.body.classList.add('dock-tucked');
      dockPost('dock:tuck');
    }

    function untuckEdgeDock() {
      document.body.classList.remove('dock-tucked');
      dockPost('dock:untuck');
    }

    function setEdgeAlert(on, badgeTxt = '!') {
      const dock = document.getElementById('edgeDock');
      const btn = document.querySelector('.edge-dock-btn[data-edge-ag="MetaNova"]');
      document.body.classList.toggle('dock-has-alert', !!on);
      if (dock) dock.classList.toggle('has-alert', !!on);
      if (btn) {
        btn.classList.toggle('has-alert', !!on);
        const b = btn.querySelector('.edge-dock-badge');
        if (b) b.textContent = badgeTxt || '!';
        if (on && dockAlertReason) btn.title = 'MetaNova — ' + dockAlertReason;
        else btn.title = 'MetaNova';
      }
    }

    async function pollEdgeNotifications() {
      try {
        const [rc, rp, rs] = await Promise.all([
          fetch('/api/studio/chat?_=' + Date.now()),
          fetch('/api/studio/plan?_=' + Date.now()),
          fetch('/api/studio/settings?_=' + Date.now()),
        ]);
        const dc = await rc.json();
        const dp = await rp.json();
        const ds = await rs.json();
        if (ds && ds.settings && ds.settings.theme && ds.settings.theme !== studioSettings.theme) {
          studioSettings.theme = ds.settings.theme;
          applyStudioTheme(studioSettings.theme);
        }
        const tabs = Array.isArray(dc.tabs) ? dc.tabs : [];
        const sig = tabs.map(t => `${t.id}:${(t.messages || []).length}`).join('|');
        const hasPendingPlan = dp && dp.plan && dp.plan.status === 'draft';
        const popOpenOnMeta = edgeActiveAgent === 'MetaNova' && document.getElementById('edgePop')?.classList.contains('open');

        if (dockLastMsgSig === null) {
          dockLastMsgSig = sig;
          if (hasPendingPlan && !popOpenOnMeta) {
            dockAlertReason = 'Onay bekleyen plan var!';
            setEdgeAlert(true, 'ONAY');
          }
          return;
        }
        if (sig !== dockLastMsgSig) {
          dockLastMsgSig = sig;
          if (!popOpenOnMeta) {
            dockAlertReason = hasPendingPlan ? 'Onay bekleyen plan var!' : 'Konuşmada yeni yanıt var!';
            setEdgeAlert(true, hasPendingPlan ? 'ONAY' : '!');
          } else {
            chatTabs = tabs;
            renderEdgePop();
          }
        } else if (hasPendingPlan && !popOpenOnMeta) {
          dockAlertReason = 'Onay bekleyen plan var!';
          setEdgeAlert(true, 'ONAY');
        }
      } catch {}
    }

    function openEdgeAgent(agId, e) {
      if (e) e.stopPropagation();
      const am = document.getElementById('edgeAllMenu');
      if (am) am.classList.remove('open');
      const drawer = document.getElementById('edgeDrawer');
      if (edgeActiveAgent === agId && drawer?.classList.contains('open')) {
        closeEdgeAgent();
        return;
      }
      edgeActiveAgent = agId;
      if (agId === 'MetaNova') setEdgeAlert(false);
      document.querySelectorAll('.edge-dock-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-edge-ag') === agId));
      renderEdgePop();
      document.body.classList.add('dock-expanded');
      drawer?.classList.add('open');
      document.getElementById('edgePop')?.classList.add('open');
      dockPost('dock:expand');
      if (agId === 'MetaNova') syncMetaNovaDockTabs(true);
      if (e && e.type === 'click') setTimeout(() => document.getElementById('edgePopInput')?.focus(), 180);
    }

    function closeEdgeAgent() {
      edgeActiveAgent = null;
      document.body.classList.remove('dock-expanded');
      document.getElementById('edgeDrawer')?.classList.remove('open');
      document.getElementById('edgePop')?.classList.remove('open');
      document.querySelectorAll('.edge-dock-btn').forEach(b => b.classList.remove('active'));
      if (!document.getElementById('edgeAllMenu')?.classList.contains('open')) {
        dockPost('dock:collapse');
      }
    }

    function toggleEdgeAllMenu(e) {
      if (e) e.stopPropagation();
      const am = document.getElementById('edgeAllMenu');
      if (!am) return;
      const list = [{ name: 'MetaNova' }, ...(studioAgents || [])];
      am.innerHTML = list.map(a => `
        <button class="edge-all-item" onclick="openEdgeAgent('${esc(a.name)}', event)">
          ${studioAvatarSvg({ name: a.name }, 22)}
          <span>${esc(a.name)}</span>
        </button>
      `).join('');
      const willOpen = !am.classList.contains('open');
      am.classList.toggle('open');
      if (willOpen) dockPost('dock:expand');
      else if (!document.getElementById('edgePop')?.classList.contains('open')) dockPost('dock:collapse');
    }

    function edgeSwitchMetaTab(tabId) {
      activeChatTab = tabId;
      renderEdgePop();
      syncBroadcastChat();
    }

    async function edgeCloseMetaTab(tabId) {
      try {
        const r = await fetch('/api/studio/chat/clear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'close', tabId }),
        });
        const d = await r.json();
        if (d.ok && Array.isArray(d.tabs)) {
          chatTabs = d.tabs;
          activeChatTab = d.activeTab || chatTabs[0]?.id;
        }
      } catch {}
      renderEdgePop();
      syncBroadcastChat();
    }

    async function edgeCompactMetaTab() {
      try {
        const r = await fetch('/api/studio/chat/compact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tabId: activeChatTab }),
        });
        const d = await r.json();
        if (d.ok && Array.isArray(d.tabs)) chatTabs = d.tabs;
      } catch {}
      renderEdgePop();
      syncBroadcastChat();
    }

    async function edgeClearMetaTab() {
      try {
        const r = await fetch('/api/studio/chat/clear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'clear', tabId: activeChatTab }),
        });
        const d = await r.json();
        if (d.ok && Array.isArray(d.tabs)) chatTabs = d.tabs;
      } catch {}
      renderEdgePop();
      syncBroadcastChat();
    }

    async function edgeNewMetaTab() {
      try {
        const r = await fetch('/api/studio/chat/clear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'new' }),
        });
        const d = await r.json();
        if (d.tabs) chatTabs = d.tabs;
        if (d.activeTab) activeChatTab = d.activeTab;
      } catch {}
      renderEdgePop();
      syncBroadcastChat();
    }

    function renderEdgePop() {
      const pop = document.getElementById('edgePop');
      if (!pop || !edgeActiveAgent) return;
      const isMeta = edgeActiveAgent === 'MetaNova';
      const curTab = isMeta ? (chatTabs.find(t => t.id === activeChatTab) || chatTabs[0]) : null;
      const msgs = isMeta
        ? (curTab?.messages || []).map(m => ({ role: m.role === 'user' ? 'user' : 'bot', text: m.content || '' }))
        : (edgeChats[edgeActiveAgent] || []);
      const tabsInner = isMeta ? chatTabs.map(t => {
        const hasProj = t.project && t.project !== 'Genel Stüdyo';
        const cleanTitle = (t.title || 'Sohbet').replace(/^Sohbet\s+\d+$/i, 'Sohbet');
        const label = hasProj ? `🎮 ${t.project}` : cleanTitle;
        return `<button class="edge-pop-tab ${t.id === activeChatTab ? 'active' : ''}" onclick="edgeSwitchMetaTab('${esc(t.id)}')" title="${esc(cleanTitle)}">
          <span>${esc(label)}</span>
          ${chatTabs.length > 1 ? `<span style="margin-left:5px;opacity:0.65" onclick="event.stopPropagation();edgeCloseMetaTab('${esc(t.id)}')">✕</span>` : ''}
        </button>`;
      }).join('') + `<button class="edge-pop-tab" onclick="edgeNewMetaTab()" title="Yeni Sekme">+ Sekme</button>` : '';
      const tabsHtml = isMeta ? `<div class="edge-pop-tabs" id="edgePopTabs">${tabsInner}</div>` : '';
      const msgsSig = `${edgeActiveAgent}:${msgs.length}:${msgs.length ? (msgs[msgs.length - 1].text?.length || 0) : 0}`;
      if (pop.dataset.renderedAgent === edgeActiveAgent && document.getElementById('edgePopBody')) {
        const tabsEl = document.getElementById('edgePopTabs');
        if (tabsEl && isMeta && tabsEl.dataset.tabsSig !== tabsInner) {
          tabsEl.innerHTML = tabsInner;
          tabsEl.dataset.tabsSig = tabsInner;
        }
        const pinBtn = pop.querySelector('.edge-pop-pin-btn');
        if (pinBtn) pinBtn.classList.toggle('pinned', !!edgePinned);
        const bodyEl = document.getElementById('edgePopBody');
        if (!msgs.length) {
          if (!bodyEl.querySelector('.edge-pop-empty')) {
            bodyEl.innerHTML = `
              <div class="edge-pop-empty" style="display:flex;flex-direction:column;align-items:center;gap:12px">
                <div class="edge-orb-wrap">
                  <div class="edge-orb-ring er1"></div>
                  <div class="edge-orb-ring er2"></div>
                  <div class="edge-orb-core"><span class="edge-orb-eye"></span><span class="edge-orb-eye"></span></div>
                </div>
                <div class="edge-hero-txt edge-hero-title" style="font-size:15px;font-weight:700;color:#F1F5F9;letter-spacing:0.2px">Merhaba, bugün ne tasarlıyoruz?</div>
                <div class="edge-hero-txt" style="font-size:11.5px;color:#94A3B8;opacity:0.78">MetaNova ile sohbet et veya fikrini yaz.</div>
              </div>`;
          }
          bodyEl.dataset.msgsSig = msgsSig;
        } else if (bodyEl.dataset.msgsSig !== msgsSig) {
          bodyEl.innerHTML = msgs.map(m => `<div class="edge-pop-msg ${m.role === 'user' ? 'user' : 'bot'}">${m.role === 'bot' ? fmtChat(m.text) : esc(m.text)}</div>`).join('');
          bodyEl.dataset.msgsSig = msgsSig;
          bodyEl.scrollTop = bodyEl.scrollHeight;
        }
        return;
      }
      pop.dataset.renderedAgent = edgeActiveAgent;
      pop.innerHTML = `
        <div class="edge-pop-hdr">
          <div class="edge-pop-title">
            ${isMeta
              ? `<div style="width:22px;height:22px;border-radius:50%;background:var(--accent-soft);border:2px solid var(--cyan);display:flex;align-items:center;justify-content:center;gap:3px;flex-shrink:0"><span style="width:3px;height:3px;border-radius:50%;background:#fff"></span><span style="width:3px;height:3px;border-radius:50%;background:#fff"></span></div>`
              : studioAvatarSvg({ name: edgeActiveAgent }, 24)}
            <span>${esc(edgeActiveAgent)}</span>
          </div>
          <div class="edge-pop-actions">
            ${isMeta ? `<button class="edge-pop-ico" style="width:auto;padding:0 6px;font-size:10.5px" onclick="edgeCompactMetaTab()" title="Mesajları Özetle">Compact</button><button class="edge-pop-ico" style="width:auto;padding:0 6px;font-size:10.5px" onclick="edgeClearMetaTab()" title="Sohbeti Temizle">Temizle</button>` : ''}
            ${IS_DOCK_MODE ? `<button class="edge-pop-ico" onclick="dockPost('dock:showmain')" title="Ana Uygulamayı Aç">↗</button>` : ''}
            <button class="edge-pop-ico edge-pop-pin-btn ${edgePinned ? 'pinned' : ''}" onclick="edgePinned=!edgePinned;this.classList.toggle('pinned',edgePinned)" title="Sabitle">📌</button>
            <button class="edge-pop-ico" onclick="closeEdgeAgent()" title="Kapat">✕</button>
          </div>
        </div>
        ${tabsHtml}
        <div class="edge-pop-body" id="edgePopBody" data-msgs-sig="${esc(msgsSig)}">
          ${msgs.length ? msgs.map(m => `<div class="edge-pop-msg ${m.role === 'user' ? 'user' : 'bot'}">${m.role === 'bot' ? fmtChat(m.text) : esc(m.text)}</div>`).join('') : `
            <div class="edge-pop-empty" style="display:flex;flex-direction:column;align-items:center;gap:12px">
              <div class="edge-orb-wrap">
                <div class="edge-orb-ring er1"></div>
                <div class="edge-orb-ring er2"></div>
                <div class="edge-orb-core"><span class="edge-orb-eye"></span><span class="edge-orb-eye"></span></div>
              </div>
              <div class="edge-hero-txt edge-hero-title" style="font-size:15px;font-weight:700;color:#F1F5F9;letter-spacing:0.2px">Merhaba, bugün ne tasarlıyoruz?</div>
              <div class="edge-hero-txt" style="font-size:11.5px;color:#94A3B8;opacity:0.78">MetaNova ile sohbet et veya fikrini yaz.</div>
            </div>
          `}
        </div>
        <div class="edge-pop-foot">
          <div class="edge-slash-menu" id="edgeSlashMenu"></div>
          <div class="edge-pop-inpwrap">
            <input id="edgePopInput" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="MetaNova'ya yaz... (/ komutlar)" oninput="onEdgePopInput(this)" onkeydown="onEdgePopKey(event)">
            <button class="edge-pop-send" onclick="sendEdgeChat()">↑</button>
          </div>
        </div>
      `;
      const body = document.getElementById('edgePopBody');
      if (body) body.scrollTop = body.scrollHeight;
    }

    let edgeSlashIdx = 0;
    function renderEdgeSlashMenu(filter = '') {
      const menu = document.getElementById('edgeSlashMenu');
      if (!menu) return;
      const q = filter.toLowerCase();
      const items = SLASH_COMMANDS.filter(x => x.cmd.includes(q) || x.desc.toLowerCase().includes(q));
      if (!items.length) { menu.classList.remove('open'); return; }
      if (edgeSlashIdx >= items.length) edgeSlashIdx = 0;
      menu.innerHTML = items.map((x, i) => `
        <div class="slash-item ${i === edgeSlashIdx ? 'active' : ''}" onmousedown="event.preventDefault();pickEdgeSlashCmd('${x.cmd}')">
          <span class="slash-item-cmd">${esc(x.cmd)}</span>
          <span class="slash-item-desc" style="font-size:11px">${esc(x.desc)}</span>
        </div>
      `).join('');
      menu.classList.add('open');
    }
    function pickEdgeSlashCmd(cmd) {
      const inp = document.getElementById('edgePopInput');
      const menu = document.getElementById('edgeSlashMenu');
      if (menu) menu.classList.remove('open');
      if (inp) {
        inp.value = /(?:^|\s)\/[^\s\n]*$/.test(inp.value)
          ? inp.value.replace(/(?:^|\s)\/[^\s\n]*$/, m => (m.startsWith(' ') || m.startsWith('\n') ? m[0] : '') + cmd + ' ')
          : cmd + ' ';
        inp.focus();
      }
    }
    function onEdgePopInput(inp) {
      document.querySelector('#edgePopBody .edge-pop-empty')?.classList.toggle('typing-fade', inp.value.trim().length > 0);
      const v = inp.value;
      const slashM = v.match(/(?:^|\s)(\/[^\s\n]*)$/);
      if (slashM) renderEdgeSlashMenu(slashM[1]);
      else document.getElementById('edgeSlashMenu')?.classList.remove('open');
    }
    function onEdgePopKey(e) {
      const menu = document.getElementById('edgeSlashMenu');
      if (menu && menu.classList.contains('open')) {
        const items = Array.from(menu.querySelectorAll('.slash-item'));
        if (items.length) {
          if (e.key === 'ArrowDown') { e.preventDefault(); edgeSlashIdx = (edgeSlashIdx + 1) % items.length; renderEdgeSlashMenu(document.getElementById('edgePopInput')?.value || ''); return; }
          if (e.key === 'ArrowUp') { e.preventDefault(); edgeSlashIdx = (edgeSlashIdx - 1 + items.length) % items.length; renderEdgeSlashMenu(document.getElementById('edgePopInput')?.value || ''); return; }
          if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); items[edgeSlashIdx]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return; }
          if (e.key === 'Escape') { menu.classList.remove('open'); return; }
        }
      }
      if (e.key === 'Enter') sendEdgeChat();
    }

    async function sendEdgeChat() {
      const inp = document.getElementById('edgePopInput');
      const txt = (inp?.value || '').trim();
      if (!txt || !edgeActiveAgent) return;
      const ag = edgeActiveAgent;
      const isMeta = ag === 'MetaNova';
      if (isMeta) {
        const curTab = chatTabs.find(t => t.id === activeChatTab) || chatTabs[0];
        if (curTab) { curTab.messages = curTab.messages || []; curTab.messages.push({ role: 'user', content: txt }); }
      } else {
        if (!edgeChats[ag]) edgeChats[ag] = [];
        edgeChats[ag].push({ role: 'user', text: txt });
      }
      inp.value = '';
      renderEdgePop();
      if (isMeta) syncBroadcastChat();
      try {
        const prefix = isMeta ? '' : `[Hızlı Sohbet — Hedef Ajan: ${ag}] `;
        const curTabForSend = chatTabs.find(t => t.id === activeChatTab) || chatTabs[0];
        if (curTabForSend && curTabForSend.id && curTabForSend.id !== activeChatTab) activeChatTab = curTabForSend.id;
        const curModel = currentTabObj()?.model || studioSettings.defaultModel || 'gemini-api/gemini-3.5-flash';
        const r = await fetch('/api/studio/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: prefix + txt, project: getActiveChatProject(), model: curModel, tabId: curTabForSend?.id || activeChatTab, thinkingLevel: getSelectedThinkingLevel(curModel) }),
        });
        const d = await r.json();
        if (isMeta) {
          const keptM = (chatTabs.find(t => t.id === activeChatTab) || chatTabs[0])?.model;
          if (Array.isArray(d.tabs) && d.tabs.length) {
            chatTabs = d.tabs;
            if (!chatTabs.some(t => t.id === activeChatTab)) {
              activeChatTab = (d.activeTab && chatTabs.some(t => t.id === d.activeTab)) ? d.activeTab : chatTabs[0].id;
            }
          }
          else {
            const curTab = chatTabs.find(t => t.id === activeChatTab) || chatTabs[0];
            if (curTab) curTab.messages.push({ role: 'assistant', content: d.reply || d.error || 'Yanıt alınamadı.' });
          }
          if (keptM && (chatTabs.find(t => t.id === activeChatTab) || chatTabs[0])) {
            (chatTabs.find(t => t.id === activeChatTab) || chatTabs[0]).model = keptM;
          }
          syncBroadcastChat();
        } else {
          edgeChats[ag].push({ role: 'bot', text: d.reply || d.error || 'Yanıt alınamadı.' });
        }
      } catch (err) {
        if (isMeta) {
          const curTab = chatTabs.find(t => t.id === activeChatTab) || chatTabs[0];
          if (curTab) curTab.messages.push({ role: 'assistant', content: 'Bağlantı hatası: ' + err.message });
          syncBroadcastChat();
        } else {
          edgeChats[ag].push({ role: 'bot', text: 'Bağlantı hatası: ' + err.message });
        }
      }
      if (edgeActiveAgent === ag) renderEdgePop();
    }

    initEdgeDock();
    if (IS_DOCK_MODE || !(window.chrome && window.chrome.webview)) {
      try { studioSyncChannel?.postMessage({ type: 'request_sync' }); } catch {}
      syncMetaNovaDockTabs(true);
      pollEdgeNotifications();
      setInterval(pollEdgeNotifications, 1800);
    }

    // Studio autonomous plushie micro-reactions (hop, shake, glance)
    setInterval(() => {
      const plushes = Array.from(document.querySelectorAll('.plush-wrap'));
      if (!plushes.length) return;
      const pick = plushes[Math.floor(Math.random() * plushes.length)];
      const cls = ['plush-react-bounce', 'plush-react-shake', 'plush-react-look'][Math.floor(Math.random() * 3)];
      pick.classList.remove('plush-react-bounce', 'plush-react-shake', 'plush-react-look');
      void pick.offsetWidth;
      pick.classList.add(cls);
      setTimeout(() => pick.classList.remove(cls), 950);
    }, 2200);

    let eyeRafPending = false;
    let lastMouseX = window.innerWidth / 2;
    let lastMouseY = window.innerHeight / 2;
    let metaNovaWordLock = false;
    let mnWordTimer = null;

    function metaNovaLookAt(tx, ty) {
      const heroEyes = document.getElementById('chatEmblemEyes');
      if (!heroEyes) return;
      const rect = heroEyes.parentElement.getBoundingClientRect();
      if (rect.width <= 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = tx - cx;
      const dy = ty - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const maxR = 20;
      const scale = Math.min(1, dist / 220);
      heroEyes.style.transform = `translate(${((dx / dist) * maxR * scale).toFixed(1)}px, ${((dy / dist) * maxR * scale).toFixed(1)}px)`;
    }

    function animateLatestBotWords() {
      if (mnWordTimer) { clearInterval(mnWordTimer); mnWordTimer = null; }
      const bots = document.querySelectorAll('#chatHistory .chat-msg.bot');
      const lastBot = bots.length ? bots[bots.length - 1] : null;
      if (!lastBot) { metaNovaWordLock = false; return; }
      const walker = document.createTreeWalker(lastBot, NodeFilter.SHOW_TEXT, null);
      const textNodes = [];
      let n;
      while ((n = walker.nextNode())) {
        if (n.nodeValue && n.nodeValue.trim()) textNodes.push(n);
      }
      const spans = [];
      textNodes.forEach(tn => {
        const parts = tn.nodeValue.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        parts.forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(part));
          } else {
            const sp = document.createElement('span');
            sp.className = 'mn-word';
            sp.textContent = part;
            frag.appendChild(sp);
            spans.push(sp);
          }
        });
        tn.parentNode.replaceChild(frag, tn);
      });
      if (!spans.length) { metaNovaWordLock = false; return; }
      metaNovaWordLock = true;
      let idx = 0;
      const batch = spans.length > 100 ? 4 : (spans.length > 40 ? 2 : 1);
      const stepMs = 16;
      mnWordTimer = setInterval(() => {
        if (idx >= spans.length) {
          clearInterval(mnWordTimer); mnWordTimer = null;
          metaNovaWordLock = false;
          metaNovaLookAt(lastMouseX, lastMouseY);
          return;
        }
        let lastSp = null;
        for (let b = 0; b < batch && idx < spans.length; b++) {
          lastSp = spans[idx++];
          lastSp.classList.add('show');
        }
        if (lastSp) {
          const r = lastSp.getBoundingClientRect();
          if (r.width > 0) metaNovaLookAt(r.left + r.width / 2, r.top + r.height / 2);
        }
      }, stepMs);
    }

    let _lastEyeTs = 0;
    window.addEventListener('mousemove', (e) => {
      if (document.hidden) return;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      const now = performance.now();
      if (eyeRafPending || now - _lastEyeTs < 50) return;
      _lastEyeTs = now;
      eyeRafPending = true;
      requestAnimationFrame(() => {
        eyeRafPending = false;
        if (!metaNovaWordLock) metaNovaLookAt(lastMouseX, lastMouseY);
        const eyes = document.querySelectorAll('.plush-eyes');
        if (!eyes.length) return;
        const rects = [];
        for (let i = 0; i < eyes.length; i++) rects.push(eyes[i].getBoundingClientRect());
        for (let i = 0; i < eyes.length; i++) {
          const rect = rects[i];
          if (rect.width <= 0) continue;
          const dx = lastMouseX - (rect.left + rect.width / 2);
          const dy = lastMouseY - (rect.top + rect.height / 2);
          const dist = Math.hypot(dx, dy) || 1;
          const scale = Math.min(1, dist / 180);
          const next = `translate(${((dx / dist) * 2.8 * scale).toFixed(1)}px, ${((dy / dist) * 2.8 * scale).toFixed(1)}px)`;
          if (eyes[i].style.transform !== next) eyes[i].style.transform = next;
        }
      });
    }, { passive: true });
