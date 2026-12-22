(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabInfo = document.getElementById('tabInfo');
  const msg = document.getElementById('msg');
  if (tab) tabInfo.textContent = `${tab.title || ''}\n${tab.url || ''}`;

  document.getElementById('sendBtn').addEventListener('click', async () => {
    const note = (document.getElementById('note').value || '').trim() || 'Bu sayfayı analiz et ve kısa özet çıkar.';
    const agentName = document.getElementById('agent').value;
    const prompt = `${note}\n\nKaynak Sayfa: ${tab?.title || ''}\nURL: ${tab?.url || ''}`;
    try {
      const r = await fetch('http://127.0.0.1:4173/api/studio/queue/enqueue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: `[Chrome] ${(tab?.title || 'Sekme').slice(0, 48)}`, prompt, agentName, source: 'chrome_ext' }),
      });
      const data = await r.json();
      msg.textContent = data?.ok ? 'Görev kuyruğa eklendi!' : (data?.error || 'Hata oluştu.');
    } catch (e) {
      msg.style.color = '#FCA5A5';
      msg.textContent = 'MetaNova (:4173) kapalı görünüyor.';
    }
  });
})();
