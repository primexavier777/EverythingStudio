/* MetaNova — Unified "Sistem & Araçlar" Modal
 * Matches the calm space-cockpit left-rail design approved by the user:
 * 4 groups (Çalışma, İşbirliği, Bağlantılar, Güvenlik & Bakım) + ESC close + live REST data.
 */
(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const ICONS = {
    sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
    queue: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
    routines: 'M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
    triggers: 'M13 2L3 14h7l-1 8 10-12h-7l1-8z',
    approvals: 'M9 12l2 2 4-4M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
    channels: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    a2a: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
    memory: 'M12 2a7 7 0 0 0-7 7c0 2.38 1.19 4.47 3 5.74V17a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-2.26c1.81-1.27 3-3.36 3-5.74a7 7 0 0 0-7-7zM9 21h6',
    skills: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
    models: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
    mcp: 'M4 6h16M4 12h16M4 18h16M6 6v.01M6 12v.01M6 18v.01',
    cli: 'M4 17l6-6-6-6M12 19h8',
    connectors: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
    perms: 'M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2zM7 11V7a5 5 0 0 1 10 0v4',
    audit: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
    health: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78zM7 13h3l1.5-3 2 5 1.5-2h2',
    browser: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 9h18',
    close: 'M18 6L6 18M6 6l12 12',
    wave: 'M3 12h3l3-6 4 12 3-6h5',
  };

  const NAV_GROUPS = [
    {
      title: 'UYGULAMA',
      items: [
        { id: 'cfg_general', label: 'Genel', icon: 'sliders' },
        { id: 'cfg_api', label: 'API & Sağlayıcılar', icon: 'connectors' },
        { id: 'cfg_models', label: 'Modeller', icon: 'models' },
        { id: 'cfg_localapps', label: 'Ücretsiz Local Araçlar', icon: 'cli' },
        { id: 'cfg_integrations', label: 'Klasörler', icon: 'mcp' },
        { id: 'cfg_agents', label: 'Ajanlar', icon: 'perms' },
      ],
    },
    {
      title: 'ÇALIŞMA',
      items: [
        { id: 'routines', label: 'Rutinler', icon: 'routines' },
        { id: 'triggers', label: 'Tetikleyiciler', icon: 'triggers' },
        { id: 'memory', label: 'Uzun Süreli Bellek', icon: 'memory' },
      ],
    },
    {
      title: 'BAĞLANTILAR',
      items: [
        { id: 'mcp', label: 'MCP Sunucuları', icon: 'mcp' },
        { id: 'cli', label: 'Yerel CLI', icon: 'cli' },
      ],
    },
    {
      title: 'GÜVENLİK & BAKIM',
      items: [
        { id: 'perms', label: 'Ajan İzinleri', icon: 'perms' },
        { id: 'audit', label: 'Audit Trail', icon: 'audit' },
        { id: 'health', label: 'Sağlık & Onarım', icon: 'health' },
      ],
    },
  ];

  const CFG_TAB_MAP = {
    cfg_general: 'general',
    cfg_api: 'api',
    cfg_models: 'models',
    cfg_localapps: 'localapps',
    cfg_mesh: 'mesh',
    cfg_integrations: 'integrations',
    cfg_agents: 'agents',
  };
  let _settingsViewHome = null;

  const LEGACY_MAP = {
    queue: 'routines',
    routines: 'routines',
    approvals: 'perms',
    failover: 'cfg_models',
    channels: 'memory',
    a2a: 'memory',
    triggers: 'triggers',
    mcp: 'mcp',
    cli: 'cli',
    memory: 'memory',
    skills: 'memory',
    audit: 'audit',
    health: 'health',
    browser: 'cfg_general',
    connectors: 'mcp',
  };

  let activeTab = 'models';
  let lastLatencyMs = 0;
  let lastNote = 'Hazır';
  let cache = {};
  let statusMsg = '';

  function svgIcon(name, size = 15) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.7');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', ICONS[name] || ICONS.sliders);
    svg.appendChild(path);
    return svg;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function injectStyles() {
    if (document.getElementById('esSistemStyles')) return;
    const st = document.createElement('style');
    st.id = 'esSistemStyles';
    st.textContent = `
      /* Keep topbar calm when unified Sistem modal is active */
      #btnRuntimeCenter, #btnExtCenter { display: none !important; }

      .sm-bg {
        position: fixed;
        inset: 0;
        z-index: 260;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(3, 7, 15, 0.78);
      }
      .sm-bg.open { display: flex; }

      .sm-shell {
        position: relative;
        width: min(1080px, 94vw);
        height: min(680px, 88vh);
        display: grid;
        grid-template-rows: 54px 1fr;
        border-radius: 14px;
        border: 1px solid rgba(125, 200, 255, 0.24);
        background: #0a1322;
        box-shadow: 0 28px 80px rgba(0, 0, 0, 0.68), 0 0 0 1px rgba(56, 189, 248, 0.06);
        overflow: hidden;
        color: #e8f1fc;
        font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      }

      .sm-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 20px;
        background: #091120;
        border-bottom: 1px solid rgba(148, 197, 255, 0.12);
      }
      .sm-hdr-title {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 14.5px;
        font-weight: 600;
        letter-spacing: 0.01em;
        color: #f1f6fd;
      }
      .sm-hdr-title svg { color: #94aec9; }
      .sm-hdr-right { display: flex; align-items: center; gap: 10px; }
      .sm-esc {
        font-family: ui-monospace, Consolas, monospace;
        font-size: 10.5px;
        color: #8fa4bf;
        padding: 3px 7px;
        border-radius: 5px;
        border: 1px solid rgba(148, 197, 255, 0.2);
        background: rgba(15, 26, 46, 0.65);
      }
      .sm-close {
        width: 30px;
        height: 30px;
        display: grid;
        place-items: center;
        border-radius: 6px;
        border: 1px solid transparent;
        background: transparent;
        color: #9bb1cc;
        cursor: pointer;
        transition: background-color 140ms ease, color 140ms ease;
      }
      .sm-close:hover { background: rgba(148, 197, 255, 0.1); color: #fff; }
      .sm-close:focus-visible, .sm-nav-btn:focus-visible, .sm-toggle:focus-visible, .sm-btn:focus-visible {
        outline: 2px solid #38bdf8;
        outline-offset: 2px;
      }

      .sm-body { display: grid; grid-template-columns: 232px 1fr; min-height: 0; }

      .sm-nav {
        background: #070d19;
        border-right: 1px solid rgba(148, 197, 255, 0.11);
        padding: 14px 10px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .sm-group-title {
        font-family: ui-monospace, Consolas, monospace;
        font-size: 10px;
        letter-spacing: 0.12em;
        color: #6b829e;
        padding: 0 10px 4px;
        text-transform: uppercase;
      }
      .sm-group-items { display: flex; flex-direction: column; gap: 2px; }
      .sm-nav-btn {
        position: relative;
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        height: 34px;
        padding: 0 11px;
        border-radius: 7px;
        border: 1px solid transparent;
        background: transparent;
        color: #a6bad1;
        font-size: 12.5px;
        font-weight: 500;
        text-align: left;
        cursor: pointer;
        transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
      }
      .sm-nav-btn svg { color: #7e97b4; flex-shrink: 0; }
      .sm-nav-btn:hover { background: rgba(148, 197, 255, 0.06); color: #edf4fc; }
      .sm-nav-btn.active {
        background: linear-gradient(90deg, rgba(56, 189, 248, 0.16), rgba(56, 189, 248, 0.04));
        border-color: rgba(56, 189, 248, 0.24);
        color: #ffffff;
        box-shadow: inset 3px 0 0 #38bdf8;
      }
      .sm-nav-btn.active svg { color: #38bdf8; }

      .sm-main {
        display: grid;
        grid-template-rows: 1fr 44px;
        min-height: 0;
        background: radial-gradient(520px 240px at 78% 12%, rgba(56, 189, 248, 0.05), transparent 72%), #0a1322;
      }
      .sm-pane { padding: 26px 34px 18px; overflow-y: auto; min-height: 0; }
      .sm-h1 { margin: 0 0 6px; font-size: 19px; font-weight: 600; color: #f4f8ff; letter-spacing: -0.01em; }
      .sm-sub { margin: 0 0 22px; font-size: 12.5px; color: #8ca2bd; line-height: 1.5; }
      .sm-sub-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; flex-wrap: wrap; }
      .sm-sub-row .sm-sub { margin: 0; }

      .sm-row {
        display: grid;
        grid-template-columns: 180px 1fr auto;
        align-items: center;
        gap: 16px;
        padding: 16px 2px;
        border-bottom: 1px solid rgba(148, 197, 255, 0.10);
      }
      .sm-row.simple { grid-template-columns: 1fr auto; }
      .sm-row:last-child { border-bottom: none; }
      .sm-row-label { font-size: 13px; color: #9db2cc; font-weight: 500; }
      .sm-row-val { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 13.5px; color: #f0f6ff; font-weight: 500; }
      .sm-row-desc { font-size: 11.5px; color: #8097b3; margin-top: 3px; }
      .sm-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 5px;
        border: 1px solid rgba(148, 197, 255, 0.22);
        background: rgba(20, 34, 58, 0.72);
        font-family: ui-monospace, Consolas, monospace;
        font-size: 10.5px;
        color: #b4c8e0;
      }
      .sm-status {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        font-size: 12.5px;
        font-weight: 500;
        color: #d6e4f5;
      }
      .sm-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
      .sm-dot.green { background: #34d399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.65); }
      .sm-dot.amber { background: #f59e0b; box-shadow: 0 0 8px rgba(245, 158, 11, 0.65); }
      .sm-dot.cyan { background: #38bdf8; box-shadow: 0 0 8px rgba(56, 189, 248, 0.65); }
      .sm-dot.muted { background: #64748b; }

      .sm-toggle {
        position: relative;
        width: 42px;
        height: 23px;
        border-radius: 999px;
        border: 1px solid rgba(148, 197, 255, 0.26);
        background: #101b30;
        padding: 0;
        cursor: pointer;
        transition: background-color 140ms ease, border-color 140ms ease;
      }
      .sm-toggle::after {
        content: "";
        position: absolute;
        top: 3px;
        left: 3px;
        width: 15px;
        height: 15px;
        border-radius: 50%;
        background: #94a3b8;
        transition: transform 140ms ease, background-color 140ms ease;
      }
      .sm-toggle.on {
        background: #0ea5e9;
        border-color: #38bdf8;
      }
      .sm-toggle.on::after {
        transform: translateX(19px);
        background: #ffffff;
      }

      .sm-btn {
        height: 30px;
        padding: 0 12px;
        border-radius: 6px;
        border: 1px solid rgba(148, 197, 255, 0.22);
        background: rgba(20, 34, 58, 0.8);
        color: #e4eefb;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background-color 140ms ease, border-color 140ms ease;
      }
      .sm-btn:hover { background: rgba(30, 50, 82, 0.9); border-color: rgba(56, 189, 248, 0.48); }
      .sm-btn.prim { background: rgba(14, 165, 233, 0.22); border-color: rgba(56, 189, 248, 0.55); color: #bae6fd; }
      .sm-btn.warn { background: rgba(245, 158, 11, 0.2); border-color: rgba(245, 158, 11, 0.5); color: #fde68a; }
      .sm-btn.danger { background: rgba(239, 68, 68, 0.16); border-color: rgba(248, 113, 113, 0.45); color: #fecaca; }

      .sm-select {
        height: 30px;
        padding: 0 9px;
        border-radius: 6px;
        border: 1px solid rgba(148, 197, 255, 0.22);
        background: #0d182b;
        color: #e8f1fc;
        font-size: 12px;
      }

      .sm-notice {
        margin-bottom: 14px;
        padding: 8px 12px;
        border-radius: 7px;
        border: 1px solid rgba(56, 189, 248, 0.3);
        background: rgba(56, 189, 248, 0.08);
        color: #bae6fd;
        font-size: 12px;
      }
      .sm-empty {
        padding: 20px 0;
        font-size: 12.5px;
        color: #7e97b4;
      }

      .sm-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 34px;
        border-top: 1px solid rgba(148, 197, 255, 0.11);
        background: #08101f;
        font-size: 11.5px;
        color: #7e97b4;
      }
      .sm-foot-right {
        display: flex;
        align-items: center;
        gap: 8px;
        font-family: ui-monospace, Consolas, monospace;
        font-size: 11px;
        color: #9cb3ce;
      }
      .sm-foot-right svg { color: #38bdf8; }

      .sm-form {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px;
        margin: 10px 0 14px;
        border-radius: 9px;
        border: 1px solid rgba(148, 197, 255, 0.14);
        background: rgba(11, 22, 39, 0.72);
      }
      .sm-form-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .sm-input, .sm-textarea {
        flex: 1 1 140px;
        min-width: 120px;
        height: 32px;
        padding: 0 10px;
        border-radius: 6px;
        border: 1px solid rgba(148, 197, 255, 0.22);
        background: #071120;
        color: #eef5ff;
        font-size: 12.5px;
        font-family: inherit;
      }
      .sm-textarea { height: 64px; padding: 8px 10px; resize: vertical; flex: 1 1 100%; }
      .sm-input:focus, .sm-textarea:focus { outline: none; border-color: #38bdf8; }
      .sm-input::placeholder, .sm-textarea::placeholder { color: #647b96; }

      .sm-guide {
        margin: 0 0 14px;
        padding: 9px 13px;
        border-radius: 7px;
        border: 1px solid rgba(56, 189, 248, 0.22);
        border-left: 3px solid #38bdf8;
        background: rgba(56, 189, 248, 0.08);
        color: #7dd3fc;
        font-size: 12px;
        line-height: 1.45;
      }

      /* Embedded live classic settings sections inside Sistem & Araçlar */
      .sm-pane #settingsView {
        padding: 0 !important;
        margin: 0 !important;
        background: transparent !important;
        border: 0 !important;
        box-shadow: none !important;
        max-height: none !important;
        overflow: visible !important;
      }
      .sm-pane #settingsView .settings-modal-hdr,
      .sm-pane #settingsView .ga-search-wrap,
      .sm-pane #settingsView .ob01-footer,
      .sm-pane #settingsView .setv-sidebar,
      .sm-pane #settingsView .setv-main-hdr,
      .sm-pane #settingsView .setv-footer { display: none !important; }
      .sm-pane #settingsView.setv-modal { width: 100% !important; height: auto !important; max-height: none !important; border-radius: 0 !important; }
      .sm-pane #settingsView .setv-main-scroll { padding: 0 !important; overflow: visible !important; }
      .sm-pane #settingsView .ga-stack { gap: 0 !important; overflow: visible !important; max-height: none !important; padding: 0 !important; }
      .sm-pane #settingsView .ga-acc { display: none !important; border: 0 !important; background: transparent !important; }
      .sm-pane #settingsView .ga-acc.open { display: block !important; }
      .sm-pane #settingsView .ga-acc.open > .ga-acc-hdr { display: none !important; }
      .sm-pane #settingsView .ga-acc.open > .ga-acc-body { display: block !important; padding: 0 !important; border: 0 !important; }
      /* Override legacy amber/brown dropdown & hover colors inside Sistem & Araçlar */
      .sm-pane #settingsView .cselect-btn:hover,
      .sm-pane #settingsView .cselect-btn:focus,
      .sm-pane #settingsView .cselect.open .cselect-btn {
        border-color: rgba(56, 189, 248, 0.55) !important;
        box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.14) !important;
      }
      .sm-pane #settingsView .cselect-menu {
        background: #0b1628 !important;
        border: 1px solid rgba(56, 189, 248, 0.28) !important;
        box-shadow: 0 18px 42px rgba(0, 0, 0, 0.6) !important;
      }
      .sm-pane #settingsView .cselect-opt { color: #dbeafe !important; }
      .sm-pane #settingsView .cselect-opt:hover { background: rgba(56, 189, 248, 0.12) !important; color: #f8fafc !important; }
      .sm-pane #settingsView .cselect-opt.active,
      .sm-pane #settingsView .cselect-opt.selected {
        background: rgba(56, 189, 248, 0.18) !important;
        color: #7dd3fc !important;
      }
      .sm-pane #settingsView .cselect-opt .cselect-chk { color: #38bdf8 !important; }
      .sm-pane #settingsView .settings-row:hover,
      .sm-pane #settingsView .ga-row:hover {
        background: rgba(56, 189, 248, 0.06) !important;
        border-color: rgba(56, 189, 248, 0.24) !important;
      }
      .sm-pane #settingsView .toggle.on,
      .sm-pane #settingsView .switch.on {
        background: #0ea5e9 !important;
        border-color: #38bdf8 !important;
      }

      @media (prefers-reduced-motion: reduce) {
        .sm-close, .sm-nav-btn, .sm-toggle, .sm-toggle::after, .sm-btn { transition: none !important; }
      }
      @media (max-width: 780px) {
        .sm-body { grid-template-columns: 1fr; }
        .sm-nav { display: none; }
        .sm-row { grid-template-columns: 1fr auto; }
      }
    `;
    document.head.appendChild(st);
  }

  async function apiGet(url) {
    const t0 = performance.now();
    const r = await fetch(url, { cache: 'no-store' });
    lastLatencyMs = Math.max(1, Math.round(performance.now() - t0));
    return r.json();
  }

  async function apiPost(url, body) {
    const t0 = performance.now();
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    lastLatencyMs = Math.max(1, Math.round(performance.now() - t0));
    return r.json();
  }

  function stampNow() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  function updateFooter(note) {
    if (note) lastNote = note;
    const f = document.getElementById('smFootRight');
    if (!f) return;
    f.replaceChildren(svgIcon('wave', 14), document.createTextNode(`${stampNow()} · ${lastNote} (${lastLatencyMs} ms)`));
  }

  async function loadTabData(tab) {
    try {
      if (tab === 'models') {
        const [fo, ag, st] = await Promise.all([
          apiGet('/api/studio/failover').catch(() => ({})),
          apiGet('/api/agents').catch(() => ({ agents: [] })),
          apiGet('/api/studio/settings').catch(() => ({})),
        ]);
        cache.failover = fo;
        cache.agents = ag.agents || [];
        cache.settings = st;
      } else if (tab === 'queue') {
        cache.queue = await apiGet('/api/studio/queue');
      } else if (tab === 'routines') {
        cache.routines = await apiGet('/api/studio/routines');
      } else if (tab === 'triggers') {
        cache.triggers = await apiGet('/api/studio/triggers');
      } else if (tab === 'approvals') {
        cache.approvals = await apiGet('/api/studio/approvals');
      } else if (tab === 'channels') {
        cache.channels = await apiGet('/api/studio/channels');
      } else if (tab === 'a2a') {
        const [a2aRes, agRes] = await Promise.all([
          apiGet('/api/studio/a2a').catch(() => ({ messages: [] })),
          apiGet('/api/agents').catch(() => ({ agents: [] })),
        ]);
        cache.a2a = a2aRes;
        cache.agents = agRes.agents || [];
      } else if (tab === 'memory') {
        const [memRes, stRes] = await Promise.all([
          apiGet('/api/studio/memory'),
          apiGet('/api/studio/settings').catch(() => ({})),
        ]);
        cache.memory = memRes;
        cache.settings = (stRes && stRes.settings) ? stRes.settings : (stRes || {});
      } else if (tab === 'skills') {
        cache.skills = await apiGet('/api/studio/skills/proposed');
      } else if (tab === 'mcp') {
        cache.mcp = await apiGet('/api/studio/mcp/list');
      } else if (tab === 'cli') {
        cache.cli = await apiGet('/api/studio/cli/list');
      } else if (tab === 'connectors') {
        cache.connectors = await apiGet('/api/studio/connectors');
      } else if (tab === 'perms') {
        cache.agents = ((await apiGet('/api/agents')) || {}).agents || [];
      } else if (tab === 'audit') {
        cache.audit = await apiGet('/api/studio/audit?limit=40');
      } else if (tab === 'health') {
        cache.health = await apiGet('/api/studio/health');
      } else if (tab === 'browser') {
        const [brRes, agRes] = await Promise.all([
          apiGet('/api/studio/browser/sessions').catch(() => ({ sessions: {} })),
          apiGet('/api/agents').catch(() => ({ agents: [] })),
        ]);
        cache.browser = brRes;
        cache.agents = agRes.agents || [];
      }
    } catch (_) {
      statusMsg = 'Veri okunurken bağlantı uyarısı oluştu.';
    }
  }

  function makeToggle(on, ariaLabel, onToggle) {
    const b = el('button', 'sm-toggle' + (on ? ' on' : ''));
    b.type = 'button';
    b.setAttribute('aria-label', ariaLabel);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.addEventListener('click', () => {
      const next = !b.classList.contains('on');
      b.classList.toggle('on', next);
      b.setAttribute('aria-pressed', next ? 'true' : 'false');
      if (onToggle) onToggle(next);
    });
    return b;
  }

  function makeAgentSelect(placeholder, includeDefault = false) {
    const sel = el('select', 'sm-select');
    sel.style.flex = '1 1 150px';
    const seen = new Set();
    const addOpt = (val, lbl) => {
      if (seen.has(val)) return;
      seen.add(val);
      const o = el('option', '', lbl || val);
      o.value = val;
      sel.appendChild(o);
    };
    if (placeholder) {
      const po = el('option', '', placeholder);
      po.value = '';
      sel.appendChild(po);
    }
    if (includeDefault) addOpt('default', 'Varsayılan Profil (default)');
    addOpt('MetaNova', 'MetaNova (Ana AI)');
    (cache.agents || []).forEach((a) => {
      const nm = a.name || a.id;
      if (nm) addOpt(nm, nm);
    });
    return sel;
  }

  function makeStatus(text, tone = 'green') {
    const wrap = el('span', 'sm-status');
    wrap.append(el('span', 'sm-dot ' + tone), document.createTextNode(text));
    return wrap;
  }

  const TAB_GUIDES = {
    cfg_general: 'Uygulamanın genel görünüm, tema, dil, efekt ve konuşma geçmişi ayarlarını buradan yönetebilirsin.',
    cfg_api: 'Gemini, OpenAI, Anthropic, OpenRouter, özel OpenAI-uyumlu sağlayıcılar ve Trello API anahtarlarını buradan ekleyip test edebilirsin.',
    cfg_models: 'Varsayılan sohbet/planlayıcı modelini, yerel model sunucusunu ve otomatik model seçimini buradan ayarlayabilirsin.',
    cfg_localapps: 'Bilgisayarındaki ücretsiz yerel araçları (Fooocus, Modly, Blender vb.) buradan kurabilir, başlatabilir ve durdurabilirsin.',
    cfg_mesh: 'Aynı ağdaki veya uzak bilgisayarlardaki MetaNova eşlerini (P2P / Takım & Ağ) buradan yönetebilirsin.',
    cfg_integrations: 'Referans klasörü ve üretilen modeller klasörü yollarını buradan ayarlayabilirsin.',
    cfg_agents: 'Ajan çalışma limitleri, bekleme süresi, otonom mod ve inceleme döngüsü gibi tüm ajan ayarlarını buradan değiştirebilirsin.',
    queue: 'Bu bölümde ajanlara sıraya alınacak görevler ekleyebilir, mevcut işleri duraklatıp sürdürebilir veya iptal edebilir; uygulama kapandığında yarım kalan işleri "Kurtar" ile yeniden başlatabilirsin.',
    routines: 'Bu bölümde belirli aralıklarla (dakikalık, günlük veya cron) otomatik çalışacak arka plan görevleri tanımlayabilir, açıp kapatabilir, silebilir veya hemen tetikleyebilirsin.',
    triggers: 'Bu bölümde webhook, dosya değişimi veya manuel olaylara bağlı tetikleyiciler oluşturup doğrudan çalıştırarak ajan akışlarını başlatabilirsin.',
    approvals: 'Bu bölümde ajanların onay bekleyen dosya, komut veya araç çalıştırma isteklerini tek tek inceleyip onaylayabilir veya reddedebilirsin.',
    channels: 'Bu bölümde birden fazla ajanın aynı konu altında çalışacağı paylaşımlı kanallar oluşturup yönetebilir ve istemediğin kanalları silebilirsin.',
    a2a: 'Bu bölümde bir ajandan diğerine doğrudan görev, mesaj veya inceleme isteği gönderebilir ve önceki ajanlar arası kayıtları takip edebilirsin.',
    memory: 'Bu bölümde tüm ajanların ortak kullanacağı kalıcı tercih, kural ve proje bilgilerini (ör. oyun motoru, kod stili) ekleyip silebilirsin.',
    skills: 'Bu bölümde yeni SKILL.md önerileri oluşturup onaylayabilir, reddedebilir ve onaylanan becerileri sağlayıcı klasörlerine eşitleyebilirsin.',
    models: 'Bu bölümde birincil yerel/uzak model API URL ve model adını kaydedip test edebilir, kesinti durumunda devreye girecek yedek zincirini ve failover olaylarını yönetebilirsin.',
    mcp: 'Bu bölümde yerel veya uzak MCP araç sunucularını (stdio, http, sse) ekleyebilir, bağlantı testi yapabilir ve kaldırabilirsin.',
    cli: 'Bu bölümde bilgisayarında kurulu ve MetaNova tarafından algılanan yerel CLI / abonelik araçlarının durumunu görebilirsin.',
    connectors: 'Bu bölümde harici SaaS ve mesajlaşma entegrasyonları için API / bot token tanımlayıp güvenli şekilde kaydedebilirsin.',
    perms: 'Bu bölümde her ajan için dosya sistemi ve komut erişim sınırını (Yalnızca Workspace, Önce Sor, Tam Erişim) ayrı ayrı ayarlayabilirsin.',
    audit: 'Bu bölümde hangi ajanın hangi işlemi yaptığını SHA-256 zincirli kayıt üzerinden inceleyebilir, zincirin bozulmadığını doğrulayabilir ve JSON olarak dışa aktarabilirsin.',
    health: 'Bu bölümde yerel JSON/JSONL veri dosyalarının sağlık durumunu görebilir ve bozulma varsa güvenli onarım çalıştırabilirsin.',
    browser: 'Bu bölümde kalıcı tarayıcı profillerini takip edebilir ve giriş / 2FA / CAPTCHA gibi adımlarda tarayıcı kontrolünü insana devredip geri bırakabilirsin.',
  };

  function smLang() {
    try {
      if (typeof window.getStudioLang === 'function') return window.getStudioLang() === 'en' ? 'en' : 'tr';
      return localStorage.getItem('es_lang') === 'en' ? 'en' : 'tr';
    } catch { return 'tr'; }
  }

  const NAV_LABELS_EN = {
    UYGULAMA: 'APP',
    'ÇALIŞMA': 'WORK',
    'BAĞLANTILAR': 'CONNECTIONS',
    'GÜVENLİK & BAKIM': 'SECURITY & MAINTENANCE',
    cfg_general: 'General',
    cfg_api: 'API & Providers',
    cfg_models: 'Models',
    cfg_localapps: 'Free Local Tools',
    cfg_mesh: 'Team & Network',
    cfg_integrations: 'Folders',
    cfg_agents: 'Agents',
    routines: 'Routines',
    triggers: 'Triggers',
    memory: 'Long-Term Memory',
    mcp: 'MCP Servers',
    cli: 'Local CLI',
    connectors: 'Connectors',
    perms: 'Agent Permissions',
    audit: 'Audit Trail',
    health: 'Health & Repair',
  };

  const TAB_GUIDES_EN = {
    cfg_general: 'Manage general appearance, theme, language, effects, and conversation settings here.',
    cfg_api: 'Add and test API keys for Gemini, OpenAI, Anthropic, OpenRouter, custom OpenAI-compatible providers, and Trello.',
    cfg_models: 'Configure the default chat/planner model, fallback chain, and conversation memory window.',
    cfg_localapps: 'Install, start, and stop free local tools (Fooocus, Modly, Blender, etc.) on this machine.',
    cfg_mesh: 'Manage MetaNova peers on your LAN or remote machines (P2P / Team & Network).',
    cfg_integrations: 'Configure your reference folder and generated models folder paths.',
    cfg_agents: 'Adjust agent concurrency limits, wait intervals, autonomous mode, and voice settings.',
    routines: 'Define background tasks that run automatically on a schedule (minute, daily, or cron).',
    triggers: 'Create triggers linked to webhooks, file changes, or manual events to launch agent workflows.',
    memory: 'Add or remove persistent preferences, rules, and project facts shared across all agents.',
    mcp: 'Add, test, and remove local or remote MCP tool servers (stdio, http, sse).',
    cli: 'Inspect the status of local CLI and subscription tools detected by MetaNova.',
    connectors: 'Configure and securely save API/bot tokens for external SaaS and messaging integrations.',
    perms: 'Set file system and command access boundaries individually for each agent.',
    audit: 'Inspect the SHA-256 hash-chained log of agent actions, verify integrity, and export JSON.',
    health: 'Check the health of local JSON/JSONL data files and run safe auto-repair if needed.',
  };

  function getGuideText(tab) {
    if (smLang() === 'en' && TAB_GUIDES_EN[tab]) return TAB_GUIDES_EN[tab];
    return TAB_GUIDES[tab] || '';
  }

  function renderPane(pane) {
    pane.replaceChildren();
    if (statusMsg) {
      pane.appendChild(el('div', 'sm-notice', statusMsg));
      statusMsg = '';
    }
    const gTxt = getGuideText(activeTab);
    if (gTxt) {
      pane.appendChild(el('div', 'sm-guide', gTxt));
    }

    if (activeTab === 'models') {
      const fo = cache.failover || {};
      const settings = cache.settings || {};
      const primary = settings.plannerModel || settings.model || '';
      const hasPrimary = Boolean(primary || settings.localAiUrl);
      const primaryLabel = primary || 'Yapılandırılmadı';
      let primaryPill = 'Yerel / API';
      if (settings.localAiUrl) {
        try { primaryPill = new URL(settings.localAiUrl).host || 'Yerel Sunucu'; }
        catch { primaryPill = 'Yerel Sunucu'; }
      }
      const chain = Array.isArray(fo.fallbackChain) && fo.fallbackChain.length
        ? fo.fallbackChain
        : (fo.fallbackModel ? [fo.fallbackModel] : []);

      pane.appendChild(el('h2', 'sm-h1', 'Modeller & Failover'));
      const subRow = el('div', 'sm-sub-row');
      subRow.appendChild(el('p', 'sm-sub', 'Yerel model birincil olarak kullanılır; kesintide yedek zinciri otomatik devreye girer.'));
      pane.appendChild(subRow);

      const r1 = el('div', 'sm-row');
      r1.appendChild(el('div', 'sm-row-label', 'Birincil Model'));
      const r1v = el('div', 'sm-row-val');
      r1v.append(document.createTextNode(primaryLabel), el('span', 'sm-pill', primaryPill));
      r1.append(r1v, makeStatus(hasPrimary ? 'Yapılandırıldı' : 'Bağlı değil', hasPrimary ? 'green' : 'amber'));
      pane.appendChild(r1);

      const mForm = el('div', 'sm-form');
      const mRow = el('div', 'sm-form-row');
      const urlIn = el('input', 'sm-input'); urlIn.type = 'text'; urlIn.placeholder = 'Yerel API URL (ör. http://192.168.1.10:1234/v1)'; urlIn.value = settings.localAiUrl || '';
      const modIn = el('input', 'sm-input'); modIn.type = 'text'; modIn.placeholder = 'Model adı (ör. gemma-4-12b-qat)'; modIn.value = settings.plannerModel || settings.model || '';
      const saveModBtn = el('button', 'sm-btn prim', 'Kaydet'); saveModBtn.type = 'button';
      saveModBtn.addEventListener('click', async () => {
        const res = await apiPost('/api/studio/settings', {
          localAiEnabled: Boolean(urlIn.value.trim()),
          localAiUrl: urlIn.value.trim(),
          localAiModel: modIn.value.trim(),
          plannerModel: modIn.value.trim(),
        });
        statusMsg = res.ok === false ? (res.error || 'Kaydedilemedi.') : 'Model ayarları kaydedildi.';
        await loadTabData('models'); renderPane(pane); updateFooter('Model ayarları kaydedildi');
      });
      const testModBtn = el('button', 'sm-btn', 'Test Et'); testModBtn.type = 'button';
      testModBtn.addEventListener('click', async () => {
        const base = urlIn.value.trim();
        if (!base) { statusMsg = 'Önce Yerel API URL gir.'; renderPane(pane); return; }
        const res = await apiPost('/api/studio/providers/test', { baseUrl: base, model: modIn.value.trim() });
        statusMsg = res.ok ? `Bağlantı başarılı (${res.latencyMs || lastLatencyMs} ms)` : `Bağlantı hatası: ${res.error || 'yanıt yok'}`;
        renderPane(pane); updateFooter(res.ok ? 'Model bağlantısı doğrulandı' : 'Model bağlantı hatası');
      });
      mRow.append(urlIn, modIn, saveModBtn, testModBtn);
      mForm.appendChild(mRow);
      pane.appendChild(mForm);

      const apiTitle = el('div', 'sm-group-title', 'API Anahtarları');
      apiTitle.style.padding = '6px 0 4px';
      pane.appendChild(apiTitle);
      const pk = Object.assign({}, settings.providerKeys || {});
      const apiRows = [
        ['Gemini API Key', 'gemini', settings.geminiApiKey || '', true],
        ['OpenAI API Key', 'openai', pk.openai || '', false],
        ['Anthropic (Claude) API Key', 'anthropic', pk.anthropic || '', false],
        ['OpenRouter API Key', 'openrouter', pk.openrouter || '', false],
        ['Groq API Key', 'groq', pk.groq || '', false],
      ];
      apiRows.forEach(([label, keyId, val, isGemini]) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.appendChild(el('div', 'sm-row-val', label));
        const acts = el('div', 'sm-hdr-right');
        const inp = el('input', 'sm-input');
        inp.type = 'password';
        inp.style.width = '210px';
        inp.style.flex = '0 0 210px';
        inp.placeholder = val ? '•••••••• (kayıtlı)' : 'API anahtarı yapıştır';
        const btn = el('button', 'sm-btn prim', 'Kaydet');
        btn.type = 'button';
        btn.addEventListener('click', async () => {
          const nextVal = inp.value.trim();
          const payload = isGemini
            ? { geminiApiKey: nextVal }
            : { providerKeys: Object.assign({}, settings.providerKeys || {}, { [keyId]: nextVal }) };
          const res = await apiPost('/api/studio/settings', payload);
          statusMsg = res.ok === false ? (res.error || 'Kaydedilemedi.') : `${label} kaydedildi.`;
          await loadTabData('models'); renderPane(pane); updateFooter(`${label} güncellendi`);
        });
        acts.append(makeStatus(val ? 'Bağlı' : 'Boş', val ? 'green' : 'muted'), inp, btn);
        row.append(info, acts);
        pane.appendChild(row);
      });

      const r2 = el('div', 'sm-row');
      r2.appendChild(el('div', 'sm-row-label', 'Yedek 1'));
      const r2v = el('div', 'sm-row-val');
      r2v.append(document.createTextNode(chain[0] || 'Tanımlı değil'), el('span', 'sm-pill', 'API'));
      r2.append(r2v, makeToggle(fo.fallbackEnabled !== false, 'Yedek 1 failover', async (val) => {
        await apiPost('/api/studio/settings', { fallbackEnabled: val }).catch(() => {});
        updateFooter(val ? 'Failover yedek etkinleştirildi' : 'Failover yedek kapatıldı');
      }));
      pane.appendChild(r2);

      const r3 = el('div', 'sm-row');
      r3.appendChild(el('div', 'sm-row-label', 'Yedek 2'));
      const r3v = el('div', 'sm-row-val');
      r3v.append(document.createTextNode(chain[1] || 'Tanımlı değil'), el('span', 'sm-pill', 'Fallback'));
      r3.append(r3v, makeToggle(Boolean(chain[1]), 'Yedek 2 failover', () => updateFooter('Yedek havuz tercihi güncellendi')));
      pane.appendChild(r3);

      const r4 = el('div', 'sm-row');
      r4.appendChild(el('div', 'sm-row-label', 'Failover Zaman Aşımı'));
      const r4v = el('div', 'sm-row-val');
      r4v.append(document.createTextNode('120 sn'), el('span', 'sm-dot amber'));
      const clearBtn = el('button', 'sm-btn', 'Olayları Temizle');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', async () => {
        await apiPost('/api/studio/failover/clear', {});
        statusMsg = 'Failover olay kaydı temizlendi.';
        await loadTabData('models');
        renderPane(pane);
        updateFooter('Failover olayları temizlendi');
      });
      r4.append(r4v, clearBtn);
      pane.appendChild(r4);
      return;
    }

    if (activeTab === 'queue') {
      const q = cache.queue || { tasks: [] };
      const tasks = q.tasks || [];
      pane.appendChild(el('h2', 'sm-h1', 'Kuyruk & Kurtarma'));
      const sr = el('div', 'sm-sub-row');
      sr.appendChild(el('p', 'sm-sub', `Toplam ${tasks.length} görev · Çökme sonrası yarım kalan işleri tek tıkla sürdürebilirsin.`));
      const rec = el('button', 'sm-btn prim', 'Kurtar');
      rec.type = 'button';
      rec.addEventListener('click', async () => {
        await apiPost('/api/studio/queue/recover', {});
        statusMsg = 'Yarım kalan kuyruk işleri kurtarma durumuna alındı.';
        await loadTabData('queue'); renderPane(pane); updateFooter('Kuyruk kurtarma çalıştırıldı');
      });
      sr.appendChild(rec);
      pane.appendChild(sr);
      const qForm = el('div', 'sm-form');
      const qRow = el('div', 'sm-form-row');
      const qt = el('input', 'sm-input'); qt.placeholder = 'Görev başlığı';
      const qp = el('input', 'sm-input'); qp.placeholder = 'İstek / prompt';
      const qAdd = el('button', 'sm-btn prim', 'Görev Ekle'); qAdd.type = 'button';
      qAdd.addEventListener('click', async () => {
        if (!qt.value.trim() && !qp.value.trim()) { statusMsg = 'Başlık veya prompt gir.'; renderPane(pane); return; }
        const res = await apiPost('/api/studio/queue/enqueue', { title: qt.value.trim() || qp.value.trim().slice(0, 48), prompt: qp.value.trim() || qt.value.trim() });
        statusMsg = res.ok === false ? (res.error || 'Eklenemedi.') : 'Görev kuyruğa eklendi.';
        await loadTabData('queue'); renderPane(pane); updateFooter('Görev kuyruğa eklendi');
      });
      qRow.append(qt, qp, qAdd); qForm.appendChild(qRow); pane.appendChild(qForm);
      if (!tasks.length) { pane.appendChild(el('div', 'sm-empty', 'Şu an kuyrukta görev yok.')); return; }
      tasks.slice(0, 12).forEach((t) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', t.title || t.prompt || t.id), el('div', 'sm-row-desc', `${t.agentName || 'Ajan'} · ${t.status || 'queued'}`));
        const acts = el('div', 'sm-hdr-right');
        const b = el('button', 'sm-btn', t.status === 'paused' ? 'Sürdür' : 'Duraklat');
        b.type = 'button';
        b.addEventListener('click', async () => {
          await apiPost('/api/studio/queue/action', { id: t.id, action: t.status === 'paused' ? 'resume' : 'pause' });
          await loadTabData('queue'); renderPane(pane); updateFooter('Kuyruk durumu güncellendi');
        });
        const del = el('button', 'sm-btn danger', 'İptal');
        del.type = 'button';
        del.addEventListener('click', async () => {
          await apiPost('/api/studio/queue/action', { id: t.id, action: 'cancel' });
          await loadTabData('queue'); renderPane(pane); updateFooter('Görev iptal edildi');
        });
        acts.append(b, del);
        row.append(info, acts);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'routines') {
      const items = (cache.routines && cache.routines.routines) || [];
      pane.appendChild(el('h2', 'sm-h1', 'Rutinler'));
      pane.appendChild(el('p', 'sm-sub', 'Zamanlanmış arka plan görevleri (dakikalık, günlük veya cron).'));
      const rtForm = el('div', 'sm-form');
      const rtRow1 = el('div', 'sm-form-row');
      const rtName = el('input', 'sm-input'); rtName.placeholder = 'Rutin adı';
      const rtType = el('select', 'sm-select');
      [['interval_min', 'Dakikada bir'], ['daily', 'Günlük (SS:DD)'], ['cron', 'Cron']].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; rtType.appendChild(o); });
      const rtVal = el('input', 'sm-input'); rtVal.placeholder = 'Ör. 60 veya 09:00';
      rtRow1.append(rtName, rtType, rtVal);
      const rtRow2 = el('div', 'sm-form-row');
      const rtPrompt = el('input', 'sm-input'); rtPrompt.placeholder = 'Çalıştırılacak prompt / görev';
      const rtAdd = el('button', 'sm-btn prim', 'Rutin Ekle'); rtAdd.type = 'button';
      rtAdd.addEventListener('click', async () => {
        if (!rtName.value.trim() || !rtVal.value.trim()) { statusMsg = 'Ad ve zaman değeri zorunlu.'; renderPane(pane); return; }
        const res = await apiPost('/api/studio/routines/save', { name: rtName.value.trim(), scheduleType: rtType.value, scheduleValue: rtVal.value.trim(), prompt: rtPrompt.value.trim(), enabled: true });
        statusMsg = res.ok === false ? (res.error || 'Kaydedilemedi.') : 'Rutin oluşturuldu.';
        await loadTabData('routines'); renderPane(pane); updateFooter('Rutin kaydedildi');
      });
      rtRow2.append(rtPrompt, rtAdd); rtForm.append(rtRow1, rtRow2); pane.appendChild(rtForm);
      if (!items.length) { pane.appendChild(el('div', 'sm-empty', 'Tanımlı rutin bulunmuyor.')); return; }
      items.forEach((rt) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', rt.name || rt.id), el('div', 'sm-row-desc', `${rt.scheduleType || 'cron'} · ${rt.scheduleValue || '-'}`));
        const acts = el('div', 'sm-hdr-right');
        const runBtn = el('button', 'sm-btn', 'Şimdi Çalıştır');
        runBtn.type = 'button';
        runBtn.addEventListener('click', async () => {
          await apiPost('/api/studio/routines/run-now', { id: rt.id });
          statusMsg = `"${rt.name}" kuyruğa eklendi.`;
          await loadTabData('routines'); renderPane(pane); updateFooter('Rutin tetiklendi');
        });
        const delBtn = el('button', 'sm-btn danger', 'Sil');
        delBtn.type = 'button';
        delBtn.addEventListener('click', async () => {
          await apiPost('/api/studio/routines/delete', { id: rt.id });
          await loadTabData('routines'); renderPane(pane); updateFooter('Rutin silindi');
        });
        acts.append(runBtn, delBtn, makeToggle(rt.enabled !== false, rt.name || 'Rutin', async (val) => {
          await apiPost('/api/studio/routines/toggle', { id: rt.id, enabled: val });
          updateFooter('Rutin durumu güncellendi');
        }));
        row.append(info, acts);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'triggers') {
      const items = (cache.triggers && cache.triggers.triggers) || [];
      pane.appendChild(el('h2', 'sm-h1', 'Tetikleyiciler'));
      pane.appendChild(el('p', 'sm-sub', 'Webhook, dosya değişimi veya manuel olay tetikleyicileri.'));
      const trForm = el('div', 'sm-form');
      const trRow1 = el('div', 'sm-form-row');
      const trName = el('input', 'sm-input'); trName.placeholder = 'Tetikleyici adı';
      const trKind = el('select', 'sm-select');
      [['manual', 'Manuel'], ['webhook', 'Webhook'], ['file_watch', 'Dosya İzleme']].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; trKind.appendChild(o); });
      const trTarget = el('input', 'sm-input'); trTarget.placeholder = 'Hedef (yol veya anahtar)';
      trRow1.append(trName, trKind, trTarget);
      const trRow2 = el('div', 'sm-form-row');
      const trPrompt = el('input', 'sm-input'); trPrompt.placeholder = 'Çalışacak prompt';
      const trAdd = el('button', 'sm-btn prim', 'Ekle'); trAdd.type = 'button';
      trAdd.addEventListener('click', async () => {
        if (!trName.value.trim()) { statusMsg = 'Tetikleyici adı gir.'; renderPane(pane); return; }
        const res = await apiPost('/api/studio/triggers/save', { name: trName.value.trim(), kind: trKind.value, target: trTarget.value.trim(), prompt: trPrompt.value.trim(), enabled: true });
        statusMsg = res.ok === false ? (res.error || 'Kaydedilemedi.') : 'Tetikleyici eklendi.';
        await loadTabData('triggers'); renderPane(pane); updateFooter('Tetikleyici kaydedildi');
      });
      trRow2.append(trPrompt, trAdd); trForm.append(trRow1, trRow2); pane.appendChild(trForm);
      if (!items.length) { pane.appendChild(el('div', 'sm-empty', 'Henüz tetikleyici eklenmedi.')); return; }
      items.forEach((tr) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', tr.name || tr.id), el('div', 'sm-row-desc', `${tr.kind || 'manual'} · ${tr.target || '-'}`));
        const acts = el('div', 'sm-hdr-right');
        const fire = el('button', 'sm-btn', 'Tetikle');
        fire.type = 'button';
        fire.addEventListener('click', async () => {
          await apiPost('/api/studio/triggers/fire', { id: tr.id });
          statusMsg = `"${tr.name}" tetiklendi.`;
          await loadTabData('triggers'); renderPane(pane); updateFooter('Tetikleyici çalıştırıldı');
        });
        const del = el('button', 'sm-btn danger', 'Sil');
        del.type = 'button';
        del.addEventListener('click', async () => {
          await apiPost('/api/studio/triggers/delete', { id: tr.id });
          await loadTabData('triggers'); renderPane(pane); updateFooter('Tetikleyici silindi');
        });
        acts.append(fire, del);
        row.append(info, acts);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'approvals') {
      const ap = cache.approvals || { pending: [] };
      const items = ap.pending || [];
      pane.appendChild(el('h2', 'sm-h1', 'Onaylar'));
      pane.appendChild(el('p', 'sm-sub', 'Bekleyen araç çalıştırma ve ajan izin onayları.'));
      if (!items.length) { pane.appendChild(el('div', 'sm-empty', 'Bekleyen onay isteği yok.')); return; }
      items.forEach((p) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', p.toolName || p.action || 'İşlem'), el('div', 'sm-row-desc', p.agentName || 'Ajan'));
        const acts = el('div', 'sm-hdr-right');
        const ok = el('button', 'sm-btn prim', '1 Kez');
        ok.type = 'button';
        ok.addEventListener('click', async () => {
          await apiPost('/api/studio/approvals/decide', { id: p.id, decision: 'once' });
          await loadTabData('approvals'); renderPane(pane); updateFooter('Onay kaydedildi');
        });
        const no = el('button', 'sm-btn danger', 'Reddet');
        no.type = 'button';
        no.addEventListener('click', async () => {
          await apiPost('/api/studio/approvals/decide', { id: p.id, decision: 'deny' });
          await loadTabData('approvals'); renderPane(pane); updateFooter('Onay reddedildi');
        });
        acts.append(ok, no);
        row.append(info, acts);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'channels') {
      const list = (cache.channels && cache.channels.channels) || [];
      pane.appendChild(el('h2', 'sm-h1', 'Kanallar'));
      pane.appendChild(el('p', 'sm-sub', 'Paylaşımlı ajan kanalları ve @etiket devirleri.'));
      const f = el('div', 'sm-form');
      const r = el('div', 'sm-form-row');
      const nm = el('input', 'sm-input'); nm.placeholder = 'Kanal adı (ör. oyun-ekibi)';
      const ds = el('input', 'sm-input'); ds.placeholder = 'Açıklama';
      const add = el('button', 'sm-btn prim', 'Oluştur'); add.type = 'button';
      add.addEventListener('click', async () => {
        if (!nm.value.trim()) { statusMsg = 'Kanal adı gir.'; renderPane(pane); return; }
        const res = await apiPost('/api/studio/channels/create', { name: nm.value.trim(), description: ds.value.trim() });
        statusMsg = res.ok === false ? (res.error || 'Oluşturulamadı.') : 'Kanal oluşturuldu.';
        await loadTabData('channels'); renderPane(pane); updateFooter('Kanal oluşturuldu');
      });
      r.append(nm, ds, add); f.appendChild(r); pane.appendChild(f);
      if (!list.length) { pane.appendChild(el('div', 'sm-empty', 'Henüz kanal bulunmuyor.')); return; }
      list.slice(0, 15).forEach((ch) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', `#${ch.name}`), el('div', 'sm-row-desc', `${(ch.messages || []).length} mesaj · ${ch.description || '-'}`));
        const acts = el('div', 'sm-hdr-right');
        const del = el('button', 'sm-btn danger', 'Sil'); del.type = 'button';
        del.addEventListener('click', async () => {
          await apiPost('/api/studio/channels/delete', { id: ch.id });
          await loadTabData('channels'); renderPane(pane); updateFooter('Kanal silindi');
        });
        acts.appendChild(del);
        row.append(info, acts);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'a2a') {
      const list = (cache.a2a && cache.a2a.messages) || [];
      pane.appendChild(el('h2', 'sm-h1', 'A2A İnceleme'));
      pane.appendChild(el('p', 'sm-sub', 'Ajanlar arası doğrudan mesaj ve inceleme kayıtları.'));
      const f = el('div', 'sm-form');
      const r1 = el('div', 'sm-form-row');
      const fr = makeAgentSelect('Gönderen ajan seç...');
      fr.value = 'MetaNova';
      const to = makeAgentSelect('Alıcı ajan seç...');
      const sb = el('input', 'sm-input'); sb.placeholder = 'Konu';
      r1.append(fr, to, sb);
      const r2 = el('div', 'sm-form-row');
      const ct = el('input', 'sm-input'); ct.placeholder = 'Mesaj / inceleme içeriği';
      const send = el('button', 'sm-btn prim', 'Gönder'); send.type = 'button';
      send.addEventListener('click', async () => {
        if (!to.value || !ct.value.trim()) { statusMsg = 'Alıcı ajan seç ve içerik gir.'; renderPane(pane); return; }
        const res = await apiPost('/api/studio/a2a/send', { fromAgent: fr.value || 'MetaNova', toAgent: to.value, subject: sb.value.trim(), content: ct.value.trim() });
        statusMsg = res.ok === false ? (res.error || 'Gönderilemedi.') : 'A2A mesajı gönderildi.';
        await loadTabData('a2a'); renderPane(pane); updateFooter('A2A mesajı gönderildi');
      });
      r2.append(ct, send); f.append(r1, r2); pane.appendChild(f);
      if (!list.length) { pane.appendChild(el('div', 'sm-empty', 'Henüz A2A kaydı yok.')); return; }
      list.slice(0, 15).forEach((x) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', `${x.fromAgent || '?'} → ${x.toAgent || '?'}`), el('div', 'sm-row-desc', x.subject || x.content || '-'));
        row.append(info, el('span', 'sm-pill', (x.type || 'A2A').toUpperCase()));
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'memory') {
      const allList = (cache.memory && cache.memory.items) || [];
      const memFilterCat = cache._memFilterCat || 'all';
      const memQuery = (cache._memQuery || '').trim().toLowerCase();
      const memEditId = cache._memEditId || null;
      const catLabels = { preference: 'Tercih', rule: 'Kural', style: 'Stil', goal: 'Hedef', fact: 'Bilgi' };
      const srcLabels = { auto: 'Oto', ai: 'AI', manual: 'Manuel' };

      const hdrRow = el('div', 'sm-sub-row');
      const hdrLeft = el('div');
      hdrLeft.append(
        el('h2', 'sm-h1', 'Uzun Süreli Bellek'),
        el('p', 'sm-sub', 'OpenBot tarzı kalıcı bellek: ana AI talimatı ayrı, ortak bellekler tüm ajanlar tarafından otomatik okunup öğrenilir.')
      );
      const countBadge = el('span', '', `${allList.length} / 60 kayıt`);
      countBadge.style.cssText = 'font-size:11.5px;font-weight:600;color:#38BDF8;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.3);border-radius:999px;padding:4px 10px;white-space:nowrap;align-self:flex-start;';
      hdrRow.append(hdrLeft, countBadge);
      pane.appendChild(hdrRow);

      // 1) Ana AI Kalıcı Prompt & Oto Öğrenme Kartı
      const autoRow = el('div', 'sm-row');
      const autoInfo = el('div');
      autoInfo.append(
        el('div', 'sm-row-val', 'Otomatik Bellek Öğrenme'),
        el('div', 'sm-row-desc', 'Sohbet ve tamamlanan ajan görevlerinden kalıcı tercih, kural ve teknik kararları arka planda otomatik kaydeder.')
      );
      const memSettings = cache.settings || {};
      const autoOn = memSettings.autoMemory !== false;
      const autoTog = makeToggle(autoOn, 'Otomatik Bellek Öğrenme', async (val) => {
        memSettings.autoMemory = val;
        cache.settings = memSettings;
        await apiPost('/api/studio/settings', { autoMemory: val });
        if (typeof window.syncHudMemoryBtn === 'function') window.syncHudMemoryBtn(val);
        statusMsg = val ? 'Otomatik bellek açıldı.' : 'Otomatik bellek kapatıldı.';
        updateFooter(statusMsg);
      });
      autoRow.append(autoInfo, autoTog);
      pane.appendChild(autoRow);

      const gpForm = el('div', 'sm-form');
      const gpHdr = el('div', '');
      gpHdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;';
      gpHdr.append(
        el('div', 'sm-row-val', 'Kalıcı Bellek Promptu (Sadece Ana AI)'),
        el('span', '', 'Her ana AI mesajına eklenir')
      );
      gpHdr.lastChild.style.cssText = 'font-size:11px;color:#94A3B8;';
      const gpArea = el('textarea', 'sm-input');
      gpArea.rows = 4;
      gpArea.style.cssText = 'width:100%;resize:vertical;min-height:88px;line-height:1.45;';
      gpArea.placeholder = 'Kısa, genel kalıcı kurallar (sadece ana AI için geçerli)...';
      gpArea.value = memSettings.globalMemoryPrompt || (memSettings.settings && memSettings.settings.globalMemoryPrompt) || (window.studioSettings && window.studioSettings.globalMemoryPrompt) || '';
      const gpAct = el('div', '');
      gpAct.style.cssText = 'display:flex;justify-content:flex-end;margin-top:8px;';
      const gpSave = el('button', 'sm-btn prim', 'Promptu Kaydet');
      gpSave.type = 'button';
      gpSave.addEventListener('click', async () => {
        const val = gpArea.value.trim();
        memSettings.globalMemoryPrompt = val;
        cache.settings = memSettings;
        await apiPost('/api/studio/settings', { globalMemoryPrompt: val });
        if (window.studioSettings) window.studioSettings.globalMemoryPrompt = val;
        statusMsg = 'Kalıcı bellek promptu kaydedildi.';
        updateFooter(statusMsg);
      });
      gpAct.appendChild(gpSave);
      gpForm.append(gpHdr, gpArea, gpAct);
      pane.appendChild(gpForm);

      // 2) Yeni Kayıt Ekleme (Ortak Bellek)
      const f = el('div', 'sm-form');
      const r = el('div', 'sm-form-row');
      const ky = el('input', 'sm-input'); ky.placeholder = 'Başlık / Anahtar';
      const vl = el('input', 'sm-input'); vl.placeholder = 'Hatırlanacak bilgi veya kural...'; vl.style.flex = '2';
      const cat = el('select', 'sm-select');
      Object.entries(catLabels).forEach(([v, l]) => { const o = el('option', '', l); o.value = v; cat.appendChild(o); });
      const add = el('button', 'sm-btn prim', 'Ekle'); add.type = 'button';
      add.addEventListener('click', async () => {
        if (!ky.value.trim() || !vl.value.trim()) { statusMsg = 'Anahtar ve değer gir.'; updateFooter(statusMsg); return; }
        const res = await apiPost('/api/studio/memory/save', { key: ky.value.trim(), value: vl.value.trim(), category: cat.value });
        statusMsg = res.ok === false ? (res.error || 'Kaydedilemedi.') : 'Belleğe eklendi.';
        await loadTabData('memory'); renderPane(pane); updateFooter(statusMsg);
      });
      r.append(ky, vl, cat, add); f.appendChild(r); pane.appendChild(f);

      // 3) Arama & Kategori Filtre Çubuğu (OpenBot stili)
      const filterBar = el('div', '');
      filterBar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:6px 0 10px;';
      const srch = el('input', 'sm-input');
      srch.placeholder = 'Bellekte ara...';
      srch.value = cache._memQuery || '';
      srch.style.cssText = 'min-width:180px;flex:1;';
      srch.addEventListener('input', () => { cache._memQuery = srch.value; renderPane(pane); const ni = pane.querySelector('input[placeholder="Bellekte ara..."]'); if (ni) { ni.focus(); ni.setSelectionRange(ni.value.length, ni.value.length); } });
      const pills = el('div', '');
      pills.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px;';
      [['all', 'Tümü'], ...Object.entries(catLabels)].forEach(([ck, cl]) => {
        const b = el('button', 'sm-btn', cl);
        b.type = 'button';
        b.style.cssText = `padding:5px 10px;font-size:11.5px;border-radius:999px;${memFilterCat === ck ? 'background:rgba(56,189,248,0.2);border-color:rgba(56,189,248,0.55);color:#E0F2FE;' : ''}`;
        b.addEventListener('click', () => { cache._memFilterCat = ck; renderPane(pane); });
        pills.appendChild(b);
      });
      filterBar.append(srch, pills);
      pane.appendChild(filterBar);

      // 4) Filtrelenmiş Liste + Satır İçi Düzenle/Sil
      const filtered = allList.filter((it) => {
        if (memFilterCat !== 'all' && (it.category || 'preference') !== memFilterCat) return false;
        if (memQuery) {
          const hay = `${it.key || ''} ${it.value || it.content || ''} ${it.category || ''}`.toLowerCase();
          if (!hay.includes(memQuery)) return false;
        }
        return true;
      });
      if (!filtered.length) {
        pane.appendChild(el('div', 'sm-empty', allList.length ? 'Filtreye uyan kayıt yok.' : 'Henüz bellek kaydı yok.'));
        return;
      }
      filtered.slice(0, 60).forEach((item) => {
        const row = el('div', 'sm-row simple');
        row.style.cssText = 'flex-direction:column;align-items:stretch;gap:8px;padding:12px 14px;border-radius:12px;';
        if (memEditId && memEditId === (item.id || item.key)) {
          const ek = el('input', 'sm-input'); ek.value = item.key || ''; ek.placeholder = 'Başlık / Anahtar';
          const ev = el('textarea', 'sm-input'); ev.rows = 2; ev.value = item.value || item.content || ''; ev.style.width = '100%';
          const ec = el('select', 'sm-select');
          Object.entries(catLabels).forEach(([v, l]) => { const o = el('option', '', l); o.value = v; if ((item.category || 'preference') === v) o.selected = true; ec.appendChild(o); });
          const actRow = el('div', ''); actRow.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
          const cancelB = el('button', 'sm-btn', 'İptal'); cancelB.type = 'button';
          cancelB.addEventListener('click', () => { cache._memEditId = null; renderPane(pane); });
          const saveB = el('button', 'sm-btn prim', 'Kaydet'); saveB.type = 'button';
          saveB.addEventListener('click', async () => {
            if (!ek.value.trim() || !ev.value.trim()) return;
            await apiPost('/api/studio/memory/save', { key: ek.value.trim(), value: ev.value.trim(), category: ec.value });
            cache._memEditId = null;
            await loadTabData('memory'); renderPane(pane); updateFooter('Bellek güncellendi');
          });
          actRow.append(ec, cancelB, saveB);
          row.append(ek, ev, actRow);
          pane.appendChild(row);
          return;
        }
        const top = el('div', '');
        top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;';
        const titleWrap = el('div', '');
        titleWrap.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;';
        titleWrap.appendChild(el('div', 'sm-row-val', item.key || 'Bellek'));
        const cBadge = el('span', '', catLabels[item.category || 'preference'] || item.category || 'Tercih');
        cBadge.style.cssText = 'font-size:10.5px;padding:1px 7px;border-radius:999px;color:#CBD5E1;border:1px solid rgba(148,163,184,0.28);background:rgba(15,23,42,0.5);';
        const sKey = item.source === 'auto' ? 'auto' : (item.source === 'ai' ? 'ai' : 'manual');
        const sBadge = el('span', '', srcLabels[sKey]);
        sBadge.style.cssText = `font-size:10.5px;padding:1px 7px;border-radius:999px;border:1px solid ${sKey === 'auto' ? 'rgba(56,189,248,0.4)' : (sKey === 'ai' ? 'rgba(52,211,153,0.4)' : 'rgba(148,163,184,0.25)')};color:${sKey === 'auto' ? '#38BDF8' : (sKey === 'ai' ? '#34D399' : '#94A3B8')};`;
        titleWrap.append(cBadge, sBadge);
        const btnWrap = el('div', '');
        btnWrap.style.cssText = 'display:flex;gap:6px;flex-shrink:0;';
        const editB = el('button', 'sm-btn', 'Düzenle'); editB.type = 'button';
        editB.style.padding = '4px 10px';
        editB.addEventListener('click', () => { cache._memEditId = item.id || item.key; renderPane(pane); });
        const del = el('button', 'sm-btn danger', 'Sil'); del.type = 'button';
        del.style.padding = '4px 10px';
        del.addEventListener('click', async () => {
          await apiPost('/api/studio/memory/delete', { id: item.id, key: item.key });
          await loadTabData('memory'); renderPane(pane); updateFooter('Bellek silindi');
        });
        btnWrap.append(editB, del);
        top.append(titleWrap, btnWrap);
        const valEl = el('div', 'sm-row-desc', item.value || item.content || '-');
        valEl.style.cssText = 'font-size:12.5px;color:#CBD5E1;line-height:1.45;white-space:pre-wrap;word-break:break-word;';
        row.append(top, valEl);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'skills') {
      const list = (cache.skills && cache.skills.proposals) || [];
      pane.appendChild(el('h2', 'sm-h1', 'Skill Önerileri'));
      const sr = el('div', 'sm-sub-row');
      sr.appendChild(el('p', 'sm-sub', 'Konuşmalardan çıkarılan ve onay bekleyen SKILL.md önerileri.'));
      const syncBtn = el('button', 'sm-btn', 'Sağlayıcılara Eşitle'); syncBtn.type = 'button';
      syncBtn.addEventListener('click', async () => {
        const res = await apiPost('/api/studio/skills/sync', {});
        statusMsg = res.ok ? 'Skill klasörleri eşitlendi.' : (res.error || 'Eşitleme hatası.');
        renderPane(pane); updateFooter('Skill eşitleme çalıştı');
      });
      sr.appendChild(syncBtn); pane.appendChild(sr);
      const f = el('div', 'sm-form');
      const r1 = el('div', 'sm-form-row');
      const nm = el('input', 'sm-input'); nm.placeholder = 'Skill adı (ör. blender-bridge)';
      const ds = el('input', 'sm-input'); ds.placeholder = 'Kısa açıklama';
      r1.append(nm, ds);
      const md = el('textarea', 'sm-textarea'); md.placeholder = 'SKILL.md içeriği...';
      const r2 = el('div', 'sm-form-row');
      const add = el('button', 'sm-btn prim', 'Öner'); add.type = 'button';
      add.addEventListener('click', async () => {
        if (!nm.value.trim() || !md.value.trim()) { statusMsg = 'Ad ve SKILL.md içeriği gir.'; renderPane(pane); return; }
        const res = await apiPost('/api/studio/skills/propose', { name: nm.value.trim(), description: ds.value.trim(), markdown: md.value });
        statusMsg = res.ok === false ? (res.error || 'Eklenemedi.') : 'Skill önerisi oluşturuldu.';
        await loadTabData('skills'); renderPane(pane); updateFooter('Skill önerisi eklendi');
      });
      r2.appendChild(add); f.append(r1, md, r2); pane.appendChild(f);
      if (!list.length) { pane.appendChild(el('div', 'sm-empty', 'Henüz skill önerisi yok.')); return; }
      list.slice(0, 15).forEach((sk) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', sk.name || sk.slug || 'Skill'), el('div', 'sm-row-desc', sk.description || sk.status || 'pending'));
        const acts = el('div', 'sm-hdr-right');
        const ok = el('button', 'sm-btn prim', 'Onayla'); ok.type = 'button';
        ok.addEventListener('click', async () => {
          await apiPost('/api/studio/skills/decide', { id: sk.id, approve: true });
          await loadTabData('skills'); renderPane(pane); updateFooter('Skill onaylandı');
        });
        const no = el('button', 'sm-btn danger', 'Reddet'); no.type = 'button';
        no.addEventListener('click', async () => {
          await apiPost('/api/studio/skills/decide', { id: sk.id, approve: false });
          await loadTabData('skills'); renderPane(pane); updateFooter('Skill reddedildi');
        });
        acts.append(ok, no);
        row.append(info, acts);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'mcp') {
      const list = (cache.mcp && cache.mcp.servers) || [];
      pane.appendChild(el('h2', 'sm-h1', 'MCP Sunucuları'));
      pane.appendChild(el('p', 'sm-sub', 'Yerel ve uzak MCP araç sunucuları (stdio / http / sse).'));
      const f = el('div', 'sm-form');
      const r = el('div', 'sm-form-row');
      const nm = el('input', 'sm-input'); nm.placeholder = 'Sunucu adı (ör. blender)';
      const tr = el('select', 'sm-select');
      [['stdio', 'stdio'], ['http', 'http'], ['sse', 'sse']].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; tr.appendChild(o); });
      const cmd = el('input', 'sm-input'); cmd.placeholder = 'Komut veya URL';
      const add = el('button', 'sm-btn prim', 'Ekle'); add.type = 'button';
      add.addEventListener('click', async () => {
        if (!nm.value.trim() || !cmd.value.trim()) { statusMsg = 'Sunucu adı ve komut/URL gir.'; renderPane(pane); return; }
        const payload = { name: nm.value.trim(), transport: tr.value, enabled: true };
        if (tr.value === 'stdio') payload.command = cmd.value.trim(); else payload.url = cmd.value.trim();
        const res = await apiPost('/api/studio/mcp/save', payload);
        statusMsg = res.ok === false ? (res.error || 'Eklenemedi.') : 'MCP sunucusu kaydedildi.';
        await loadTabData('mcp'); renderPane(pane); updateFooter('MCP sunucusu eklendi');
      });
      r.append(nm, tr, cmd, add); f.appendChild(r); pane.appendChild(f);
      if (!list.length) { pane.appendChild(el('div', 'sm-empty', 'Kayıtlı MCP sunucusu yok.')); return; }
      list.forEach((m) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', m.name || m.id), el('div', 'sm-row-desc', `${m.transport || 'stdio'} · ${m.command || m.url || '-'}`));
        const acts = el('div', 'sm-hdr-right');
        const test = el('button', 'sm-btn', 'Test'); test.type = 'button';
        test.addEventListener('click', async () => {
          const res = await apiPost('/api/studio/mcp/probe', { id: m.id, name: m.name });
          statusMsg = res.ok ? `${m.name}: bağlantı tamam.` : `${m.name}: ${res.error || 'erişilemedi'}`;
          renderPane(pane); updateFooter('MCP test edildi');
        });
        const del = el('button', 'sm-btn danger', 'Sil'); del.type = 'button';
        del.addEventListener('click', async () => {
          await apiPost('/api/studio/mcp/delete', { id: m.id, name: m.name });
          await loadTabData('mcp'); renderPane(pane); updateFooter('MCP silindi');
        });
        acts.append(makeStatus(m.enabled !== false ? 'Aktif' : 'Pasif', m.enabled !== false ? 'green' : 'muted'), test, del);
        row.append(info, acts);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'cli') {
      const list = (cache.cli && cache.cli.tools) || [];
      pane.appendChild(el('h2', 'sm-h1', 'Yerel CLI'));
      pane.appendChild(el('p', 'sm-sub', 'Sistemde algılanan yerel abonelik ve CLI araçları.'));
      if (!list.length) { pane.appendChild(el('div', 'sm-empty', 'Algılanan CLI aracı yok.')); return; }
      list.forEach((c) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', c.name || c.id), el('div', 'sm-row-desc', c.path || c.bin || '-'));
        row.append(info, makeStatus(c.installed ? 'Kurulu' : 'Yok', c.installed ? 'green' : 'muted'));
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'connectors') {
      const list = (cache.connectors && cache.connectors.connectors) || [];
      pane.appendChild(el('h2', 'sm-h1', 'Bağlayıcılar'));
      pane.appendChild(el('p', 'sm-sub', 'Harici SaaS ve mesajlaşma köprüleri. Token girip doğrudan kaydedebilirsin.'));
      if (!list.length) { pane.appendChild(el('div', 'sm-empty', 'Bağlayıcı listesi boş.')); return; }
      list.forEach((c) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', c.name || c.id), el('div', 'sm-row-desc', c.category || 'SaaS'));
        const acts = el('div', 'sm-hdr-right');
        const tok = el('input', 'sm-input'); tok.type = 'password'; tok.placeholder = c.configured ? '••••••••' : 'API / Bot Token'; tok.style.width = '150px'; tok.style.flex = '0 0 150px';
        const save = el('button', 'sm-btn prim', 'Kaydet'); save.type = 'button';
        save.addEventListener('click', async () => {
          const res = await apiPost('/api/studio/connectors/save', { id: c.id, token: tok.value.trim() });
          statusMsg = res.ok === false ? (res.error || 'Kaydedilemedi.') : `${c.name} kaydedildi.`;
          await loadTabData('connectors'); renderPane(pane); updateFooter(`${c.name} güncellendi`);
        });
        acts.append(makeStatus(c.configured ? 'Bağlı' : 'Token Gerekli', c.configured ? 'green' : 'amber'), tok, save);
        row.append(info, acts);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'perms') {
      const list = cache.agents || [];
      pane.appendChild(el('h2', 'sm-h1', 'Ajan İzinleri'));
      pane.appendChild(el('p', 'sm-sub', 'Her ajan için dosya ve komut erişim sınırını belirle.'));
      if (!list.length) { pane.appendChild(el('div', 'sm-empty', 'Kayıtlı ajan bulunamadı.')); return; }
      list.forEach((a) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', a.name || a.id), el('div', 'sm-row-desc', a.role || a.model || 'Ajan'));
        const sel = el('select', 'sm-select');
        [['workspace_only', 'Yalnızca Workspace'], ['ask_first', 'Önce Sor'], ['full_access', 'Tam Erişim']].forEach(([val, lbl]) => {
          const opt = el('option', '', lbl);
          opt.value = val;
          if ((a.permissionMode || 'ask_first') === val) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener('change', async () => {
          await apiPost('/api/agents/manage', { action: 'update', id: a.id || a.name, name: a.name, permissionMode: sel.value });
          updateFooter(`${a.name} izin modu güncellendi`);
        });
        row.append(info, sel);
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'audit') {
      const list = (cache.audit && cache.audit.entries) || [];
      pane.appendChild(el('h2', 'sm-h1', 'Audit Trail'));
      const sr = el('div', 'sm-sub-row');
      sr.appendChild(el('p', 'sm-sub', `SHA-256 zincirli işlem günlüğü (${(cache.audit && cache.audit.total) || list.length} kayıt).`));
      const verBtn = el('button', 'sm-btn prim', 'Zinciri Doğrula');
      verBtn.type = 'button';
      verBtn.addEventListener('click', async () => {
        const r = await apiGet('/api/studio/audit/verify');
        statusMsg = r.ok ? 'Audit zinciri doğrulandı: bozulma yok.' : 'Audit zincirinde uyarı bulundu.';
        renderPane(pane); updateFooter('Audit zinciri doğrulandı');
      });
      const expBtn = el('button', 'sm-btn', 'Dışa Aktar');
      expBtn.type = 'button';
      expBtn.addEventListener('click', async () => {
        const r = await apiGet('/api/studio/audit/export').catch(() => null);
        if (!r) { statusMsg = 'Dışa aktarma başarısız.'; renderPane(pane); return; }
        const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'metanova-audit.json'; a.click();
        statusMsg = 'Audit günlüğü indirildi (metanova-audit.json).'; renderPane(pane); updateFooter('Audit dışa aktarıldı');
      });
      sr.append(verBtn, expBtn);
      pane.appendChild(sr);
      list.slice(0, 14).forEach((e) => {
        const row = el('div', 'sm-row simple');
        const info = el('div');
        info.append(el('div', 'sm-row-val', `${e.action || 'event'} · ${e.target || ''}`), el('div', 'sm-row-desc', `${e.ts || ''} · ${e.actor || 'system'}`));
        row.append(info, el('span', 'sm-pill', 'OK'));
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'health') {
      const files = (cache.health && cache.health.files) || [];
      pane.appendChild(el('h2', 'sm-h1', 'Sağlık & Onarım'));
      const sr = el('div', 'sm-sub-row');
      sr.appendChild(el('p', 'sm-sub', `Taranan yerel JSON/JSONL dosyası: ${files.length}`));
      const repBtn = el('button', 'sm-btn primary', 'Güvenli Onarım');
      repBtn.type = 'button';
      repBtn.addEventListener('click', async () => {
        try {
          const res = await apiPost('/api/studio/health/repair', {});
          if (res && res.ok === false) {
            statusMsg = 'Onarım hatası: ' + (res.error || 'Bilinmeyen hata');
            await loadTabData('health'); renderPane(pane); updateFooter('Onarım başarısız');
            return;
          }
          statusMsg = 'Sağlık kontrolü ve güvenli onarım tamamlandı.';
          await loadTabData('health'); renderPane(pane); updateFooter('Sağlık onarımı tamamlandı');
        } catch (err) {
          statusMsg = 'Onarım bağlantısı başarısız: ' + (err && err.message ? err.message : 'HTTP hatası');
          renderPane(pane); updateFooter('Onarım başarısız');
        }
      });
      sr.appendChild(repBtn);
      pane.appendChild(sr);
      files.forEach((f) => {
        const row = el('div', 'sm-row simple');
        row.append(el('div', 'sm-row-val', f.file || f.name || '-'), makeStatus(f.status || 'ok', f.status === 'ok' ? 'green' : 'amber'));
        pane.appendChild(row);
      });
      return;
    }

    if (activeTab === 'browser') {
      const sessions = (cache.browser && cache.browser.sessions) || {};
      const keys = Object.keys(sessions);
      pane.appendChild(el('h2', 'sm-h1', 'Tarayıcı Oturumları'));
      pane.appendChild(el('p', 'sm-sub', 'Kalıcı tarayıcı profilleri ve insan devralma (takeover) durumu.'));
      const bf = el('div', 'sm-form');
      const br = el('div', 'sm-form-row');
      const bAg = makeAgentSelect('', true);
      const bUrl = el('input', 'sm-input'); bUrl.placeholder = 'URL (ör. https://...)';
      const bBtn = el('button', 'sm-btn prim', 'Devralma Başlat'); bBtn.type = 'button';
      bBtn.addEventListener('click', async () => {
        await apiPost('/api/studio/browser/takeover', { agentId: bAg.value || 'default', url: bUrl.value.trim(), state: 'takeover_requested' });
        statusMsg = 'Tarayıcı devralma isteği kaydedildi.';
        await loadTabData('browser'); renderPane(pane); updateFooter('Tarayıcı devralma güncellendi');
      });
      br.append(bAg, bUrl, bBtn); bf.appendChild(br); pane.appendChild(bf);
      if (!keys.length) { pane.appendChild(el('div', 'sm-empty', 'Açık tarayıcı oturumu yok.')); return; }
      keys.forEach((k) => {
        const s = sessions[k] || {};
        const row = el('div', 'sm-row simple');
        const acts = el('div', 'sm-hdr-right');
        const tg = el('button', 'sm-btn', s.takeover ? 'Ajana Bırak' : 'Devral'); tg.type = 'button';
        tg.addEventListener('click', async () => {
          await apiPost('/api/studio/browser/takeover', { agentId: k, url: s.url || '', state: s.takeover ? 'ready' : 'takeover_requested' });
          await loadTabData('browser'); renderPane(pane); updateFooter('Oturum durumu güncellendi');
        });
        acts.append(makeStatus(s.takeover ? 'İnsan Devraldı' : 'Hazır', s.takeover ? 'amber' : 'green'), tg);
        row.append(el('div', 'sm-row-val', k), acts);
        pane.appendChild(row);
      });
    }
  }

  function buildModal() {
    let bg = document.getElementById('sistemModal');
    if (bg) return bg;

    bg = el('div', 'sm-bg');
    bg.id = 'sistemModal';
    bg.addEventListener('click', (e) => {
      if (e.target === bg) closeSistemModal();
    });

    const shell = el('div', 'sm-shell');
    shell.setAttribute('role', 'dialog');
    shell.setAttribute('aria-modal', 'true');
    shell.setAttribute('aria-label', 'Sistem ve Araçlar');

    const hdr = el('div', 'sm-hdr');
    const title = el('div', 'sm-hdr-title');
    title.append(svgIcon('sliders', 17), document.createTextNode(smLang() === 'en' ? 'System & Tools' : 'Sistem & Araçlar'));
    const right = el('div', 'sm-hdr-right');
    right.appendChild(el('span', 'sm-esc', 'ESC'));
    const closeBtn = el('button', 'sm-close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', smLang() === 'en' ? 'Close' : 'Kapat');
    closeBtn.appendChild(svgIcon('close', 17));
    closeBtn.addEventListener('click', closeSistemModal);
    right.appendChild(closeBtn);
    hdr.append(title, right);

    const body = el('div', 'sm-body');
    const nav = el('nav', 'sm-nav');
    nav.setAttribute('aria-label', 'Sistem Kategorileri');
    NAV_GROUPS.forEach((grp) => {
      const wrap = el('div');
      const gTitle = el('div', 'sm-group-title', (smLang() === 'en' && NAV_LABELS_EN[grp.title]) || grp.title);
      gTitle.dataset.grpKey = grp.title;
      wrap.appendChild(gTitle);
      const list = el('div', 'sm-group-items');
      grp.items.forEach((it) => {
        const b = el('button', 'sm-nav-btn');
        b.type = 'button';
        b.dataset.tab = it.id;
        b.dataset.labelTr = it.label;
        b.append(svgIcon(it.icon, 15), document.createTextNode((smLang() === 'en' && NAV_LABELS_EN[it.id]) || it.label));
        b.addEventListener('click', () => selectTab(it.id));
        list.appendChild(b);
      });
      wrap.appendChild(list);
      nav.appendChild(wrap);
    });

    const main = el('div', 'sm-main');
    const pane = el('div', 'sm-pane');
    pane.id = 'smPane';
    const foot = el('div', 'sm-foot');
    const footLbl = el('span', '', smLang() === 'en' ? 'Last Change Log' : 'Son Değişim Kaydı');
    footLbl.id = 'smFootLbl';
    foot.appendChild(footLbl);
    const footRight = el('span', 'sm-foot-right');
    footRight.id = 'smFootRight';
    foot.appendChild(footRight);
    main.append(pane, foot);

    body.append(nav, main);
    shell.append(hdr, body);
    bg.appendChild(shell);
    document.body.appendChild(bg);
    return bg;
  }

  function parkSettingsView() {
    const sv = document.getElementById('settingsView');
    if (sv && _settingsViewHome && sv.parentElement !== _settingsViewHome) {
      _settingsViewHome.appendChild(sv);
    }
  }

  function mountClassicSettings(pane, catId) {
    const sv = document.getElementById('settingsView');
    if (!sv) {
      pane.appendChild(el('div', 'sm-empty', 'Ayar görünümü bulunamadı.'));
      return;
    }
    if (!_settingsViewHome) _settingsViewHome = sv.parentElement;
    if (typeof settingsQuery !== 'undefined') settingsQuery = '';
    if (typeof activeSettingsCat !== 'undefined') activeSettingsCat = catId;
    if (typeof renderSettings === 'function') renderSettings();
    if (catId === 'models' && typeof scanLocalModels === 'function') scanLocalModels();
    if (catId === 'localapps' && typeof loadLocalApps === 'function') loadLocalApps();
    if (catId === 'mesh' && typeof loadPeerMeshStatus === 'function') loadPeerMeshStatus(true);
    pane.appendChild(sv);
  }

  async function selectTab(tab) {
    activeTab = tab;
    document.querySelectorAll('#sistemModal .sm-nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    const pane = document.getElementById('smPane');
    if (!pane) return;
    if (CFG_TAB_MAP[tab]) {
      parkSettingsView();
      pane.replaceChildren();
      const gTxt = getGuideText(tab);
      if (gTxt) pane.appendChild(el('div', 'sm-guide', gTxt));
      mountClassicSettings(pane, CFG_TAB_MAP[tab]);
      updateFooter(smLang() === 'en' ? 'Settings loaded' : 'Ayarlar yüklendi');
      return;
    }
    parkSettingsView();
    pane.replaceChildren(el('div', 'sm-empty', 'Yükleniyor...'));
    await loadTabData(tab);
    renderPane(pane);
    updateFooter();
  }

  async function openSistemModal(tab) {
    injectStyles();
    const bg = buildModal();
    bg.classList.add('open');
    await selectTab(LEGACY_MAP[tab] || tab || 'cfg_general');
  }

  function closeSistemModal() {
    parkSettingsView();
    const bg = document.getElementById('sistemModal');
    if (bg) bg.classList.remove('open');
  }

  function refreshSistemModalLang() {
    const bg = document.getElementById('sistemModal');
    if (!bg) return;
    const en = smLang() === 'en';
    const titleEl = bg.querySelector('.sm-hdr-title');
    if (titleEl && titleEl.lastChild) titleEl.lastChild.textContent = en ? 'System & Tools' : 'Sistem & Araçlar';
    const closeBtn = bg.querySelector('.sm-close');
    if (closeBtn) closeBtn.setAttribute('aria-label', en ? 'Close' : 'Kapat');
    bg.querySelectorAll('.sm-group-title[data-grp-key]').forEach((g) => {
      const k = g.dataset.grpKey;
      g.textContent = (en && NAV_LABELS_EN[k]) || k;
    });
    bg.querySelectorAll('.sm-nav-btn[data-tab]').forEach((b) => {
      const k = b.dataset.tab;
      const tr = b.dataset.labelTr || b.textContent;
      if (b.lastChild) b.lastChild.textContent = (en && NAV_LABELS_EN[k]) || tr;
    });
    const footLbl = document.getElementById('smFootLbl');
    if (footLbl) footLbl.textContent = en ? 'Last Change Log' : 'Son Değişim Kaydı';
    const guideEl = bg.querySelector('#smPane > .sm-guide');
    if (guideEl) guideEl.textContent = getGuideText(activeTab);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // Close open custom select dropdowns before closing modals
    const openSelectMenus = document.querySelectorAll('.cselect-menu.open, .cselect-btn.open, .cselect.open');
    if (openSelectMenus.length > 0) {
      openSelectMenus.forEach((n) => n.classList.remove('open'));
      return;
    }
    const m3d = document.getElementById('model3dModal');
    if (m3d && m3d.classList.contains('open')) {
      if (typeof window.closeModel3dViewer === 'function') window.closeModel3dViewer();
      else m3d.classList.remove('open');
      return;
    }
    const lb = document.getElementById('imgLightbox');
    if (lb && (lb.classList.contains('open') || lb.style.display === 'flex')) {
      if (typeof window.closeImgLightbox === 'function') window.closeImgLightbox();
      else lb.classList.remove('open');
      return;
    }
    const ob = document.getElementById('obModalBg');
    const sd = document.getElementById('studioDialogBg');
    const tr = document.getElementById('trelloModal');
    const ag = document.getElementById('agentManagerModal');
    if (sd && sd.classList.contains('open')) {
      if (typeof window._resolveStudioDialog === 'function') window._resolveStudioDialog(false);
      return;
    }
    if (ob && ob.classList.contains('open')) {
      if (typeof window.closeObModal === 'function') window.closeObModal();
      return;
    }
    if (tr && tr.classList.contains('open')) {
      if (typeof window.closeTrelloModal === 'function') window.closeTrelloModal();
      return;
    }
    if (ag && (ag.classList.contains('open') || ag.style.display === 'flex')) {
      if (typeof window.closeAgentManagerModal === 'function') window.closeAgentManagerModal();
      else ag.classList.remove('open');
      return;
    }
    const bg = document.getElementById('sistemModal');
    if (bg && bg.classList.contains('open')) closeSistemModal();
  });

  function wireEntryPoints() {
    injectStyles();
    if (!window.__origOpenSettingsModal && typeof window.openSettingsModal === 'function') {
      window.__origOpenSettingsModal = window.openSettingsModal;
    }
    window.openSistemModal = openSistemModal;
    window.closeSistemModal = closeSistemModal;
    window.refreshSistemModalLang = refreshSistemModalLang;
    window.openRuntimeModal = (t) => openSistemModal(LEGACY_MAP[t] || 'routines');
    window.openExtModal = (t) => openSistemModal(LEGACY_MAP[t] || 'memory');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireEntryPoints);
  } else {
    wireEntryPoints();
  }
  window.addEventListener('load', wireEntryPoints);
})();
