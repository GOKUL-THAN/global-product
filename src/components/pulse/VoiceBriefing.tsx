'use client';

import { useEffect, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';

/** Reads a briefing aloud with the browser's own speech engine; nothing is sent anywhere. */
export default function VoiceBriefing({ text, label = 'Play voice briefing' }: { text: string; label?: string }) {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setSupported('speechSynthesis' in window);
    return () => window.speechSynthesis?.cancel();
  }, []);

  if (!supported) return null;

  const toggle = () => {
    window.speechSynthesis.cancel();
    if (speaking) return setSpeaking(false);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  };

  return (
    <button type="button" onClick={toggle} aria-pressed={speaking} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-cyan-300/40 bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/20">
      {speaking ? <Square className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
      {speaking ? 'Stop' : label}
    </button>
  );
}
