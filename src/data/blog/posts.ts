import type { Faq } from '@/lib/seo';

export interface PostSection { heading: string; paragraphs?: string[]; bullets?: string[] }

export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  category: 'Curriculum' | 'Board exams' | 'JEE' | 'NEET' | 'Mathematics' | 'Physics' | 'Choosing a centre' | 'IGCSE' | 'Languages';
  published: string;
  readingMinutes: number;
  /** A direct, quotable answer to the question in the title. */
  answer: string;
  sections: PostSection[];
  faqs: Faq[];
  related: { label: string; href: string }[];
  /** Exam facts change every year; each article tells readers where the official source is. */
  officialSource?: { label: string; url: string };
}

export const BLOG_AUTHOR = 'Global Minds Academy Academic Team';

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: 'japanese-vs-french-vs-german-which-language-to-learn',
    title: 'Japanese vs French vs German: Which Language Should You Learn?',
    description: 'How to choose between Japanese, French and German: scripts, exams, study and career fit, and time needed for Indian students.',
    category: 'Languages',
    published: '2026-12-23',
    readingMinutes: 3,
    answer: 'Choose by goal. German suits students considering study or engineering work in German-speaking countries, French suits those who want a widely spoken international language or take it as a school subject, and Japanese suits those interested in Japan for study, work or culture.',
    sections: [
      { heading: 'Script and first months', paragraphs: ['French and German use the Latin alphabet, so reading starts early. Japanese needs Hiragana, Katakana and gradually Kanji, so it usually asks for more time before comfortable reading.'] },
      { heading: 'Official examinations', bullets: ['Japanese: the JLPT, with levels N5 (entry) to N1 (highest).', 'German: Goethe-Zertifikat examinations on the CEFR scale, A1 to C2.', 'French: DELF for A1 to B2 and DALF for C1 and C2.'] },
      { heading: 'Questions to ask before you choose', bullets: ['Which country or course do you have in mind?', 'Does your school offer the language as a board subject?', 'How many hours a week can you practise?', 'Which language do you enjoy hearing? Interest keeps learners going.'] },
    ],
    faqs: [
      { q: 'Which of the three is easiest for an English speaker?', a: 'French and German share the alphabet and many words with English, so most beginners find them quicker to start than Japanese.' },
      { q: 'Does Global Minds Academy teach all three?', a: 'Yes, in Perumbakkam and online. Certificates are issued only by the official examination bodies.' },
    ],
    related: [{ label: 'Japanese classes', href: '/languages/japanese' }, { label: 'French classes', href: '/languages/french' }, { label: 'German classes', href: '/languages/german' }],
  },
  {
    slug: 'how-to-prepare-for-jlpt-n5',
    title: 'How to Prepare for the JLPT N5: A Beginner’s Plan',
    description: 'A step-by-step JLPT N5 plan: kana first, then vocabulary, grammar, reading, listening and practice papers.',
    category: 'Languages',
    published: '2026-12-23',
    readingMinutes: 3,
    answer: 'Learn Hiragana and Katakana first, then build basic vocabulary, grammar and Kanji together, add daily listening, and finish with timed practice papers.',
    sections: [
      { heading: 'Stage 1: the two kana scripts', paragraphs: ['Spend the first weeks on Hiragana and Katakana until you can read them without hesitation. Every later step depends on this.'] },
      { heading: 'Stage 2: words, grammar and Kanji', bullets: ['Learn vocabulary in short daily sets and review it on a schedule.', 'Study one grammar pattern at a time and write your own sentences with it.', 'Add basic Kanji for numbers, days, people and places.'] },
      { heading: 'Stage 3: listening and test practice', paragraphs: ['Listen every day, even for ten minutes. In the final weeks, work through the official sample questions under time limits and keep a list of mistakes.'] },
    ],
    faqs: [
      { q: 'When is the JLPT held?', a: 'It is generally held in July and December, but centres and registration dates vary. Check the official site and your local test centre.' },
      { q: 'Is N5 the beginner level?', a: 'Yes. N5 is the entry level and N1 is the highest.' },
    ],
    officialSource: { label: 'Japanese-Language Proficiency Test', url: 'https://www.jlpt.jp/e/' },
    related: [{ label: 'Japanese classes', href: '/languages/japanese' }],
  },
  {
    slug: 'jee-main-vs-jee-advanced-difference',
    title: 'JEE Main vs JEE Advanced: What Is the Difference?',
    description: 'JEE Main vs JEE Advanced: who conducts them, what each leads to, who is eligible and how preparation differs.',
    category: 'JEE',
    published: '2026-12-23',
    readingMinutes: 3,
    answer: 'JEE Main, conducted by NTA, is used for admission to NITs, IIITs and other institutes and is also the qualifying stage for JEE Advanced. JEE Advanced, conducted by an IIT, is the entrance examination for the IITs.',
    sections: [
      { heading: 'Purpose and eligibility', bullets: ['JEE Main is the first stage and is open to eligible Class 12 students and recent pass-outs.', 'Only candidates who rank high enough in JEE Main can register for JEE Advanced.', 'Attempt limits and cut-offs are set in each year’s official bulletin.'] },
      { heading: 'How preparation differs', paragraphs: ['Both test Physics, Chemistry and Mathematics. JEE Main rewards accuracy and speed across the syllabus. JEE Advanced asks for deeper multi-concept problem solving and changes its question formats, so practise with past papers from both.'] },
    ],
    faqs: [
      { q: 'Can I write JEE Advanced without JEE Main?', a: 'Indian candidates generally must qualify through JEE Main. Check the current JEE Advanced bulletin for exceptions.' },
      { q: 'Should I prepare for both together?', a: 'If the IITs are a goal, yes: build concepts for Advanced and keep regular timed practice for Main.' },
    ],
    officialSource: { label: 'JEE Advanced', url: 'https://jeeadv.ac.in/' },
    related: [{ label: 'JEE Main coaching', href: '/jee-main' }, { label: 'JEE Advanced coaching', href: '/jee-advanced' }],
  },
  {
    slug: 'cbse-vs-ib-vs-igcse-which-curriculum-is-best',
    title: 'CBSE vs IB vs IGCSE: Which Curriculum Is Best for Your Child?',
    description: 'A plain comparison of the CBSE, IB and Cambridge IGCSE curricula in India: teaching style, assessment, workload, and fit with JEE, NEET and overseas study.',
    category: 'Curriculum',
    published: '2026-12-18',
    readingMinutes: 6,
    answer: "No curriculum is best for every child. CBSE suits families who want a national syllabus aligned with JEE and NEET; IB suits students who enjoy inquiry, writing and internal projects; IGCSE suits students who prefer subject-by-subject exams with flexible subject choice. The right choice depends on your child's learning style and future plans.",
    sections: [
      { heading: 'How the three curricula differ', bullets: [
        'CBSE (Central Board of Secondary Education) follows NCERT textbooks and holds national board examinations at Classes 10 and 12. It is the most common board for families planning JEE or NEET.',
        'IB (International Baccalaureate) is a framework of programmes across age groups. Students in the Diploma Programme study six subjects plus Theory of Knowledge, an Extended Essay and a community-service component, assessed through exams and internal work.',
        'Cambridge IGCSE is a subject-by-subject qualification taken around Grades 9–10. Students choose their subjects and are assessed mainly through written papers.',
      ] },
      { heading: 'Teaching and assessment style', paragraphs: [
        'CBSE emphasises a defined syllabus and a clear board-exam pattern, with a growing share of competency-based questions. IB places more weight on inquiry, extended writing and coursework. IGCSE sits between the two, with structured exam papers and practical components in the sciences.',
      ] },
      { heading: 'Fit with JEE and NEET', paragraphs: [
        'JEE Main and NEET UG are built on concepts in the NCERT Class 11–12 syllabus. CBSE students therefore have the most direct overlap. IB and IGCSE students can prepare for these exams, but they usually need extra coaching to cover NCERT content and the speed and pattern of the entrance papers. Eligibility rules can change, so confirm the latest conditions in the official exam bulletins.',
      ] },
      { heading: 'Fit with overseas study', paragraphs: [
        "IB and Cambridge qualifications are widely recognised internationally, and many families choose them with overseas undergraduate study in mind. Indian boards are also accepted by many universities abroad; requirements vary by country and course, so check each university's entry page.",
      ] },
      { heading: 'How to decide', bullets: [
        "Is your child more comfortable with structured exam preparation or with projects and extended writing?",
        'Is JEE or NEET the main goal, or an undergraduate degree abroad?',
        'Does the school offer the curriculum through Class 12, so your child will not need to switch?',
        'Can you find qualified tutors for the subjects your child needs?',
      ] },
    ],
    faqs: [
      { q: 'Is IB harder than CBSE?', a: 'They are different rather than simply harder or easier. IB asks for more independent work, writing and internal assessment, while CBSE has a more defined syllabus and exam pattern.' },
      { q: 'Can an IB or IGCSE student write JEE or NEET?', a: 'Eligibility depends on the current rules published by the exam authority, so check the official bulletin. Preparation usually requires covering the NCERT syllabus in addition to the school curriculum.' },
      { q: 'Does Global Minds Academy teach all three?', a: 'Yes. We teach CBSE, ICSE/ISC, Tamil Nadu State Board, IB and Cambridge IGCSE for Classes 6–12.' },
    ],
    related: [{ label: 'CBSE tuition', href: '/boards/cbse' }, { label: 'IB tuition', href: '/boards/ib' }, { label: 'IGCSE tuition', href: '/boards/igcse' }],
  },
  {
    slug: 'how-to-prepare-for-class-10-board-exams',
    title: 'How to Prepare for Class 10 Board Examinations: A Practical Plan',
    description: 'A practical Class 10 board-exam preparation plan: syllabus planning, sample papers, answer-writing practice, revision cycles and managing exam stress.',
    category: 'Board exams',
    published: '2026-12-18',
    readingMinutes: 6,
    answer: 'Start from the exam date and work backwards: finish the syllabus first, then spend the final stretch on timed papers, answer-writing practice and structured revision, tracking every mistake in an error log.',
    sections: [
      { heading: 'Step 1: Map the syllabus against the calendar', paragraphs: ['List every chapter for every subject, mark which ones are weak, and assign each a week. Aim to finish all new learning at least six to eight weeks before the exam. This leaves the final weeks for revision rather than rushing.'] },
      { heading: 'Step 2: Learn from the question paper, not just the textbook', bullets: [
        'Read the latest official sample papers and marking schemes for your board.',
        'Notice how marks are distributed across short-answer, long-answer and case-based questions.',
        'Practise writing complete answers with steps, because marks are given for working as well as results.',
      ] },
      { heading: 'Step 3: Revise in cycles', bullets: [
        'First revision: summaries, formula sheets and diagrams for each chapter.',
        'Second revision: chapter-wise questions from the textbook and exemplar problems.',
        'Third revision: full papers in exam conditions, with a strict time limit.',
      ] },
      { heading: 'Step 4: Keep an error log', paragraphs: ['After every test, write down each mistake and sort it into concept gap, careless error or time pressure. Review the log weekly. Students who do this stop repeating the same mistakes.'] },
      { heading: 'Step 5: Look after sleep and stress', paragraphs: ['Regular sleep, short breaks and a fixed study routine help memory and focus more than long late-night sessions. If anxiety is affecting your child, speak to a teacher or school counsellor early.'] },
    ],
    faqs: [
      { q: 'How many hours should a Class 10 student study each day?', a: 'It depends on the student, but a consistent routine of focused sessions with breaks works better than a very long, unfocused day. Quality and regularity matter more than the number of hours.' },
      { q: 'Do you run Class 10 board-exam batches in Perumbakkam?', a: 'Yes. We run Class 10 board preparation for CBSE, ICSE and Tamil Nadu State Board students, with chapter tests and board-pattern papers.' },
    ],
    related: [{ label: 'Class-wise programmes', href: '/classes' }, { label: 'CBSE tuition', href: '/boards/cbse' }, { label: 'Maths tuition', href: '/tuition/mathematics' }],
  },
  {
    slug: 'complete-jee-main-preparation-strategy',
    title: 'Complete JEE Main Preparation Strategy: Syllabus, Schedule and Mock Tests',
    description: 'A structured JEE Main plan: understand the exam, build fundamentals in Class 11–12, practise by topic, take mocks, analyse errors and revise. Check NTA for current rules.',
    category: 'JEE',
    published: '2026-12-18',
    readingMinutes: 7,
    answer: 'Prepare for JEE Main by mastering Class 11 and 12 fundamentals in Physics, Chemistry and Mathematics, practising chapter-wise questions daily, and taking regular full-length mock tests followed by detailed error analysis.',
    sections: [
      { heading: 'Know the exam', paragraphs: ['JEE Main is conducted by the National Testing Agency (NTA). Paper 1, for engineering admissions, covers Physics, Chemistry and Mathematics, with multiple-choice and numerical-answer questions. Marking schemes, number of attempts and sessions can change, so always read the current NTA information bulletin.'] },
      { heading: 'Build fundamentals first', bullets: [
        'Mathematics: algebra, calculus, coordinate geometry, trigonometry and vectors carry the most practice time.',
        'Physics: mechanics, electricity and magnetism, optics and modern physics need both concepts and numericals.',
        'Chemistry: use NCERT for Inorganic and Organic basics, and practise Physical Chemistry numericals daily.',
      ] },
      { heading: 'A weekly rhythm that works', bullets: [
        'Concept study followed by same-day practice problems.',
        'A chapter test every week, then an error analysis.',
        'One mixed-topic test every fortnight as the syllabus completes.',
        'Revision days to revisit earlier chapters so they are not forgotten.',
      ] },
      { heading: 'Mock tests and error analysis', paragraphs: ['Start full-length mocks only after you have covered most of the syllabus. After each mock, review every wrong and skipped question. The aim is to turn mistakes into patterns you can fix: concept gaps, calculation errors, misreading, or poor time choices.'] },
      { heading: 'Common mistakes', bullets: ['Studying many resources without finishing one.', 'Skipping NCERT for Chemistry.', 'Taking many mocks without analysing them.', 'Neglecting board-exam preparation, which overlaps heavily.'] },
    ],
    faqs: [
      { q: 'When should I start JEE Main preparation?', a: 'Many students begin a foundation phase in Class 9 or 10 and start dedicated preparation in Class 11. A structured two-year plan gives enough time to cover the syllabus and practise.' },
      { q: 'Where can I find JEE Main coaching in Chennai near Perumbakkam?', a: 'Global Minds Academy offers JEE Main and JEE Advanced coaching at Perumbakkam with a concept, daily practice, weekly test, error analysis and mock cycle. Batches include Class 11, Class 12, a two-year integrated programme and a dropper batch.' },
    ],
    officialSource: { label: 'NTA JEE Main', url: 'https://jeemain.nta.nic.in/' },
    related: [{ label: 'JEE Main coaching', href: '/jee-main' }, { label: 'JEE Advanced coaching', href: '/jee-advanced' }, { label: 'Physics tuition', href: '/tuition/physics' }],
  },
  {
    slug: 'neet-preparation-strategy-class-11-12',
    title: 'NEET Preparation Strategy for Class 11 and 12: An NCERT-First Plan',
    description: 'A step-by-step NEET UG plan for Class 11–12 students: NCERT mastery, subject weightage, daily practice, mock tests and revision. Confirm exam details with NTA.',
    category: 'NEET',
    published: '2026-12-18',
    readingMinutes: 7,
    answer: 'The most reliable NEET plan is to master NCERT Biology line by line, build concepts in Physics and Chemistry through daily practice, and use regular timed tests with error analysis to improve accuracy and speed.',
    sections: [
      { heading: 'Understand the paper', paragraphs: ['NEET UG is conducted by the National Testing Agency. In recent years the paper has had 180 questions for 720 marks, with Biology (Botany and Zoology) carrying 90 questions and Physics and Chemistry 45 each. Check the current NTA information bulletin for the pattern, marking scheme and syllabus before each cycle.'] },
      { heading: 'Biology: NCERT line by line', bullets: ['Read each chapter, then re-read the lines in the diagrams, tables and boxes.', 'Practise labelled diagrams and flow charts.', 'Revise using short notes, then previous-year questions.'] },
      { heading: 'Physics and Chemistry', bullets: ['Physics: focus on concepts, formulas and numerical practice; speed matters.', 'Chemistry: NCERT for Inorganic and Organic, plus numericals for Physical Chemistry.', 'Do daily problems rather than waiting for the weekend.'] },
      { heading: 'Class 11 versus Class 12', paragraphs: ['Treat Class 11 and 12 as one continuous plan. Finish new topics early, and keep revising earlier chapters through short weekly reviews, because retention fades if chapters are left alone for months.'] },
      { heading: 'Testing and revision', bullets: ['A weekly chapter test and a fortnightly mixed test.', 'Full-length tests in exam conditions in the months before the exam.', 'A written log of mistakes, reviewed every week.'] },
    ],
    faqs: [
      { q: 'Is NCERT enough for NEET?', a: 'NCERT is the foundation, especially for Biology and Chemistry, but Physics and Chemistry numericals need extra practice beyond the textbook.' },
      { q: 'Where can I get NEET coaching near Sholinganallur?', a: 'Global Minds Academy offers NEET UG coaching at its Perumbakkam centre, with Class 11, Class 12 and dropper batches, plus live online classes.' },
    ],
    officialSource: { label: 'NTA NEET UG', url: 'https://neet.nta.nic.in/' },
    related: [{ label: 'NEET UG coaching', href: '/neet' }, { label: 'Biology tuition', href: '/tuition/biology' }, { label: 'Chemistry tuition', href: '/tuition/chemistry' }],
  },
  {
    slug: 'how-to-improve-maths-marks-in-board-exams',
    title: 'How to Improve Mathematics Marks in Board Examinations',
    description: 'Seven practical habits that raise Maths board-exam marks: fixing foundations, daily practice, writing steps, error logs, time management and smart revision.',
    category: 'Mathematics',
    published: '2026-12-18',
    readingMinutes: 5,
    answer: 'Raise Maths marks by repairing weak fundamentals, practising a little every day, writing every step clearly, keeping an error log and rehearsing full papers against the clock.',
    sections: [
      { heading: '1. Repair the foundations', paragraphs: ['Most mistakes in higher classes trace back to earlier topics such as fractions, algebra or geometry. Identify these gaps with a short diagnostic test and fix them first.'] },
      { heading: '2. Practise daily, in small amounts', paragraphs: ['Thirty to sixty minutes of problem-solving every day beats one long weekend session. Mix easy, medium and hard questions.'] },
      { heading: '3. Write every step', paragraphs: ['Board examiners award marks for method. Write the formula, the substitution and the result with units, and draw neat, labelled figures for geometry.'] },
      { heading: '4. Keep an error log', paragraphs: ['Write down each mistake, why it happened and the correct method. Review the log before each test.'] },
      { heading: '5. Learn formulas by using them', paragraphs: ['Keep a one-page formula sheet for each chapter, and revise it by solving questions, not by rereading.'] },
      { heading: '6. Practise under time pressure', paragraphs: ['Attempt full papers within the time limit. Decide beforehand how long to spend on each section, and leave time to check calculations.'] },
      { heading: '7. Use previous papers and sample papers', paragraphs: ['Solve the latest official sample papers and previous papers, then compare your answers with the marking scheme.'] },
    ],
    faqs: [
      { q: 'My child is weak in Maths. Is it too late to improve before boards?', a: 'Improvement is possible at most stages if the plan targets specific weak chapters and includes regular practice and timed tests. The earlier it starts, the more reliable the result.' },
      { q: 'Do you offer Maths tuition near Perumbakkam and Medavakkam?', a: 'Yes. See our Maths tuition page for details of programmes for Classes 6–12.' },
    ],
    related: [{ label: 'Maths tuition in Chennai', href: '/tuition/mathematics' }, { label: 'Class 10 preparation', href: '/classes' }],
  },
  {
    slug: 'physics-preparation-strategy-for-neet-and-jee',
    title: 'Physics Preparation Strategy for NEET and JEE',
    description: 'How to prepare Physics for NEET and JEE: concept building, numerical method, chapter priorities, speed practice and avoiding common mistakes.',
    category: 'Physics',
    published: '2026-12-18',
    readingMinutes: 6,
    answer: 'Build Physics through concepts first, then a repeatable method for numericals. NEET rewards speed and accuracy on direct questions; JEE rewards multi-step problem solving. Practise both from Class 11.',
    sections: [
      { heading: 'Start with concepts, not formulas', paragraphs: ['If you can explain a law in plain words and sketch the situation, formulas become easy to recall and apply. If you only memorise formulas, you will struggle when a question is phrased differently.'] },
      { heading: 'A fixed method for numericals', bullets: ['List the given data and the unknown with units.', 'Identify the principle or law.', 'Write the equation, then substitute.', 'Check units and whether the answer is sensible.'] },
      { heading: 'Chapters that reward steady practice', bullets: ['Mechanics: laws of motion, work-energy and rotational motion.', 'Electricity and magnetism: electrostatics, current electricity and electromagnetic induction.', 'Optics and modern physics: ray optics, wave optics, atoms and nuclei.', 'Thermodynamics and oscillations and waves.'] },
      { heading: 'NEET versus JEE emphasis', paragraphs: ['NEET Physics has 45 questions in the paper and relies on direct application of concepts under time pressure. JEE Physics demands multi-concept problems and, in JEE Advanced, deeper analysis. Share the concept base, then diverge in practice.'] },
      { heading: 'Common mistakes', bullets: ['Ignoring units and dimensions.', 'Skipping diagrams.', 'Jumping to harder problems before the basics are secure.'] },
    ],
    faqs: [
      { q: 'How should I split time between NCERT and other books for Physics?', a: 'Use NCERT to cover concepts and then supplement with practice problems for the level your exam needs. Choose a limited set of resources and finish them.' },
      { q: 'Where can I get Physics tuition in Chennai near OMR?', a: 'Global Minds Academy teaches Physics for Classes 9–12, JEE and NEET at Perumbakkam, with online classes available.' },
    ],
    related: [{ label: 'Physics tuition', href: '/tuition/physics' }, { label: 'JEE Main coaching', href: '/jee-main' }, { label: 'NEET coaching', href: '/neet' }],
  },
  {
    slug: 'how-to-choose-the-right-tuition-centre-in-chennai',
    title: "How to Choose the Right Tuition Centre in Chennai: A Parent's Checklist",
    description: 'A practical checklist for choosing a tuition centre in Chennai: batch size, teachers, demo class, testing, fees, board expertise, and travel.',
    category: 'Choosing a centre',
    published: '2026-12-18',
    readingMinutes: 5,
    answer: "Choose a centre that has small batches, teachers whose qualifications you can verify, a free demo class, regular testing with feedback, transparent fees and expertise in your child's board and exam, and that is practical to reach.",
    sections: [
      { heading: 'Ask these questions', bullets: [
        'How many students are in each batch? Smaller batches allow individual attention.',
        'Who will teach my child, and what are their qualifications and experience? Ask to meet them.',
        'Can we attend a free demo class before paying?',
        'How often are students tested, and how is feedback given to students and parents?',
        'What are the full fees, including any registration or material charges, and what is the refund policy?',
        "Does the centre teach my child's board (CBSE, ICSE, State Board, IB or IGCSE) and exam?",
      ] },
      { heading: "Check, don't assume", paragraphs: ['Treat results claims carefully. Ask what the numbers mean, which year they refer to, and whether you can verify them. A good centre will answer plainly.'] },
      { heading: 'Think about logistics', paragraphs: ['Travel time after school is a real cost. Compare batch timings, transport options and whether live online classes are offered for days when travel is hard.'] },
      { heading: 'Visit and compare', paragraphs: ["Shortlist two or three centres, attend demo classes, and compare how teachers explain concepts and respond to questions. Your child's comfort in the class is a strong signal."] },
    ],
    faqs: [
      { q: 'What is a good batch size for tuition?', a: 'There is no single number, but smaller batches usually allow more individual attention. Global Minds Academy caps batches at 15 students.' },
      { q: 'Should I choose online or offline tuition?', a: "It depends on your child's focus and your travel time. Some students do better in person; others prefer the flexibility of online. A centre that offers both gives you the choice." },
    ],
    related: [{ label: 'Admissions at Global Minds Academy', href: '/admissions' }, { label: 'Meet our faculty', href: '/teachers' }, { label: 'Contact us', href: '/contact' }],
  },
  {
    slug: 'class-9-and-10-foundation-for-jee-and-neet',
    title: 'Class 9 and 10 Foundation Preparation for JEE and NEET',
    description: 'How Class 9 and 10 students can build a foundation for JEE and NEET without overloading: concepts, practice habits, Olympiads and balancing school boards.',
    category: 'JEE',
    published: '2026-12-18',
    readingMinutes: 5,
    answer: 'A good foundation in Classes 9 and 10 means mastering school Mathematics and Science concepts deeply, building daily practice habits and exploring higher-level problems gradually, without neglecting board-exam preparation.',
    sections: [
      { heading: 'What foundation actually means', paragraphs: ['Foundation is not about studying Class 11 early. It is about making Classes 9 and 10 concepts so solid that Class 11 feels like a natural next step.'] },
      { heading: 'Priorities for Class 9–10', bullets: ['Mathematics: algebra, geometry and number systems; strong calculation habits.', 'Science: understand the why behind each concept in Physics, Chemistry and Biology.', 'Reading and writing: clear explanations matter in every exam.'] },
      { heading: 'Add challenge gradually', paragraphs: ['Once a chapter is secure, add a few higher-order problems or Olympiad-style questions. The aim is curiosity and reasoning, not pressure.'] },
      { heading: 'Do not neglect school marks', paragraphs: ['The Class 10 board exam matters, and the same understanding supports later entrance preparation. Balance both.'] },
      { heading: 'Build habits', bullets: ['Daily practice, even for 45 minutes.', 'A weekly test and a short review of mistakes.', 'Enough sleep and time for play and hobbies.'] },
    ],
    faqs: [
      { q: 'Is it necessary to start JEE or NEET preparation in Class 9?', a: 'No. It is helpful to build strong fundamentals, but the focus should be on understanding and healthy study habits rather than early pressure.' },
      { q: 'Do you have foundation or Olympiad batches?', a: 'We offer school tuition for Classes 6–12 and Olympiad coaching. Please see the Olympiads page and ask the centre about current batches.' },
    ],
    related: [{ label: 'Olympiad coaching', href: '/olympiads' }, { label: 'JEE coaching', href: '/jee' }, { label: 'NEET coaching', href: '/neet' }],
  },
  {
    slug: 'important-ncert-chapters-for-neet-preparation',
    title: 'Important NCERT Chapters for NEET Preparation: Where to Focus',
    description: 'Which NCERT chapters deserve the most attention for NEET UG across Biology, Physics and Chemistry, and how to study them. No guarantees: all NCERT lines matter.',
    category: 'NEET',
    published: '2026-12-18',
    readingMinutes: 6,
    answer: 'All NCERT chapters can appear in NEET, but Human Physiology, Genetics, Ecology and Plant Physiology in Biology, plus Mechanics, Electricity and Optics in Physics, and Chemical Bonding, Equilibrium and Organic Chemistry in Chemistry, usually deserve extra revision time.',
    sections: [
      { heading: 'A note before you start', paragraphs: ['Question patterns change every year, and no list can guarantee what will be asked. Use the chapters below as a revision priority, not a reason to skip anything. Always check the current NTA syllabus.'] },
      { heading: 'Biology (Class 11 and 12)', bullets: ['Human physiology: digestion, breathing, body fluids, neural control and chemical coordination.', 'Plant physiology: photosynthesis, respiration and plant growth.', 'Genetics and evolution: principles of inheritance, molecular basis of inheritance.', 'Reproduction, biotechnology and ecology.', 'Cell structure, cell cycle and biomolecules.'] },
      { heading: 'Physics', bullets: ['Mechanics: laws of motion, work, energy and power, rotational motion.', 'Current electricity and electrostatics.', 'Optics and modern physics.', 'Thermodynamics and oscillations.'] },
      { heading: 'Chemistry', bullets: ['Physical: mole concept, equilibrium, thermodynamics and electrochemistry.', 'Inorganic: periodic table, chemical bonding, coordination compounds.', 'Organic: general organic chemistry, hydrocarbons and functional groups.'] },
      { heading: 'How to study a chapter', bullets: ['Read it once for understanding, then again line by line.', 'Underline facts, definitions and examples.', 'Solve previous-year questions on that chapter.', 'Revise using short notes after one week and one month.'] },
    ],
    faqs: [
      { q: 'Should I skip chapters with lower weightage?', a: 'No. Weightage varies each year and skipped chapters can cost marks. Prioritise, but cover everything.' },
      { q: 'Where can I get NEET Biology coaching in Chennai?', a: 'Global Minds Academy offers NEET UG coaching with NCERT-first Biology classes at Perumbakkam.' },
    ],
    officialSource: { label: 'NTA NEET UG', url: 'https://neet.nta.nic.in/' },
    related: [{ label: 'NEET coaching', href: '/neet' }, { label: 'Biology tuition', href: '/tuition/biology' }],
  },
  {
    slug: 'how-to-prepare-for-igcse-mathematics',
    title: 'How to Prepare for IGCSE Mathematics: Papers, Tiers and Study Plan',
    description: 'A guide to Cambridge IGCSE Mathematics preparation: understanding Core and Extended tiers, calculator and non-calculator papers, past papers, and exam technique.',
    category: 'IGCSE',
    published: '2026-12-18',
    readingMinutes: 6,
    answer: 'Start by confirming your syllabus and tier (Core or Extended), then practise topic by topic, work through past papers under timed conditions, and use the mark schemes to learn how examiners award marks.',
    sections: [
      { heading: 'Know your syllabus and tier', paragraphs: ["Cambridge IGCSE Mathematics (syllabus 0580) is offered at Core and Extended tiers, and some students take a different board's IGCSE Mathematics. Check the syllabus for your exam series, because papers and calculator rules can change."] },
      { heading: 'Plan by topic', bullets: ['Number, algebra and graphs.', 'Geometry, trigonometry and mensuration.', 'Statistics and probability.', 'Sets, vectors and functions for Extended students.'] },
      { heading: 'Use past papers properly', bullets: ['Complete a paper under timed conditions.', 'Mark it using the official mark scheme.', 'Note which method marks you missed, not just wrong answers.', 'Repeat weak topics before the next paper.'] },
      { heading: 'Exam technique', bullets: ['Show working on every multi-mark question, because method marks are awarded.', 'Check calculator mode and rounding instructions.', 'Do not leave answers blank; attempt every part.'] },
    ],
    faqs: [
      { q: 'Do you offer IGCSE Maths tuition in Chennai?', a: 'Yes. Global Minds Academy teaches Cambridge IGCSE alongside IB and Indian boards. Contact the centre for current batch and fee details.' },
      { q: 'Should I take the Core or Extended tier?', a: 'Your teacher will usually advise based on your current level and the grade you need for later study. Ask your school.' },
    ],
    related: [{ label: 'IGCSE tuition', href: '/boards/igcse' }, { label: 'Maths tuition', href: '/tuition/mathematics' }],
  },
];

export const getPost = (slug: string) => BLOG_POSTS.find((p) => p.slug === slug);
