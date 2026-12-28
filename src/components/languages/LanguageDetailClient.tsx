'use client';

import { T } from '@/components/site/SiteText';
import { useState } from 'react';
import Link from 'next/link';
import { useSpeech } from './useSpeech';
import type { LanguageProfile } from '@/data/languages';
import { Volume2, CheckCircle2, BookOpen, MessageCircle, Award, ArrowRight, Clock, Users } from 'lucide-react';

export default function LanguageDetailClient({ profile }: { profile: LanguageProfile }) {
  const [selectedCode, setSelectedCode] = useState(profile.tracks[0]?.code || '');
  const [completedModules, setCompletedModules] = useState<Record<string, boolean>>({});
  const [pickedQuiz, setPickedQuiz] = useState<Record<number, number>>({});

  const activeTrack = profile.tracks.find((t) => t.code === selectedCode) || profile.tracks[0];

  const { speak, notice } = useSpeech();

  const toggleModule = (key: string) => {
    setCompletedModules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const totalTrackMods = activeTrack?.modules.length || 1;
  const doneTrackMods = activeTrack
    ? activeTrack.modules.filter((m) => completedModules[`${activeTrack.code}:${m.title}`]).length
    : 0;

  return (
    <div className="container-wide py-10 space-y-10">
      {notice}
      {/* Summary Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-xs text-slate-500 mb-1 flex items-center gap-1"><Users className="w-3.5 h-3.5 text-brand-600" />{' '}<T>Eligibility</T></p>
          <p className="text-xs font-semibold text-slate-900"><T>{profile.eligibility}</T></p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500 mb-1 flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-brand-600" />{' '}<T>Schedule</T></p>
          <p className="text-xs font-semibold text-slate-900"><T>{profile.scheduleSummary}</T></p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500 mb-1"><T>Age Groups &amp; Delivery</T></p>
          <p className="text-xs font-semibold text-slate-900"><T>{profile.ageGroups}</T> · <T>{profile.formats}</T></p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500 mb-1"><T>Fee Guidance</T></p>
          <p className="text-xs font-semibold text-slate-900"><T>{profile.feeNote}</T></p>
        </div>
      </div>

      {/* Official Accreditation & Exam Distinction Notice */}
      {profile.officialExamBody && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-bold text-amber-950 text-sm flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-700" />
              <T>Academy Coaching vs Official</T>{' '}<T>{profile.officialExamBody.examName}</T>
            </h2>
            <span className="text-[11px] font-mono text-amber-800">
              <T>Verified</T>{' '}<T>{profile.officialExamBody.lastVerified}</T> · <T>{profile.officialExamBody.organiser}</T>
            </span>
          </div>
          <p className="text-xs text-amber-900 leading-relaxed"><T>{profile.officialExamBody.accreditationNotice}</T></p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {profile.officialExamBody.levelsCovered.map((lvl) => (
              <span key={lvl} className="px-2.5 py-0.5 rounded-full bg-white border border-amber-200 text-[11px] font-semibold text-amber-900">
                <T>{lvl}</T>
              </span>
            ))}
            <a
              href={profile.officialExamBody.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-amber-950 underline ml-auto"
            >
              <T>Official Exam Portal →</T>
            </a>
          </div>
        </div>
      )}

      {/* Level Selector + Curriculum Modules */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-display font-bold text-slate-900"><T>Structured Learning Pathways</T></h2>
            <p className="text-sm text-slate-500"><T>Select a level to inspect modules, grammar, reading, writing, listening &amp; assessment scope.</T></p>
          </div>
          <div className="flex flex-wrap gap-2">
            {profile.tracks.map((t) => (
              <button
                key={t.code}
                type="button"
                onClick={() => setSelectedCode(t.code)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
                  activeTrack?.code === t.code
                    ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300'
                }`}
              >
                <T>{t.academyStage}</T> (<T>{t.code}</T>)
              </button>
            ))}
          </div>
        </div>

        {activeTrack && (
          <div className="card p-6 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[11px] font-bold">
                  <T>{activeTrack.academyStage}</T> · <T>{activeTrack.duration}</T>
                </span>
                <h3 className="text-xl font-display font-bold text-slate-900 mt-2"><T>{activeTrack.title}</T></h3>
                <p className="text-xs text-slate-500 mt-1"><T>{activeTrack.targetAudience}</T></p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500"><T>Checklist Progress</T></p>
                <p className="text-sm font-bold text-brand-700">
                  {doneTrackMods} / {totalTrackMods}{' '}<T>modules checked</T>
                </p>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2"><T>Learning Objectives</T></h4>
              <ul className="grid sm:grid-cols-2 gap-2">
                {activeTrack.objectives.map((obj) => (
                  <li key={obj} className="flex items-start gap-2 text-sm text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><T>{obj}</T></span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-4">
              {activeTrack.modules.map((mod) => {
                const key = `${activeTrack.code}:${mod.title}`;
                const checked = Boolean(completedModules[key]);
                return (
                  <div key={mod.title} className="rounded-xl border border-slate-200 bg-slate-50/60 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display font-bold text-slate-900 flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-brand-600" />
                        <T>{mod.title}</T>
                      </h4>
                      <button
                        type="button"
                        onClick={() => toggleModule(key)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                          checked
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-brand-300'
                        }`}
                      >
                        <T>{checked ? 'Completed ✓' : 'Mark Practised'}</T>
                      </button>
                    </div>
                    <div className="grid md:grid-cols-2 gap-3 text-xs text-slate-700">
                      <p><strong><T>Grammar:</T></strong> <T>{mod.grammar}</T></p>
                      <p><strong><T>Vocabulary:</T></strong> <T>{mod.vocabularyTarget}</T></p>
                      <p><strong><T>Reading Exercise:</T></strong> <T>{mod.readingExercise}</T></p>
                      <p><strong><T>Writing Exercise:</T></strong> <T>{mod.writingExercise}</T></p>
                      <p className="md:col-span-2"><strong><T>Listening &amp; Speaking:</T></strong> <T>{mod.listeningSpeaking}</T></p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-900">
              <strong><T>Assessment &amp; Completion:</T></strong> <T>{activeTrack.assessment}</T>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Practice: Vocabulary, Conversation & Quick Quiz */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="card p-6 space-y-3">
          <h3 className="font-display font-bold text-slate-900"><T>Audio Vocabulary</T></h3>
          {profile.vocabulary.map((v) => (
            <div key={v.word} className="rounded-xl bg-slate-50 border border-slate-100 p-3 flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-sm text-slate-900"><T>{v.word}</T></p>
                <p className="text-[11px] font-mono text-slate-500">[<T>{v.pronunciation}</T>]</p>
                <p className="text-xs text-slate-700 mt-1"><T>{v.meaning}</T></p>
              </div>
              <button
                type="button"
                onClick={() => speak(v.word, profile.speechLang, v.pronunciation)}
                aria-label={`Pronounce ${v.word}`}
                className="p-2 rounded-lg bg-white border border-slate-200 text-brand-700 hover:bg-brand-50 shrink-0"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="card p-6 space-y-3">
          <h3 className="font-display font-bold text-slate-900 flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-brand-600" />{' '}<T>Dialogue Practice</T>
          </h3>
          {profile.conversation.map((c, i) => (
            <div key={i} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-brand-700"><T>{c.speaker}</T></span>
                <button type="button" onClick={() => speak(c.line, profile.speechLang)} className="text-xs text-brand-600 inline-flex items-center gap-1 hover:underline">
                  <Volume2 className="w-3.5 h-3.5" />{' '}<T>Play</T>
                </button>
              </div>
              <p className="text-sm font-medium text-slate-900 mt-1"><T>{c.line}</T></p>
              <p className="text-xs text-slate-500 mt-1"><T>{c.translation}</T></p>
            </div>
          ))}
        </div>

        <div className="card p-6 space-y-3">
          <h3 className="font-display font-bold text-slate-900"><T>Quick Check Assessment</T></h3>
          {profile.quiz.map((q, qIdx) => {
            const picked = pickedQuiz[qIdx];
            return (
              <div key={qIdx} className="space-y-2">
                <p className="text-xs font-semibold text-slate-800"><T>{q.prompt}</T></p>
                <div className="space-y-1.5">
                  {q.options.map((opt, oIdx) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setPickedQuiz((prev) => ({ ...prev, [qIdx]: oIdx }))}
                      className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition ${
                        picked === undefined
                          ? 'bg-white border-slate-200 hover:border-brand-300'
                          : oIdx === q.correctIndex
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                          : picked === oIdx
                          ? 'bg-red-50 border-red-400 text-red-800'
                          : 'bg-white border-slate-100 text-slate-500'
                      }`}
                    >
                      <T>{opt}</T>
                    </button>
                  ))}
                </div>
                {picked !== undefined && (
                  <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <T>{q.explanation}</T>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Admission CTA */}
      <div className="card p-6 bg-brand-700 text-white flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-display font-bold text-xl"><T>Ready to join</T>{' '}<T>{profile.name}</T>{' '}<T>classes?</T></h3>
          <p className="text-sm text-white/80 mt-1"><T>Book a placement &amp; demo session online or at Perumbakkam, Chennai.</T></p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/admissions" className="bg-white text-slate-900 px-5 py-2.5 rounded-xl font-bold text-sm inline-flex items-center gap-2 hover:bg-slate-50">
            <T>Enquire / Enrol</T>{' '}<ArrowRight className="w-4 h-4" />
          </Link>
          <Link href="/languages" className="border border-white/30 text-white px-5 py-2.5 rounded-xl font-semibold text-sm hover:bg-white/10">
            <T>All Languages</T>
          </Link>
        </div>
      </div>
    </div>
  );
}
