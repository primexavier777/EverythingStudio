import React, { useEffect, useState } from 'react';
import type { StudioAgent, StudioStatus } from './types';
import { VoiceStatus } from './components/VoiceStatus';

const BACKEND_URL = 'http://127.0.0.1:4173';

export const App: React.FC = () => {
  const [status, setStatus] = useState<StudioStatus | null>(null);
  const [agents, setAgents] = useState<StudioAgent[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [stRes, agRes] = await Promise.all([
          fetch('/api/status'),
          fetch('/api/agents'),
        ]);
        if (!alive) return;
        if (stRes.ok) setStatus(await stRes.json());
        if (agRes.ok) {
          const data = await agRes.json();
          setAgents(Array.isArray(data?.agents) ? data.agents : []);
        }
        setError(null);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Bağlantı hatası');
      }
    };
    load();
    const id = window.setInterval(load, 8000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  const activeCount = agents.filter(a => a.enabled !== false && !a.hidden).length;

  return (
    <div style={{
      minHeight: '100vh',
      background: 'radial-gradient(circle at top, #0f172a 0%, #050814 60%)',
      color: '#e2e8f0',
      fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      padding: '28px',
      boxSizing: 'border-box',
    }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, letterSpacing: 0.4 }}>MetaNova</h1>
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
            React + Vite + TypeScript kabuğu · Backend: {BACKEND_URL}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <VoiceStatus phase="idle" />
          <a
            href={BACKEND_URL}
            style={{
              padding: '8px 14px',
              borderRadius: 999,
              border: '1px solid rgba(56,189,248,0.4)',
              background: 'rgba(14,165,233,0.14)',
              color: '#e0f2fe',
              textDecoration: 'none',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            Modüler Arayüzü Aç
          </a>
        </div>
      </header>

      {error && (
        <div style={{ padding: 12, borderRadius: 10, background: 'rgba(244,63,94,0.14)', border: '1px solid rgba(244,63,94,0.35)', marginBottom: 16, fontSize: 13 }}>
          Backend erişim hatası: {error}
        </div>
      )}

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, marginBottom: 24 }}>
        <div style={{ padding: 16, borderRadius: 14, background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(148,163,255,0.16)' }}>
          <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Aktif Ajanlar</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{activeCount} / {agents.length}</div>
        </div>
        <div style={{ padding: 16, borderRadius: 14, background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(148,163,255,0.16)' }}>
          <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Servisler</div>
          <div style={{ fontSize: 13, marginTop: 8, color: '#cbd5e1' }}>
            {status?.services
              ? Object.entries(status.services).map(([k, v]) => `${k}: ${v ? '✓' : '—'}`).join(' · ')
              : 'Yükleniyor...'}
          </div>
        </div>
      </section>

      <section style={{ padding: 18, borderRadius: 16, background: 'rgba(15,23,42,0.65)', border: '1px solid rgba(148,163,255,0.14)' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', marginBottom: 12 }}>
          Kayıtlı Ajan Kadrosu (Canlı /api/agents)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
          {agents.map(a => (
            <div key={a.name} style={{
              padding: 12,
              borderRadius: 10,
              border: `1px solid ${a.enabled === false || a.hidden ? 'rgba(148,163,184,0.16)' : 'rgba(251,191,36,0.38)'}`,
              opacity: a.enabled === false || a.hidden ? 0.5 : 1,
              background: 'rgba(2,6,23,0.45)',
            }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{a.name}</div>
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{a.title || ''}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export default App;
