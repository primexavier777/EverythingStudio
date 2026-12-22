    // ── Sürekli Dinleme & Sesli Yanıt Motoru v2 ──
    // Özellikler:
    //  • Yerel faster-whisper STT + ffmpeg pipe (sıfır temp-dosya) + halüsinasyon filtresi
    //  • Çoklu TTS motoru: Yerel offline Piper (~65-245ms) | Edge Neural (Emel/Ahmet) | Browser
    //  • Cümle bazlı pipelined TTS (1. cümle çalarken 2. cümle hazırlanır)
    //  • Canlı Barge-In (MetaNova konuşurken araya girip sözünü kesme)
    //  • Uyarlanabilir EMA gürültü tabanı + minimum konuşma kapısı (tık seslerini eler)
    //  • "Düşünüyor..." takılma koruması: AbortController + tek tıkla iptal
    let voiceContinuousOn = localStorage.getItem('es_voice_on') === '1';
    let voiceTtsEnabled = localStorage.getItem('es_voice_tts') !== '0';
    let voiceModeType = localStorage.getItem('es_voice_mode_type') || 'gemini-live'; // gemini-live | classic
    let voiceLiveName = (() => {
      const saved = localStorage.getItem('es_voice_live_name') || '';
      const valid = [
        'Aoede', 'Kore', 'Leda', 'Zephyr', 'Puck', 'Charon', 'Fenrir', 'Orus',
        'Achernar', 'Achird', 'Algenib', 'Algieba', 'Alnilam', 'Autonoe', 'Callirrhoe',
        'Despina', 'Enceladus', 'Erinome', 'Gacrux', 'Iapetus', 'Laomedeia', 'Pulcherrima',
        'Rasalgethi', 'Sadachbia', 'Sadaltager', 'Schedar', 'Sulafat', 'Umbriel',
        'Vindemiatrix', 'Zubenelgenubi'
      ];
      if (saved && valid.includes(saved)) return saved;
      localStorage.setItem('es_voice_live_name', 'Aoede');
      return 'Aoede';
    })();
    let _voiceStreamCtx = null;
    let _voiceStreamGain = null;
    let _voiceStreamSources = [];
    let _voiceLiveHistory = []; // Sesli sohbet hafızası — chat balonlarına yazılmaz (Antigravity gibi)
    let voiceLiveModel = localStorage.getItem('es_voice_live_model') || 'models/gemini-3.8-live';
    let voiceTtsEngine = localStorage.getItem('es_voice_engine') || 'auto'; // auto | edge-emel | ... | piper | browser
    let voiceVadMode = localStorage.getItem('es_voice_vad_mode') || 'balanced'; // fast | balanced | relaxed
    let voiceSttModel = localStorage.getItem('es_voice_stt_model') || 'small'; // small (accurate TR) | base (fast)
    let voiceVolume = (() => {
      const v = parseFloat(localStorage.getItem('es_voice_volume'));
      return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.9;
    })();
    let voiceLastWasSpoken = false;
    let isVoiceSpeaking = false;
    let _voiceSessionGen = 0;
    let _voiceSpeechGen = 0;
    let _voiceSttAbort = null;
    let _voiceTtsAbort = null;
    let _voiceRestartTimer = null;
    let _voiceAudioEl = null;
    let _voiceVadStream = null;
    let _voiceVadCtx = null;
    let _voiceVadRaf = null;
    let _voiceMediaRec = null;
    let _voiceMediaChunks = [];
    let _voiceVadActive = false;
    let _voiceTranscribing = false;
    let _voiceLastFinalAt = 0;
    let _voiceBargeStream = null;
    let _voiceBargeCtx = null;
    let _voiceBargeRaf = null;

    window._voiceLastStats = {
      engine: voiceTtsEngine,
      vadMode: voiceVadMode,
      stt_ms: 0,
      decode_ms: 0,
      stt_total_ms: 0,
      tts_ms: 0,
      tts_cache: '',
      tts_engine_used: '',
      llm_ms: 0,
      filtered: false,
      barge_ins: 0,
      last_text: '',
    };

    const _VOICE_VAD_PRESETS = {
      fast:     { silenceMs: 650, minSpeechMs: 180, maxUttMs: 10000, mult: 2.35, minFloor: 0.019 },
      balanced: { silenceMs: 850, minSpeechMs: 220, maxUttMs: 12000, mult: 2.55, minFloor: 0.022 },
      relaxed:  { silenceMs: 1250, minSpeechMs: 260, maxUttMs: 16000, mult: 2.8, minFloor: 0.024 },
    };

    const _VOICE_MIC_ON_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>';
    const _VOICE_MIC_OFF_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>';
    const _VOICE_SPK_ON_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
    const _VOICE_SPK_OFF_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

    function _voiceStripMd(txt) {
      return String(txt || '')
        .replace(/```[\s\S]*?```/g, ' kod bloğu eklendi. ')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/[*_~#>|•→✓🔁⚡🎙️🔊⏳🧠⏹]+/g, ' ')
        .replace(/\s+/g, ' ').trim().slice(0, 900);
    }

    function _voiceSplitSentences(text) {
      const clean = _voiceStripMd(text);
      if (!clean) return [];
      const parts = clean.split(/(?<=[.!?…])\s+/).map(s => s.trim()).filter(Boolean);
      const out = [];
      let buf = '';
      for (const p of parts) {
        if (!buf) buf = p;
        else if (buf.length < 36) buf += ' ' + p;
        else { out.push(buf); buf = p; }
      }
      if (buf) out.push(buf);
      return out.length ? out : [clean];
    }

    function _voiceResolveEngineReq(lang) {
      if (voiceTtsEngine === 'browser') return { engine: 'browser', voice: '' };
      if (voiceTtsEngine === 'piper') return { engine: 'piper', voice: '' };
      if (voiceTtsEngine === 'edge-ahmet') return { engine: 'edge', voice: lang === 'en' ? 'en-US-AndrewMultilingualNeural' : 'tr-TR-AhmetNeural' };
      if (voiceTtsEngine === 'edge-emel') return { engine: 'edge', voice: lang === 'en' ? 'en-US-AvaMultilingualNeural' : 'tr-TR-EmelNeural' };
      if (voiceTtsEngine === 'edge-ava') return { engine: 'edge', voice: 'en-US-AvaMultilingualNeural' };
      if (voiceTtsEngine === 'edge-andrew') return { engine: 'edge', voice: 'en-US-AndrewMultilingualNeural' };
      if (voiceTtsEngine === 'edge-emma') return { engine: 'edge', voice: 'en-US-EmmaMultilingualNeural' };
      if (voiceTtsEngine === 'edge-brian') return { engine: 'edge', voice: 'en-US-BrianMultilingualNeural' };
      return { engine: 'auto', voice: lang === 'en' ? 'en-US-AndrewMultilingualNeural' : 'tr-TR-EmelNeural' };
    }

    function setVoiceEngine(eng) {
      const allowed = ['auto', 'edge-emel', 'edge-ahmet', 'edge-ava', 'edge-andrew', 'edge-emma', 'edge-brian', 'piper', 'browser'];
      if (!allowed.includes(eng)) return;
      voiceTtsEngine = eng;
      localStorage.setItem('es_voice_engine', eng);
      window._voiceLastStats.engine = eng;
      syncHudVoiceUI();
      showToast(`Ses motoru: ${eng}`, 1800, 'info');
    }

    function setVoiceVadMode(mode) {
      if (!_VOICE_VAD_PRESETS[mode]) return;
      voiceVadMode = mode;
      localStorage.setItem('es_voice_vad_mode', mode);
      window._voiceLastStats.vadMode = mode;
      syncHudVoiceUI();
      showToast(`Dinleme modu: ${mode}`, 1800, 'info');
    }

    function setVoiceSttModel(model) {
      if (model !== 'small' && model !== 'base') return;
      voiceSttModel = model;
      localStorage.setItem('es_voice_stt_model', model);
      window._voiceLastStats.sttModel = model;
      syncHudVoiceUI();
      showToast(`Konuşma tanıma: Whisper ${model}`, 1800, 'info');
    }

    function setVoiceModeType(mode) {
      if (mode !== 'gemini-live' && mode !== 'classic') return;
      voiceModeType = mode;
      localStorage.setItem('es_voice_mode_type', mode);
      syncHudVoiceUI();
      showToast(mode === 'gemini-live' ? 'Canlı Ses: Gemini 3.8 Live (Doğrudan Ses)' : 'Ses Modu: Klasik (Whisper + Edge TTS)', 2200, 'info');
    }

    function setVoiceLiveName(name) {
      const allowed = [
        'Aoede', 'Kore', 'Leda', 'Zephyr', 'Puck', 'Charon', 'Fenrir', 'Orus',
        'Achernar', 'Achird', 'Algenib', 'Algieba', 'Alnilam', 'Autonoe', 'Callirrhoe',
        'Despina', 'Enceladus', 'Erinome', 'Gacrux', 'Iapetus', 'Laomedeia', 'Pulcherrima',
        'Rasalgethi', 'Sadachbia', 'Sadaltager', 'Schedar', 'Sulafat', 'Umbriel',
        'Vindemiatrix', 'Zubenelgenubi'
      ];
      if (!allowed.includes(name)) return;
      voiceLiveName = name;
      localStorage.setItem('es_voice_live_name', name);
      syncHudVoiceUI();
      showToast(`Canlı Ses Karakteri: ${name}`, 1800, 'info');
    }

    function _voiceBase64ToBlob(b64, mime) {
      const bin = atob(b64);
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime || 'audio/wav' });
    }

    function _voicePlayWavBlob(blob, mySpeechGen) {
      return new Promise((resolve) => {
        if (mySpeechGen !== _voiceSpeechGen) { resolve('aborted'); return; }
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.volume = voiceTtsEnabled ? voiceVolume : 0;
        _voiceAudioEl = audio;
        let raf = null;
        let actx = null;
        try {
          actx = new (window.AudioContext || window.webkitAudioContext)();
          const src = actx.createMediaElementSource(audio);
          const an = actx.createAnalyser();
          an.fftSize = 256;
          src.connect(an);
          an.connect(actx.destination);
          const pbuf = new Uint8Array(an.fftSize);
          const pump = () => {
            if (_voiceAudioEl !== audio || audio.paused || audio.ended) { _voiceSetLevel(0); return; }
            an.getByteTimeDomainData(pbuf);
            let s = 0;
            for (let k = 0; k < pbuf.length; k++) { const v = (pbuf[k] - 128) / 128; s += v * v; }
            _voiceSetLevel(Math.min(1, Math.sqrt(s / pbuf.length) * 5.2));
            raf = requestAnimationFrame(pump);
          };
          audio.onplay = () => { if (actx.state === 'suspended') actx.resume().catch(() => {}); pump(); };
        } catch {}
        const done = (status) => {
          try { if (raf) cancelAnimationFrame(raf); } catch {}
          try { if (actx) actx.close(); } catch {}
          _voiceSetLevel(0);
          URL.revokeObjectURL(url);
          if (_voiceAudioEl === audio) _voiceAudioEl = null;
          resolve(status);
        };
        audio.onended = () => done('ok');
        audio.onerror = () => done('err');
        audio.play().catch(() => done('err'));
      });
    }

    function setVoiceLiveModel(model) {
      const allowed = [
        'models/gemini-3.8-live',
        'models/gemini-3.1-flash-live-preview',
        'models/gemini-2.5-flash-native-audio-latest'
      ];
      if (!allowed.includes(model)) return;
      voiceLiveModel = model;
      localStorage.setItem('es_voice_live_model', model);
      syncHudVoiceUI();
      showToast(`Canlı Model: ${model.replace('models/', '')}`, 1800, 'info');
    }

    let _voiceCaptionHideTimer = null;
    let _voiceCaptionStartedAt = 0;
    let _voiceCaptionTickTimer = null;

    function _voiceFmtElapsed(ms) {
      const s = Math.max(0, Math.floor(ms / 1000));
      const mm = String(Math.floor(s / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      return `${mm}:${ss}`;
    }

    function _voiceUpdateCaption(state, userTxt, aiTxt) {
      const box = document.getElementById('voiceCaptionBox');
      const stEl = document.getElementById('voiceCaptionState');
      const qEl = document.getElementById('voiceCaptionQuote');
      const mEl = document.getElementById('voiceCaptionMeta');
      if (!box) return;
      clearTimeout(_voiceCaptionHideTimer);
      if (!_voiceCaptionStartedAt) _voiceCaptionStartedAt = Date.now();
      const u = String(userTxt || '').trim();
      const a = String(aiTxt || '').trim();
      const en = (typeof getStudioLang === 'function' && getStudioLang() === 'en');
      box.classList.remove('state-listening', 'state-thinking', 'state-speaking');
      if (state === 'speaking') {
        box.classList.add('state-speaking');
        if (stEl) stEl.textContent = en ? 'METANOVA · SPEAKING' : 'METANOVA · KONUŞUYOR';
      } else if (state === 'thinking') {
        box.classList.add('state-thinking');
        if (stEl) stEl.textContent = en ? 'GEMINI LIVE · THINKING' : 'GEMINI LIVE · DÜŞÜNÜYOR';
      } else {
        box.classList.add('state-listening');
        if (stEl) stEl.textContent = en ? 'VOICE INPUT · USER SPEAKING' : 'SESLİ GİRİŞ · KULLANICI KONUŞUYOR';
      }
      const shown = (state === 'speaking' && a) ? a : (a || u);
      if (qEl) {
        qEl.textContent = shown ? `« ${shown} »` : '';
      }
      const updateMeta = () => {
        if (!mEl) return;
        const elapsed = _voiceFmtElapsed(Date.now() - (_voiceCaptionStartedAt || Date.now()));
        mEl.textContent = en
          ? `Real-time transcription (Live) · ${elapsed}`
          : `Gerçek zamanlı transkripsiyon (Geçici) · ${elapsed}`;
      };
      updateMeta();
      if (!_voiceCaptionTickTimer) {
        _voiceCaptionTickTimer = setInterval(() => {
          if (box.classList.contains('show')) updateMeta();
          else { clearInterval(_voiceCaptionTickTimer); _voiceCaptionTickTimer = null; }
        }, 1000);
      }
      box.classList.add('show');
    }

    function _voiceHideCaptionSoon(delayMs = 2600) {
      const box = document.getElementById('voiceCaptionBox');
      if (!box) return;
      clearTimeout(_voiceCaptionHideTimer);
      _voiceCaptionHideTimer = setTimeout(() => {
        if (!isVoiceSpeaking) {
          box.classList.remove('show');
          _voiceCaptionStartedAt = 0;
          if (_voiceCaptionTickTimer) { clearInterval(_voiceCaptionTickTimer); _voiceCaptionTickTimer = null; }
        }
      }, delayMs);
    }

    async function _voiceRunGeminiLiveTurn(audioDataUrl, textPrompt, myGen) {
      const lang = (typeof getStudioLang === 'function' && getStudioLang() === 'en') ? 'en' : 'tr';
      const history = _voiceLiveHistory.slice(-8);
      const ctrl = new AbortController();
      _voiceSttAbort = ctrl;
      const timer = setTimeout(() => { try { ctrl.abort(); } catch {} }, 25000);
      let mySpeechGen = _voiceSpeechGen;
      let startedSpeaking = false;
      let nextPlayAt = 0;
      let pcmCarry = null;
      let userText = '';
      let aiText = '';
      let firstMs = 0;
      let totalMs = 0;
      let usedModel = voiceLiveModel;
      let usedVoice = voiceLiveName;
      let playDonePromises = [];

      const schedulePcm = (b64Pcm, rate) => {
        if (!voiceTtsEnabled || mySpeechGen !== _voiceSpeechGen) return;
        if (!_voiceStreamCtx) {
          // Windows/WebView2'de doğal cihaz örnekleme hızını kullan (24kHz zorlaması cızırtı yapabilir)
          _voiceStreamCtx = new (window.AudioContext || window.webkitAudioContext)();
          _voiceStreamGain = _voiceStreamCtx.createGain();
          _voiceStreamGain.gain.value = voiceTtsEnabled ? voiceVolume : 0;
          _voiceStreamGain.connect(_voiceStreamCtx.destination);
          _voiceStreamSources = [];
          // 120ms jitter buffer: ilk parçadan sonra kesintisiz, tık/kopma olmadan akar
          nextPlayAt = _voiceStreamCtx.currentTime + 0.12;
        }
        if (_voiceStreamCtx.state === 'suspended') {
          _voiceStreamCtx.resume().catch(() => {});
        }
        const bin = atob(b64Pcm);
        const rawLen = bin.length;
        const extra = pcmCarry !== null ? 1 : 0;
        const totalBytes = rawLen + extra;
        const evenBytes = totalBytes - (totalBytes % 2);
        if (evenBytes <= 0) {
          if (rawLen === 1) pcmCarry = bin.charCodeAt(0);
          return;
        }
        const bytes = new Uint8Array(evenBytes);
        let wp = 0;
        if (pcmCarry !== null) {
          bytes[wp++] = pcmCarry;
          pcmCarry = null;
        }
        const copyFromRaw = evenBytes - wp;
        for (let i = 0; i < copyFromRaw; i++) bytes[wp++] = bin.charCodeAt(i);
        if (copyFromRaw < rawLen) {
          pcmCarry = bin.charCodeAt(copyFromRaw);
        }
        const i16 = new Int16Array(bytes.buffer);
        const f32 = new Float32Array(i16.length);
        let sq = 0;
        for (let i = 0; i < i16.length; i++) {
          const s = i16[i] / 32768;
          f32[i] = s;
          sq += s * s;
        }
        _voiceSetLevel(Math.min(1, Math.sqrt(sq / f32.length) * 5.2));
        const ab = _voiceStreamCtx.createBuffer(1, f32.length, rate || 24000);
        ab.getChannelData(0).set(f32);
        const src = _voiceStreamCtx.createBufferSource();
        src.buffer = ab;
        src.connect(_voiceStreamGain);
        const now = _voiceStreamCtx.currentTime;
        const startAt = nextPlayAt > now ? nextPlayAt : now + 0.005;
        nextPlayAt = startAt + ab.duration;
        _voiceStreamSources.push(src);
        playDonePromises.push(new Promise((res) => {
          src.onended = () => res();
          try { src.start(startAt); } catch { res(); }
        }));
      };

      try {
        const r = await fetch('/api/studio/voice/live-stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audio_b64: audioDataUrl || '',
            text: textPrompt || '',
            mime: 'audio/wav',
            language: lang,
            voice: voiceLiveName,
            model: voiceLiveModel,
            history
          }),
          signal: ctrl.signal
        });
        if (!r.ok || !r.body) {
          throw new Error(`HTTP ${r.status}`);
        }
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        let gotAudio = false;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            let ev;
            try { ev = JSON.parse(line); } catch { continue; }
            if (ev.type === 'user' && ev.text) {
              userText += ev.text;
              _voiceUpdateCaption(startedSpeaking ? 'speaking' : 'thinking', userText, aiText);
            } else if (ev.type === 'ai' && ev.text) {
              aiText += ev.text;
              _voiceUpdateCaption(startedSpeaking ? 'speaking' : 'thinking', userText, aiText);
            } else if (ev.type === 'audio' && ev.pcm) {
              gotAudio = true;
              if (ev.first_ms && !firstMs) firstMs = ev.first_ms;
              if (!startedSpeaking && voiceTtsEnabled) {
                startedSpeaking = true;
                const savedCtrl = _voiceSttAbort;
                _voiceSttAbort = null;
                stopMetaNovaSpeech();
                _voicePauseRec();
                _voiceSttAbort = savedCtrl;
                isVoiceSpeaking = true;
                mySpeechGen = ++_voiceSpeechGen;
                _voiceUpdateUi('speaking');
                _voiceUpdateCaption('speaking', userText, aiText);
                if (voiceContinuousOn) _voiceStartBargeMonitor(mySpeechGen);
              }
              schedulePcm(ev.pcm, ev.rate || 24000);
            } else if (ev.type === 'done') {
              firstMs = ev.first_ms || firstMs;
              totalMs = ev.total_ms || totalMs;
              if (ev.model) usedModel = ev.model;
              if (ev.voice) usedVoice = ev.voice;
            } else if (ev.type === 'error') {
              throw new Error(ev.error || 'Gemini Live hatası');
            }
          }
        }
        _voiceSttAbort = null;
        if (!gotAudio) throw new Error('Gemini Live ses döndürmedi');
        window._voiceLastStats.stt_total_ms = firstMs || totalMs || 0;
        window._voiceLastStats.llm_ms = totalMs || 0;
        window._voiceLastStats.tts_engine_used = `${usedModel}:${usedVoice}`;
        window._voiceLastStats.last_text = userText.trim();
        // Sesli konuşma geçmişini SADECE bellekte + arka plan dosyasında tut; chat balonlarına ASLA yazma (Antigravity mantığı)
        if (audioDataUrl && (userText.trim() || aiText.trim())) {
          const uTrim = userText.trim();
          const aTrim = aiText.trim();
          if (uTrim) _voiceLiveHistory.push({ role: 'user', content: uTrim });
          if (aTrim) _voiceLiveHistory.push({ role: 'assistant', content: aTrim });
          if (_voiceLiveHistory.length > 24) _voiceLiveHistory = _voiceLiveHistory.slice(-24);
          // 1.5s gecikmeli arka plan kaydı (ses akışını hiç yavaşlatmaz, kota yemez)
          setTimeout(() => {
            if (uTrim) fetch('/api/studio/voice/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'user', content: uTrim }) }).catch(() => {});
            if (aTrim) fetch('/api/studio/voice/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'assistant', content: aTrim }) }).catch(() => {});
          }, 1500);
        }
        if (playDonePromises.length && mySpeechGen === _voiceSpeechGen) {
          await Promise.all(playDonePromises);
        }
        if (mySpeechGen === _voiceSpeechGen) {
          isVoiceSpeaking = false;
          _voiceStopBargeMonitor();
          _voiceSetLevel(0);
          _voiceHideCaptionSoon(2400);
          try { if (_voiceStreamCtx) _voiceStreamCtx.close(); } catch {}
          _voiceStreamCtx = null;
          _voiceStreamGain = null;
          _voiceStreamSources = [];
        }
        // "durum hazırla" sesli komutu: otomatik handoff.md hazırla, yeni sohbete geç ve öncekini sil
        if (audioDataUrl && _voiceIsDurumTrigger(userText) && typeof handoffChat === 'function') {
          handoffChat();
        } else if (audioDataUrl && _voiceHandleImageVoiceCommand(userText)) {
          // Sesli görsel onay / yeniden üretme / iptal işlendi
        } else if (audioDataUrl && _voiceMaybeDispatchStudioTask(userText)) {
          // Fooocus görsel üretimi veya ajan/plan görevi arka planda başlatıldı
        }
        if (voiceContinuousOn) {
          _voiceUpdateUi('listening');
          clearTimeout(_voiceRestartTimer);
          _voiceRestartTimer = setTimeout(() => _voiceStartRecIfIdle(), 250);
        } else {
          _voiceUpdateUi('idle');
        }
        return true;
      } finally {
        clearTimeout(timer);
      }
    }

    async function testVoicePlayback() {
      const en = (typeof getStudioLang === 'function' && getStudioLang() === 'en');
      const sample = en
        ? 'Hello, I am MetaNova. My live voice is ready!'
        : 'Merhaba, ben MetaNova. Gerçek canlı sesimle konuşmaya hazırım!';
      if (voiceModeType === 'gemini-live') {
        try {
          _voiceUpdateUi('live');
          await _voiceRunGeminiLiveTurn('', en ? 'Greet briefly in one sentence.' : 'Kendini kısaca tek cümleyle tanıt, sesin nasıl geliyor diye sor.');
          return;
        } catch (err) {
          _voiceUpdateUi(voiceContinuousOn ? 'listening' : 'idle');
          showToast(`Gemini Live test hatası, Edge Neural deneniyor: ${err?.message || ''}`, 2600, 'warn');
        }
      }
      speakMetaNova(sample);
    }

    function _voiceIsDurumTrigger(txt) {
      const s = String(txt || '').toLowerCase().trim();
      return /durum(u)?\s*(haz[ıi]rla|olu[şs]tur|kaydet|al)/.test(s);
    }

    window._voicePendingImage = null;
    window._voiceImageBusy = false;

    function _voiceEscapeHtml(s) {
      return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    window.showVoiceImagePreview = function(img, loading = false) {
      const box = document.getElementById('voiceImagePreview');
      if (!box || !img) return;
      window._voicePendingImage = { ...img };
      const title = _voiceEscapeHtml(img.title || 'Konsept Görsel');
      const url = _voiceEscapeHtml(img.url || '');
      const badge = img.mode === '3d_render' ? '🧊 3D Render · Onay Bekliyor' : '🎨 Fooocus · Onay Bekliyor';
      box.innerHTML = `
        <div class="vip-head">
          <span>${badge}</span>
          <button type="button" class="vip-close" onclick="dismissVoiceImagePreview()" title="Kapat">×</button>
        </div>
        <div class="vip-img-wrap" onclick="${url ? `if(typeof openLightbox==='function') openLightbox('${url}','${title}')` : ''}">
          ${url ? `<img src="${url}" alt="${title}">` : ''}
          ${loading ? `<div class="vip-loading">↻ Yeniden üretiliyor...</div>` : ''}
        </div>
        <div class="vip-title">${title}</div>
        <div class="vip-hint">« "onayla" · "3D'ye geç" · "yeniden çiz" »</div>
        <div class="vip-actions">
          <button type="button" class="vip-btn approve" ${loading ? 'disabled' : ''} onclick="approveVoiceImage()">✓ Onayla</button>
          <button type="button" class="vip-btn" ${loading ? 'disabled' : ''} onclick="retryVoiceImage()">↻ Yeniden</button>
        </div>
      `;
      box.classList.add('show');
    };

    window.dismissVoiceImagePreview = function() {
      const box = document.getElementById('voiceImagePreview');
      if (box) box.classList.remove('show');
      window._voicePendingImage = null;
      window._voiceImageBusy = false;
    };

    window.approveVoiceImage = function() {
      const img = window._voicePendingImage;
      if (!img) return;
      const title = img.title || 'Konsept Görsel';
      window.dismissVoiceImagePreview();
      _voiceUpdateCaption('thinking', `"${title}" onaylandı`, '✓ Modly referans klasörüne aktarılıyor & 3D aşamasına geçiliyor...');
      _voiceHideCaptionSoon(3200);
      if (typeof showToast === 'function') showToast(`✓ Görsel onaylandı: ${title}`, 2400, 'ok');
      // 1) Referans görseli doğrudan Modly workspace/refs içine kopyala & Modly'yi başlat
      if (img.url) {
        fetch('/api/studio/voice/send-to-modly', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: img.url, title }),
        }).then(r => r.json()).then(d => {
          if (d?.ok && typeof showToast === 'function') {
            showToast(d.modlyLaunched ? `🧊 Modly açıldı & referans kaydedildi` : `🧊 Referans Modly klasörüne aktarıldı`, 3000, 'ok');
          }
        }).catch(() => {});
      }
      // 2) Sohbet/ajan orkestratörüne 3D aşaması bilgisini ilet
      const inp = document.getElementById('chatInput');
      if (inp && typeof sendChat === 'function') {
        inp.value = `[Görsel Onaylandı] "${title}" referans görseli onaylandı (${img.url || ''}) ve Modly/workspace/refs klasörüne aktarıldı. Şimdi bu görsele göre 3D tasarım/modelleme aşamasına (Modly/Blender) geç.`;
        voiceLastWasSpoken = false;
        sendChat(false);
      }
    };

    window.retryVoiceImage = async function() {
      const img = window._voicePendingImage;
      if (!img || window._voiceImageBusy) return;
      window._voiceImageBusy = true;
      window.showVoiceImagePreview(img, true);
      try {
        const res = await fetch('/api/studio/voice/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: img.prompt || img.title || '3D concept asset',
            title: img.title || 'Konsept Görsel',
            mode: img.mode || 'concept',
            project: img.project || (typeof getActiveChatProject === 'function' ? getActiveChatProject() : null),
          }),
        });
        const d = await res.json();
        window._voiceImageBusy = false;
        if (!res.ok || !d.ok || !d.url) throw new Error(d.error || 'Görsel üretilemedi');
        window.showVoiceImagePreview({
          url: d.url,
          title: d.title || img.title,
          mode: d.mode || img.mode,
          prompt: img.prompt || img.title,
          project: img.project,
        }, false);
        _voiceUpdateCaption('speaking', 'Yeniden üretildi', 'Beğendiysen "onayla", değişsin dersen "yeniden çiz" de.');
        _voiceHideCaptionSoon(2800);
      } catch (err) {
        window._voiceImageBusy = false;
        window.showVoiceImagePreview(img, false);
        if (typeof showToast === 'function') showToast(`Görsel yeniden üretilemedi: ${err?.message || ''}`, 2800, 'warn');
      }
    };

    function _voiceIsImageGenRequest(txt) {
      const s = String(txt || '').toLocaleLowerCase('tr-TR').trim();
      if (!s || s.length < 6) return false;
      if (/(?:görsel|gorsel|resim|resmi|konsept|fotoğraf|fotograf|illüstrasyon|illustrasyon|çizim|cizim|taslak)\s*(?:üret|uret|oluştur|olustur|çiz|ciz|yap|hazırla|hazirla|tasarla)/.test(s)) return true;
      if (/(?:fooocus|foocus)\s*(?:ile|kullan|üzerinden|üret|çiz|ciz)/.test(s)) return true;
      if (/(?:bir\s+tane|bana\s+bir|şöyle\s+bir|3d\s+için).*(?:çiz|ciz|görsel|gorsel|resim)/.test(s)) return true;
      if (/\b(?:generate|create|draw|render)\s+(?:an?\s+)?(?:\S+\s+){0,4}(?:image|picture|concept|art|illustration)\b/i.test(s)) return true;
      return false;
    }

    function _voiceIsAgentTaskRequest(txt) {
      const s = String(txt || '').toLocaleLowerCase('tr-TR').trim();
      if (!s || s.length < 10) return false;
      return /(?:plan\s*(?:çıkar|cikar|hazırla|hazirla|oluştur|olustur|yap)|ajanlara\s*dağıt|görev\s*(?:oluştur|dağıt)|araştır|arastir|karşılaştır|karsilastir|steam['’]?de.*ara)/.test(s);
    }

    window.runVoiceImageGen = async function(prompt) {
      const p = String(prompt || '').trim();
      if (!p || window._voiceImageBusy) return false;
      const title = p.length > 44 ? p.slice(0, 42) + '…' : p;
      window._voiceImageBusy = true;
      window.showVoiceImagePreview({
        url: '',
        title,
        mode: 'concept',
        prompt: p,
        project: (typeof getActiveChatProject === 'function' ? getActiveChatProject() : 'Genel Stüdyo'),
      }, true);
      _voiceUpdateCaption('thinking', p, '🎨 Fooocus görsel ajanı çiziyor...');
      try {
        const res = await fetch('/api/studio/voice/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: p,
            title,
            mode: 'concept',
            project: (typeof getActiveChatProject === 'function' ? getActiveChatProject() : 'Genel Stüdyo'),
          }),
        });
        const d = await res.json();
        window._voiceImageBusy = false;
        if (!res.ok || !d.ok || !d.url) throw new Error(d.error || 'Fooocus görsel üretemedi');
        window.showVoiceImagePreview({
          url: d.url,
          title: d.title || title,
          mode: d.mode || 'concept',
          prompt: p,
          project: (typeof getActiveChatProject === 'function' ? getActiveChatProject() : 'Genel Stüdyo'),
        }, false);
        _voiceUpdateCaption('speaking', title, '✓ Görsel hazır! "onayla", "3D\'ye geç" veya "yeniden çiz" diyebilirsin.');
        _voiceHideCaptionSoon(3400);
        if (typeof showToast === 'function') showToast('🎨 Görsel hazır — onay bekleniyor', 2600, 'ok');
        return true;
      } catch (err) {
        window._voiceImageBusy = false;
        window.dismissVoiceImagePreview();
        const msg = err?.message || 'Görsel üretilemedi';
        _voiceUpdateCaption('idle', '', '⚠️ ' + msg);
        _voiceHideCaptionSoon(3500);
        if (typeof showToast === 'function') showToast('⚠️ ' + msg, 3600, 'err');
        return false;
      }
    };

    function _voiceMaybeDispatchStudioTask(txt) {
      const clean = String(txt || '').trim();
      if (!clean) return false;
      if (_voiceIsImageGenRequest(clean)) {
        window.runVoiceImageGen(clean);
        return true;
      }
      if (_voiceIsAgentTaskRequest(clean)) {
        _voiceUpdateCaption('thinking', clean, '⚡ Ajan ekibine devrediliyor...');
        const project = (typeof getActiveChatProject === 'function' ? getActiveChatProject() : 'Genel Stüdyo');
        const curModel = (typeof currentTabObj === 'function' && currentTabObj()?.model) || undefined;
        fetch('/api/studio/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: clean,
            project,
            forcePlan: /plan\s*(?:çıkar|cikar|hazırla|hazirla|oluştur|olustur|yap)/.test(clean.toLocaleLowerCase('tr-TR')),
            tabId: (typeof activeChatTab !== 'undefined' ? activeChatTab : undefined),
            model: curModel,
            thinkingLevel: 'auto',
            voiceMode: false,
          }),
        }).then(r => r.json()).then(async d => {
          if (d?.plan && typeof renderPlanEditor === 'function') {
            studioPlan = d.plan;
            renderPlanEditor();
            if (typeof loadAgents === 'function') await loadAgents();
            if (typeof showToast === 'function') showToast('✓ Plan hazırlandı (Görev Merkezi)', 3000, 'ok');
          }
          if (d?.trelloChanged && typeof loadTrello === 'function') await loadTrello();
          const tabs = Array.isArray(d?.tabs) ? d.tabs : [];
          const active = tabs.find(t => typeof activeChatTab !== 'undefined' && t.id === activeChatTab) || tabs[0];
          const lastAsst = (active?.messages || []).slice().reverse().find(m => m && m.role === 'assistant');
          const lastImg = lastAsst?.images?.[lastAsst.images.length - 1];
          if (lastImg?.url && typeof window.showVoiceImagePreview === 'function') {
            window.showVoiceImagePreview({ url: lastImg.url, title: lastImg.title || 'Konsept', mode: lastImg.mode || 'concept', prompt: clean, project });
          }
          _voiceHideCaptionSoon(2600);
        }).catch(() => {});
        return true;
      }
      return false;
    }

    function _voiceHandleImageVoiceCommand(txt) {
      if (!window._voicePendingImage) return false;
      const s = String(txt || '').toLocaleLowerCase('tr-TR').trim();
      if (!s) return false;
      const bL = '(?:^|[\\s.,!?;:\'"’\\-])';
      const bR = '(?=$|[\\s.,!?;:\'"’\\-])';
      const has = (pat) => new RegExp(bL + '(?:' + pat + ')' + bR).test(s);

      // 1) Önce "yeniden / beğenmedim / olmadı" kontrol et (approve ile çakışmasın)
      if (
        has('yeniden\\s+(?:çiz|ciz|üret|uret|yap)|tekrar\\s+(?:çiz|ciz|üret|uret|yap)|baştan\\s+(?:çiz|ciz|üret|uret|yap)|beğenmedim|begenmedim|olmadı|olmadi|değiştir|degistir|farklı\\s+(?:bir|tane|olsun|çiz|üret)') ||
        (s.length <= 24 && has('farklı|farkli|yeniden|tekrar|beğenmedim|olmadı'))
      ) {
        if (!has('değişiklik\\s+yapma|değiştirme|olmadı\\s+değil')) {
          window.retryVoiceImage();
          return true;
        }
      }
      // 2) İptal / kapatma
      if (has('iptal|vazgeç|vazgec|önizlemeyi\\s+kapat|onizlemeyi\\s+kapat|kapat|kaldır|kaldir|sil') && !has('kapatma|kapatmak|silme|silmek|iptal\\s+etme')) {
        window.dismissVoiceImagePreview();
        _voiceUpdateCaption('idle', '', 'Görsel önizleme kapatıldı.');
        _voiceHideCaptionSoon(1800);
        return true;
      }
      // 3) Güçlü onay ifadeleri (her cümlede çalışır)
      if (has("onayla|beğendim|begendim|devam\\s+et|3d['’\\s]*ye\\s+geç|3d['’\\s]*ye\\s+gec|modele\\s+geç|modele\\s+gec|bunu\\s+kullan")) {
        if (!has('onaylama|onaylanmamış|beğenmedim')) {
          window.approveVoiceImage();
          return true;
        }
      }
      // 4) Kısa onay/beğeni (normal uzun cümlelerde false-positive üretmez)
      if (!s.includes('?') && s.length <= 22 && has('tamam|tamamdır|tamamdir|güzel|guzel|harika|oldu|evet|süper|super|olmuş|olmus|iyi')) {
        if (!has('soru|fikir|hava|gün|konu')) {
          window.approveVoiceImage();
          return true;
        }
      }
      return false;
    }

    window.getVoiceHandoffNotes = () => _voiceLiveHistory.slice(-24);
    window.clearVoiceHandoffNotes = () => { _voiceLiveHistory = []; };
    window.voiceDiag = () => ({ ...window._voiceLastStats, voiceContinuousOn, voiceTtsEnabled, isVoiceSpeaking, isChatTyping, voiceNotesCount: _voiceLiveHistory.length });

    function _voiceUpdateUi(state) {
      const micBtn = document.getElementById('btnVoiceMic');
      const ttsBtn = document.getElementById('btnVoiceTts');
      const pill = document.getElementById('voiceLivePill');
      const cv = document.getElementById('chatView');
      const en = (typeof getStudioLang === 'function' && getStudioLang() === 'en');
      if (ttsBtn) {
        ttsBtn.innerHTML = voiceTtsEnabled ? _VOICE_SPK_ON_SVG : _VOICE_SPK_OFF_SVG;
        ttsBtn.classList.toggle('tts-on', voiceTtsEnabled);
        ttsBtn.title = en
          ? (voiceTtsEnabled ? `Spoken Replies ON (${voiceTtsEngine})` : 'Spoken Replies OFF (click to enable)')
          : (voiceTtsEnabled ? `Sesli Yanıt Açık (${voiceTtsEngine}) — kapatmak için tıkla` : 'Sesli Yanıt Kapalı (açmak için tıkla)');
      }
      if (micBtn) {
        micBtn.innerHTML = voiceContinuousOn ? _VOICE_MIC_ON_SVG : _VOICE_MIC_OFF_SVG;
        micBtn.classList.toggle('mic-on', voiceContinuousOn && state !== 'speaking');
        micBtn.classList.toggle('mic-speaking', state === 'speaking');
        micBtn.title = en
          ? (voiceContinuousOn ? 'Mic Listening (click to mute)' : 'Mic Muted (click for continuous listening)')
          : (voiceContinuousOn ? 'Mikrofon Dinliyor (kapatmak için tıkla)' : 'Mikrofon Kapalı (sürekli dinlemeyi aç)');
      }
      if (cv) {
        cv.classList.toggle('voice-listening', voiceContinuousOn && (state === 'listening' || state === 'hearing'));
        cv.classList.toggle('voice-speaking', state === 'speaking');
        cv.classList.toggle('voice-thinking', state === 'thinking' || state === 'transcribing' || state === 'live');
        _voiceAuraState = state;
        if (state === 'idle' || state === 'thinking' || state === 'transcribing' || state === 'live') {
          _voiceSmoothLvl = 0;
          cv.style.setProperty('--voice-level', '0');
        }
        if (state !== 'idle') _voiceStartAuraLoop();
      }
      if (pill) {
        pill.classList.remove('show', 'speaking', 'thinking');
        pill.onclick = null;
        pill.style.cursor = 'default';
        if (state === 'speaking') {
          pill.classList.add('show', 'speaking');
          pill.style.cursor = 'pointer';
          pill.textContent = en ? '🔊 Speaking... (click to stop)' : '🔊 Konuşuyor... (kesmek için tıkla)';
          pill.onclick = () => { stopMetaNovaSpeech(); if (voiceContinuousOn) { _voiceUpdateUi('listening'); _voiceStartRecIfIdle(); } else _voiceUpdateUi('idle'); };
        } else if (state === 'live') {
          pill.classList.add('show', 'thinking');
          pill.textContent = en ? '✨ Gemini Live thinking...' : '✨ Gemini Live düşünüyor...';
        } else if (state === 'transcribing') {
          pill.classList.add('show', 'thinking');
          pill.textContent = en ? '⏳ Transcribing...' : '⏳ Yazıya çevriliyor...';
        } else if (state === 'thinking') {
          pill.classList.add('show', 'thinking');
          pill.style.cursor = 'pointer';
          pill.textContent = en ? '🧠 Thinking... (click to cancel)' : '🧠 Düşünüyor... (iptal için tıkla)';
          pill.onclick = () => {
            if (typeof cancelActiveChat === 'function') cancelActiveChat(en ? 'Cancelled.' : 'İptal edildi.');
            if (voiceContinuousOn) { _voiceUpdateUi('listening'); _voiceStartRecIfIdle(); } else _voiceUpdateUi('idle');
          };
        } else if (voiceContinuousOn && state === 'hearing') {
          pill.classList.add('show');
          pill.textContent = en ? '🎙️ Hearing you...' : '🎙️ Konuşman algılandı...';
        } else if (voiceContinuousOn && state === 'listening') {
          const st = window._voiceLastStats;
          const tail = st.stt_total_ms ? ` · ${st.stt_total_ms}ms` : '';
          pill.classList.add('show');
          pill.textContent = (en ? '🎙️ Listening...' : '🎙️ Dinliyor...') + tail;
        }
      }
    }

    function _voiceStopBargeMonitor() {
      try { if (_voiceBargeRaf) cancelAnimationFrame(_voiceBargeRaf); } catch {}
      _voiceBargeRaf = null;
      try { if (_voiceBargeStream) _voiceBargeStream.getTracks().forEach(tr => tr.stop()); } catch {}
      _voiceBargeStream = null;
      try { if (_voiceBargeCtx) _voiceBargeCtx.close(); } catch {}
      _voiceBargeCtx = null;
    }

    async function _voiceStartBargeMonitor(mySpeechGen) {
      if (!voiceContinuousOn || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      _voiceStopBargeMonitor();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
        if (mySpeechGen !== _voiceSpeechGen || !isVoiceSpeaking || !voiceContinuousOn) {
          stream.getTracks().forEach(tr => tr.stop());
          return;
        }
        _voiceBargeStream = stream;
        _voiceBargeCtx = new (window.AudioContext || window.webkitAudioContext)();
        const src = _voiceBargeCtx.createMediaStreamSource(stream);
        const analyser = _voiceBargeCtx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);
        let hitSince = 0;
        const armedAt = Date.now() + 350; // hoparlör ilk patlamasını yoksay
        const tick = () => {
          if (mySpeechGen !== _voiceSpeechGen || !isVoiceSpeaking || !voiceContinuousOn) return;
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / buf.length);
          _voiceSetLevel(Math.min(1, Math.max(0, (rms - 0.008) * 14)));
          const now = Date.now();
          if (now > armedAt && rms > 0.068) {
            if (!hitSince) hitSince = now;
            else if (now - hitSince > 260) {
              window._voiceLastStats.barge_ins++;
              stopMetaNovaSpeech();
              _voiceUpdateUi('listening');
              _voiceStartRecIfIdle();
              return;
            }
          } else {
            hitSince = 0;
          }
          _voiceBargeRaf = requestAnimationFrame(tick);
        };
        tick();
      } catch {}
    }

    function stopMetaNovaSpeech() {
      _voiceSpeechGen++;
      isVoiceSpeaking = false;
      _voiceStopBargeMonitor();
      if (_voiceTtsAbort) {
        try { _voiceTtsAbort.abort(); } catch {}
        _voiceTtsAbort = null;
      }
      try { if (_voiceAudioEl) { _voiceAudioEl.pause(); _voiceAudioEl.src = ''; _voiceAudioEl = null; } } catch {}
      try { _voiceStreamSources.forEach(s => { try { s.stop(); } catch {} }); _voiceStreamSources = []; } catch {}
      try { if (_voiceStreamCtx) { _voiceStreamCtx.close(); _voiceStreamCtx = null; _voiceStreamGain = null; } } catch {}
      try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch {}
    }

    function _voicePauseRec() {
      _voiceSessionGen++;
      clearTimeout(_voiceRestartTimer);
      _voiceRestartTimer = null;
      _voiceTranscribing = false;
      if (_voiceSttAbort) {
        try { _voiceSttAbort.abort(); } catch {}
        _voiceSttAbort = null;
      }
      _voiceStopWhisperVad();
    }

    let _voiceSmoothLvl = 0;
    let _voiceAuraRaf = null;
    let _voiceAuraState = 'idle';

    function _voiceSetLevel(lvl) {
      const cv = document.getElementById('chatView');
      if (!cv) return;
      const clamped = Math.max(0, Math.min(1, lvl || 0));
      _voiceSmoothLvl = _voiceSmoothLvl * 0.72 + clamped * 0.28;
      cv.style.setProperty('--voice-level', _voiceSmoothLvl.toFixed(3));
    }

    // Tam ekran yumuşak Canvas2D ses-reaktif aura + eş merkezli dalga halkaları (samantha-ui / lerp tekniği)
    function _voiceStartAuraLoop() {
      if (_voiceAuraRaf) return;
      const canvas = document.getElementById('voiceAuraCanvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      let phase = 0;
      const resize = () => {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      };
      const draw = () => {
        const cv = document.getElementById('chatView');
        const active = cv && (cv.classList.contains('voice-listening') || cv.classList.contains('voice-speaking') || cv.classList.contains('voice-thinking'));
        if (!active) {
          ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
          _voiceAuraRaf = null;
          return;
        }
        resize();
        const w = window.innerWidth;
        const h = window.innerHeight;
        ctx.clearRect(0, 0, w, h);

        const orb = cv.querySelector('.mn-orb-anchor');
        let cx = w * 0.5;
        let cy = h * 0.42;
        if (orb) {
          const r = orb.getBoundingClientRect();
          if (r.width > 8 && r.height > 8) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
        }
        const lvl = _voiceSmoothLvl;
        phase += 0.032 + lvl * 0.075;

        const isSpeak = cv.classList.contains('voice-speaking');
        const isThink = cv.classList.contains('voice-thinking');
        const rgb = isSpeak ? '251, 191, 36' : (isThink ? '167, 139, 250' : '56, 189, 248');
        const rgb2 = isSpeak ? '249, 115, 22' : (isThink ? '129, 140, 248' : '34, 211, 238');

        // 1. Yumuşak arka plan radyal hale (ekranı boğmadan derinlik verir)
        const baseR = isThink ? 260 + Math.sin(phase * 1.4) * 35 : 220 + lvl * 280;
        const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, baseR);
        grad.addColorStop(0, `rgba(${rgb}, ${(isThink ? 0.20 : 0.16 + lvl * 0.28).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${rgb2}, ${(isThink ? 0.08 : 0.06 + lvl * 0.14).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.fill();

        // 2. Eş merkezli organik ses dalgası halkaları
        const rings = isThink ? 3 : 4;
        for (let i = 0; i < rings; i++) {
          const prog = (phase * 0.38 + i / rings) % 1;
          const ringR = 54 + prog * (170 + lvl * 210);
          const alpha = (1 - prog) * (isThink ? 0.28 : 0.20 + lvl * 0.42);
          ctx.strokeStyle = `rgba(${i % 2 === 0 ? rgb : rgb2}, ${alpha.toFixed(3)})`;
          ctx.lineWidth = isSpeak ? 2.2 : 1.6;
          ctx.beginPath();
          const segs = 72;
          for (let s = 0; s <= segs; s++) {
            const ang = (s / segs) * Math.PI * 2;
            const wob = Math.sin(ang * (isThink ? 3 : 5) + phase * (i % 2 ? 1.8 : -1.5)) * (isThink ? 5 : (2 + lvl * 18));
            const rr = ringR + wob;
            const x = cx + Math.cos(ang) * rr;
            const y = cy + Math.sin(ang) * rr;
            if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.stroke();
        }
        _voiceAuraRaf = requestAnimationFrame(draw);
      };
      _voiceAuraRaf = requestAnimationFrame(draw);
    }

    let _voiceChimeCtx = null;
    function _voiceChime(kind) {
      try {
        if (!_voiceChimeCtx) _voiceChimeCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (_voiceChimeCtx.state === 'suspended') _voiceChimeCtx.resume().catch(() => {});
        const now = _voiceChimeCtx.currentTime;
        const osc = _voiceChimeCtx.createOscillator();
        const gain = _voiceChimeCtx.createGain();
        osc.type = 'sine';
        if (kind === 'on') {
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(760, now + 0.075);
        } else if (kind === 'sent') {
          osc.frequency.setValueAtTime(660, now);
          osc.frequency.exponentialRampToValueAtTime(880, now + 0.06);
        } else {
          osc.frequency.setValueAtTime(480, now);
          osc.frequency.exponentialRampToValueAtTime(320, now + 0.055);
        }
        const peakGain = Math.max(0.002, 0.045 * voiceVolume);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        osc.connect(gain);
        gain.connect(_voiceChimeCtx.destination);
        osc.start(now);
        osc.stop(now + 0.12);
      } catch {}
    }

    function _voiceHandleTranscript(text, gen) {
      if (gen !== _voiceSessionGen || !voiceContinuousOn) return;
      const clean = String(text || '').trim();
      if (!clean || clean.length < 2) {
        _voiceUpdateUi('listening');
        return;
      }
      const now = Date.now();
      if (now - _voiceLastFinalAt < 750) {
        _voiceUpdateUi('listening');
        return;
      }
      _voiceLastFinalAt = now;
      window._voiceLastStats.last_text = clean;
      if (_voiceIsDurumTrigger(clean) && typeof handoffChat === 'function') {
        _voiceChime('sent');
        handoffChat();
        return;
      }
      if (_voiceHandleImageVoiceCommand(clean)) {
        _voiceChime('sent');
        _voiceUpdateUi(voiceContinuousOn ? 'listening' : 'idle');
        return;
      }
      const inp = document.getElementById('chatInput');
      if (!inp) return;
      _voiceChime('sent');
      inp.value = clean;
      onChatInput();
      voiceLastWasSpoken = true;
      _voicePauseRec();
      _voiceUpdateUi('thinking');
      sendChat(false);
    }

    function _voiceStartRecIfIdle() {
      if (!voiceContinuousOn || isVoiceSpeaking || isChatTyping || _voiceTranscribing) return;
      _voiceStartWhisperVad();
    }

    let _voiceProcNode = null;
    let _voiceZeroGain = null;

    function _voiceEncodeWav16k(floatChunks, inputRate) {
      let totalLen = 0;
      for (const c of floatChunks) totalLen += c.length;
      if (!totalLen) return null;
      const merged = new Float32Array(totalLen);
      let off = 0;
      for (const c of floatChunks) { merged.set(c, off); off += c.length; }
      const targetRate = 16000;
      let samples;
      if (inputRate === targetRate) {
        samples = merged;
      } else {
        const ratio = inputRate / targetRate;
        const outLen = Math.max(1, Math.round(merged.length / ratio));
        samples = new Float32Array(outLen);
        for (let i = 0; i < outLen; i++) {
          const pos = i * ratio;
          const idx = Math.floor(pos);
          const frac = pos - idx;
          const a = merged[idx] || 0;
          const b = merged[Math.min(idx + 1, merged.length - 1)] || a;
          samples[i] = a + (b - a) * frac;
        }
      }
      const buf = new ArrayBuffer(44 + samples.length * 2);
      const view = new DataView(buf);
      const ws = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
      ws(0, 'RIFF');
      view.setUint32(4, 36 + samples.length * 2, true);
      ws(8, 'WAVE');
      ws(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, targetRate, true);
      view.setUint32(28, targetRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      ws(36, 'data');
      view.setUint32(40, samples.length * 2, true);
      let p = 44;
      for (let i = 0; i < samples.length; i++) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        p += 2;
      }
      return new Blob([buf], { type: 'audio/wav' });
    }

    // Doğrudan yerel faster-whisper + 550ms PCM pre-roll ring buffer (ilk hece kırpılmaz!)
    async function _voiceStartWhisperVad() {
      if (_voiceVadActive || !voiceContinuousOn || isVoiceSpeaking || isChatTyping || _voiceTranscribing) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Bu ortam mikrofon kaydını desteklemiyor.', 3800, 'err');
        voiceContinuousOn = false;
        localStorage.setItem('es_voice_on', '0');
        _voiceUpdateUi('idle');
        return;
      }
      const myGen = ++_voiceSessionGen;
      _voiceVadActive = true;
      const preset = _VOICE_VAD_PRESETS[voiceVadMode] || _VOICE_VAD_PRESETS.balanced;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
        if (myGen !== _voiceSessionGen || !voiceContinuousOn) {
          stream.getTracks().forEach(tr => tr.stop());
          _voiceVadActive = false;
          return;
        }
        _voiceVadStream = stream;
        _voiceVadCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (_voiceVadCtx.state === 'suspended') {
          try { await _voiceVadCtx.resume(); } catch {}
        }
        const sampleRate = _voiceVadCtx.sampleRate || 48000;
        const src = _voiceVadCtx.createMediaStreamSource(stream);
        const proc = _voiceVadCtx.createScriptProcessor(2048, 1, 1);
        const zeroGain = _voiceVadCtx.createGain();
        zeroGain.gain.value = 0;
        src.connect(proc);
        proc.connect(zeroGain);
        zeroGain.connect(_voiceVadCtx.destination);
        _voiceProcNode = proc;
        _voiceZeroGain = zeroGain;

        const maxPreRollSamples = Math.round(sampleRate * 0.55); // 550ms pre-roll
        let preRoll = [];
        let preRollLen = 0;
        let speechChunks = [];
        let noiseFloor = 0.008;
        let speaking = false;
        let speechStartedAt = 0;
        let voicedAccumMs = 0;
        let silenceAt = 0;
        let sending = false;
        const lang = (typeof getStudioLang === 'function' && getStudioLang() === 'en') ? 'en' : 'tr';

        const finalizeAndSend = () => {
          if (sending || myGen !== _voiceSessionGen || !voiceContinuousOn) return;
          const chunks = speechChunks;
          const accMs = voicedAccumMs;
          speechChunks = [];
          voicedAccumMs = 0;
          speaking = false;
          silenceAt = 0;
          if (!chunks.length || accMs < preset.minSpeechMs) {
            _voiceUpdateUi('listening');
            return;
          }
          const wavBlob = _voiceEncodeWav16k(chunks, sampleRate);
          if (!wavBlob || wavBlob.size < 4000) {
            _voiceUpdateUi('listening');
            return;
          }
          sending = true;
          const reader = new FileReader();
          reader.onloadend = async () => {
            if (myGen !== _voiceSessionGen || !voiceContinuousOn) { sending = false; return; }
            _voiceTranscribing = true;
            if (voiceModeType === 'gemini-live') {
              _voiceUpdateUi('live');
              try {
                await _voiceRunGeminiLiveTurn(reader.result, '', myGen);
                _voiceTranscribing = false;
                sending = false;
                return;
              } catch (liveErr) {
                // Gemini Live başarısız olursa klasik Whisper + Edge TTS'e otomatik yedek
                if (myGen !== _voiceSessionGen || !voiceContinuousOn) { _voiceTranscribing = false; sending = false; return; }
                showToast(`Gemini Live yedek moda geçti: ${liveErr?.message || ''}`, 2600, 'warn');
              }
            }
            _voiceUpdateUi('transcribing');
            const ctrl = new AbortController();
            _voiceSttAbort = ctrl;
            const timer = setTimeout(() => { try { ctrl.abort(); } catch {} }, 25000);
            try {
              const r = await fetch('/api/studio/voice/stt', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ audio_b64: reader.result, mime: 'audio/wav', language: lang, model: voiceSttModel }),
                signal: ctrl.signal
              });
              const d = await r.json();
              if (myGen !== _voiceSessionGen || !voiceContinuousOn) return;
              _voiceTranscribing = false;
              _voiceSttAbort = null;
              sending = false;
              window._voiceLastStats.stt_ms = d.stt_ms || 0;
              window._voiceLastStats.decode_ms = d.decode_ms || 0;
              window._voiceLastStats.stt_total_ms = d.total_ms || 0;
              window._voiceLastStats.filtered = !!d.filtered;
              if (d && d.ok && d.text && String(d.text).trim().length >= 2) {
                _voiceHandleTranscript(d.text, myGen);
                return;
              }
              if (d && !d.ok && d.error) {
                showToast(`Ses algılama hatası: ${d.error}`, 3600, 'err');
              }
              _voiceUpdateUi('listening');
            } catch (err) {
              _voiceTranscribing = false;
              _voiceSttAbort = null;
              sending = false;
              if (myGen !== _voiceSessionGen || !voiceContinuousOn) return;
              if (err && err.name === 'AbortError') {
                showToast('Ses çevirme zaman aşımına uğradı, tekrar dinleniyor.', 2800, 'warn');
              }
              _voiceUpdateUi('listening');
            } finally {
              clearTimeout(timer);
            }
          };
          reader.readAsDataURL(wavBlob);
        };

        _voiceUpdateUi('listening');
        proc.onaudioprocess = (ev) => {
          if (myGen !== _voiceSessionGen || !_voiceVadActive || !voiceContinuousOn || isVoiceSpeaking || isChatTyping || _voiceTranscribing || sending) {
            return;
          }
          const inp = ev.inputBuffer.getChannelData(0);
          const copy = new Float32Array(inp.length);
          copy.set(inp);

          let sum = 0;
          for (let i = 0; i < copy.length; i++) sum += copy[i] * copy[i];
          const rms = Math.sqrt(sum / copy.length);
          const chunkMs = (copy.length / sampleRate) * 1000;
          _voiceSetLevel(Math.min(1, Math.max(0, (rms - noiseFloor) * 14)));

          // Her zaman son 550ms'yi pre-roll olarak tut
          if (!speaking) {
            preRoll.push(copy);
            preRollLen += copy.length;
            while (preRollLen > maxPreRollSamples && preRoll.length > 1) {
              preRollLen -= preRoll.shift().length;
            }
            if (rms < 0.035) {
              noiseFloor = Math.min(0.028, Math.max(0.004, noiseFloor * 0.96 + rms * 0.04));
            }
          }

          const now = Date.now();
          const threshold = Math.max(preset.minFloor, noiseFloor * preset.mult);

          if (rms > threshold) {
            silenceAt = 0;
            if (!speaking) {
              speaking = true;
              speechStartedAt = now;
              voicedAccumMs = 0;
              speechChunks = preRoll.slice(); // İlk hece (ör. "Se-") kaybolmasın!
              preRoll = [];
              preRollLen = 0;
              _voiceUpdateUi('hearing');
            }
            speechChunks.push(copy);
            voicedAccumMs += chunkMs;
            if (now - speechStartedAt > preset.maxUttMs) {
              finalizeAndSend();
            }
          } else if (speaking) {
            speechChunks.push(copy);
            if (!silenceAt) silenceAt = now;
            else if (now - silenceAt > preset.silenceMs) {
              finalizeAndSend();
            }
          }
        };
      } catch (e) {
        if (myGen !== _voiceSessionGen) return;
        _voiceVadActive = false;
        voiceContinuousOn = false;
        localStorage.setItem('es_voice_on', '0');
        _voiceUpdateUi('idle');
        showToast('Mikrofon izni/erişimi alınamadı. Tarayıcı veya Windows mikrofon iznini kontrol et.', 4200, 'err');
      }
    }

    function _voiceStopWhisperVad() {
      _voiceVadActive = false;
      try { if (_voiceVadRaf) cancelAnimationFrame(_voiceVadRaf); } catch {}
      _voiceVadRaf = null;
      if (_voiceProcNode) {
        try { _voiceProcNode.onaudioprocess = null; _voiceProcNode.disconnect(); } catch {}
        _voiceProcNode = null;
      }
      if (_voiceZeroGain) {
        try { _voiceZeroGain.disconnect(); } catch {}
        _voiceZeroGain = null;
      }
      if (_voiceMediaRec) {
        try {
          _voiceMediaRec.ondataavailable = null;
          _voiceMediaRec.onstop = null;
          if (_voiceMediaRec.state === 'recording') _voiceMediaRec.stop();
        } catch {}
        _voiceMediaRec = null;
      }
      _voiceMediaChunks = [];
      try { if (_voiceVadStream) _voiceVadStream.getTracks().forEach(tr => tr.stop()); } catch {}
      _voiceVadStream = null;
      try { if (_voiceVadCtx) _voiceVadCtx.close(); } catch {}
      _voiceVadCtx = null;
    }

    async function _voiceFetchTtsBlob(text, lang, signal) {
      const req = _voiceResolveEngineReq(lang);
      if (req.engine === 'browser') return null;
      const t0 = performance.now();
      const res = await fetch('/api/studio/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language: lang, engine: req.engine, voice: req.voice }),
        signal
      });
      if (res.ok && (res.headers.get('content-type') || '').includes('audio')) {
        const blob = await res.blob();
        window._voiceLastStats.tts_ms = Math.round(performance.now() - t0);
        window._voiceLastStats.tts_engine_used = res.headers.get('X-Voice-Engine') || req.engine;
        window._voiceLastStats.tts_cache = res.headers.get('X-Voice-Cache') || 'miss';
        return blob;
      }
      return null;
    }

    // Cümle bazlı pipelined TTS + canlı barge-in
    async function speakMetaNova(rawText) {
      const sentences = _voiceSplitSentences(rawText);
      if (!sentences.length) return;
      stopMetaNovaSpeech();
      _voicePauseRec();
      const mySpeechGen = ++_voiceSpeechGen;
      isVoiceSpeaking = true;
      _voiceUpdateUi('speaking');
      _voiceStartBargeMonitor(mySpeechGen);
      const lang = (typeof getStudioLang === 'function' && getStudioLang() === 'en') ? 'en' : 'tr';
      const ctrl = new AbortController();
      _voiceTtsAbort = ctrl;

      const finish = () => {
        if (mySpeechGen !== _voiceSpeechGen) return;
        _voiceTtsAbort = null;
        isVoiceSpeaking = false;
        _voiceStopBargeMonitor();
        if (voiceContinuousOn) {
          _voiceUpdateUi('listening');
          clearTimeout(_voiceRestartTimer);
          _voiceRestartTimer = setTimeout(() => _voiceStartRecIfIdle(), 250);
        } else {
          _voiceUpdateUi('idle');
        }
      };

      const playBlob = (blob) => new Promise((resolve) => {
        if (mySpeechGen !== _voiceSpeechGen) { resolve('aborted'); return; }
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.volume = voiceTtsEnabled ? voiceVolume : 0;
        _voiceAudioEl = audio;
        let raf = null;
        let actx = null;
        try {
          actx = new (window.AudioContext || window.webkitAudioContext)();
          const src = actx.createMediaElementSource(audio);
          const an = actx.createAnalyser();
          an.fftSize = 256;
          src.connect(an);
          an.connect(actx.destination);
          const pbuf = new Uint8Array(an.fftSize);
          const pump = () => {
            if (_voiceAudioEl !== audio || audio.paused || audio.ended) { _voiceSetLevel(0); return; }
            an.getByteTimeDomainData(pbuf);
            let s = 0;
            for (let k = 0; k < pbuf.length; k++) { const v = (pbuf[k] - 128) / 128; s += v * v; }
            _voiceSetLevel(Math.min(1, Math.sqrt(s / pbuf.length) * 5.2));
            raf = requestAnimationFrame(pump);
          };
          audio.onplay = () => { if (actx.state === 'suspended') actx.resume().catch(() => {}); pump(); };
        } catch {}
        const done = (status) => {
          try { if (raf) cancelAnimationFrame(raf); } catch {}
          try { if (actx) actx.close(); } catch {}
          _voiceSetLevel(0);
          URL.revokeObjectURL(url);
          if (_voiceAudioEl === audio) _voiceAudioEl = null;
          resolve(status);
        };
        audio.onended = () => done('ok');
        audio.onerror = () => done('err');
        audio.play().catch(() => done('err'));
      });

      const playBrowser = (txt) => new Promise((resolve) => {
        if (mySpeechGen !== _voiceSpeechGen) { resolve(); return; }
        _voiceSpeakBrowser(txt, lang, resolve);
      });

      try {
        // Prefetch 1. cümle hemen başlasın
        let nextPromise = _voiceFetchTtsBlob(sentences[0], lang, ctrl.signal).catch(() => null);
        for (let i = 0; i < sentences.length; i++) {
          if (mySpeechGen !== _voiceSpeechGen) return;
          const blob = await nextPromise;
          // Bir sonraki cümleyi şimdiki cümle çalarken önceden indir/sentezle (pipelining!)
          if (i + 1 < sentences.length) {
            nextPromise = _voiceFetchTtsBlob(sentences[i + 1], lang, ctrl.signal).catch(() => null);
          }
          if (mySpeechGen !== _voiceSpeechGen) return;
          if (blob) {
            const st = await playBlob(blob);
            if (st === 'err') await playBrowser(sentences[i]);
          } else {
            await playBrowser(sentences[i]);
          }
        }
      } finally {
        finish();
      }
    }

    function _voiceSpeakBrowser(text, lang, onDone) {
      try {
        if (!window.speechSynthesis) { onDone(); return; }
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(text);
        utt.lang = lang === 'en' ? 'en-US' : 'tr-TR';
        utt.rate = 1.05;
        utt.volume = voiceTtsEnabled ? voiceVolume : 0;
        const voices = window.speechSynthesis.getVoices() || [];
        const match = voices.find(v => (v.lang || '').toLowerCase().startsWith(lang) && /natural|neural|google|microsoft/i.test(v.name || ''))
          || voices.find(v => (v.lang || '').toLowerCase().startsWith(lang));
        if (match) utt.voice = match;
        utt.onend = onDone;
        utt.onerror = onDone;
        window.speechSynthesis.speak(utt);
      } catch {
        onDone();
      }
    }

    function toggleVoiceMode() {
      voiceContinuousOn = !voiceContinuousOn;
      localStorage.setItem('es_voice_on', voiceContinuousOn ? '1' : '0');
      if (voiceContinuousOn) {
        _voiceChime('on');
        _voiceUpdateUi('listening');
        _voiceStartRecIfIdle();
        showToast((typeof getStudioLang === 'function' && getStudioLang() === 'en') ? '🎙️ Continuous listening ON' : '🎙️ Sürekli dinleme açıldı', 2400, 'ok');
      } else {
        stopMetaNovaSpeech();
        _voicePauseRec();
        if (voiceLastWasSpoken && typeof cancelActiveChat === 'function') {
          cancelActiveChat((typeof getStudioLang === 'function' && getStudioLang() === 'en') ? 'Voice request cancelled.' : 'Sesli istek iptal edildi.');
        }
        voiceLastWasSpoken = false;
        _voiceUpdateUi('idle');
        showToast((typeof getStudioLang === 'function' && getStudioLang() === 'en') ? '🔇 Microphone muted' : '🔇 Mikrofon kapatıldı', 2000, 'info');
      }
    }

    function toggleVoiceTts() {
      voiceTtsEnabled = !voiceTtsEnabled;
      localStorage.setItem('es_voice_tts', voiceTtsEnabled ? '1' : '0');
      if (!voiceTtsEnabled) stopMetaNovaSpeech();
      _voiceUpdateUi(voiceContinuousOn ? 'listening' : 'idle');
      syncHudVoiceUI();
    }

    let _voiceDialDragged = false;

    function setVoiceVolume(val) {
      const num = Math.max(0, Math.min(1, Number(val)));
      if (!Number.isFinite(num)) return;
      voiceVolume = num;
      localStorage.setItem('es_voice_volume', voiceVolume.toFixed(2));
      if (voiceVolume > 0 && !voiceTtsEnabled) {
        voiceTtsEnabled = true;
        localStorage.setItem('es_voice_tts', '1');
      }
      if (_voiceAudioEl) {
        try { _voiceAudioEl.volume = voiceTtsEnabled ? voiceVolume : 0; } catch {}
      }
      if (_voiceStreamGain) {
        try { _voiceStreamGain.gain.value = voiceTtsEnabled ? voiceVolume : 0; } catch {}
      }
      const numEl = document.getElementById('hudVoiceVolNum');
      if (numEl) numEl.textContent = `${Math.round(voiceVolume * 100)}%`;
      const sliderEl = document.getElementById('hudVoiceVolSlider');
      if (sliderEl && Math.round(Number(sliderEl.value)) !== Math.round(voiceVolume * 100)) {
        sliderEl.value = String(Math.round(voiceVolume * 100));
      }
      _syncHudVoiceKnob();
      if (typeof _voiceUpdateUi === 'function') _voiceUpdateUi(voiceContinuousOn ? 'listening' : 'idle');
    }

    function wheelVoiceVolume(e) {
      e.preventDefault();
      const dir = e.deltaY < 0 ? 0.05 : -0.05;
      setVoiceVolume(Math.round((voiceVolume + dir) * 20) / 20);
    }

    function startVoiceVolumeDrag(e) {
      if (e.button !== 0) return;
      _voiceDialDragged = false;
      const startX = e.clientX;
      const startY = e.clientY;
      const startVol = voiceVolume;
      document.body.classList.add('hud-think-dragging');
      const onMove = (ev) => {
        const dy = startY - ev.clientY;
        const dx = ev.clientX - startX;
        const dist = Math.hypot(dx, dy);
        if (dist > 4) _voiceDialDragged = true;
        if (_voiceDialDragged) {
          const delta = (dy + dx * 0.6) / 110;
          setVoiceVolume(startVol + delta);
        }
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        document.body.classList.remove('hud-think-dragging');
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }

    function onHudVoiceDialClick(e) {
      if (_voiceDialDragged) { _voiceDialDragged = false; return; }
      toggleHudVoiceMenu(e);
    }

    function _syncHudVoiceKnob() {
      const btn = document.getElementById('hudVoiceBtn');
      const knobWrap = document.getElementById('hudVoiceKnobWrap');
      const valEl = document.getElementById('hudVoiceVal');
      const lblEl = document.querySelector('#hudVoiceBtn .hud-voice-lbl');
      const en = (typeof getStudioLang === 'function' && getStudioLang() === 'en');
      const effectivePct = voiceTtsEnabled ? voiceVolume : 0;
      const pctInt = Math.round(effectivePct * 100);
      const rot = -135 + effectivePct * 270;
      if (lblEl) lblEl.textContent = en ? 'VOLUME' : 'SES';
      if (valEl) {
        valEl.textContent = (!voiceTtsEnabled || pctInt === 0) ? (en ? 'OFF' : 'KAPALI') : `%${pctInt}`;
      }
      if (btn) btn.classList.toggle('muted', !voiceTtsEnabled || pctInt === 0);
      if (knobWrap && typeof _miniKnobSvg === 'function') {
        knobWrap.innerHTML = `${_miniKnobSvg(effectivePct)}<div class="hud-think-cap" style="transform:rotate(${rot.toFixed(1)}deg)"><span class="hud-think-needle"></span></div>`;
      }
    }

    function syncHudVoiceUI() {
      _syncHudVoiceKnob();
      const menu = document.getElementById('hudVoiceMenu');
      const en = (typeof getStudioLang === 'function' && getStudioLang() === 'en');
      const pctInt = Math.round(voiceVolume * 100);
      if (menu) {
        const badgeTxt = voiceModeType === 'gemini-live' ? `LIVE · ${voiceLiveName.toUpperCase()}` : voiceSttModel.toUpperCase();
        menu.innerHTML = `
          <div class="hud-voice-menu-hdr">
            <span>${en ? 'Voice Settings' : 'Ses Ayarları'}</span>
            <span style="font-size:10px;color:#7DD3FC;font-family:ui-monospace,Consolas,monospace">${badgeTxt}</span>
          </div>
          <div class="hud-voice-row">
            <label>${en ? 'Output Volume' : 'Ses Düzeyi'}</label>
            <div class="hud-voice-slider-wrap">
              <input id="hudVoiceVolSlider" class="hud-voice-slider" type="range" min="0" max="100" step="1" value="${pctInt}" oninput="setVoiceVolume(this.value / 100)">
              <span id="hudVoiceVolNum" class="hud-voice-vol-num">${pctInt}%</span>
            </div>
          </div>
          <div class="hud-voice-row">
            <label>${en ? 'Voice Mode' : 'Konuşma Modu'}</label>
            <select onchange="setVoiceModeType(this.value)">
              <option value="gemini-live" ${voiceModeType==='gemini-live'?'selected':''}>Gemini 3.8 Live (${en?'Native Audio':'Gerçek Ses'})</option>
              <option value="classic" ${voiceModeType==='classic'?'selected':''}>${en?'Classic (Whisper + Edge TTS)':'Klasik (Whisper + Edge TTS)'}</option>
            </select>
          </div>
          ${voiceModeType === 'gemini-live' ? `
          <div class="hud-voice-row">
            <label>${en ? 'Live Model' : 'Canlı Model'}</label>
            <select onchange="setVoiceLiveModel(this.value)">
              <option value="models/gemini-3.8-live" ${voiceLiveModel==='models/gemini-3.8-live'?'selected':''}>Gemini 3.8 Live (En Hızlı)</option>
              <option value="models/gemini-3.1-flash-live-preview" ${voiceLiveModel==='models/gemini-3.1-flash-live-preview'?'selected':''}>Gemini 3.1 Flash Live</option>
              <option value="models/gemini-2.5-flash-native-audio-latest" ${voiceLiveModel==='models/gemini-2.5-flash-native-audio-latest'?'selected':''}>Gemini 2.5 Native Audio</option>
            </select>
          </div>
          <div class="hud-voice-row">
            <label>${en ? 'Live Voice Character' : 'Canlı Ses Karakteri'}</label>
            <select onchange="setVoiceLiveName(this.value)">
              <optgroup label="${en ? 'Featured (Verified Gemini Live)' : 'Öne Çıkan (Doğrulanmış Gemini Live)'}">
                <option value="Aoede" ${voiceLiveName==='Aoede'?'selected':''}>Aoede (Kadın · Sıcak & Doğal)</option>
                <option value="Kore" ${voiceLiveName==='Kore'?'selected':''}>Kore (Kadın · Net & Enerjik)</option>
                <option value="Leda" ${voiceLiveName==='Leda'?'selected':''}>Leda (Kadın · Yumuşak & Sakin)</option>
                <option value="Zephyr" ${voiceLiveName==='Zephyr'?'selected':''}>Zephyr (Kadın · Parlak & Genç)</option>
                <option value="Puck" ${voiceLiveName==='Puck'?'selected':''}>Puck (Erkek · Doğal & Canlı)</option>
                <option value="Charon" ${voiceLiveName==='Charon'?'selected':''}>Charon (Erkek · Derin & Tok)</option>
                <option value="Fenrir" ${voiceLiveName==='Fenrir'?'selected':''}>Fenrir (Erkek · Güçlü & Kararlı)</option>
                <option value="Orus" ${voiceLiveName==='Orus'?'selected':''}>Orus (Erkek · Sakin & Güvenilir)</option>
              </optgroup>
              <optgroup label="${en ? 'More Gemini Live Voices' : 'Diğer Gemini Live Sesleri'}">
                <option value="Achernar" ${voiceLiveName==='Achernar'?'selected':''}>Achernar (Yumuşak)</option>
                <option value="Achird" ${voiceLiveName==='Achird'?'selected':''}>Achird (Samimi)</option>
                <option value="Algenib" ${voiceLiveName==='Algenib'?'selected':''}>Algenib (Pürüzlü / Tok)</option>
                <option value="Algieba" ${voiceLiveName==='Algieba'?'selected':''}>Algieba (Akıcı)</option>
                <option value="Alnilam" ${voiceLiveName==='Alnilam'?'selected':''}>Alnilam (Kararlı)</option>
                <option value="Autonoe" ${voiceLiveName==='Autonoe'?'selected':''}>Autonoe (Parlak)</option>
                <option value="Callirrhoe" ${voiceLiveName==='Callirrhoe'?'selected':''}>Callirrhoe (Rahat)</option>
                <option value="Despina" ${voiceLiveName==='Despina'?'selected':''}>Despina (Yumuşak)</option>
                <option value="Enceladus" ${voiceLiveName==='Enceladus'?'selected':''}>Enceladus (Nefesli / Sıcak)</option>
                <option value="Erinome" ${voiceLiveName==='Erinome'?'selected':''}>Erinome (Net)</option>
                <option value="Gacrux" ${voiceLiveName==='Gacrux'?'selected':''}>Gacrux (Olgun)</option>
                <option value="Iapetus" ${voiceLiveName==='Iapetus'?'selected':''}>Iapetus (Net)</option>
                <option value="Laomedeia" ${voiceLiveName==='Laomedeia'?'selected':''}>Laomedeia (Canlı)</option>
                <option value="Pulcherrima" ${voiceLiveName==='Pulcherrima'?'selected':''}>Pulcherrima (Doğrudan)</option>
                <option value="Rasalgethi" ${voiceLiveName==='Rasalgethi'?'selected':''}>Rasalgethi (Bilgilendirici)</option>
                <option value="Sadachbia" ${voiceLiveName==='Sadachbia'?'selected':''}>Sadachbia (Enerjik)</option>
                <option value="Sadaltager" ${voiceLiveName==='Sadaltager'?'selected':''}>Sadaltager (Bilgili)</option>
                <option value="Schedar" ${voiceLiveName==='Schedar'?'selected':''}>Schedar (Dengeli)</option>
                <option value="Sulafat" ${voiceLiveName==='Sulafat'?'selected':''}>Sulafat (Sıcak)</option>
                <option value="Umbriel" ${voiceLiveName==='Umbriel'?'selected':''}>Umbriel (Rahat)</option>
                <option value="Vindemiatrix" ${voiceLiveName==='Vindemiatrix'?'selected':''}>Vindemiatrix (Nazik)</option>
                <option value="Zubenelgenubi" ${voiceLiveName==='Zubenelgenubi'?'selected':''}>Zubenelgenubi (Gündelik)</option>
              </optgroup>
            </select>
          </div>` : `
          <div class="hud-voice-row">
            <label>${en ? 'Voice Persona (TTS)' : 'Konuşan Kişi / Ses (TTS)'}</label>
            <select onchange="setVoiceEngine(this.value)">
              <option value="auto" ${voiceTtsEngine==='auto'?'selected':''}>${en?'Auto (Emel Neural · Natural)':'Otomatik (Emel · Doğal TR)'}</option>
              <option value="edge-emel" ${voiceTtsEngine==='edge-emel'?'selected':''}>Emel (Kadın · Doğal TR)</option>
              <option value="edge-ahmet" ${voiceTtsEngine==='edge-ahmet'?'selected':''}>Ahmet (Erkek · Doğal TR)</option>
              <option value="edge-ava" ${voiceTtsEngine==='edge-ava'?'selected':''}>Ava (Kadın · Çok Dilli Yumuşak)</option>
              <option value="edge-andrew" ${voiceTtsEngine==='edge-andrew'?'selected':''}>Andrew (Erkek · Çok Dilli Sakin)</option>
              <option value="edge-emma" ${voiceTtsEngine==='edge-emma'?'selected':''}>Emma (Kadın · Çok Dilli Enerjik)</option>
              <option value="edge-brian" ${voiceTtsEngine==='edge-brian'?'selected':''}>Brian (Erkek · Çok Dilli Derin)</option>
              <option value="piper" ${voiceTtsEngine==='piper'?'selected':''}>Piper Yerel (Offline Yedek)</option>
              <option value="browser" ${voiceTtsEngine==='browser'?'selected':''}>${en?'Browser':'Tarayıcı'}</option>
            </select>
          </div>
          <div class="hud-voice-row">
            <label>${en ? 'Speech Recognition (STT)' : 'Konuşma Tanıma (STT)'}</label>
            <select onchange="setVoiceSttModel(this.value)">
              <option value="small" ${voiceSttModel==='small'?'selected':''}>Whisper Small (${en?'Accurate TR':'Doğru TR'})</option>
              <option value="base" ${voiceSttModel==='base'?'selected':''}>Whisper Base (${en?'Fast':'Hızlı'})</option>
            </select>
          </div>`}
          <div class="hud-voice-row">
            <label>${en ? 'Listening Pace (VAD)' : 'Dinleme Hızı (VAD)'}</label>
            <select onchange="setVoiceVadMode(this.value)">
              <option value="fast" ${voiceVadMode==='fast'?'selected':''}>${en?'Fast':'Hızlı'} (650ms)</option>
              <option value="balanced" ${voiceVadMode==='balanced'?'selected':''}>${en?'Balanced':'Dengeli'} (850ms)</option>
              <option value="relaxed" ${voiceVadMode==='relaxed'?'selected':''}>${en?'Relaxed':'Rahat'} (1250ms)</option>
            </select>
          </div>
          <div class="hud-voice-actions">
            <button type="button" class="hud-voice-act-btn ${voiceTtsEnabled?'active':''}" onclick="toggleVoiceTts()">
              ${voiceTtsEnabled ? (en ? '🔊 Reply ON' : '🔊 Yanıt Açık') : (en ? '🔇 Reply OFF' : '🔇 Yanıt Kapalı')}
            </button>
            <button type="button" class="hud-voice-act-btn" onclick="testVoicePlayback()">
              ${en ? 'Test' : 'Sesi Test Et'}
            </button>
          </div>
        `;
      }
    }

    function toggleHudVoiceMenu(e) {
      if (e) e.stopPropagation();
      const wrap = document.getElementById('hudVoiceWrap');
      if (!wrap) return;
      const willOpen = !wrap.classList.contains('open');
      if (willOpen) syncHudVoiceUI();
      wrap.classList.toggle('open', willOpen);
    }

    function closeHudVoiceMenu() {
      const wrap = document.getElementById('hudVoiceWrap');
      if (wrap) wrap.classList.remove('open');
    }

    document.addEventListener('click', (e) => {
      const wrap = document.getElementById('hudVoiceWrap');
      if (wrap && wrap.classList.contains('open') && !wrap.contains(e.target)) {
        wrap.classList.remove('open');
      }
    });

    window.addEventListener('beforeunload', () => { _voicePauseRec(); stopMetaNovaSpeech(); });

    setTimeout(() => {
      _voiceUpdateUi(voiceContinuousOn ? 'listening' : 'idle');
      syncHudVoiceUI();
      if (voiceContinuousOn) _voiceStartRecIfIdle();
    }, 900);
