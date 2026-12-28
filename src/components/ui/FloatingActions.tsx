'use client';

import { T } from '@/components/site/SiteText';
import { useSelectedLayoutSegment } from 'next/navigation';
import { useState, useEffect, useCallback, useRef, type FormEvent } from 'react';
import {
  Bot, MessageCircle, Mail, X, ChevronUp, Send, Loader2,
  MapPin, ExternalLink, Phone,
} from 'lucide-react';
import { PhoneLink, EmailLink, WhatsAppLink, AddressText, CityText, MapLink } from '@/components/site/SiteContact';

interface ChatMessage {
  role: 'assistant' | 'user';
  content: string;
}

interface WebsiteSearchResult {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  href: string;
}

const SEARCH_STOP_WORDS = new Set([
  'a','about','an','and','are','can','do','does','for','from','how',
  'i','in','is','it','me','my','of','on','or','our','please','tell',
  'the','there','to','us','we','what','when','where','which','who',
  'with','you','your',
]);

function getSearchTerms(question: string): string[] {
  return Array.from(new Set(
    (question.toLowerCase().match(/[a-z0-9]+/g) || [])
      .filter((t) => t.length > 1 && !SEARCH_STOP_WORDS.has(t)),
  )).slice(0, 3);
}

type Panel = 'chat' | 'location' | null;

export default function FloatingActions() {
  // No visitor chat or contact buttons inside the admin site.
  const segment = useSelectedLayoutSegment();
  return segment === 'admin' ? null : <VisitorActions />;
}

function VisitorActions() {
  const [isOpen, setIsOpen]       = useState(false);
  const [activePanel, setPanel]   = useState<Panel>(null);
  const [showScrollTop, setShow]  = useState(false);
  const [messages, setMessages]   = useState<ChatMessage[]>([
    { role: 'assistant', content: 'Hi! I\'m the GMA assistant. Ask me about our programmes, fees, admissions, boards, JEE/NEET batches, or anything else about the academy.' },
  ]);
  const [prompt, setPrompt]       = useState('');
  const [chatError, setChatError] = useState('');
  const [chatLoading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 400);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, chatLoading]);

  const scrollToTop = useCallback(() => window.scrollTo({ top: 0, behavior: 'smooth' }), []);

  const openPanel = (p: Panel) => {
    setPanel((prev) => (prev === p ? null : p));
    setIsOpen(false);
  };

  const closeAll = () => { setIsOpen(false); setPanel(null); };

  const askAssistant = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const question = prompt.trim();
    if (question.length < 3 || chatLoading) return;

    setMessages((m) => [...m, { role: 'user', content: question }]);
    setPrompt('');
    setChatError('');
    setLoading(true);

    try {
      let websiteContext: WebsiteSearchResult[] = [];
      try {
        const terms = getSearchTerms(question);
        if (terms.length > 0) {
          const r = await fetch(`/api/search?q=${encodeURIComponent(terms.join(' '))}&match=any`);
          if (r.ok) {
            const d = await r.json() as { results?: WebsiteSearchResult[] };
            websiteContext = (d.results || []).slice(0, 8);
          }
        }
      } catch { /* search unavailable — continue */ }

      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'WEBSITE', prompt: question, websiteContext }),
      });
      const data = await res.json() as { answer?: string; error?: string };
      if (!res.ok || !data.answer) {
        setChatError(data.error || 'Unable to get an answer right now. Please try again.');
        return;
      }
      setMessages((m) => [...m, { role: 'assistant', content: data.answer! }]);
    } catch {
      setChatError('Could not connect to the assistant. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const SUGGESTIONS = [
    'What are the JEE batch fees?',
    'How do I enrol my child?',
    'Do you teach NEET Biology?',
    'What boards do you cover?',
    'Is online learning available?',
  ];

  return (
    <>
      {/* ── LOCATION PANEL ─────────────────────────────────── */}
      {activePanel === 'location' && (
        <div className="fixed bottom-36 right-4 z-[60] w-[min(20rem,calc(100vw-2rem))] animate-fade-in">
          <div className="rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            {/* Map placeholder with gradient */}
            <div className="relative h-32 bg-gradient-to-br from-teal-100 via-sky-100 to-blue-100 flex items-center justify-center">
              <div className="absolute inset-0 opacity-20"
                style={{ backgroundImage: 'repeating-linear-gradient(0deg,transparent,transparent 20px,rgba(0,0,0,.04) 20px,rgba(0,0,0,.04) 21px),repeating-linear-gradient(90deg,transparent,transparent 20px,rgba(0,0,0,.04) 20px,rgba(0,0,0,.04) 21px)' }} />
              <div className="relative flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-brand-700 flex items-center justify-center shadow-lg mb-1">
                  <MapPin className="w-5 h-5 text-white fill-white/30" />
                </div>
                <div className="w-3 h-1.5 bg-brand-700/30 rounded-full blur-sm" />
              </div>
            </div>
            {/* Info */}
            <div className="p-4 text-center">
              <p className="font-display font-black text-slate-900 text-base"><CityText /></p>
              <p className="text-xs text-slate-500 mt-0.5 mb-3"><AddressText /></p>
              <div className="flex gap-2">
                <MapLink
                  className="flex-1 flex items-center justify-center gap-1.5 bg-brand-700 text-white text-xs font-bold px-3 py-2.5 rounded-xl hover:bg-brand-800 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />{' '}<T>Open in Maps</T>
                </MapLink>
                <PhoneLink className="flex-1 flex items-center justify-center gap-1.5 border border-slate-200 text-slate-700 text-xs font-bold px-3 py-2.5 rounded-xl hover:bg-slate-50 transition"
                >
                  <Phone className="w-3.5 h-3.5" />{' '}<T>Call Us</T>
                </PhoneLink>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── AI CHAT PANEL ───────────────────────────────────── */}
      {activePanel === 'chat' && (
        <section
          className="fixed bottom-36 right-4 z-[60] flex max-h-[min(34rem,calc(100vh-11rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl animate-fade-in"
          aria-label="GMA AI Assistant"
        >
          {/* Header */}
          <header className="shrink-0 flex items-center justify-between px-4 py-3.5"
            style={{ background: 'linear-gradient(135deg, #050c26 0%, #0d5c9e 100%)' }}>
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="w-9 h-9 rounded-xl bg-purple-600 flex items-center justify-center shadow-lg">
                  <Bot className="h-5 w-5 text-white" />
                </div>
                <span className="absolute -top-1.5 -right-1.5 bg-amber-400 text-slate-900 text-[9px] font-black px-1.5 py-0.5 rounded-full leading-none"><T>AI</T></span>
              </div>
              <div>
                <p className="text-sm font-bold text-white leading-tight"><T>GMA Assistant</T></p>
                <p className="text-[11px] text-white/60"><T>Ask anything about the academy</T></p>
              </div>
            </div>
            <button onClick={() => setPanel(null)} className="p-1.5 rounded-lg hover:bg-white/10 transition" aria-label="Close">
              <X className="h-4 w-4 text-white/80" />
            </button>
          </header>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto space-y-3 p-3 bg-slate-50/80">
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && (
                  <div className="w-6 h-6 rounded-lg bg-purple-100 flex items-center justify-center mr-2 mt-0.5 shrink-0">
                    <Bot className="w-3.5 h-3.5 text-purple-600" />
                  </div>
                )}
                <div className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-brand-700 text-white rounded-br-sm'
                    : 'bg-white border border-slate-200 text-slate-700 rounded-bl-sm shadow-xs'
                }`}>
                  <T>{msg.content}</T>
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="flex items-center gap-2 pl-8">
                <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-3.5 py-2.5 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick suggestions (shown only when just 1 message) */}
          {messages.length === 1 && (
            <div className="shrink-0 px-3 pb-2 bg-slate-50/80">
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide mb-1.5 px-1"><T>Quick questions</T></p>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setPrompt(s)}
                    className="text-xs bg-white border border-slate-200 text-slate-600 px-2.5 py-1 rounded-full hover:border-brand-300 hover:text-brand-700 transition"
                  >
                    <T>{s}</T>
                  </button>
                ))}
              </div>
            </div>
          )}

          {chatError && (
            <p role="alert" className="shrink-0 border-t border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <T>{chatError}</T>
            </p>
          )}

          {/* Input */}
          <form onSubmit={askAssistant} className="shrink-0 flex items-center gap-2 border-t border-slate-200 bg-white p-3">
            <label htmlFor="ai-chat-input" className="sr-only"><T>Ask a question</T></label>
            <input
              id="ai-chat-input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={1500}
              minLength={3}
              required
              placeholder="Ask about courses, fees, admissions…"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:bg-white focus:outline-none transition"
            />
            <button
              type="submit"
              disabled={chatLoading || prompt.trim().length < 3}
              aria-label="Send"
              className="shrink-0 flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white hover:bg-brand-800 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              {chatLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
        </section>
      )}

      {/* ── FAB STACK ───────────────────────────────────────── */}
      <div className="fixed right-4 bottom-20 z-50 flex flex-col items-center gap-3 sm:bottom-6">

        {/* Expandable sub-buttons */}
        <div className={`flex flex-col items-center gap-3 transition-all duration-300 ${
          isOpen ? 'translate-y-0 opacity-100 pointer-events-auto' : 'pointer-events-none translate-y-6 opacity-0'
        }`} aria-hidden={!isOpen}>

          {/* AI Chat */}
          <button
            type="button"
            onClick={() => openPanel('chat')}
            aria-label="Open AI assistant"
            title="Ask our AI assistant"
            tabIndex={isOpen ? 0 : -1}
            className="relative flex h-12 w-12 items-center justify-center rounded-full shadow-xl shadow-purple-900/30 transition-transform hover:scale-110 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #7c3aed, #9333ea)' }}
          >
            <Bot className="h-6 w-6 text-white" />
            <span className="absolute -right-1 -top-1.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-slate-900 leading-none"><T>AI</T></span>
          </button>

          {/* WhatsApp */}
          <WhatsAppLink target="_blank"
            rel="noopener noreferrer"
            aria-label="WhatsApp us"
            title="WhatsApp"
            tabIndex={isOpen ? 0 : -1}
            className="flex h-12 w-12 items-center justify-center rounded-full shadow-xl shadow-green-900/25 transition-transform hover:scale-110 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #25d366, #128c7e)' }}
          >
            <MessageCircle className="h-6 w-6 text-white" />
          </WhatsAppLink>

          {/* Email */}
          <EmailLink aria-label="Email us"
            title="Email"
            tabIndex={isOpen ? 0 : -1}
            className="flex h-12 w-12 items-center justify-center rounded-full shadow-xl shadow-orange-900/25 transition-transform hover:scale-110 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}
          >
            <Mail className="h-6 w-6 text-white" />
          </EmailLink>

          {/* Location */}
          <button
            type="button"
            onClick={() => openPanel('location')}
            aria-label="View location"
            title="Our location"
            tabIndex={isOpen ? 0 : -1}
            className="flex h-12 w-12 items-center justify-center rounded-full shadow-xl shadow-teal-900/25 transition-transform hover:scale-110 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #0e7490, #0f4c5c)' }}
          >
            <MapPin className="h-6 w-6 text-white" />
          </button>
        </div>

        {/* Main toggle button */}
        <button
          type="button"
          onClick={() => { setIsOpen((p) => !p); setPanel(null); }}
          aria-label={isOpen ? 'Close quick actions' : 'Open quick actions'}
          aria-expanded={isOpen}
          className="flex h-14 w-14 items-center justify-center rounded-full shadow-2xl transition-all duration-300 hover:scale-110 active:scale-95"
          style={{
            background: isOpen
              ? 'linear-gradient(135deg, #ef4444, #dc2626)'
              : 'linear-gradient(135deg, #0d5c9e, #050c26)',
            boxShadow: isOpen
              ? '0 12px 32px -8px rgba(239,68,68,0.5)'
              : '0 12px 32px -8px rgba(5,12,38,0.5)',
          }}
        >
          <div className={`transition-transform duration-300 ${isOpen ? 'rotate-45' : 'rotate-0'}`}>
            {isOpen ? <X className="h-6 w-6 text-white" /> : <MessageCircle className="h-6 w-6 text-white" />}
          </div>
        </button>
      </div>

      {/* Scroll to top */}
      <button
        type="button"
        onClick={scrollToTop}
        aria-label="Scroll to top"
        className={`fixed right-4 bottom-6 z-40 flex h-10 w-10 items-center justify-center rounded-full shadow-lg transition-all duration-300 hover:scale-110 active:scale-95 sm:bottom-20 ${
          showScrollTop ? 'translate-y-0 opacity-100 pointer-events-auto' : 'pointer-events-none translate-y-4 opacity-0'
        }`}
        style={{ background: 'linear-gradient(135deg, #0e7490, #0f4c5c)' }}
      >
        <ChevronUp className="h-5 w-5 text-white" />
      </button>

      {/* Backdrop */}
      {(isOpen || activePanel !== null) && (
        <div className="fixed inset-0 z-40" onClick={closeAll} aria-hidden="true" />
      )}
    </>
  );
}
