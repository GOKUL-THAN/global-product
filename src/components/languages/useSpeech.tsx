'use client';

import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';

const NAMES: Record<string, string> = { en: 'English', ta: 'Tamil', ja: 'Japanese', de: 'German', fr: 'French' };
const HELP = 'Microsoft Edge includes this voice. In other browsers, add it in your device’s speech settings.';

/** Voices load after the page in most browsers. */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  if (synth.getVoices().length) return Promise.resolve(synth.getVoices());
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener('voiceschanged', done);
      resolve(synth.getVoices());
    };
    synth.addEventListener('voiceschanged', done);
    setTimeout(done, 1500);
  });
}

/**
 * Text-to-speech that never fails silently. A device without a voice for the language
 * "speaks" nothing, so it reads the romanised form in an English voice and says why.
 */
export function useSpeech() {
  const [message, setMessage] = useState('');

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const speak = useCallback(async (text: string, lang: string, romanised?: string) => {
    if (!('speechSynthesis' in window)) {
      setMessage('This browser cannot play speech. Try Chrome or Edge.');
      return;
    }
    setMessage('');
    const voices = await loadVoices();
    const primary = lang.split('-')[0].toLowerCase();
    const matching = (code: string) =>
      voices.find((v) => v.lang.replace('_', '-').toLowerCase() === code.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(code.split('-')[0].toLowerCase()));

    let voice = matching(lang);
    let words = text;
    let spokenLang = lang;
    // An empty list means the browser does not report its voices; let it choose by language.
    if (!voice && voices.length) {
      const name = NAMES[primary] ?? lang;
      // German and French use Latin letters, so an English voice can still attempt them.
      const fallback = romanised?.toLowerCase().replace(/-/g, '') ?? (/^[\u0020-\u024F\u2018-\u201D]+$/.test(text) ? text : '');
      if (!fallback) {
        setMessage(`Your device has no ${name} voice, so this line cannot be played. ${HELP}`);
        return;
      }
      words = fallback;
      voice = matching('en-IN') ?? voices[0];
      spokenLang = voice.lang;
      setMessage(`Your device has no ${name} voice. Playing an approximate English reading. ${HELP}`);
    }

    const synth = window.speechSynthesis;
    synth.cancel();
    synth.resume(); // Chrome can be left paused after the tab was in the background.
    const utterance = new SpeechSynthesisUtterance(words);
    if (voice) utterance.voice = voice;
    utterance.lang = spokenLang;
    utterance.rate = 0.9;
    utterance.onerror = (event) => {
      if (event.error !== 'interrupted' && event.error !== 'canceled') {
        setMessage('The audio could not be played. Check your sound settings and try again.');
      }
    };
    synth.speak(utterance);
  }, []);

  const notice = message ? (
    <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-lg items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg">
      <span className="flex-1">{message}</span>
      <button type="button" onClick={() => setMessage('')} aria-label="Dismiss message" className="p-1">
        <X className="h-4 w-4" />
      </button>
    </div>
  ) : null;

  return { speak, notice };
}
