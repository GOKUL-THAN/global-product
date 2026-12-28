import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { ArrowRight, BookOpen, CheckCircle2, GraduationCap, ExternalLink } from 'lucide-react';

import { SUBJECT_LANDING_PAGES } from '@/data/seo/canonicals';

interface PageProps {
  params: Promise<{ subjectSlug: string }>;
  searchParams: Promise<{ board?: string; class?: string }>;
}

interface CurriculumLevel { level: string; topics: string[]; }
interface SubjectInfo {
  name: string; icon: string; color: string; desc: string;
  curriculum?: CurriculumLevel[]; certificationPath?: string;
  examBoards?: string[]; officialLinks?: { label: string; url: string }[];
}

const SUBJECTS: Record<string, SubjectInfo> = {
  mathematics: { name: 'Mathematics', icon: '\u2211', color: 'from-blue-500 to-indigo-600', desc: 'From basic arithmetic to advanced calculus — master Mathematics at every level for boards and entrance exams.' },
  physics: { name: 'Physics', icon: '\u26db', color: 'from-violet-500 to-purple-600', desc: 'Understand the laws governing the physical world from mechanics to modern physics.' },
  chemistry: { name: 'Chemistry', icon: '\ud83e\uddea', color: 'from-emerald-500 to-cyan-600', desc: 'Explore matter, reactions, and the chemical foundations of science.' },
  biology: { name: 'Biology', icon: '\ud83d\udd2c', color: 'from-green-500 to-emerald-600', desc: 'Study life sciences from cell biology to ecosystems and human physiology.' },
  science: { name: 'Science', icon: '\ud83d\udd2d', color: 'from-emerald-500 to-lime-600', desc: 'Build a strong foundation in Physics, Chemistry, and Biology for Classes 6-10.' },
  hindi: {
    name: 'Hindi', icon: '\u0939\u093f\u0902', color: 'from-red-500 to-orange-600',
    desc: 'Hindi language and literature for CBSE Classes 6-12 — reading, writing, grammar, comprehension, and board exam preparation.',
    examBoards: ['CBSE Hindi Course A (Classes 9-12)', 'CBSE Hindi Course B (Classes 9-12)', 'NCERT Hindi (Classes 6-8)'],
    certificationPath: 'CBSE Class 10 Hindi · CBSE Class 12 Hindi',
    curriculum: [
      { level: 'Classes 6-8 — Foundation', topics: ['NCERT Vasant textbook — prose and poetry reading', 'NCERT Durva — supplementary reader with short stories', 'Vyakaran basics — Sangya, Sarvanam, Visheshan, Kriya', 'Varn Vichar — Hindi script, matras, and conjunct consonants', 'Patra Lekhan (letter writing) — informal letters', 'Anuchchhed Lekhan — 5-8 sentence paragraphs', 'Shabda Bhandar — antonyms, synonyms, and word meanings', 'Muhavare and Lokoktiyan — common idioms and proverbs'] },
      { level: 'Classes 9-10 — Board Preparation', topics: ['NCERT Kshitij — Class 9 and 10 prose and poetry anthology', 'NCERT Kritika — supplementary prose reader', 'Gadya Khand — chapter questions, character analysis, theme', 'Kavya Khand — meaning, figure of speech, poetic devices', 'Vyakaran — Vaky Rachna, Vaky Bhed', 'Rachnatmak Lekhan — Nibandh (essay writing, 150-250 words)', 'Patra Lekhan — formal and informal letters', 'Class 10 CBSE board paper analysis — previous year questions'] },
      { level: 'Classes 11-12 — Senior Secondary Board', topics: ['NCERT Aroh — Class 11 and 12 poetry and prose anthology', 'NCERT Vitan — supplementary reader with longer narratives', 'Prescribed poets — Kabir, Mirabai, Tulsi Das, Pant, Mahadevi Verma', 'Prescribed prose writers — Premchand, Jaishankar Prasad, Bachchan', 'Prayojanmulak Hindi — applied writing: report, notice, poster', 'Nibandh Lekhan — 300-400 word essays on current topics', 'CBSE Class 12 board exam structure — section-wise analysis', 'Previous year papers (last 5 years) with full solutions'] }
    ],
    officialLinks: [{ label: 'NCERT Hindi Textbooks (Free PDF)', url: 'https://ncert.nic.in/textbook.php' }, { label: 'CBSE Hindi Syllabus', url: 'https://www.cbse.gov.in/' }],
  },
  english: {
    name: 'English', icon: 'Aa', color: 'from-sky-500 to-blue-600',
    desc: 'CBSE English Language and Literature — comprehension, grammar, writing skills, literature, and board exam preparation.',
    examBoards: ['CBSE English Core (Classes 11-12)', 'CBSE English Language & Literature (Class 10)'],
    certificationPath: 'CBSE Class 10 English · CBSE Class 12 English Core',
    curriculum: [
      { level: 'Classes 6-8 — Foundation', topics: ['Reading comprehension — factual and literary passages', 'Grammar — tenses, subject-verb agreement, articles, prepositions', 'Writing skills — paragraph writing, diary entry, notice writing', 'Vocabulary building — word meanings, antonyms, synonyms, idioms', 'NCERT textbooks and guided reading', 'Formal and informal letter writing', 'Introduction to essay writing (100-150 words)'] },
      { level: 'Classes 9-10 — Board Preparation', topics: ['CBSE Class 10: First Flight (prose and poetry), Footprints Without Feet (supplementary)', 'Reading comprehension — unseen passages, long and short type', 'Grammar — transformation of sentences, editing, gap-filling', 'Writing skills — formal letter, email, speech, article, report (150-200 words)', 'Literature: character, theme, extract-based questions', 'CBSE Class 10 board exam pattern and time management', 'Previous year papers and answer technique'] },
      { level: 'Classes 11-12 — Senior Secondary & Board', topics: ['CBSE Class 11: Hornbill (prose and poetry), Snapshots (supplementary)', 'CBSE Class 12: Flamingo, Vistas — prose, poetry, and drama', 'CBSE English Core: Reading (12M) + Writing (12M) + Literature (26M)', 'Advanced writing: debate, speech, notice, poster, report (200-250 words)', 'Literature essay and extract-based answers', 'CBSE Class 12 board exam — section-wise marks analysis', 'Previous year papers and answer technique'] }
    ],
    officialLinks: [{ label: 'NCERT English Textbooks (Free PDF)', url: 'https://ncert.nic.in/textbook.php' }, { label: 'CBSE English Syllabus', url: 'https://www.cbse.gov.in/' }],
  },
  tamil: {
    name: 'Tamil', icon: '\u0ba4', color: 'from-orange-500 to-amber-600',
    desc: 'CBSE Tamil language, literature, grammar, and board exam preparation.',
    examBoards: ['CBSE Tamil (Second Language)'],
    certificationPath: 'CBSE Class 10 & 12 Tamil',
    curriculum: [
      { level: 'Classes 6-8 — Foundation', topics: ['Tamil prose reading and comprehension', 'Poetry — foundational poems and recitation', 'Tamil grammar basics — Peyar, Vinai, Idai Chol', 'Sentence construction — simple and compound sentences in Tamil', 'Tamil script mastery — all 247 characters', 'Letter writing and short essays (Katturai)', 'Tamil moral stories — comprehension and retelling'] },
      { level: 'Classes 9-10 — Literature & Board Prep', topics: ['Kambar — Ramavataram selected passages', 'Bharathiyar poems — Sudesamitran, Panchali Sabatham (selected)', 'Thirukkural — selected chapters with meaning and application', 'Advanced Tamil grammar — Ilakkanam (Nannool rules, case suffixes, sandhi)', 'Descriptive essay writing (100-200 words)', 'CBSE Class 10 Tamil exam technique and revision', 'Previous year papers and answer technique'] },
      { level: 'Classes 11-12 — Advanced Literature', topics: ['Ilakkanam — advanced Nannool rules, Yaapilakkam (prosody)', 'Ilakkiyam — Sangam poetry (Purananuru, Akananuru selected)', 'Bharathidasan, Subramania Bharathi — deeper study', 'Thirukkural — full 133 chapters, context and commentary', 'Senior secondary Tamil writing and literary analysis', 'CBSE Class 12 Tamil exam preparation'] }
    ],
    officialLinks: [{ label: 'CBSE Academic', url: 'https://www.cbse.gov.in/' }],
  },
  'social-science': { name: 'Social Science', icon: '\ud83c\udf0d', color: 'from-rose-500 to-pink-600', desc: 'Understand history, geography, political science, and economics.' },
  'history-geography': { name: 'History & Geography', icon: '\ud83c\udf0d', color: 'from-rose-500 to-pink-600', desc: 'Study historical events, physical landscapes, and human geography through connected concepts.' },
  'computer-science': { name: 'Computer Science', icon: '\ud83d\udcbb', color: 'from-indigo-500 to-violet-600', desc: 'Learn programming, data structures, and information technology.' },
  accountancy: { name: 'Accountancy', icon: '\ud83d\udcca', color: 'from-amber-500 to-orange-600', desc: 'Master financial accounting, ledgers, and balance sheets.' },
  economics: { name: 'Economics', icon: '\ud83d\udcc8', color: 'from-sky-500 to-blue-600', desc: 'Explore micro and macroeconomic concepts, theory, and applications.' },
  'business-studies': { name: 'Business Studies', icon: '\ud83c\udfe2', color: 'from-blue-500 to-cyan-600', desc: 'Understand business management, marketing, and commerce.' },
  'environmental-science': { name: 'Environmental Science', icon: '\ud83c\udf3f', color: 'from-lime-500 to-green-600', desc: 'Learn about ecology, environment, and sustainable development.' },
  history: { name: 'History', icon: '\ud83d\udcdc', color: 'from-amber-500 to-orange-500', desc: 'Study world and Indian history from ancient civilisations to modern times.' },
  geography: { name: 'Geography', icon: '\ud83d\uddfa', color: 'from-cyan-500 to-blue-600', desc: 'Explore physical and human geography with maps, concepts, and case studies.' },
  'physical-education': { name: 'Physical Education', icon: '\ud83c\udfc3', color: 'from-red-500 to-rose-600', desc: 'Sports science, health, fitness, and physical wellness education.' },
  japanese: {
    name: 'Japanese', icon: '\u65e5', color: 'from-pink-500 to-fuchsia-600',
    desc: 'Japanese language for CBSE Classes 9-12 — Hiragana, Katakana, basic Kanji, grammar, and JLPT pathway.',
    examBoards: ['CBSE Japanese (Second Language)', 'JLPT N5 / N4 (optional)'],
    certificationPath: 'CBSE Class 10 & 12 Japanese · JLPT N5 (beginner) · JLPT N4 (elementary)',
    curriculum: [
      { level: 'Classes 9-10 — Script & Basics (CBSE)', topics: ['Hiragana script — all 46 basic + voiced characters', 'Katakana script — all 46 characters, used for foreign words', 'CBSE textbook: Nawa to Tomodachi — Chapters 1-8', 'Basic vocabulary — greetings, numbers, days, months', 'Simple sentence structures: wa, ga, wo particles', 'Verbs — present tense, polite form (masu/desu forms)', 'Introduction to Kanji — 30 essential Kanji', 'CBSE Class 10 exam pattern — reading, writing, grammar'] },
      { level: 'Classes 11-12 — Intermediate (CBSE)', topics: ['CBSE textbook: Nawa to Tomodachi — Chapters 9-16', 'Kanji expansion — 80+ Kanji characters with readings and stroke order', 'Grammar — te-form verbs, potential form, conditional sentences', 'Adjective types — i-adjectives and na-adjectives', 'Reading comprehension — passages in Hiragana/Katakana/basic Kanji', 'CBSE Class 12 board exam preparation — previous year papers'] },
      { level: 'JLPT N5 / N4 Pathway (Optional)', topics: ['JLPT N5 — 800 vocabulary words, 100 Kanji, basic grammar', 'JLPT N4 — 1,500 vocabulary words, 300 Kanji, intermediate grammar', 'Mock JLPT tests under timed conditions'] }
    ],
    officialLinks: [{ label: 'CBSE Japanese Syllabus', url: 'https://www.cbse.gov.in/' }, { label: 'JLPT Official Website', url: 'https://www.jlpt.jp/e/' }],
  },
  german: {
    name: 'German', icon: 'De', color: 'from-stone-500 to-zinc-700',
    desc: 'German language for CBSE Classes 9-12. A1-B1 level, Deutsch fur Freunde syllabus, grammar, composition, and optional DSD certification.',
    examBoards: ['CBSE German (Second Language)', 'DSD I / DSD II (optional)', 'Goethe-Zertifikat A1-B1 (optional)'],
    certificationPath: 'CBSE Class 10 & 12 German · DSD I (B1 level) · Goethe A1 / A2 / B1',
    curriculum: [
      { level: 'Classes 9-10 — A1 Level (CBSE)', topics: ['CBSE textbook: Deutsch fur Freunde (DF) — Chapters 1-8', 'German alphabet, pronunciation, and phonetics', 'Articles (der/die/das) — nominative and accusative cases', 'Verbs: sein, haben, modal verbs (konnen, mogen, mussen)', 'Topics: family, home, school, food, hobbies, daily routine', 'Short written paragraphs (50-80 words)', 'CBSE Class 10 exam pattern — previous year papers'] },
      { level: 'Classes 11-12 — A2 to B1 Level (CBSE)', topics: ['CBSE textbook: Deutsch fur Freunde — Chapters 9-16', 'Dative and genitive cases — articles and pronouns in all four cases', 'Past tenses: Perfekt and Prateritum', 'Subordinate clauses with weil, dass, wenn', 'Adjective endings and comparative/superlative forms', 'Written essay (150-200 words) in German', 'CBSE Class 12 board exam preparation'] },
      { level: 'DSD / Goethe Pathway (Optional)', topics: ['DSD I — B1 level certification for university admission in Germany', 'Goethe A1 / A2 / B1 — structured for CBSE students', 'Mock Goethe / DSD tests under exam conditions'] }
    ],
    officialLinks: [{ label: 'CBSE German Syllabus', url: 'https://www.cbse.gov.in/' }, { label: 'Goethe-Institut Chennai', url: 'https://www.goethe.de/ins/in/en/sta/che.html' }],
  },
  french: {
    name: 'French', icon: 'Fr', color: 'from-blue-500 to-rose-500',
    desc: 'French language for CBSE Classes 9-12. En Route textbook syllabus, grammar, oral and written proficiency, and DELF A1-B1 certification.',
    examBoards: ['CBSE French (Second Language)', 'DELF A1 / A2 / B1 (optional)', 'Alliance Francaise Examinations'],
    certificationPath: 'CBSE Class 10 & 12 French · DELF A1 · DELF A2 · DELF B1',
    curriculum: [
      { level: 'Classes 9-10 — A1 Level (CBSE)', topics: ['CBSE textbook: En Route — Chapters 1-8', 'French alphabet, pronunciation, nasal vowels, liaison rules', 'Articles: defini (le/la/les), indefini (un/une/des)', 'Verbs: etre, avoir, -er regular verbs (parler, aimer)', 'Topics: family, school, food, hobbies, daily routine, Paris', 'Short written exercises — paragraph about self (60-80 words)', 'CBSE Class 10 exam pattern — previous year papers'] },
      { level: 'Classes 11-12 — A2 to B1 Level (CBSE)', topics: ['CBSE textbook: En Route — Chapters 9-16', 'Past tenses: Passe Compose and Imparfait', 'Future tense (futur simple) and conditional tense', 'Pronominal verbs (reflexive verbs: se lever, se coucher)', 'Topics: travel, environment, careers, media, French culture', 'Written essay (150-200 words) in French', 'CBSE Class 12 board exam preparation — previous year papers'] },
      { level: 'DELF Certification Pathway (Optional)', topics: ['DELF A1 — basic communication, understanding simple texts', 'DELF A2 — routine situations, familiar environments', 'DELF B1 — independent user, travel, work, study topics', 'Mock DELF tests under timed exam conditions'] }
    ],
    officialLinks: [{ label: 'CBSE French Syllabus', url: 'https://www.cbse.gov.in/' }, { label: 'Alliance Francaise Chennai', url: 'https://www.alliancefrancaise.in/chennai/' }],
  },
};

function getCourseHref(subjectSlug: string): string {
  return `/admissions?subject=${encodeURIComponent(subjectSlug)}`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { subjectSlug } = await params;
  const subject = SUBJECTS[subjectSlug];
  if (!subject) return { title: 'Subject Not Found' };
  const landing = SUBJECT_LANDING_PAGES[subjectSlug];
  return pageMetadata({
    title: `${subject.name} Tuition in Chennai — Classes 6–12`,
    description: subject.desc.slice(0, 158),
    path: landing ?? `/subjects/${subjectSlug}`,
    // Pages without a curriculum are too thin to be worth indexing.
    noindex: !landing && !subject.curriculum,
  });
}

export default async function SubjectDetailPage({ params }: PageProps) {
  const { subjectSlug } = await params;
  const subject = SUBJECTS[subjectSlug];

  if (!subject) {
    notFound();
  }

  const courseHref = getCourseHref(subjectSlug);
  const hasCurriculum = subject.curriculum && subject.curriculum.length > 0;

  return (
    <>
      <Navbar />
      <main>
        <section className="bg-gradient-to-b from-slate-50 via-blue-50/25 to-white pt-32 pb-20 relative overflow-hidden border-b border-slate-200/80">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(37,99,235,0.06),transparent_60%)] pointer-events-none" />
          <div className="container-wide relative z-10">
            <div className="max-w-3xl">
              <Link href="/subjects" className="inline-flex items-center gap-1 text-slate-500 text-sm mb-6 hover:text-slate-900 font-medium transition-colors">
                <T>&#8592; All Subjects</T>
              </Link>
              <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${subject.color} flex items-center justify-center mb-4 text-white text-2xl font-black shadow-lg`}>
                <T>{subject.icon}</T>
              </div>
              <h1 className="text-4xl sm:text-5xl font-display font-black text-slate-900 mb-2 tracking-tight">
                <T>{subject.name}</T> <span className="text-blue-600"><T>at GMA</T></span>
              </h1>
              <p className="text-lg text-slate-600 mb-6 max-w-2xl leading-relaxed"><T>{subject.desc}</T></p>
              {subject.examBoards && (
                <div className="flex flex-wrap gap-2 mb-6">
                  {subject.examBoards.map((b) => (
                    <span key={b} className="px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-medium shadow-xs"><T>{b}</T></span>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-4">
                <Link href={courseHref} className="inline-flex items-center gap-2 bg-blue-600 text-white px-7 py-3.5 rounded-xl font-bold text-sm hover:bg-blue-700 shadow-md shadow-blue-500/25 transition-colors">
                  <T>Browse</T>{' '}<T>{subject.name}</T>{' '}<T>Courses</T>{' '}<ArrowRight className="w-4 h-4" />
                </Link>
                <Link href="/contact" className="inline-flex items-center gap-2 border border-slate-300 bg-white text-slate-700 px-7 py-3.5 rounded-xl font-semibold text-sm hover:bg-slate-50 shadow-xs transition-colors">
                  <T>Free Counselling</T>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {subject.certificationPath && (
          <section className="bg-brand-50 border-b border-brand-200">
            <div className="container-wide py-4">
              <div className="flex items-start gap-3">
                <GraduationCap className="w-5 h-5 text-brand-600 shrink-0 mt-0.5" />
                <div>
                  <span className="text-sm font-semibold text-brand-800"><T>Certification Pathway:</T>{' '}</span>
                  <span className="text-sm text-brand-700"><T>{subject.certificationPath}</T></span>
                </div>
              </div>
            </div>
          </section>
        )}

        {hasCurriculum && (
          <section className="section-padding bg-white">
            <div className="container-wide">
              <h2 className="section-title mb-3"><T>What You Will Learn</T></h2>
              <p className="section-subtitle mb-10"><T>Our</T>{' '}<T>{subject.name}</T>{' '}<T>curriculum is structured by class level. Every topic below is covered in GMA batches.</T></p>
              <div className="space-y-6">
                {subject.curriculum!.map((level) => (
                  <div key={level.level} className="card overflow-hidden">
                    <div className={`bg-gradient-to-r ${subject.color} px-6 py-4`}>
                      <h3 className="font-display font-bold text-white"><T>{level.level}</T></h3>
                    </div>
                    <div className="p-6">
                      <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
                        {level.topics.map((topic) => (
                          <li key={topic} className="flex items-start gap-2 text-sm text-gray-700">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                            <T>{topic}</T>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {subject.officialLinks && subject.officialLinks.length > 0 && (
          <section className="section-padding bg-gray-50">
            <div className="container-wide max-w-2xl">
              <h2 className="section-title mb-6"><T>Official Resources</T></h2>
              <div className="space-y-3">
                {subject.officialLinks.map((link) => (
                  <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer"
                    className="flex items-center justify-between p-4 card hover:border-brand-300 transition-colors group">
                    <span className="text-sm font-medium text-gray-700 group-hover:text-brand-700"><T>{link.label}</T></span>
                    <ExternalLink className="w-4 h-4 text-gray-400 group-hover:text-brand-500" />
                  </a>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="section-padding bg-white">
          <div className="container-wide max-w-3xl">
            <div className="card p-6 sm:p-8 text-center">
              <h2 className="text-2xl font-display font-bold text-gray-900 mb-3"><T>Start Learning</T>{' '}<T>{subject.name}</T></h2>
              <p className="text-sm text-gray-600 mb-6"><T>Browse available courses for</T>{' '}<T>{subject.name}</T>{' '}<T>or contact us to book a free demo class at our Perumbakkam centre.</T></p>
              <div className="flex flex-wrap gap-3 justify-center">
                <Link href={courseHref} className="btn-primary inline-flex items-center gap-2">
                  <T>View</T>{' '}<T>{subject.name}</T>{' '}<T>Courses</T>{' '}<ArrowRight className="w-4 h-4" />
                </Link>
                <Link href="/contact" className="btn-secondary"><T>Free Demo Class</T></Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
