import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import BoardsExplorerClient from '@/components/boards/BoardsExplorerClient';
import { EDUCATION_BOARDS } from '@/data/education';
import { BookOpen, CheckCircle2, AlertCircle } from 'lucide-react';

export const metadata: Metadata = pageMetadata({
  title: 'CBSE, ICSE, State Board, IB & IGCSE Tuition in Chennai',
  description: 'Board-wise tuition for Classes 6–12 at Perumbakkam, Chennai and online: CBSE, ICSE, Tamil Nadu State Board, Matriculation, IB and Cambridge IGCSE.',
  path: '/boards',
});

const OFFICIAL_BOARD_SOURCES = [
  { board: 'CBSE (Classes 6–12; 1–5 on request)', body: 'Central Board of Secondary Education / NCERT', url: 'https://cbseacademic.nic.in/', year: '2026-27', verified: '2026-12-02', status: 'Verified Active' },
  { board: 'IB MYP / Diploma Programme', body: 'International Baccalaureate Organization', url: 'https://www.ibo.org/', year: '2026-27', verified: '2026-12-02', status: 'Confirm Subjects at Enquiry' },
  { board: 'Cambridge IGCSE', body: 'Cambridge Assessment International Education', url: 'https://www.cambridgeinternational.org/', year: '2026-27', verified: '2026-12-02', status: 'Confirm Subjects at Enquiry' },
];

export default function BoardsPage() {
  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-white pt-32">
        <section className="container-wide pb-12">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-800">
            <BookOpen className="h-4 w-4" />
            <T>School Tuition · Classes 6–12 Structured Batches</T>
          </p>
          <h1 className="mb-4 text-4xl font-black text-slate-900 sm:text-5xl"><T>Education Boards</T></h1>
          <p className="max-w-3xl text-lg leading-relaxed text-slate-600">
            <T>Explore the curriculum and class pathways for the boards currently offered: CBSE, IB, and IGCSE.</T>
          </p>
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 max-w-3xl flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong><T>Availability:</T></strong>{' '}<T>Subject coverage, class levels, and online or in-person formats vary across CBSE, IB, and IGCSE programmes. Please</T>{' '}
              <Link href="/admissions" className="underline font-semibold"><T>confirm during admission counselling</T></Link>.
            </span>
          </div>
        </section>

        <section className="section-padding bg-slate-50">
          <div className="container-wide">
            <BoardsExplorerClient boards={EDUCATION_BOARDS} />
          </div>
        </section>

        {/* Official Verification Table */}
        <section className="section-padding bg-slate-50 border-t border-slate-200">
          <div className="container-wide max-w-5xl space-y-4">
            <h2 className="text-xl font-display font-bold text-slate-900"><T>Official Curriculum Sources &amp; Verification</T></h2>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="text-left px-4 py-3"><T>Board</T></th>
                    <th className="text-left px-4 py-3"><T>Official Authority</T></th>
                    <th className="text-left px-4 py-3"><T>Academic Year</T></th>
                    <th className="text-left px-4 py-3"><T>Last Verified</T></th>
                    <th className="text-left px-4 py-3"><T>Status</T></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {OFFICIAL_BOARD_SOURCES.map((row) => (
                    <tr key={row.board}>
                      <td className="px-4 py-3 font-semibold text-slate-900"><T>{row.board}</T></td>
                      <td className="px-4 py-3">
                        <a href={row.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                          <T>{row.body}</T>
                        </a>
                      </td>
                      <td className="px-4 py-3"><T>{row.year}</T></td>
                      <td className="px-4 py-3 font-mono"><T>{row.verified}</T></td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> <T>{row.status}</T>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
