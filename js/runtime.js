/* MetaNova — Runtime Center UI
 * #5 + #6 Durable Task Queue & Crash Recovery
 * #7 Scheduled Routines (interval / daily / cron)
 * #10 Model Failover Chain & Live Event Log
 * #22 + #23 Per-Agent Permission Modes & Scoped Approvals
 */
(function () {
  const escHtml = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  let rtTab = 'queue';
  let rtQueue = { tasks: [], counts: {}, recoveredPending: 0 };
  let rtApprovals = { pending: [], alwaysBot: [], history: [] };
  let rtRoutines = { routines: [] };
  let rtFailover = { fallbackEnabled: true, fallbackModel: 'freellmapi/auto', fallbackChain: [], cooldowns: [], events: [] };
  let rtAgents = [];
  let rtModels = [];
  let rtStatusMsg = '';

  const STATUS_TR = {
    queued: 'Sırada',
    running: 'Çalışıyor',
    paused: 'Duraklatıldı',
    waiting_approval: 'Onay Bekliyor',
    completed: 'Tamamlandı',
    failed: 'Hata',
    cancelled: 'İptal',
  };

  const PERM_TR = {
    workspace_only: 'Yalnızca Workspace',
    ask_first: 'Önce Sor',
    full_access: 'Tam Erişim',
  };

  const SCOPE_TR = {
    once: '1 Kez',
    conversation: 'Bu Konuşma',
    always_bot: 'Bu Bot Hep',
    deny: 'Reddet',
  };

  function injectStyles() {
    if (document.getElementById('esRuntimeStyles')) return;
    const st = document.createElement('style');
    st.id = 'esRuntimeStyles';
    st.textContent = `
      .rt-top-btn{position:relative;display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:7px;border:1px solid rgba(148,163,255,0.22);background:rgba(15,23,48,0.68);color:#E2E8F0;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;transition:border-color .15s,background .15s}
      .rt-top-btn:hover{border-color:rgba(56,189,248,0.55);background:rgba(30,41,78,0.85)}
      .rt-badge{display:inline-flex;align-items:center;justify-content:center;min-width:17px;height:17px;padding:0 5px;border-radius:999px;background:#F59E0B;color:#0F172A;font-size:10px;font-weight:800;line-height:1}
      .rt-modal-box{width:min(980px,94vw);max-height:88vh;display:flex;flex-direction:column;background:#0B1120;border:1px solid rgba(148,163,255,0.24);border-radius:14px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.65)}
      .rt-hdr{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid rgba(148,163,255,0.14);background:rgba(15,23,42,0.85)}
      .rt-hdr-title{display:flex;align-items:center;gap:8px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;font-weight:700;letter-spacing:.05em;color:#E2E8F0}
      .rt-tabs{display:flex;align-items:center;gap:6px;padding:8px 16px;border-bottom:1px solid rgba(148,163,255,0.12);background:rgba(11,17,32,0.92);flex-wrap:wrap}
      .rt-tab{padding:6px 12px;border-radius:8px;border:1px solid transparent;background:transparent;color:#94A3B8;font-size:12px;font-weight:600;cursor:pointer}
      .rt-tab:hover{color:#E2E8F0;background:rgba(148,163,255,0.08)}
      .rt-tab.active{color:#F8FAFC;background:rgba(56,189,248,0.16);border-color:rgba(56,189,248,0.4)}
      .rt-body{padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;min-height:320px}
      .rt-card{border:1px solid rgba(148,163,255,0.14);background:rgba(15,23,42,0.58);border-radius:10px;padding:11px 12px;display:flex;flex-direction:column;gap:7px}
      .rt-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
      .rt-muted{color:#94A3B8;font-size:11.5px}
      .rt-chip{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:700;border:1px solid rgba(148,163,255,0.2);color:#CBD5E1;background:rgba(30,41,59,0.7)}
      .rt-chip.queued{color:#38BDF8;border-color:rgba(56,189,248,.35)}
      .rt-chip.running{color:#FBBF24;border-color:rgba(251,191,36,.4)}
      .rt-chip.paused{color:#FB923C;border-color:rgba(251,146,60,.4)}
      .rt-chip.completed{color:#34D399;border-color:rgba(52,211,153,.35)}
      .rt-chip.failed,.rt-chip.cancelled{color:#F87171;border-color:rgba(248,113,113,.35)}
      .rt-btn{padding:4px 9px;border-radius:6px;border:1px solid rgba(148,163,255,0.22);background:rgba(30,41,59,0.78);color:#E2E8F0;font-size:11px;font-weight:600;cursor:pointer}
      .rt-btn:hover{border-color:rgba(56,189,248,0.55)}
      .rt-btn.prim{background:rgba(56,189,248,0.2);border-color:rgba(56,189,248,0.45);color:#7DD3FC}
      .rt-btn.ok{background:rgba(16,185,129,0.2);border-color:rgba(16,185,129,0.45);color:#6EE7B7}
      .rt-btn.warn{background:rgba(245,158,11,0.2);border-color:rgba(245,158,11,0.45);color:#FCD34D}
      .rt-btn.danger{background:rgba(239,68,68,0.18);border-color:rgba(239,68,68,0.42);color:#FCA5A5}
      .rt-inp,.rt-sel,.rt-ta{background:rgba(8,13,28,0.9);border:1px solid rgba(148,163,255,0.2);color:#F1F5F9;border-radius:7px;padding:6px 9px;font-size:12px;font-family:inherit;outline:none}
      .rt-inp:focus,.rt-sel:focus,.rt-ta:focus{border-color:rgba(56,189,248,0.55)}
      .rt-grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
      .rt-banner{border:1px solid rgba(251,146,60,0.45);background:rgba(251,146,60,0.12);color:#FED7AA;padding:8px 11px;border-radius:8px;font-size:12px;display:flex;align-items:center;justify-content:space-between;gap:8px}
      .rt-pre{white-space:pre-wrap;word-break:break-word;background:rgba(2,6,23,0.72);border:1px solid rgba(148,163,255,0.1);border-radius:7px;padding:7px 9px;font-size:11.5px;color:#CBD5E1;max-height:130px;overflow-y:auto;margin:0}
      @media(max-width:720px){.rt-grid2{grid-template-columns:1fr}}
    `;
    document.head.appendChild(st);
  }

  function injectTopbarButton() {
    const right = document.querySelector('.topbar-right');
    if (!right || document.getElementById('btnRuntimeCenter')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'btnRuntimeCenter';
    btn.className = 'rt-top-btn';
    btn.title = 'Otomasyon, Görev Kuyruğu, Onaylar, Rutinler & Model Failover';
    btn.innerHTML = '⚡ Otomasyon <span id="rtTopBadge" class="rt-badge" style="display:none">0</span>';
    btn.onclick = () => window.openRuntimeModal('queue');
    const settingsBtn = document.getElementById('btnSettings');
    right.insertBefore(btn, settingsBtn || null);
  }

  function ensureModal() {
    let m = document.getElementById('runtimeModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'runtimeModal';
    m.className = 'modal-bg';
    m.onclick = (e) => {
      if (e.target === m) window.closeRuntimeModal();
    };
    m.innerHTML = `<div class="rt-modal-box" id="runtimeModalBox"></div>`;
    document.body.appendChild(m);
    return m;
  }

  async function apiGet(url) {
    const r = await fetch(url, { cache: 'no-store' });
    return r.json();
  }

  async function apiPost(url, body) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    return r.json();
  }

  async function refreshAll() {
    const [q, a, r, f, ag, ch] = await Promise.all([
      apiGet('/api/studio/queue').catch(() => ({ tasks: [] })),
      apiGet('/api/studio/approvals').catch(() => ({ pending: [], alwaysBot: [], history: [] })),
      apiGet('/api/studio/routines').catch(() => ({ routines: [] })),
      apiGet('/api/studio/failover').catch(() => ({ fallbackChain: [], events: [], cooldowns: [] })),
      apiGet('/api/agents').catch(() => ({ agents: [] })),
      apiGet('/api/studio/chat').catch(() => ({ models: [] })),
    ]);
    rtQueue = q || rtQueue;
    rtApprovals = a || rtApprovals;
    rtRoutines = r || rtRoutines;
    rtFailover = f || rtFailover;
    rtAgents = Array.isArray(ag?.agents) ? ag.agents : rtAgents;
    rtModels = Array.isArray(ch?.models) ? ch.models : rtModels;
    updateBadgeFromState();
  }

  function updateBadgeFromState() {
    const badge = document.getElementById('rtTopBadge');
    if (!badge) return;
    const total = (rtApprovals?.pending?.length || 0) + (rtQueue?.recoveredPending || 0);
    badge.textContent = String(total);
    badge.style.display = total > 0 ? 'inline-flex' : 'none';
  }

  async function pollSummary() {
    try {
      const s = await apiGet('/api/studio/runtime-summary');
      const badge = document.getElementById('rtTopBadge');
      if (!badge || !s?.ok) return;
      const total = (s.pendingApprovals || 0) + (s.recoveredPending || 0);
      badge.textContent = String(total);
      badge.style.display = total > 0 ? 'inline-flex' : 'none';
    } catch (_) {}
  }

  function agentOptions(selectedId) {
    return rtAgents
      .map((a) => `<option value="${escHtml(a.id)}" ${a.id === selectedId ? 'selected' : ''}>${escHtml(a.name)}</option>`)
      .join('');
  }

  function renderQueueTab() {
    const tasks = rtQueue.tasks || [];
    const recPending = rtQueue.recoveredPending || 0;
    return `
      ${
        recPending > 0
          ? `<div class="rt-banner">
              <span>⚠ Yeniden başlatma sonrası <b>${recPending}</b> yarım kalan görev güvenli şekilde duraklatıldı (Oturum Kurtarma).</span>
              <button type="button" class="rt-btn warn" onclick="rtQueueActionAllResume()">Tümünü Sürdür</button>
            </div>`
          : ''
      }
      <div class="rt-card">
        <div class="rt-row"><b>Yeni Kuyruk Görevi</b><span class="rt-muted">Ajan meşgulken sıraya alınır, yeniden başlatmaya dayanıklıdır.</span></div>
        <div class="rt-grid2">
          <input id="rtTaskTitle" class="rt-inp" placeholder="Görev başlığı (örn. Shader performans kontrolü)" />
          <select id="rtTaskAgent" class="rt-sel">${agentOptions('')}</select>
        </div>
        <textarea id="rtTaskPrompt" class="rt-ta" rows="2" placeholder="Ajanın çalıştıracağı talimat..."></textarea>
        <div class="rt-row">
          <span class="rt-muted">Kuyruk: ${rtQueue.counts?.queued || 0} sırada · ${rtQueue.counts?.running || 0} çalışıyor · ${rtQueue.counts?.paused || 0} duraklatıldı</span>
          <button type="button" class="rt-btn prim" onclick="rtEnqueueTask()">Kuyruğa Ekle</button>
        </div>
      </div>
      ${
        tasks.length === 0
          ? `<div class="rt-card"><span class="rt-muted">Henüz kuyrukta görev yok.</span></div>`
          : tasks
              .map((t) => {
                const st = t.status || 'queued';
                return `
                  <div class="rt-card">
                    <div class="rt-row">
                      <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                        <span class="rt-chip ${escHtml(st)}">${escHtml(STATUS_TR[st] || st)}</span>
                        <b>${escHtml(t.title)}</b>
                        <span class="rt-muted">→ ${escHtml(t.agentName || 'MetaNova')}</span>
                        ${t.recoveredFromCrash ? `<span class="rt-chip paused">Kurtarıldı</span>` : ''}
                        ${t.source === 'routine' ? `<span class="rt-chip">Rutin</span>` : ''}
                      </div>
                      <span class="rt-muted">${escHtml((t.updatedAt || '').replace('T', ' '))}</span>
                    </div>
                    <div class="rt-muted">${escHtml((t.prompt || '').slice(0, 220))}</div>
                    ${t.modelUsed ? `<div class="rt-muted">Model: <code>${escHtml(t.modelUsed)}</code></div>` : ''}
                    ${t.error ? `<div style="color:#FCA5A5;font-size:11.5px">${escHtml(t.error)}</div>` : ''}
                    ${t.result ? `<pre class="rt-pre">${escHtml(t.result)}</pre>` : ''}
                    <div class="rt-row">
                      <div style="display:flex;gap:5px;flex-wrap:wrap">
                        ${st === 'queued' || st === 'running' ? `<button class="rt-btn warn" onclick="rtTaskAct('${t.id}','pause')">Duraklat</button>` : ''}
                        ${st === 'paused' || st === 'failed' || st === 'waiting_approval' ? `<button class="rt-btn ok" onclick="rtTaskAct('${t.id}','resume')">Sürdür</button>` : ''}
                        ${st === 'queued' || st === 'running' || st === 'paused' || st === 'waiting_approval' ? `<button class="rt-btn danger" onclick="rtTaskAct('${t.id}','cancel')">İptal</button>` : ''}
                        ${st === 'completed' || st === 'cancelled' || st === 'failed' ? `<button class="rt-btn" onclick="rtTaskAct('${t.id}','retry')">Tekrar Dene</button>` : ''}
                        <button class="rt-btn" onclick="rtTaskAct('${t.id}','remove')">Sil</button>
                      </div>
                      <div style="display:flex;align-items:center;gap:5px">
                        <select class="rt-sel" style="padding:3px 6px;font-size:11px" onchange="rtTaskReassign('${t.id}', this.value, this.options[this.selectedIndex].text)">
                          <option value="">Devret...</option>
                          ${agentOptions(t.agentId)}
                        </select>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join('')
      }
    `;
  }

  function renderApprovalsTab() {
    const pending = rtApprovals.pending || [];
    const always = rtApprovals.alwaysBot || [];
    return `
      <div class="rt-card">
        <div class="rt-row"><b>Bekleyen Araç Onayları</b><span class="rt-muted">${pending.length} adet</span></div>
        ${
          pending.length === 0
            ? `<span class="rt-muted">Onay bekleyen işlem yok.</span>`
            : pending
                .map(
                  (p) => `
                  <div style="border-top:1px solid rgba(148,163,255,0.12);padding-top:8px;display:flex;flex-direction:column;gap:6px">
                    <div class="rt-row">
                      <span><b>${escHtml(p.agentName)}</b> → <code>${escHtml(p.tool)}</code></span>
                      <span class="rt-muted">${escHtml((p.createdAt || '').replace('T', ' '))}</span>
                    </div>
                    <div class="rt-muted">${escHtml(p.summary)}</div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button class="rt-btn ok" onclick="rtDecideApproval('${p.id}','once')">1 Kez İzin Ver</button>
                      <button class="rt-btn prim" onclick="rtDecideApproval('${p.id}','conversation')">Bu Konuşma Boyunca</button>
                      <button class="rt-btn warn" onclick="rtDecideApproval('${p.id}','always_bot')">Bu Bot İçin Her Zaman</button>
                      <button class="rt-btn danger" onclick="rtDecideApproval('${p.id}','deny')">Reddet</button>
                    </div>
                  </div>`
                )
                .join('')
        }
      </div>

      <div class="rt-card">
        <div class="rt-row"><b>Ajan İzin Modları</b><span class="rt-muted">Workspace only / Ask first / Full access</span></div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${rtAgents
            .map(
              (a) => `
              <div class="rt-row" style="border-top:1px solid rgba(148,163,255,0.08);padding-top:6px">
                <div>
                  <b>${escHtml(a.name)}</b>
                  <span class="rt-muted" style="margin-left:6px">${escHtml(a.workspacePath || '')}</span>
                </div>
                <select class="rt-sel" style="padding:4px 8px;font-size:11.5px" onchange="rtSetAgentPerm('${a.id}', this.value)">
                  ${['workspace_only', 'ask_first', 'full_access']
                    .map((pm) => `<option value="${pm}" ${(a.permissionMode || 'ask_first') === pm ? 'selected' : ''}>${PERM_TR[pm]}</option>`)
                    .join('')}
                </select>
              </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="rt-card">
        <div class="rt-row"><b>Kalıcı Bot İzinleri</b><span class="rt-muted">${always.length} kural</span></div>
        ${
          always.length === 0
            ? `<span class="rt-muted">Kayıtlı kalıcı izin yok.</span>`
            : always
                .map(
                  (g) => `
                  <div class="rt-row" style="border-top:1px solid rgba(148,163,255,0.08);padding-top:6px">
                    <span><b>${escHtml(g.agentName)}</b> → <code>${escHtml(g.tool)}</code></span>
                    <button class="rt-btn danger" onclick="rtRevokeGrant('${g.id}')">İzni Kaldır</button>
                  </div>`
                )
                .join('')
        }
      </div>

      ${
        (rtApprovals.history || []).length
          ? `<div class="rt-card"><b>Son Kararlar</b>${rtApprovals.history
              .slice(0, 8)
              .map(
                (h) =>
                  `<div class="rt-row rt-muted"><span>${escHtml(h.agentName)} · <code>${escHtml(h.tool)}</code> · ${escHtml(SCOPE_TR[h.scope] || h.scope)}</span><span>${escHtml((h.decidedAt || '').replace('T', ' '))}</span></div>`
              )
              .join('')}</div>`
          : ''
      }
    `;
  }

  function renderRoutinesTab() {
    const routines = rtRoutines.routines || [];
    return `
      <div class="rt-card">
        <div class="rt-row"><b>Yeni Zamanlanmış Rutin</b><span class="rt-muted">Tetiklendiğinde görev kuyruğuna otomatik düşer.</span></div>
        <div class="rt-grid2">
          <input id="rtRtnName" class="rt-inp" placeholder="Rutin adı (örn. Sabah Brifingi)" />
          <select id="rtRtnAgent" class="rt-sel">${agentOptions('')}</select>
        </div>
        <div class="rt-grid2">
          <select id="rtRtnType" class="rt-sel" onchange="rtToggleRoutineFields()">
            <option value="every_minutes">Her X Dakikada Bir</option>
            <option value="daily_at">Her Gün Saat (HH:MM)</option>
            <option value="cron">Cron (5 Alan)</option>
          </select>
          <input id="rtRtnVal" class="rt-inp" value="60" placeholder="60 | 09:00 | 0 9 * * *" />
        </div>
        <textarea id="rtRtnPrompt" class="rt-ta" rows="2" placeholder="Rutin çalıştığında ajana verilecek talimat..."></textarea>
        <div class="rt-row">
          <span class="rt-muted">Örn cron: <code>0 9 * * 1-5</code> (hafta içi 09:00)</span>
          <button type="button" class="rt-btn prim" onclick="rtSaveRoutine()">Rutini Kaydet</button>
        </div>
      </div>

      ${
        routines.length === 0
          ? `<div class="rt-card"><span class="rt-muted">Kayıtlı rutin yok.</span></div>`
          : routines
              .map((r) => {
                const schedLabel =
                  r.scheduleType === 'daily_at'
                    ? `Her gün ${r.dailyAt}`
                    : r.scheduleType === 'cron'
                    ? `cron: ${r.cron}`
                    : `Her ${r.intervalMinutes} dk`;
                return `
                  <div class="rt-card">
                    <div class="rt-row">
                      <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                        <span class="rt-chip ${r.enabled ? 'completed' : 'cancelled'}">${r.enabled ? 'Aktif' : 'Pasif'}</span>
                        <b>${escHtml(r.name)}</b>
                        <span class="rt-chip">${escHtml(schedLabel)}</span>
                        <span class="rt-muted">→ ${escHtml(r.agentName || 'Oyun Mimarı')}</span>
                      </div>
                      <span class="rt-muted">${r.runCount || 0} kez çalıştı ${r.lastRunAt ? '· ' + escHtml(r.lastRunAt.replace('T', ' ')) : ''}</span>
                    </div>
                    <div class="rt-muted">${escHtml((r.prompt || '').slice(0, 220))}</div>
                    <div style="display:flex;gap:6px">
                      <button class="rt-btn prim" onclick="rtRoutineRunNow('${r.id}')">Şimdi Çalıştır</button>
                      <button class="rt-btn" onclick="rtRoutineToggle('${r.id}')">${r.enabled ? 'Durdur' : 'Etkinleştir'}</button>
                      <button class="rt-btn danger" onclick="rtRoutineDelete('${r.id}')">Sil</button>
                    </div>
                  </div>
                `;
              })
              .join('')
      }
    `;
  }

  function renderFailoverTab() {
    const chain = rtFailover.fallbackChain || [];
    const events = rtFailover.events || [];
    const cds = rtFailover.cooldowns || [];
    return `
      <div class="rt-card">
        <div class="rt-row">
          <b>Otomatik Model Failover Zinciri</b>
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
            <input type="checkbox" id="rtFoEnabled" ${rtFailover.fallbackEnabled !== false ? 'checked' : ''} onchange="rtSaveFailover()" />
            Failover Aktif
          </label>
        </div>
        <div class="rt-muted">HTTP 429, kota, timeout veya bağlantı/5xx hatasında konuşma bağlamını kaybetmeden sıradaki modele geçilir.</div>
        <textarea id="rtFoChain" class="rt-ta" rows="3" placeholder="Her satıra bir model ID (örn. freellmapi/auto)">${escHtml(chain.join('\n'))}</textarea>
        <div class="rt-row">
          <span class="rt-muted">Aktif model sayısı: ${rtModels.length}</span>
          <button type="button" class="rt-btn prim" onclick="rtSaveFailover()">Zinciri Kaydet</button>
        </div>
      </div>

      ${
        cds.length
          ? `<div class="rt-card"><b>Beklemedeki (Cooldown) Modeller</b>${cds
              .map((c) => `<div class="rt-row rt-muted"><span><code>${escHtml(c.endpoint)}</code></span><span>${c.remainingSec} sn kaldı</span></div>`)
              .join('')}</div>`
          : ''
      }

      <div class="rt-card">
        <div class="rt-row">
          <b>Son Failover Olayları</b>
          ${events.length ? `<button class="rt-btn" onclick="rtClearFailover()">Temizle</button>` : ''}
        </div>
        ${
          events.length === 0
            ? `<span class="rt-muted">Henüz kaydedilmiş bir failover geçişi yok.</span>`
            : events
                .map(
                  (e) => `
                  <div style="border-top:1px solid rgba(148,163,255,0.08);padding-top:6px">
                    <div class="rt-row">
                      <span><code>${escHtml(e.from)}</code> → <code>${escHtml(e.to)}</code> ${e.statusCode ? `<span class="rt-chip paused">HTTP ${e.statusCode}</span>` : ''}</span>
                      <span class="rt-muted">${escHtml((e.ts || '').replace('T', ' '))}</span>
                    </div>
                    <div class="rt-muted">${escHtml(e.reason)}</div>
                  </div>`
                )
                .join('')
        }
      </div>
    `;
  }

  function renderModal() {
    const box = document.getElementById('runtimeModalBox');
    if (!box) return;
    const pCount = rtApprovals?.pending?.length || 0;
    const qCount = (rtQueue?.counts?.queued || 0) + (rtQueue?.counts?.running || 0);
    const bodyHtml =
      rtTab === 'queue'
        ? renderQueueTab()
        : rtTab === 'approvals'
        ? renderApprovalsTab()
        : rtTab === 'routines'
        ? renderRoutinesTab()
        : renderFailoverTab();

    box.innerHTML = `
      <div class="rt-hdr">
        <div class="rt-hdr-title">
          <span style="width:7px;height:7px;border-radius:50%;background:#F59E0B;box-shadow:0 0 10px rgba(245,158,11,.8)"></span>
          <span>STÜDYO</span><span style="color:#475569">//</span><span style="color:#FCD34D">OTOMASYON & KUYRUK</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="font-size:11.5px;color:#34D399">${escHtml(rtStatusMsg)}</span>
          <button type="button" class="rt-btn" onclick="rtRefreshModal()">↻ Yenile</button>
          <button type="button" class="rt-btn" onclick="closeRuntimeModal()">✕</button>
        </div>
      </div>
      <div class="rt-tabs">
        <button type="button" class="rt-tab ${rtTab === 'queue' ? 'active' : ''}" onclick="rtSwitchTab('queue')">Kuyruk & Kurtarma (${qCount})</button>
        <button type="button" class="rt-tab ${rtTab === 'approvals' ? 'active' : ''}" onclick="rtSwitchTab('approvals')">Onaylar & İzinler (${pCount})</button>
        <button type="button" class="rt-tab ${rtTab === 'routines' ? 'active' : ''}" onclick="rtSwitchTab('routines')">Rutinler (${rtRoutines?.routines?.length || 0})</button>
        <button type="button" class="rt-tab ${rtTab === 'failover' ? 'active' : ''}" onclick="rtSwitchTab('failover')">Model Failover (${rtFailover?.events?.length || 0})</button>
      </div>
      <div class="rt-body">${bodyHtml}</div>
    `;
  }

  window.openRuntimeModal = async function (tab) {
    if (tab) rtTab = tab;
    rtStatusMsg = '';
    const m = ensureModal();
    m.classList.add('open');
    await refreshAll();
    renderModal();
  };

  window.closeRuntimeModal = function () {
    const m = document.getElementById('runtimeModal');
    if (m) m.classList.remove('open');
  };

  window.rtSwitchTab = function (tab) {
    rtTab = tab;
    rtStatusMsg = '';
    renderModal();
  };

  window.rtRefreshModal = async function () {
    await refreshAll();
    rtStatusMsg = 'Güncellendi';
    renderModal();
  };

  window.rtEnqueueTask = async function () {
    const title = (document.getElementById('rtTaskTitle')?.value || '').trim();
    const prompt = (document.getElementById('rtTaskPrompt')?.value || '').trim();
    const sel = document.getElementById('rtTaskAgent');
    const agentId = sel?.value || '';
    const agentName = sel?.options?.[sel.selectedIndex]?.text || '';
    if (!prompt) {
      rtStatusMsg = 'Prompt boş olamaz.';
      renderModal();
      return;
    }
    const res = await apiPost('/api/studio/queue/enqueue', { title, prompt, agentId, agentName });
    if (res?.ok) {
      rtQueue = res;
      rtStatusMsg = 'Görev sıraya alındı';
      updateBadgeFromState();
    } else {
      rtStatusMsg = res?.error || 'Hata';
    }
    renderModal();
  };

  window.rtTaskAct = async function (id, action) {
    const res = await apiPost('/api/studio/queue/action', { id, action });
    if (res?.ok) {
      rtQueue = res;
      rtStatusMsg = 'Güncellendi';
      updateBadgeFromState();
    }
    renderModal();
  };

  window.rtTaskReassign = async function (id, agentId, agentName) {
    if (!agentId) return;
    const res = await apiPost('/api/studio/queue/action', { id, action: 'reassign', agentId, agentName });
    if (res?.ok) {
      rtQueue = res;
      rtStatusMsg = `Devredildi: ${agentName}`;
      updateBadgeFromState();
    }
    renderModal();
  };

  window.rtQueueActionAllResume = async function () {
    const pausedRec = (rtQueue.tasks || []).filter((t) => t.recoveredFromCrash && t.status === 'paused');
    for (const t of pausedRec) {
      await apiPost('/api/studio/queue/action', { id: t.id, action: 'resume' });
    }
    await refreshAll();
    rtStatusMsg = `${pausedRec.length} görev sürdürüldü`;
    renderModal();
  };

  window.rtDecideApproval = async function (id, scope) {
    const res = await apiPost('/api/studio/approvals/decide', { id, scope });
    if (res?.ok) {
      rtApprovals = res;
      rtStatusMsg = `Karar kaydedildi (${SCOPE_TR[scope] || scope})`;
      updateBadgeFromState();
    }
    renderModal();
  };

  window.rtRevokeGrant = async function (id) {
    const res = await apiPost('/api/studio/approvals/revoke', { id });
    if (res?.ok) {
      rtApprovals = res;
      rtStatusMsg = 'İzin kaldırıldı';
    }
    renderModal();
  };

  window.rtSetAgentPerm = async function (agentId, permissionMode) {
    const res = await apiPost('/api/agents/manage', { action: 'update', id: agentId, permissionMode });
    if (res?.ok) {
      if (Array.isArray(res.agents)) rtAgents = res.agents;
      rtStatusMsg = `İzin modu: ${PERM_TR[permissionMode] || permissionMode}`;
    } else {
      rtStatusMsg = res?.error || 'İzin güncellenemedi';
    }
    renderModal();
  };

  window.rtToggleRoutineFields = function () {
    const t = document.getElementById('rtRtnType')?.value || 'every_minutes';
    const inp = document.getElementById('rtRtnVal');
    if (!inp) return;
    if (t === 'every_minutes') inp.value = '60';
    else if (t === 'daily_at') inp.value = '09:00';
    else inp.value = '0 9 * * *';
  };

  window.rtSaveRoutine = async function () {
    const name = (document.getElementById('rtRtnName')?.value || '').trim();
    const prompt = (document.getElementById('rtRtnPrompt')?.value || '').trim();
    const sel = document.getElementById('rtRtnAgent');
    const agentId = sel?.value || '';
    const agentName = sel?.options?.[sel.selectedIndex]?.text || '';
    const scheduleType = document.getElementById('rtRtnType')?.value || 'every_minutes';
    const val = (document.getElementById('rtRtnVal')?.value || '').trim();
    const payload = { name, prompt, agentId, agentName, scheduleType, enabled: true };
    if (scheduleType === 'every_minutes') payload.intervalMinutes = Math.max(1, parseInt(val, 10) || 60);
    else if (scheduleType === 'daily_at') payload.dailyAt = val || '09:00';
    else payload.cron = val || '0 9 * * *';
    const res = await apiPost('/api/studio/routines/save', payload);
    if (res?.ok) {
      rtRoutines = res;
      rtStatusMsg = 'Rutin kaydedildi';
    } else {
      rtStatusMsg = res?.error || 'Rutin kaydedilemedi';
    }
    renderModal();
  };

  window.rtRoutineRunNow = async function (id) {
    const res = await apiPost('/api/studio/routines/run-now', { id });
    if (res?.ok) {
      await refreshAll();
      rtStatusMsg = 'Rutin kuyruğa eklendi';
    }
    renderModal();
  };

  window.rtRoutineToggle = async function (id) {
    const res = await apiPost('/api/studio/routines/toggle', { id });
    if (res?.ok) {
      rtRoutines = res;
      rtStatusMsg = 'Rutin güncellendi';
    }
    renderModal();
  };

  window.rtRoutineDelete = async function (id) {
    const res = await apiPost('/api/studio/routines/delete', { id });
    if (res?.ok) {
      rtRoutines = res;
      rtStatusMsg = 'Rutin silindi';
    }
    renderModal();
  };

  window.rtSaveFailover = async function () {
    const enabled = Boolean(document.getElementById('rtFoEnabled')?.checked);
    const lines = (document.getElementById('rtFoChain')?.value || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const body = { fallbackEnabled: enabled, fallbackChain: lines };
    if (lines.length) body.fallbackModel = lines[0];
    await apiPost('/api/studio/settings', body);
    rtFailover = await apiGet('/api/studio/failover').catch(() => rtFailover);
    rtStatusMsg = 'Failover ayarları kaydedildi';
    renderModal();
  };

  window.rtClearFailover = async function () {
    rtFailover = await apiPost('/api/studio/failover/clear', {});
    rtStatusMsg = 'Olay geçmişi temizlendi';
    renderModal();
  };

  function boot() {
    injectStyles();
    injectTopbarButton();
    pollSummary();
    setInterval(pollSummary, 15000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
