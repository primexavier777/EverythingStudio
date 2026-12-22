/* MetaNova — Extended OpenBot-Parity UI Panel
 * #1 Channels | #2 A2A | #3 Sandbox | #4 Agent DM | #8 Event Triggers
 * #9 CLI Subscriptions | #11 Provider Lifecycle | #12/#13 Browser Takeover
 * #14 Computer Use | #16 /mcp Manager | #17/#18 Connectors
 * #19 Proposed Skills | #20 Skill Sync | #21 Long-Term Memory
 * #24 Audit Trail + Export | #30 Health & Auto-Repair
 */
(function () {
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  let tab = 'channels';
  let msg = '';
  let state = {
    channels: [],
    activeCh: '',
    a2a: [],
    triggers: [],
    mcp: [],
    cli: [],
    lifecycle: { providers: [] },
    proposals: [],
    memory: [],
    audit: { entries: [], total: 0 },
    auditVerify: null,
    health: { files: [] },
    browserSessions: {},
    connectors: [],
    agents: [],
  };

  const apiGet = async (u) => (await fetch(u, { cache: 'no-store' })).json();
  const apiPost = async (u, b) =>
    (await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) })).json();

  function injectBtn() {
    const right = document.querySelector('.topbar-right');
    if (!right || document.getElementById('btnExtCenter')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'btnExtCenter';
    b.className = 'rt-top-btn';
    b.title = 'Kanallar, A2A, Tetikleyiciler, MCP/CLI, Bellek, Skills, Denetim & Sağlık';
    b.textContent = '🧩 Stüdyo+';
    b.onclick = () => window.openExtModal('channels');
    const rtBtn = document.getElementById('btnRuntimeCenter') || document.getElementById('btnSettings');
    right.insertBefore(b, rtBtn || null);
  }

  function ensureModal() {
    let m = document.getElementById('extModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'extModal';
    m.className = 'modal-bg';
    m.onclick = (e) => {
      if (e.target === m) window.closeExtModal();
    };
    m.innerHTML = `<div class="rt-modal-box" id="extModalBox"></div>`;
    document.body.appendChild(m);
    return m;
  }

  async function refresh() {
    const [ch, a2a, tr, mcp, cli, lc, prop, mem, aud, hl, bs, con, ag] = await Promise.all([
      apiGet('/api/studio/channels').catch(() => ({ channels: [] })),
      apiGet('/api/studio/a2a').catch(() => ({ messages: [] })),
      apiGet('/api/studio/triggers').catch(() => ({ triggers: [] })),
      apiGet('/api/studio/mcp/list').catch(() => ({ servers: [] })),
      apiGet('/api/studio/cli/list').catch(() => ({ tools: [] })),
      apiGet('/api/studio/providers/lifecycle').catch(() => ({ providers: [] })),
      apiGet('/api/studio/skills/proposed').catch(() => ({ proposals: [] })),
      apiGet('/api/studio/memory').catch(() => ({ items: [] })),
      apiGet('/api/studio/audit?limit=40').catch(() => ({ entries: [], total: 0 })),
      apiGet('/api/studio/health').catch(() => ({ files: [] })),
      apiGet('/api/studio/browser/sessions').catch(() => ({ sessions: {} })),
      apiGet('/api/studio/connectors').catch(() => ({ connectors: [] })),
      apiGet('/api/agents').catch(() => ({ agents: [] })),
    ]);
    state.channels = ch.channels || [];
    if (!state.activeCh && state.channels.length) state.activeCh = state.channels[0].id;
    state.a2a = a2a.messages || [];
    state.triggers = tr.triggers || [];
    state.mcp = mcp.servers || [];
    state.cli = cli.tools || [];
    state.lifecycle = lc || { providers: [] };
    state.proposals = prop.proposals || [];
    state.memory = mem.items || [];
    state.audit = aud || { entries: [], total: 0 };
    state.health = hl || { files: [] };
    state.browserSessions = bs.sessions || {};
    state.connectors = con.connectors || [];
    state.agents = ag.agents || [];
  }

  const agOpts = () => state.agents.map((a) => `<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');

  function renderChannels() {
    const cur = state.channels.find((c) => c.id === state.activeCh) || null;
    return `
      <div class="rt-card">
        <div class="rt-row"><b>Paylaşımlı Ajan Kanalları</b><span class="rt-muted"><code>@ajan</code> etiketleri otomatik görev kuyruğuna düşer.</span></div>
        <div class="rt-grid2">
          <input id="exChName" class="rt-inp" placeholder="Kanal adı (örn. genel-tasarim)" />
          <input id="exChDesc" class="rt-inp" placeholder="Açıklama" />
        </div>
        <div class="rt-row">
          <div style="display:flex;gap:5px;flex-wrap:wrap">
            ${state.channels.map((c) => `<button class="rt-btn ${c.id === state.activeCh ? 'prim' : ''}" onclick="exSelectCh('${c.id}')">#${esc(c.name)} (${(c.messages || []).length})</button>`).join('')}
          </div>
          <button class="rt-btn prim" onclick="exCreateCh()">+ Kanal Aç</button>
        </div>
        ${
          cur
            ? `<div style="border-top:1px solid rgba(148,163,255,.12);padding-top:8px;display:flex;flex-direction:column;gap:6px">
                <div class="rt-row"><b>#${esc(cur.name)}</b><button class="rt-btn danger" onclick="exDeleteCh('${cur.id}')">Kanalı Sil</button></div>
                ${(cur.messages || []).slice(-12).map((m) => `<div class="rt-muted"><b>${esc(m.sender)}:</b> ${esc(m.content)}</div>`).join('') || '<span class="rt-muted">Mesaj yok.</span>'}
                <div class="rt-row">
                  <input id="exChMsg" class="rt-inp" style="flex:1" placeholder="Mesaj yaz (@Oyun Mimarı şeklinde etiketle)..." />
                  <button class="rt-btn ok" onclick="exPostCh('${cur.id}')">Gönder</button>
                </div>
              </div>`
            : ''
        }
      </div>
      <div class="rt-card">
        <div class="rt-row"><b>Ajanlar Arası Mesajlaşma & İnceleme (A2A)</b></div>
        <div class="rt-grid2">
          <select id="exA2aFrom" class="rt-sel">${agOpts()}</select>
          <select id="exA2aTo" class="rt-sel">${agOpts()}</select>
        </div>
        <input id="exA2aSubj" class="rt-inp" placeholder="Konu (örn. Envanter kodu QA incelemesi)" />
        <textarea id="exA2aBody" class="rt-ta" rows="2" placeholder="Devredilecek görev veya incelenecek çıktı..."></textarea>
        <div class="rt-row"><span class="rt-muted">Gönderildiğinde hedef ajanın kuyruğuna öncelikli iş olarak düşer.</span><button class="rt-btn prim" onclick="exSendA2a()">İnceleme / İş Gönder</button></div>
        ${state.a2a.slice(0, 8).map((x) => `<div class="rt-muted" style="border-top:1px solid rgba(148,163,255,.08);padding-top:5px"><b>${esc(x.fromAgent)} → ${esc(x.toAgent)}</b> [${esc(x.type)}]: ${esc(x.subject)}</div>`).join('')}
      </div>
    `;
  }

  function renderTriggers() {
    return `
      <div class="rt-card">
        <div class="rt-row"><b>Olay Tabanlı Tetikleyiciler (Webhook / Dosya Değişimi)</b></div>
        <div class="rt-grid2">
          <input id="exTrgName" class="rt-inp" placeholder="Tetikleyici adı" />
          <select id="exTrgType" class="rt-sel">
            <option value="webhook">Webhook</option>
            <option value="file_change">Dosya Değişimi</option>
            <option value="manual">Manuel</option>
          </select>
        </div>
        <div class="rt-grid2">
          <input id="exTrgWatch" class="rt-inp" placeholder="İzlenecek yol (file_change için)" />
          <select id="exTrgAgent" class="rt-sel">${agOpts()}</select>
        </div>
        <textarea id="exTrgPrompt" class="rt-ta" rows="2" placeholder="Tetiklendiğinde çalışacak talimat..."></textarea>
        <div class="rt-row"><span class="rt-muted">Webhook ucu: <code>POST /api/studio/triggers/fire</code></span><button class="rt-btn prim" onclick="exSaveTrg()">Kaydet</button></div>
      </div>
      ${state.triggers.map((t) => `
        <div class="rt-card">
          <div class="rt-row">
            <span><span class="rt-chip">${esc(t.type)}</span> <b>${esc(t.name)}</b> → ${esc(t.agentName)}</span>
            <span class="rt-muted">${t.fireCount || 0} tetikleme</span>
          </div>
          <div class="rt-muted">Key: <code>${esc(t.webhookKey)}</code> ${t.watchPath ? `· Yol: <code>${esc(t.watchPath)}</code>` : ''}</div>
          <div style="display:flex;gap:6px">
            <button class="rt-btn ok" onclick="exFireTrg('${t.id}')">Şimdi Tetikle</button>
            <button class="rt-btn danger" onclick="exDelTrg('${t.id}')">Sil</button>
          </div>
        </div>`).join('') || '<div class="rt-card"><span class="rt-muted">Kayıtlı tetikleyici yok.</span></div>'}
    `;
  }

  function renderMcpCli() {
    return `
      <div class="rt-card">
        <div class="rt-row"><b>Genel MCP Yöneticisi</b></div>
        <div class="rt-grid2">
          <input id="exMcpName" class="rt-inp" placeholder="Sunucu adı (örn. filesystem)" />
          <select id="exMcpTrans" class="rt-sel">
            <option value="stdio">stdio</option>
            <option value="http">http</option>
            <option value="sse">sse</option>
          </select>
        </div>
        <div class="rt-grid2">
          <input id="exMcpCmd" class="rt-inp" placeholder="Komut (stdio için: npx, python, uvx)" />
          <input id="exMcpUrl" class="rt-inp" placeholder="URL (http/sse için)" />
        </div>
        <div class="rt-row"><span class="rt-muted">Kayıtlı MCP: ${state.mcp.length}</span><button class="rt-btn prim" onclick="exSaveMcp()">+ MCP Ekle</button></div>
        ${state.mcp.map((s) => `
          <div class="rt-row" style="border-top:1px solid rgba(148,163,255,.08);padding-top:6px">
            <span><b>${esc(s.name)}</b> <span class="rt-chip">${esc(s.transport)}</span> <span class="rt-muted">${esc(s.command || s.url)}</span></span>
            <span style="display:flex;gap:5px">
              <button class="rt-btn" onclick="exProbeMcp('${s.id}')">Test</button>
              <button class="rt-btn danger" onclick="exDelMcp('${s.id}')">Sil</button>
            </span>
          </div>`).join('')}
      </div>
      <div class="rt-card">
        <div class="rt-row"><b>Yüklü Yerel CLI Abonelikleri</b><span class="rt-muted">Ek API anahtarı olmadan tespit edilir</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${state.cli.map((c) => `<span class="rt-chip ${c.installed ? 'completed' : 'cancelled'}">${esc(c.name)}: ${c.installed ? 'Kurulu' : 'Yok'}</span>`).join('')}
        </div>
        <div class="rt-grid2">
          <select id="exCliTool" class="rt-sel">${state.cli.filter((c) => c.installed).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('') || '<option value="">Kurulu CLI yok</option>'}</select>
          <input id="exCliPrompt" class="rt-inp" placeholder="CLI prompt..." />
        </div>
        <div class="rt-row"><span class="rt-muted">Aktif sağlayıcı izi: ${(state.lifecycle.providers || []).length}</span><button class="rt-btn prim" onclick="exRunCli()">CLI Çalıştır</button></div>
      </div>
    `;
  }

  function renderMemorySkills() {
    return `
      <div class="rt-card">
        <div class="rt-row"><b>Uzun Süreli Kullanıcı Belleği</b><span class="rt-muted">Tüm ajanlar/projeler arası kalıcı</span></div>
        <div class="rt-grid2">
          <input id="exMemKey" class="rt-inp" placeholder="Anahtar (örn. yanit_dili)" />
          <select id="exMemCat" class="rt-sel">
            <option value="preference">Tercih</option>
            <option value="style">Stil</option>
            <option value="rule">Kural</option>
            <option value="goal">Hedef</option>
            <option value="fact">Bilgi</option>
          </select>
        </div>
        <div class="rt-row">
          <input id="exMemVal" class="rt-inp" style="flex:1" placeholder="Değer (örn. Kısa ve Türkçe yanıt ver)" />
          <button class="rt-btn prim" onclick="exSaveMem()">Belleğe Kaydet</button>
        </div>
        ${state.memory.map((m) => `
          <div class="rt-row" style="border-top:1px solid rgba(148,163,255,.08);padding-top:5px">
            <span><span class="rt-chip">${esc(m.category)}</span> <b>${esc(m.key)}</b>: <span class="rt-muted">${esc(m.value)}</span></span>
            <button class="rt-btn danger" onclick="exDelMem('${m.id}')">Sil</button>
          </div>`).join('') || '<span class="rt-muted">Kayıtlı bellek yok.</span>'}
      </div>
      <div class="rt-card">
        <div class="rt-row">
          <b>Skill Önerileri & Çoklu Sağlayıcı Eşitleme</b>
          <button class="rt-btn ok" onclick="exSyncSkills()">Skills → .agents/.claude/.codex Eşitle</button>
        </div>
        <div class="rt-grid2">
          <input id="exSkName" class="rt-inp" placeholder="Önerilen skill adı" />
          <input id="exSkDesc" class="rt-inp" placeholder="Kısa açıklama" />
        </div>
        <textarea id="exSkMd" class="rt-ta" rows="2" placeholder="SKILL.md talimat gövdesi..."></textarea>
        <div class="rt-row"><span class="rt-muted">Bekleyen öneri: ${state.proposals.filter((p) => p.status === 'pending').length}</span><button class="rt-btn prim" onclick="exProposeSk()">Öneri Oluştur</button></div>
        ${state.proposals.slice(0, 6).map((p) => `
          <div class="rt-row" style="border-top:1px solid rgba(148,163,255,.08);padding-top:5px">
            <span><span class="rt-chip ${p.status === 'approved' ? 'completed' : p.status === 'rejected' ? 'cancelled' : 'paused'}">${esc(p.status)}</span> <b>${esc(p.name)}</b></span>
            ${p.status === 'pending' ? `<span style="display:flex;gap:5px"><button class="rt-btn ok" onclick="exDecideSk('${p.id}',true)">Onayla</button><button class="rt-btn danger" onclick="exDecideSk('${p.id}',false)">Reddet</button></span>` : ''}
          </div>`).join('')}
      </div>
    `;
  }

  function renderAuditHealth() {
    return `
      <div class="rt-card">
        <div class="rt-row">
          <b>Yerel JSON/JSONL Sağlık Kontrolü & Onarım</b>
          <span style="display:flex;gap:6px">
            <button class="rt-btn warn" onclick="exRepairHealth()">Tek Tıkla Onar</button>
          </span>
        </div>
        <div class="rt-muted">Taranan: ${state.health.checked || 0} · Bozuk/Uyarı: ${state.health.broken || 0}</div>
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          ${(state.health.files || []).map((f) => `<span class="rt-chip ${f.status === 'ok' ? 'completed' : 'failed'}">${esc(f.file)}: ${esc(f.status)}</span>`).join('')}
        </div>
      </div>
      <div class="rt-card">
        <div class="rt-row">
          <b>Değiştirilemez Audit Trail (${state.audit.total || 0})</b>
          <span style="display:flex;gap:6px">
            <button class="rt-btn ok" onclick="exVerifyAudit()">Zinciri Doğrula</button>
            <a class="rt-btn" href="/api/studio/audit/export?format=json" target="_blank">JSON</a>
            <a class="rt-btn" href="/api/studio/audit/export?format=csv" target="_blank">CSV</a>
          </span>
        </div>
        ${state.auditVerify ? `<div class="rt-muted">Doğrulama: <b>${state.auditVerify.valid ? 'GEÇERLİ' : 'BOZUK'}</b> (${state.auditVerify.count} kayıt)</div>` : ''}
        ${(state.audit.entries || []).slice(0, 15).map((e) => `<div class="rt-muted" style="border-top:1px solid rgba(148,163,255,.07);padding-top:4px">${esc(e.ts)} · <b>${esc(e.actor)}</b> · <code>${esc(e.action)}</code> ${esc(e.target)}</div>`).join('') || '<span class="rt-muted">Kayıt yok.</span>'}
      </div>
    `;
  }

  function renderBrowserConnectors() {
    const sess = Object.values(state.browserSessions || {});
    return `
      <div class="rt-card">
        <div class="rt-row"><b>Kalıcı Tarayıcı Profili & İnsan Devralma</b></div>
        <div class="rt-grid2">
          <input id="exBrAgent" class="rt-inp" value="default" placeholder="Ajan ID" />
          <input id="exBrUrl" class="rt-inp" placeholder="URL (örn. https://example.com)" />
        </div>
        <div class="rt-row">
          <span class="rt-muted">CAPTCHA/2FA durumunda devralma kaydı açılır.</span>
          <span style="display:flex;gap:6px">
            <button class="rt-btn warn" onclick="exTakeover('takeover_requested')">Devralma İste</button>
            <button class="rt-btn ok" onclick="exTakeover('completed')">Devam Et</button>
          </span>
        </div>
        ${sess.map((s) => `<div class="rt-muted"><b>${esc(s.agentId)}</b> · ${esc(s.state)} · <code>${esc(s.profileDir)}</code></div>`).join('')}
      </div>
      <div class="rt-card">
        <div class="rt-row"><b>SaaS & Mesajlaşma Bağlayıcı Kataloğu</b></div>
        <div class="rt-grid2">
          ${state.connectors.map((c) => `
            <div class="rt-row" style="border:1px solid rgba(148,163,255,.12);border-radius:8px;padding:7px">
              <div><b>${esc(c.name)}</b> <span class="rt-chip ${c.connected ? 'completed' : ''}">${c.connected ? 'Bağlı' : esc(c.requires)}</span></div>
              <button class="rt-btn" onclick="exSetConnector('${c.id}')">${c.connected ? 'Kaldır' : 'Token Gir'}</button>
            </div>`).join('')}
        </div>
      </div>
    `;
  }

  function render() {
    const box = document.getElementById('extModalBox');
    if (!box) return;
    const body =
      tab === 'channels' ? renderChannels()
      : tab === 'triggers' ? renderTriggers()
      : tab === 'mcp' ? renderMcpCli()
      : tab === 'memory' ? renderMemorySkills()
      : tab === 'audit' ? renderAuditHealth()
      : renderBrowserConnectors();
    box.innerHTML = `
      <div class="rt-hdr">
        <div class="rt-hdr-title"><span style="width:7px;height:7px;border-radius:50%;background:#38BDF8"></span><span>STÜDYO+</span><span style="color:#475569">//</span><span style="color:#7DD3FC">GENİŞLETİLMİŞ ÖZELLİKLER</span></div>
        <div style="display:flex;gap:8px;align-items:center">
          <span style="font-size:11.5px;color:#34D399">${esc(msg)}</span>
          <button class="rt-btn" onclick="exRefresh()">↻</button>
          <button class="rt-btn" onclick="closeExtModal()">✕</button>
        </div>
      </div>
      <div class="rt-tabs">
        <button class="rt-tab ${tab === 'channels' ? 'active' : ''}" onclick="exTab('channels')">Kanallar & A2A</button>
        <button class="rt-tab ${tab === 'triggers' ? 'active' : ''}" onclick="exTab('triggers')">Tetikleyiciler</button>
        <button class="rt-tab ${tab === 'mcp' ? 'active' : ''}" onclick="exTab('mcp')">MCP & CLI</button>
        <button class="rt-tab ${tab === 'memory' ? 'active' : ''}" onclick="exTab('memory')">Bellek & Skill</button>
        <button class="rt-tab ${tab === 'audit' ? 'active' : ''}" onclick="exTab('audit')">Denetim & Sağlık</button>
        <button class="rt-tab ${tab === 'browser' ? 'active' : ''}" onclick="exTab('browser')">Tarayıcı & Ekler</button>
      </div>
      <div class="rt-body">${body}</div>
    `;
  }

  window.openExtModal = async (t) => { if (t) tab = t; msg = ''; ensureModal().classList.add('open'); await refresh(); render(); };
  window.closeExtModal = () => document.getElementById('extModal')?.classList.remove('open');
  window.exTab = (t) => { tab = t; msg = ''; render(); };
  window.exRefresh = async () => { await refresh(); msg = 'Yenilendi'; render(); };
  window.exSelectCh = (id) => { state.activeCh = id; render(); };
  window.exCreateCh = async () => {
    const r = await apiPost('/api/studio/channels/create', { name: document.getElementById('exChName')?.value, description: document.getElementById('exChDesc')?.value });
    msg = r.ok ? 'Kanal oluşturuldu' : (r.error || 'Hata'); if (r.channel) state.activeCh = r.channel.id; await refresh(); render();
  };
  window.exDeleteCh = async (id) => { await apiPost('/api/studio/channels/delete', { id }); state.activeCh = ''; msg = 'Kanal silindi'; await refresh(); render(); };
  window.exPostCh = async (id) => {
    const r = await apiPost('/api/studio/channels/post', { channelId: id, sender: 'Kullanıcı', content: document.getElementById('exChMsg')?.value });
    msg = r.ok ? `Gönderildi${(r.dispatchedMentions || []).length ? ' (+@etiket kuyruğa düştü)' : ''}` : (r.error || 'Hata'); await refresh(); render();
  };
  window.exSendA2a = async () => {
    const r = await apiPost('/api/studio/a2a/send', { fromAgent: document.getElementById('exA2aFrom')?.value, toAgent: document.getElementById('exA2aTo')?.value, subject: document.getElementById('exA2aSubj')?.value, content: document.getElementById('exA2aBody')?.value });
    msg = r.ok ? 'A2A isteği kuyruğa eklendi' : (r.error || 'Hata'); await refresh(); render();
  };
  window.exSaveTrg = async () => {
    const r = await apiPost('/api/studio/triggers/save', { name: document.getElementById('exTrgName')?.value, type: document.getElementById('exTrgType')?.value, watchPath: document.getElementById('exTrgWatch')?.value, agentName: document.getElementById('exTrgAgent')?.value, prompt: document.getElementById('exTrgPrompt')?.value });
    msg = r.ok ? 'Tetikleyici kaydedildi' : (r.error || 'Hata'); await refresh(); render();
  };
  window.exFireTrg = async (id) => { const r = await apiPost('/api/studio/triggers/fire', { id }); msg = r.ok ? 'Tetiklendi → kuyrukta' : (r.error || 'Hata'); await refresh(); render(); };
  window.exDelTrg = async (id) => { await apiPost('/api/studio/triggers/delete', { id }); msg = 'Silindi'; await refresh(); render(); };
  window.exSaveMcp = async () => {
    const r = await apiPost('/api/studio/mcp/save', { name: document.getElementById('exMcpName')?.value, transport: document.getElementById('exMcpTrans')?.value, command: document.getElementById('exMcpCmd')?.value, url: document.getElementById('exMcpUrl')?.value });
    msg = r.ok ? 'MCP eklendi' : (r.error || 'Hata'); await refresh(); render();
  };
  window.exProbeMcp = async (id) => { const r = await apiPost('/api/studio/mcp/probe', { id }); msg = r.reachable ? 'Erişilebilir' : (r.error || 'Ulaşılamadı'); render(); };
  window.exDelMcp = async (id) => { await apiPost('/api/studio/mcp/delete', { id }); msg = 'MCP silindi'; await refresh(); render(); };
  window.exRunCli = async () => {
    const id = document.getElementById('exCliTool')?.value;
    const prompt = document.getElementById('exCliPrompt')?.value;
    const r = await apiPost('/api/studio/cli/run', { id, prompt });
    msg = r.ok ? 'CLI tamamlandı' : (r.error || 'CLI hatası'); render();
  };
  window.exSaveMem = async () => {
    const r = await apiPost('/api/studio/memory/save', { key: document.getElementById('exMemKey')?.value, value: document.getElementById('exMemVal')?.value, category: document.getElementById('exMemCat')?.value });
    msg = r.ok ? 'Bellek kaydedildi' : (r.error || 'Hata'); await refresh(); render();
  };
  window.exDelMem = async (id) => { await apiPost('/api/studio/memory/delete', { id }); msg = 'Silindi'; await refresh(); render(); };
  window.exSyncSkills = async () => { const r = await apiPost('/api/studio/skills/sync', {}); msg = r.ok ? `${r.skillsFound} skill eşitlendi` : (r.error || 'Hata'); render(); };
  window.exProposeSk = async () => {
    const r = await apiPost('/api/studio/skills/propose', { name: document.getElementById('exSkName')?.value, description: document.getElementById('exSkDesc')?.value, markdown: document.getElementById('exSkMd')?.value });
    msg = r.ok ? 'Skill önerisi eklendi' : (r.error || 'Hata'); await refresh(); render();
  };
  window.exDecideSk = async (id, approve) => { await apiPost('/api/studio/skills/decide', { id, approve }); msg = approve ? 'Skill kuruldu' : 'Reddedildi'; await refresh(); render(); };
  window.exRepairHealth = async () => { const r = await apiPost('/api/studio/health/repair', {}); state.health = r; msg = `Onarılan: ${r.repaired || 0}`; render(); };
  window.exVerifyAudit = async () => { state.auditVerify = await apiGet('/api/studio/audit/verify'); msg = state.auditVerify.valid ? 'Audit zinciri sağlam' : 'Zincir bozuk!'; render(); };
  window.exTakeover = async (st) => {
    await apiPost('/api/studio/browser/takeover', { agentId: document.getElementById('exBrAgent')?.value || 'default', url: document.getElementById('exBrUrl')?.value || '', state: st });
    msg = `Tarayıcı durumu: ${st}`; await refresh(); render();
  };
  window.exSetConnector = async (id) => {
    const cur = state.connectors.find((c) => c.id === id);
    const token = cur?.connected ? '' : (window.prompt(`${cur?.name} için token / API anahtarı girin:`) || '');
    if (!cur?.connected && !token) return;
    await apiPost('/api/studio/connectors/save', { id, token });
    msg = token ? `${cur.name} kaydedildi` : `${cur.name} kaldırıldı`; await refresh(); render();
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectBtn);
  else injectBtn();
})();
