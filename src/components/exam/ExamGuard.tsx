'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Props {
  candidate: string;
  violations: number;
  maxViolations: number;
  autoSubmit: boolean;
  onViolation: (type: string) => void;
  paused: boolean;
  children: ReactNode;
}

/**
 * Covers the portal with the exam, blocks copying and printing, and reports leaving the screen.
 * A browser cannot stop a second device or a camera; the watermark makes leaked pictures traceable.
 */
export default function ExamGuard({ candidate, violations, maxViolations, autoSubmit, onViolation, paused, children }: Props) {
  const [away, setAway] = useState(false);
  const [fullscreenLost, setFullscreenLost] = useState(false);
  const [warning, setWarning] = useState(false);
  const report = useRef(onViolation);
  report.current = paused ? () => {} : onViolation;

  useEffect(() => {
    const violate = (type: string) => {
      setWarning(true);
      report.current(type);
    };
    const block = (e: Event) => {
      e.preventDefault();
      report.current(e.type === 'contextmenu' ? 'RIGHT_CLICK' : 'COPY_PASTE');
    };
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(key)) || key === 'f12' || ((e.ctrlKey || e.metaKey) && ['a', 'c', 'v', 'x', 'p', 's', 'u', 'f'].includes(key))) {
        e.preventDefault();
        if (e.type === 'keydown') report.current('BLOCKED_KEY');
      }
      if (key === 'printscreen') {
        navigator.clipboard?.writeText('').catch(() => {});
        violate('PRINT_SCREEN');
      }
    };
    const onVisibility = () => {
      if (document.hidden) violate('LEFT_TAB');
    };
    const onBlur = () => {
      // Focus moving into an attached PDF also blurs the window; that is not leaving.
      setTimeout(() => {
        if (!document.hasFocus()) {
          setAway(true);
          violate('LEFT_WINDOW');
        }
      }, 200);
    };
    const onFocus = () => setAway(false);
    const onFullscreen = () => {
      const lost = !document.fullscreenElement;
      setFullscreenLost(lost);
      if (lost) violate('LEFT_FULLSCREEN');
    };
    // The back button stays on the exam and counts as leaving it.
    window.history.pushState(window.history.state, '');
    const onBack = () => {
      window.history.pushState(window.history.state, '');
      violate('LEFT_WINDOW');
    };
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();

    const blocked = ['copy', 'cut', 'paste', 'contextmenu', 'dragstart', 'drop'];
    blocked.forEach((name) => document.addEventListener(name, block));
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKey);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreen);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('popstate', onBack);
    setFullscreenLost(Boolean(document.documentElement.requestFullscreen) && !document.fullscreenElement);
    return () => {
      blocked.forEach((name) => document.removeEventListener(name, block));
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKey);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreen);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('popstate', onBack);
    };
  }, []);

  const mark = `${candidate}   `.repeat(4);

  return (
    <div className="exam-secure fixed inset-0 z-[100] overflow-y-auto bg-slate-50 p-3 sm:p-6 select-none">
      <div className={`mx-auto max-w-6xl space-y-3 ${away || fullscreenLost ? 'blur-md pointer-events-none' : ''}`}>
        {violations > 0 && (
          <p className="rounded-xl bg-red-50 border border-red-200 px-4 py-2 text-xs font-semibold text-red-700">
            Violations recorded: {violations} of {maxViolations}
          </p>
        )}
        {children}
      </div>

      <div aria-hidden className="fixed inset-0 z-[110] pointer-events-none overflow-hidden opacity-[0.07]">
        <div className="absolute -inset-1/4 -rotate-[24deg] text-slate-900 text-sm font-semibold leading-[5rem] whitespace-pre">
          {Array.from({ length: 24 }, (_, i) => <div key={i}>{mark}</div>)}
        </div>
      </div>

      {(warning || away || fullscreenLost) && (
        <div role="alertdialog" aria-label="Exam warning" className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-900/70 p-4">
          <div className="card p-6 max-w-sm w-full space-y-3 text-center">
            <p className="font-bold text-red-700">{warning ? 'Warning: you left the exam screen' : 'Full screen is required'}</p>
            <p className="text-sm text-gray-700">
              {warning
                ? `This is recorded${autoSubmit ? `. At ${maxViolations} violations the test is submitted automatically` : ' and flagged for your teacher'} (${violations} so far).`
                : 'Return to full screen to continue the test.'}
            </p>
            <button
              type="button"
              className="btn-primary px-5 py-2 text-xs"
              onClick={() => {
                if (!document.fullscreenElement) {
                  document.documentElement.requestFullscreen?.().catch(() => {});
                  // Some browsers ignore the request without any error; never leave the student locked out.
                  setTimeout(() => setFullscreenLost(false), 1000);
                }
                setWarning(false);
                setAway(false);
              }}
            >
              Return to the exam
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
