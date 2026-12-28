'use client';

import { T } from '@/components/site/SiteText';
import { useState } from 'react';
import Link from 'next/link';
import { useSpeech } from './useSpeech';
import { getLanguageRegion } from '@/data/language-regions';
import { Volume2, CheckCircle2, BookOpen, MessageCircle, Award, ArrowRight } from 'lucide-react';

interface VocabItem {
  word: string;
  pronunciation: string;
  meaning: string;
  example: string;
}

interface QuizQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface LanguageData {
  slug: string;
  name: string;
  nativeLabel: string;
  speechLang: string;
  levels: ('Beginner' | 'Intermediate' | 'Advanced')[];
  grammarFocus: Record<'Beginner' | 'Intermediate' | 'Advanced', string[]>;
  vocabulary: VocabItem[];
  conversation: { speaker: string; line: string; translation: string }[];
  quiz: QuizQuestion[];
}

const allLanguages: LanguageData[] = [
  {
    slug: 'english',
    name: 'English',
    nativeLabel: 'English (Academic & Fluency)',
    speechLang: 'en-IN',
    levels: ['Beginner', 'Intermediate', 'Advanced'],
    grammarFocus: {
      Beginner: ['Parts of speech & tenses', 'Subject-verb agreement', 'Articles & prepositions', 'Paragraph structuring'],
      Intermediate: ['Active/passive voice & reported speech', 'Clauses & sentence synthesis', 'Formal letters, emails & notices', 'Unseen passage inference'],
      Advanced: ['Rhetorical & literary devices', 'Argumentative & analytical essays', 'Debate & public speaking structure', 'Board & IELTS/TOEFL academic writing'],
    },
    vocabulary: [
      { word: 'Articulate', pronunciation: 'ahr-TIK-yuh-lit', meaning: 'Able to express ideas clearly and fluently', example: 'She gave an articulate presentation on renewable energy.' },
      { word: 'Inference', pronunciation: 'IN-fer-uhns', meaning: 'A conclusion reached from evidence and reasoning', example: 'Reading comprehension tests your inference skills.' },
      { word: 'Coherent', pronunciation: 'koh-HEER-uhnt', meaning: 'Logical and consistent', example: 'Organise your essay into coherent paragraphs.' },
    ],
    conversation: [
      { speaker: 'Student', line: 'Could you clarify how to structure a formal editorial letter?', translation: 'Polite academic request' },
      { speaker: 'Mentor', line: 'Start with a concise subject line, state your viewpoint clearly in paragraph one, and support it with two factual examples.', translation: 'Structured response' },
    ],
    quiz: [
      {
        prompt: 'Which sentence demonstrates correct subject-verb agreement?',
        options: [
          'Neither the students nor the teacher were late.',
          'Neither the students nor the teacher was late.',
          'The committee are divided in its decision.',
          'Each of the books are on the shelf.',
        ],
        correctIndex: 1,
        explanation: 'With "neither ... nor", the verb agrees with the nearer subject ("the teacher", singular -> "was").',
      },
    ],
  },
  {
    slug: 'tamil',
    name: 'Tamil',
    nativeLabel: 'தமிழ் (Samacheer & CBSE)',
    speechLang: 'ta-IN',
    levels: ['Beginner', 'Intermediate', 'Advanced'],
    grammarFocus: {
      Beginner: ['உயிர் & மெய் எழுத்துகள் (247 letters)', 'பெயர்ச்சொல், வினைச்சொல் basics', 'திருக்குறள் short couplets', 'Simple prose reading'],
      Intermediate: ['நன்னூல் இலக்கணம் & வேற்றுமை உருபுகள்', 'புணர்ச்சி விதிகள் (Sandhi rules)', 'கட்டுரை & கடிதம் எழுதுதல்', 'பழமொழிகள் & மரபுத்தொடர்கள்'],
      Advanced: ['சங்க இலக்கியம் (புறநானூறு, அகநானூறு)', 'கம்பராமாயணம் & பாரதியார் பாடல்கள்', 'யாப்பிலக்கணம் & அணியிலக்கணம்', 'SSLC / HSC 600-word essay mastery'],
    },
    vocabulary: [
      { word: 'அறிவியல் (Ariviyal)', pronunciation: 'A-ri-vi-yal', meaning: 'Science / Systematic knowledge', example: 'அறிவியல் சிந்தனை மாணவர்களுக்கு அவசியம்.' },
      { word: 'ஒழுக்கம் (Olukkam)', pronunciation: 'O-zhuk-kam', meaning: 'Discipline / Conduct', example: 'ஒழுக்கம் விழுப்பம் தரலான் (திருக்குறள்).' },
      { word: 'இலக்கியம் (Ilakkiyam)', pronunciation: 'I-lak-ki-yam', meaning: 'Literature', example: 'தமிழ் இலக்கியம் மிகப் பழமையானது.' },
    ],
    conversation: [
      { speaker: 'மாணவர்', line: 'வணக்கம் ஐயா, இன்று நாம் எந்த இலக்கணப் பகுதியைப் படிக்கப் போகிறோம்?', translation: 'Hello sir, which grammar section are we studying today?' },
      { speaker: 'ஆசிரியர்', line: 'வணக்கம்! இன்று நாம் வேற்றுமை உருபுகளையும் திருக்குறள் பொருளையும் கற்போம்.', translation: 'Hello! Today we will learn case suffixes and Thirukkural meanings.' },
    ],
    quiz: [
      {
        prompt: 'தமிழில் மொத்த எழுத்துகள் எத்தனை? (How many total letters are in the Tamil script?)',
        options: ['216', '247', '240', '252'],
        correctIndex: 1,
        explanation: '12 உயிர் + 18 மெய் + 216 உயிர்மெய் + 1 ஆய்த எழுத்து = 247 எழுத்துகள்.',
      },
    ],
  },
  {
    slug: 'japanese',
    name: 'Japanese',
    nativeLabel: '日本語 (CBSE & JLPT N5/N4)',
    speechLang: 'ja-JP',
    levels: ['Beginner', 'Intermediate', 'Advanced'],
    grammarFocus: {
      Beginner: ['Hiragana & Katakana (46+46)', 'Particles: は (wa), が (ga), を (wo), に (ni)', 'Polite です / ます forms', 'Greetings, numbers & time'],
      Intermediate: ['Te-form (て形) & requests', 'Adjectives (い & な)', '100+ JLPT N5 Kanji', 'Reading short passages'],
      Advanced: ['Potential & conditional forms (ば, たら)', 'Plain form vs polite speech', '300+ JLPT N4 Kanji', 'Listening & CBSE Class 12 papers'],
    },
    vocabulary: [
      { word: 'おはようございます', pronunciation: 'Ohayou gozaimasu', meaning: 'Good morning (polite)', example: '先生、おはようございます。' },
      { word: 'べんきょう (勉強)', pronunciation: 'Benkyou', meaning: 'Study', example: '毎日日本語をべんきょうします。' },
      { word: 'わかります', pronunciation: 'Wakarimasu', meaning: 'To understand', example: 'はい、よくわかります。' },
    ],
    conversation: [
      { speaker: 'A', line: 'はじめまして。チェンナイからきました。', translation: 'Nice to meet you. I am from Chennai.' },
      { speaker: 'B', line: 'よろしくおねがいします！', translation: 'Pleased to meet you!' },
    ],
    quiz: [
      {
        prompt: 'Which particle marks the direct object of an action in Japanese?',
        options: ['は (wa)', 'を (wo / o)', 'で (de)', 'から (kara)'],
        correctIndex: 1,
        explanation: 'を (pronounced "o") marks the direct object, e.g., 本を読みます (read a book).',
      },
    ],
  },
  {
    slug: 'german',
    name: 'German',
    nativeLabel: 'Deutsch (CBSE & Goethe A1–B1)',
    speechLang: 'de-DE',
    levels: ['Beginner', 'Intermediate', 'Advanced'],
    grammarFocus: {
      Beginner: ['Alphabet & pronunciation rules', 'Articles: der / die / das', 'Nominative & Accusative cases', 'Modal verbs (können, müssen)'],
      Intermediate: ['Dative & Genitive cases', 'Perfekt (spoken past tense)', 'Prepositions with Dativ/Akkusativ', 'Email & dialogue writing'],
      Advanced: ['Subordinate clauses (weil, dass, obwohl)', 'Präteritum & Konjunktiv II', 'Adjective endings', 'Goethe B1 / DSD I exam practice'],
    },
    vocabulary: [
      { word: 'Guten Morgen', pronunciation: 'GOO-ten MOR-gen', meaning: 'Good morning', example: 'Guten Morgen, Frau Müller!' },
      { word: 'Die Schule', pronunciation: 'dee SHOO-leh', meaning: 'The school', example: 'Ich gehe gern in die Schule.' },
      { word: 'Verstehen', pronunciation: 'fer-SHTAY-en', meaning: 'To understand', example: 'Ich verstehe die Frage gut.' },
    ],
    conversation: [
      { speaker: 'Lukas', line: 'Hallo! Welche Fächer lernst du gern?', translation: 'Hello! Which subjects do you like studying?' },
      { speaker: 'Ananya', line: 'Ich lerne gern Mathematik und Deutsch!', translation: 'I enjoy studying Mathematics and German!' },
    ],
    quiz: [
      {
        prompt: 'In German, which verb position rule applies in a standard main clause?',
        options: ['Verb always at the end', 'Verb in the 2nd position (V2)', 'Verb always first', 'No fixed position'],
        correctIndex: 1,
        explanation: 'In German declarative main clauses, the conjugated verb sits in the 2nd grammatical position (V2).',
      },
    ],
  },
  {
    slug: 'french',
    name: 'French',
    nativeLabel: 'Français (CBSE & DELF A1–B1)',
    speechLang: 'fr-FR',
    levels: ['Beginner', 'Intermediate', 'Advanced'],
    grammarFocus: {
      Beginner: ['Pronunciation, accents & liaison', 'Articles définis & indéfinis', 'Être, Avoir & regular -er verbs', 'Self-introduction & daily routine'],
      Intermediate: ['Passé composé & Imparfait', 'Pronominal / reflexive verbs', 'Direct & indirect object pronouns', 'Informal & formal letters'],
      Advanced: ['Futur simple & Conditionnel', 'Subjonctif présent basics', 'Argumentative essays (150–200 words)', 'DELF A2 / B1 listening & speaking'],
    },
    vocabulary: [
      { word: 'Bonjour', pronunciation: 'bohn-ZHOOR', meaning: 'Hello / Good day', example: 'Bonjour Madame, comment allez-vous ?' },
      { word: 'Apprendre', pronunciation: 'ah-PRAHN-druh', meaning: 'To learn', example: "J'aime apprendre le français." },
      { word: 'Merci beaucoup', pronunciation: 'mehr-SEE boh-KOO', meaning: 'Thank you very much', example: 'Merci beaucoup pour votre aide.' },
    ],
    conversation: [
      { speaker: 'Camille', line: 'Bonjour ! Tu parles français depuis combien de temps ?', translation: 'Hello! How long have you been speaking French?' },
      { speaker: 'Rohan', line: "J'étudie le français depuis deux ans au lycée.", translation: 'I have been studying French for two years at school.' },
    ],
    quiz: [
      {
        prompt: 'Which auxiliary verb is used to form Passé Composé for most verbs in French?',
        options: ['Aller', 'Faire', 'Avoir', 'Venir'],
        correctIndex: 2,
        explanation: 'Most French verbs use "avoir" + past participle (with "être" used for movement/reflexive verbs).',
      },
    ],
  },
];

const LANGUAGES = allLanguages.filter(
  (language) => language.slug !== 'english' && language.slug !== 'tamil',
);

export default function LanguageHubClient() {
  const [activeSlug, setActiveSlug] = useState('japanese');
  const [level, setLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');
  const [selectedQuiz, setSelectedQuiz] = useState<number | null>(null);

  const lang = LANGUAGES.find((l) => l.slug === activeSlug) ?? LANGUAGES[0];
  const spokenIn = getLanguageRegion(lang.slug);
  const quiz = lang.quiz[0];

  const { speak, notice } = useSpeech();

  return (
    <div className="container-wide py-12 space-y-10">
      {notice}
      {/* Language Tabs */}
      <div className="flex flex-wrap gap-3">
        {LANGUAGES.map((l) => (
          <button
            key={l.slug}
            type="button"
            onClick={() => {
              setActiveSlug(l.slug);
              setSelectedQuiz(null);
            }}
            className={`px-5 py-2.5 rounded-xl text-sm font-bold border transition ${
              activeSlug === l.slug
                ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300'
            }`}
          >
            <T>{l.name}</T>
          </button>
        ))}
      </div>

      {/* Header Card */}
      <div className="card p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-brand-700 mb-1"><T>Language Programme</T></p>
          <h2 className="text-2xl sm:text-3xl font-display font-black text-slate-900"><T>{lang.nativeLabel}</T></h2>
          <p className="text-sm text-slate-600 mt-1">
            <T>Structured across Vocabulary, Grammar, Reading, Writing, Listening &amp; Speaking.</T>
          </p>
          {spokenIn && (
            <p className="text-xs text-slate-500 mt-2">
              <T>Commonly spoken in:</T>{' '}<T>{spokenIn}</T>.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link href={`/languages/${lang.slug}`} className="btn-secondary text-xs px-4 py-2.5">
            <T>Full Pathway &amp; Levels</T>{' '}<ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link href={`/subjects/${lang.slug}`} className="btn-secondary text-xs px-4 py-2.5">
            <T>Board Syllabus</T>
          </Link>
          <Link href="/contact" className="btn-primary text-xs px-4 py-2.5">
            <T>Enquire for Live Batch</T>
          </Link>
        </div>
      </div>

      {/* Level Selector + Grammar Focus */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 card p-6">
          <div className="flex items-center gap-2 mb-4">
            <Award className="w-5 h-5 text-brand-600" />
            <h3 className="font-display font-bold text-slate-900"><T>Proficiency Level</T></h3>
          </div>
          <div className="space-y-2 mb-5">
            {lang.levels.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevel(lvl)}
                className={`w-full text-left px-4 py-2.5 rounded-xl text-sm font-semibold border transition ${
                  level === lvl
                    ? 'bg-brand-50 text-brand-800 border-brand-300'
                    : 'bg-white text-slate-600 border-slate-100 hover:bg-slate-50'
                }`}
              >
                <T>{lvl}</T>{' '}<T>Level</T>
              </button>
            ))}
          </div>
          <p className="text-xs font-bold text-slate-500 uppercase mb-2"><T>{level}</T>{' '}<T>Syllabus Focus</T></p>
          <ul className="space-y-2">
            {lang.grammarFocus[level].map((item) => (
              <li key={item} className="flex items-start gap-2 text-xs text-slate-700">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span><T>{item}</T></span>
              </li>
            ))}
          </ul>
        </div>

        {/* Vocabulary & Pronunciation */}
        <div className="lg:col-span-2 space-y-6">
          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-brand-600" />
                <h3 className="font-display font-bold text-slate-900"><T>Vocabulary &amp; Audio Pronunciation</T></h3>
              </div>
              <span className="text-xs text-slate-600"><T>Click speaker icon to listen</T></span>
            </div>
            <div className="space-y-3">
              {lang.vocabulary.map((v) => (
                <div key={v.word} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 flex items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900"><T>{v.word}</T></span>
                      <span className="text-xs text-slate-500 font-mono">[<T>{v.pronunciation}</T>]</span>
                    </div>
                    <p className="text-sm text-slate-700 mt-1"><T>{v.meaning}</T></p>
                    <p className="text-xs text-slate-500 mt-1 italic"><T>{v.example}</T></p>
                  </div>
                  <button
                    type="button"
                    onClick={() => speak(v.word, lang.speechLang, v.pronunciation)}
                    aria-label={`Pronounce ${v.word}`}
                    className="p-2.5 rounded-xl bg-white border border-slate-200 text-brand-700 hover:bg-brand-50 shrink-0"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Conversation & Quick Quiz */}
          <div className="grid md:grid-cols-2 gap-6">
            <div className="card p-6">
              <div className="flex items-center gap-2 mb-4">
                <MessageCircle className="w-5 h-5 text-brand-600" />
                <h3 className="font-display font-bold text-slate-900"><T>Conversation Practice</T></h3>
              </div>
              <div className="space-y-3">
                {lang.conversation.map((c, idx) => (
                  <div key={idx} className="rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-brand-700"><T>{c.speaker}</T></span>
                      <button
                        type="button"
                        onClick={() => speak(c.line, lang.speechLang)}
                        className="text-xs text-brand-600 inline-flex items-center gap-1 hover:underline"
                      >
                        <Volume2 className="w-3.5 h-3.5" />{' '}<T>Listen</T>
                      </button>
                    </div>
                    <p className="text-sm font-medium text-slate-900"><T>{c.line}</T></p>
                    <p className="text-xs text-slate-500 mt-1"><T>{c.translation}</T></p>
                  </div>
                ))}
              </div>
            </div>

            {quiz && (
              <div className="card p-6">
                <h3 className="font-display font-bold text-slate-900 mb-3"><T>Quick Check Quiz</T></h3>
                <p className="text-sm font-medium text-slate-800 mb-4"><T>{quiz.prompt}</T></p>
                <div className="space-y-2">
                  {quiz.options.map((opt, idx) => {
                    const isPicked = selectedQuiz === idx;
                    const isRight = idx === quiz.correctIndex;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setSelectedQuiz(idx)}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium border transition ${
                          selectedQuiz === null
                            ? 'bg-white border-slate-200 hover:border-brand-300'
                            : isRight
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                            : isPicked
                            ? 'bg-red-50 border-red-400 text-red-800'
                            : 'bg-white border-slate-100 text-slate-500'
                        }`}
                      >
                        <T>{opt}</T>
                      </button>
                    );
                  })}
                </div>
                {selectedQuiz !== null && (
                  <p className="mt-3 text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <T>{quiz.explanation}</T>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
