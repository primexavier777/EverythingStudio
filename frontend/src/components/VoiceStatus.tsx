import React from 'react';

export type VoicePhase = 'idle' | 'listening' | 'hearing' | 'transcribing' | 'thinking' | 'speaking';

interface Props {
  phase: VoicePhase;
}

const LABELS: Record<VoicePhase, string> = {
  idle: 'Mikrofon kapalı',
  listening: '🎙️ Dinliyor...',
  hearing: '🎙️ Konuşman algılandı...',
  transcribing: '⏳ Yazıya çevriliyor...',
  thinking: '🧠 MetaNova düşünüyor...',
  speaking: '🔊 MetaNova konuşuyor...',
};

export const VoiceStatus: React.FC<Props> = ({ phase }) => {
  if (phase === 'idle') return null;
  return (
    <span className={`es-voice-pill phase-${phase}`}>
      {LABELS[phase]}
    </span>
  );
};
