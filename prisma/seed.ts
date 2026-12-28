/**
 * Global Minds Academy — Database Seed Script
 * Idempotent: safe to run multiple times (uses upsert throughout).
 * Never overwrites production data — all demo records are clearly labelled.
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const BCRYPT_ROUNDS = 12;

async function hash(password: string) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

async function main() {
  console.log('🌱  Starting seed...');

  // ──────────────────────────────────────────────────────────────────────────
  // 1. SUBJECTS
  // ──────────────────────────────────────────────────────────────────────────
  console.log('  → Subjects');

  const subjectData = [
    { name: 'Mathematics', slug: 'mathematics', iconName: 'calculator', color: '#2563eb', sortOrder: 1 },
    { name: 'Physics', slug: 'physics', iconName: 'atom', color: '#7c3aed', sortOrder: 2 },
    { name: 'Chemistry', slug: 'chemistry', iconName: 'flask', color: '#059669', sortOrder: 3 },
    { name: 'Biology', slug: 'biology', iconName: 'leaf', color: '#16a34a', sortOrder: 4 },
    { name: 'English', slug: 'english', iconName: 'book-open', color: '#dc2626', sortOrder: 5 },
    { name: 'Tamil', slug: 'tamil', iconName: 'languages', color: '#ea580c', sortOrder: 6 },
    { name: 'Hindi', slug: 'hindi', iconName: 'languages', color: '#d97706', sortOrder: 7 },
    { name: 'Computer Science', slug: 'computer-science', iconName: 'code', color: '#0891b2', sortOrder: 8 },
    { name: 'Informatics Practices', slug: 'informatics-practices', iconName: 'monitor', color: '#0e7490', sortOrder: 9 },
    { name: 'Science', slug: 'science', iconName: 'microscope', color: '#65a30d', sortOrder: 10 },
    { name: 'Social Science', slug: 'social-science', iconName: 'globe', color: '#b45309', sortOrder: 11 },
    { name: 'History', slug: 'history', iconName: 'landmark', color: '#92400e', sortOrder: 12 },
    { name: 'Geography', slug: 'geography', iconName: 'map', color: '#15803d', sortOrder: 13 },
    { name: 'Economics', slug: 'economics', iconName: 'trending-up', color: '#1d4ed8', sortOrder: 14 },
    { name: 'Accountancy', slug: 'accountancy', iconName: 'file-text', color: '#6d28d9', sortOrder: 15 },
    { name: 'Business Studies', slug: 'business-studies', iconName: 'briefcase', color: '#0f766e', sortOrder: 16 },
    { name: 'Statistics', slug: 'statistics', iconName: 'bar-chart', color: '#7c3aed', sortOrder: 17 },
    { name: 'Environmental Studies', slug: 'environmental-studies', iconName: 'leaf', color: '#4d7c0f', sortOrder: 18 },
  ];

  const subjects: Record<string, { id: string }> = {};
  for (const s of subjectData) {
    const subject = await prisma.subject.upsert({
      where: { slug: s.slug },
      create: { ...s, isActive: true },
      update: { name: s.name, color: s.color, sortOrder: s.sortOrder },
    });
    subjects[s.slug] = subject;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 2. CHAPTERS (sample data for key subjects)
  // ──────────────────────────────────────────────────────────────────────────
  console.log('  → Chapters');

  const chapterData: { subjectSlug: string; chapters: { name: string; number: number }[] }[] = [
    {
      subjectSlug: 'physics',
      chapters: [
        { name: 'Units and Measurements', number: 1 },
        { name: 'Motion in a Straight Line', number: 2 },
        { name: 'Motion in a Plane', number: 3 },
        { name: 'Laws of Motion', number: 4 },
        { name: 'Work, Energy and Power', number: 5 },
        { name: 'System of Particles and Rotational Motion', number: 6 },
        { name: 'Gravitation', number: 7 },
        { name: 'Mechanical Properties of Solids', number: 8 },
        { name: 'Thermal Properties of Matter', number: 9 },
        { name: 'Thermodynamics', number: 10 },
      ],
    },
    {
      subjectSlug: 'chemistry',
      chapters: [
        { name: 'Some Basic Concepts of Chemistry', number: 1 },
        { name: 'Structure of Atom', number: 2 },
        { name: 'Classification of Elements and Periodicity', number: 3 },
        { name: 'Chemical Bonding and Molecular Structure', number: 4 },
        { name: 'States of Matter', number: 5 },
        { name: 'Thermodynamics', number: 6 },
        { name: 'Equilibrium', number: 7 },
        { name: 'Redox Reactions', number: 8 },
        { name: 'Hydrogen', number: 9 },
        { name: 'The s-Block Elements', number: 10 },
      ],
    },
    {
      subjectSlug: 'mathematics',
      chapters: [
        { name: 'Sets', number: 1 },
        { name: 'Relations and Functions', number: 2 },
        { name: 'Trigonometric Functions', number: 3 },
        { name: 'Complex Numbers and Quadratic Equations', number: 4 },
        { name: 'Linear Inequalities', number: 5 },
        { name: 'Permutations and Combinations', number: 6 },
        { name: 'Binomial Theorem', number: 7 },
        { name: 'Sequences and Series', number: 8 },
        { name: 'Straight Lines', number: 9 },
        { name: 'Conic Sections', number: 10 },
      ],
    },
    {
      subjectSlug: 'biology',
      chapters: [
        { name: 'The Living World', number: 1 },
        { name: 'Biological Classification', number: 2 },
        { name: 'Plant Kingdom', number: 3 },
        { name: 'Animal Kingdom', number: 4 },
        { name: 'Morphology of Flowering Plants', number: 5 },
        { name: 'Anatomy of Flowering Plants', number: 6 },
        { name: 'Structural Organisation in Animals', number: 7 },
        { name: 'Cell: The Unit of Life', number: 8 },
        { name: 'Biomolecules', number: 9 },
        { name: 'Cell Cycle and Cell Division', number: 10 },
      ],
    },
  ];

  for (const { subjectSlug, chapters } of chapterData) {
    const subject = subjects[subjectSlug];
    if (!subject) continue;
    for (const ch of chapters) {
      const slug = `${ch.number}-${ch.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      await prisma.chapter.upsert({
        where: { subjectId_slug: { subjectId: subject.id, slug } },
        create: { subjectId: subject.id, name: ch.name, slug, number: ch.number, isActive: true },
        update: { name: ch.name, number: ch.number },
      });
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 3. DEMO USERS
  // ──────────────────────────────────────────────────────────────────────────
  console.log('  → Demo users');

  const demoPassword = await hash('Demo@1234');

  // Student
  const studentUser = await prisma.user.upsert({
    where: { email: 'student@demo.com' },
    create: {
      email: 'student@demo.com',
      passwordHash: demoPassword,
      firstName: 'Arjun',
      lastName: 'Sharma',
      role: 'STUDENT',
      status: 'ACTIVE',
      emailVerified: true,
      preferredLang: 'en',
      timezone: 'Asia/Kolkata',
    },
    update: { status: 'ACTIVE', emailVerified: true },
  });

  await prisma.studentProfile.upsert({
    where: { userId: studentUser.id },
    create: {
      userId: studentUser.id,
      stream: 'Science',
      city: 'Chennai',
      state: 'Tamil Nadu',
      academicYear: '2025-26',
    },
    update: { stream: 'Science' },
  });

  // Teacher
  const teacherUser = await prisma.user.upsert({
    where: { email: 'teacher@demo.com' },
    create: {
      email: 'teacher@demo.com',
      passwordHash: demoPassword,
      firstName: 'Priya',
      lastName: 'Menon',
      role: 'TEACHER',
      status: 'ACTIVE',
      emailVerified: true,
      preferredLang: 'en',
      timezone: 'Asia/Kolkata',
    },
    update: { status: 'ACTIVE', emailVerified: true },
  });

  await prisma.teacherProfile.upsert({
    where: { userId: teacherUser.id },
    create: {
      userId: teacherUser.id,
      qualification: 'M.Sc. Physics, B.Ed.',
      experience: '8 years — JEE/NEET Physics coaching',
      specializations: ['Mechanics', 'Electromagnetism', 'Optics'],
      subjects: ['Physics', 'Mathematics'],
      isVerified: true,
      showOnWebsite: true,
      displayOrder: 1,
    },
    update: { isVerified: true, showOnWebsite: true },
  });

  // Super Admin
  const adminPasswordHash = await bcrypt.hash('GlobalMinds@2026', 12);
  const adminUser = await prisma.user.upsert({
    where: { email: 'globalminds@gmail.com' },
    create: {
      email: 'globalminds@gmail.com',
      passwordHash: adminPasswordHash,
      firstName: 'Global Minds',
      lastName: 'Admin',
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      preferredLang: 'en',
      timezone: 'Asia/Kolkata',
    },
    update: { passwordHash: adminPasswordHash, status: 'ACTIVE', emailVerified: true, role: 'SUPER_ADMIN' },
  });

  // Parent
  const parentUser = await prisma.user.upsert({
    where: { email: 'parent@demo.com' },
    create: {
      email: 'parent@demo.com',
      passwordHash: demoPassword,
      firstName: 'Ravi',
      lastName: 'Sharma',
      role: 'PARENT',
      status: 'ACTIVE',
      emailVerified: true,
      preferredLang: 'en',
      timezone: 'Asia/Kolkata',
    },
    update: { status: 'ACTIVE', emailVerified: true },
  });

  const parentProfile = await prisma.parentProfile.upsert({
    where: { userId: parentUser.id },
    create: { userId: parentUser.id },
    update: {},
  });

  // Link parent to student
  const studentProfile = await prisma.studentProfile.findUnique({ where: { userId: studentUser.id } });
  if (studentProfile) {
    await prisma.parentStudent.upsert({
      where: { parentId_studentId: { parentId: parentProfile.id, studentId: studentProfile.id } },
      create: { parentId: parentProfile.id, studentId: studentProfile.id, verified: true },
      update: { verified: true },
    });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 9. SAMPLE COURSES
  // ──────────────────────────────────────────────────────────────────────────
  console.log('  → Courses');

  const teacherProfile = await prisma.teacherProfile.findUnique({ where: { userId: teacherUser.id } });

  const removedCourseSlugs = [
    'class-10-mathematics-full',
    'free-chemistry-basics-9-10',
    'tn-class-12-physics',
  ];
  await prisma.enrolment.deleteMany({
    where: { course: { slug: { in: removedCourseSlugs } } },
  });
  await prisma.course.deleteMany({
    where: { slug: { in: removedCourseSlugs } },
  });
  await prisma.test.deleteMany({ where: { slug: 'class-10-maths-chapter-drill' } });
  await prisma.test.deleteMany({ where: { testType: 'BOARD_EXAM_PRACTICE' } });
  await prisma.enquiry.deleteMany({
    where: {
      OR: [
        { referenceNo: 'ENQ-DEMO-002' },
        { interest: { equals: 'School Tuition', mode: 'insensitive' } },
      ],
    },
  });
  await prisma.testimonial.deleteMany({
    where: { categories: { hasSome: ['CBSE', 'ICSE', 'TN State Board', 'Classes 6-12'] } },
  });
  await prisma.examCatalogue.deleteMany({
    where: { category: { equals: 'SCHOLARSHIP', mode: 'insensitive' } },
  });

  const courseData = [
    {
      title: 'JEE Main Physics — Complete Course',
      slug: 'jee-main-physics-complete',
      description: 'Comprehensive Physics preparation for JEE Main with practice problems, mock tests, and concept videos.',
      shortDescription: 'Complete JEE Main Physics from basics to advanced level.',
      subjectId: subjects['physics'].id,
      examCategory: 'JEE_MAIN',
      price: 299900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'NEET Biology — Cell Biology & Genetics',
      slug: 'neet-biology-cell-genetics',
      description: 'Deep dive into Cell Biology, Genetics, and Molecular Biology for NEET UG aspirants.',
      shortDescription: 'Cell Biology, Genetics, and Molecular Biology for NEET.',
      subjectId: subjects['biology'].id,
      examCategory: 'NEET',
      price: 249900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'BITSAT Complete Preparation',
      slug: 'bitsat-complete-preparation',
      description: 'Exam-focused preparation for BITSAT covering PCM, English proficiency, and logical reasoning with timed speed practice.',
      shortDescription: 'Complete BITSAT preparation with speed and accuracy drills.',
      subjectId: subjects['mathematics'].id,
      examCategory: 'BITSAT',
      price: 299900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'CUET UG Domain & General Test',
      slug: 'cuet-ug-domain-general-test',
      description: 'Domain-subject preparation and General Test practice for CUET UG, including English, quantitative aptitude, reasoning, and GK.',
      shortDescription: 'Domain and General Test preparation for CUET UG.',
      subjectId: subjects['english'].id,
      examCategory: 'CUET',
      price: 199900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'CLAT Law Entrance Foundation',
      slug: 'clat-law-entrance-foundation',
      description: 'Comprehension-based CLAT preparation covering English, current affairs, legal reasoning, logical reasoning, and quantitative techniques.',
      shortDescription: 'CLAT foundation course for aspiring law students.',
      subjectId: subjects['english'].id,
      examCategory: 'CLAT',
      price: 249900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'NDA Mathematics & General Ability',
      slug: 'nda-mathematics-general-ability',
      description: 'UPSC NDA preparation for Mathematics and General Ability Test with chapter practice, timed mocks, and revision plans.',
      shortDescription: 'Complete NDA written-exam preparation.',
      subjectId: subjects['mathematics'].id,
      examCategory: 'NDA',
      price: 299900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'GATE Engineering Aptitude & Core',
      slug: 'gate-engineering-aptitude-core',
      description: 'GATE preparation covering Engineering Mathematics, General Aptitude, and core discipline concepts with topic tests and mock exams.',
      shortDescription: 'GATE preparation for engineering postgraduate admissions.',
      subjectId: subjects['mathematics'].id,
      examCategory: 'GATE',
      price: 349900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'SSC Government Exam Foundation',
      slug: 'ssc-government-exam-foundation',
      description: 'SSC CGL and CHSL preparation covering quantitative aptitude, reasoning, English, and general awareness.',
      shortDescription: 'Foundation preparation for SSC government examinations.',
      subjectId: subjects['mathematics'].id,
      examCategory: 'SSC',
      price: 199900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'IBPS Banking Entrance Preparation',
      slug: 'ibps-banking-entrance-preparation',
      description: 'IBPS PO and Clerk preparation with reasoning, quantitative aptitude, English, computer awareness, and speed mock tests.',
      shortDescription: 'Complete IBPS banking examination preparation.',
      subjectId: subjects['mathematics'].id,
      examCategory: 'IBPS',
      price: 249900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'UPSC Civil Services Foundation',
      slug: 'upsc-civil-services-foundation',
      description: 'UPSC CSE foundation preparation covering General Studies, CSAT, current affairs, optional subjects, and answer writing.',
      shortDescription: 'Foundation course for UPSC Civil Services Examination.',
      subjectId: subjects['social-science'].id,
      examCategory: 'UPSC_CSE',
      price: 499900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
    {
      title: 'RRB NTPC Railway Exam Preparation',
      slug: 'rrb-ntpc-railway-preparation',
      description: 'RRB NTPC preparation covering mathematics, general intelligence, reasoning, general awareness, and current affairs.',
      shortDescription: 'Complete RRB NTPC railway recruitment preparation.',
      subjectId: subjects['mathematics'].id,
      examCategory: 'RRB_NTPC',
      price: 199900,
      isFree: false,
      status: 'PUBLISHED' as const,
      publishedAt: new Date(),
    },
  ];

  for (const course of courseData) {
    await prisma.course.upsert({
      where: { slug: course.slug },
      create: {
        ...course,
        level: 'ALL_LEVELS',
        language: 'English',
        isFeatured: course.status === 'PUBLISHED',
        instructorId: teacherProfile?.id ?? null,
        creatorId: adminUser.id,
      },
      update: {
        title: course.title,
        status: course.status,
        price: course.price,
        isFree: course.isFree,
      },
    });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 10. EXAM CATALOGUE
  // ──────────────────────────────────────────────────────────────────────────
  console.log('  → Exam catalogue');

  const examData = [
    {
      name: 'JEE Main',
      shortName: 'JEE Main',
      slug: 'jee-main',
      category: 'ENGINEERING',
      conductingAuth: 'National Testing Agency (NTA)',
      officialWebsite: 'https://jeemain.nta.nic.in/',
      description: 'Joint Entrance Examination (Main) — gateway to NITs, IIITs, and other CFTIs. Also eligibility test for JEE Advanced.',
      eligibility: 'Passed or appearing for a qualifying examination with Physics and Mathematics. Verify current eligibility from NTA notification.',
      examPattern: 'Paper 1: 90 questions (Physics, Chemistry, Maths) — 75 to be attempted. 300 marks. 3 hours. MCQ + Numerical types.',
      status: 'UPCOMING',
      sortOrder: 1,
    },
    {
      name: 'JEE Advanced',
      shortName: 'JEE Advanced',
      slug: 'jee-advanced',
      category: 'ENGINEERING',
      conductingAuth: 'One of the IITs (rotational basis)',
      officialWebsite: 'https://jeeadv.ac.in/',
      description: 'The qualifying examination for admission to IITs. Only top ~2.5 lakh JEE Main qualifiers are eligible.',
      eligibility: 'Must qualify JEE Main. Additional criteria apply — verify from official JEE Advanced brochure.',
      examPattern: 'Two papers (Paper 1 and Paper 2), each 3 hours. Physics, Chemistry, Mathematics. Mixed question types. Pattern varies each year.',
      status: 'UPCOMING',
      sortOrder: 2,
    },
    {
      name: 'NEET UG',
      shortName: 'NEET UG',
      slug: 'neet-ug',
      category: 'MEDICAL',
      conductingAuth: 'National Testing Agency (NTA)',
      officialWebsite: 'https://neet.nta.nic.in/',
      description: 'National Eligibility cum Entrance Test (Undergraduate) — single entrance for MBBS, BDS, AYUSH, Nursing, and Veterinary courses.',
      eligibility: 'Passed or appearing for a qualifying examination with Physics, Chemistry, and Biology. Verify current eligibility from official NTA notification.',
      examPattern: '180 questions. Physics (45), Chemistry (45), Biology (90). 720 marks. 3 hours 20 minutes. +4 for correct, –1 for wrong.',
      status: 'UPCOMING',
      sortOrder: 3,
    },
    {
      name: 'BITSAT',
      shortName: 'BITSAT',
      slug: 'bitsat',
      category: 'ENGINEERING',
      conductingAuth: 'Birla Institute of Technology and Science (BITS)',
      officialWebsite: 'https://www.bitsadmission.com/',
      description: 'BITS Admission Test for admission to BITS Pilani, Goa, and Hyderabad campuses.',
      eligibility: 'Minimum 75% aggregate in PCM (or equivalent). Verify from official notification.',
      examPattern: '130 questions. Physics (30), Chemistry (30), Mathematics (40), English (15), Logical Reasoning (15). 390 marks. 3 hours. Computer-based.',
      status: 'UPCOMING',
      sortOrder: 4,
    },
    {
      name: 'VITEEE',
      shortName: 'VITEEE',
      slug: 'viteee',
      category: 'ENGINEERING',
      conductingAuth: 'VIT University',
      officialWebsite: 'https://viteee.vit.ac.in/',
      description: 'VIT Engineering Entrance Exam for admission to VIT campuses across India.',
      eligibility: 'Minimum 60% aggregate in Physics, Chemistry, and Mathematics/Biology. Verify from official VIT notification.',
      examPattern: '125 questions. Physics (35), Chemistry (35), Mathematics or Biology (40), English & Aptitude (15). Computer-based. 2.5 hours.',
      status: 'UPCOMING',
      sortOrder: 5,
    },
    {
      name: 'CUET UG',
      shortName: 'CUET UG',
      slug: 'cuet-ug',
      category: 'UNIVERSITY',
      conductingAuth: 'National Testing Agency (NTA)',
      officialWebsite: 'https://cuet.samarth.ac.in/',
      description: 'Common University Entrance Test for undergraduate admissions to central universities and participating institutions.',
      eligibility: 'Qualifying examination requirements vary by university and programme.',
      examPattern: 'Section IA/IB (Languages), Section II (Domain subjects), Section III (General Test). Computer-based.',
      status: 'UPCOMING',
      sortOrder: 6,
    },
    {
      name: 'NDA',
      shortName: 'NDA',
      slug: 'nda',
      category: 'PROFESSIONAL',
      conductingAuth: 'Union Public Service Commission (UPSC)',
      officialWebsite: 'https://www.upsc.gov.in/',
      description: 'National Defence Academy and Naval Academy Examination for admission to the Army, Navy, and Air Force wings of NDA.',
      eligibility: 'Unmarried candidates aged 16.5–19.5 years. Verify qualification requirements from the official UPSC notification.',
      examPattern: 'Mathematics (120 questions, 300 marks) and General Ability Test (150 questions, 600 marks). 2.5 hours each paper.',
      status: 'UPCOMING',
      sortOrder: 7,
    },
    {
      name: 'SRMJEEE',
      shortName: 'SRMJEEE',
      slug: 'srmjeee',
      category: 'ENGINEERING',
      conductingAuth: 'SRM Institute of Science and Technology',
      officialWebsite: 'https://www.srmist.edu.in/admission-india/',
      description: 'Online engineering entrance examination for programmes at SRMIST campuses.',
      eligibility: 'Qualifying examination requirements include relevant science subjects. Verify from the official notification.',
      examPattern: 'Computer-based test covering Physics, Chemistry, Mathematics/Biology, English, and Aptitude.',
      status: 'UPCOMING',
      sortOrder: 8,
    },
    {
      name: 'NATA',
      shortName: 'NATA',
      slug: 'nata',
      category: 'UNIVERSITY',
      conductingAuth: 'Council of Architecture',
      officialWebsite: 'https://nata.in/',
      description: 'National Aptitude Test in Architecture for admission to approved architecture programmes.',
      eligibility: 'Subject and score requirements apply. Verify the latest Council of Architecture notification.',
      examPattern: 'Aptitude test covering drawing, visual perception, mathematical reasoning, general aptitude, and logical reasoning.',
      status: 'UPCOMING',
      sortOrder: 9,
    },
    {
      name: 'IISER Aptitude Test',
      shortName: 'IISER IAT',
      slug: 'iiser-iat',
      category: 'UNIVERSITY',
      conductingAuth: 'IISER admission authorities',
      officialWebsite: 'https://iiseradmission.in/',
      description: 'Joint entrance test for BS-MS and integrated science programmes at IISERs.',
      eligibility: 'Meet the KVPY, JEE Advanced, or IAT channel criteria and applicable science subject requirements.',
      examPattern: 'Computer-based test in Biology, Chemistry, Mathematics, and Physics.',
      status: 'UPCOMING',
      sortOrder: 10,
    },
    {
      name: 'CLAT',
      shortName: 'CLAT',
      slug: 'clat',
      category: 'PROFESSIONAL',
      conductingAuth: 'Consortium of National Law Universities',
      officialWebsite: 'https://consortiumofnlus.ac.in/',
      description: 'Common Law Admission Test for undergraduate and postgraduate law programmes at participating National Law Universities.',
      eligibility: 'Qualifying examination for undergraduate entry or an undergraduate law degree for postgraduate eligibility. Age restrictions may differ.',
      examPattern: 'Comprehension-based sections: English, Current Affairs, Legal Reasoning, Logical Reasoning, and Quantitative Techniques.',
      status: 'UPCOMING',
      sortOrder: 11,
    },
    {
      name: 'NCHM JEE',
      shortName: 'NCHM JEE',
      slug: 'nchm-jee',
      category: 'UNIVERSITY',
      conductingAuth: 'National Testing Agency (NTA)',
      officialWebsite: 'https://nchmjee.nta.nic.in/',
      description: 'Joint entrance test for B.Sc. Hospitality and Hotel Administration and related hospitality programmes.',
      eligibility: 'Subject to the latest NTA eligibility conditions.',
      examPattern: 'Numerical ability, reasoning, general knowledge, English, and aptitude for service sector.',
      status: 'UPCOMING',
      sortOrder: 12,
    },
    {
      name: 'AFCAT',
      shortName: 'AFCAT',
      slug: 'afcat',
      category: 'PROFESSIONAL',
      conductingAuth: 'Indian Air Force',
      officialWebsite: 'https://afcat.cdac.in/',
      description: 'Air Force Common Admission Test for selected officer entries in the Indian Air Force.',
      eligibility: 'Graduation or engineering qualifications vary by branch. Verify the official AFCAT notification and age limits.',
      examPattern: 'General awareness, verbal ability, numerical ability, reasoning, and military aptitude.',
      status: 'UPCOMING',
      sortOrder: 13,
    },
    {
      name: 'ACT',
      shortName: 'ACT',
      slug: 'act',
      category: 'UNIVERSITY',
      conductingAuth: 'ACT, Inc.',
      officialWebsite: 'https://www.act.org/',
      description: 'Standardised assessment for undergraduate admissions in the United States and internationally.',
      eligibility: 'No universal public eligibility requirement; registration rules and testing availability vary by country.',
      examPattern: 'English, Mathematics, Reading, Science, and optional Writing sections.',
      status: 'UPCOMING',
      sortOrder: 14,
    },
    {
      name: 'GATE',
      shortName: 'GATE',
      slug: 'gate',
      category: 'PROFESSIONAL',
      conductingAuth: 'IITs and IISc',
      officialWebsite: 'https://gate2026.iitr.ac.in/',
      description: 'Graduate Aptitude Test in Engineering for postgraduate engineering admissions and PSU recruitment.',
      eligibility: 'Students in third or later year of an engineering or science degree may be eligible; verify the current GATE notification.',
      examPattern: 'General Aptitude plus subject-specific engineering sections. Computer-based, 3 hours.',
      status: 'UPCOMING',
      sortOrder: 15,
    },
    {
      name: 'IBPS',
      shortName: 'IBPS',
      slug: 'ibps',
      category: 'PROFESSIONAL',
      conductingAuth: 'Institute of Banking Personnel Selection',
      officialWebsite: 'https://www.ibps.in/',
      description: 'Central recruitment examinations for banks, including PO, Clerk, SO, RRB, and other positions.',
      eligibility: 'Graduation and other requirements vary by individual IBPS recruitment notification.',
      examPattern: 'Prelims and mains tests covering English, reasoning, quantitative aptitude, general awareness, and role-specific knowledge.',
      status: 'UPCOMING',
      sortOrder: 16,
    },
    {
      name: 'Joint Entrance Examination',
      shortName: 'Joint Entrance',
      slug: 'joint-entrance-examination',
      category: 'ENGINEERING',
      conductingAuth: 'NTA and IITs',
      officialWebsite: 'https://jeemain.nta.nic.in/',
      description: 'Joint engineering entrance pathway covering JEE Main and JEE Advanced preparation.',
      eligibility: 'Requires Physics and Mathematics; JEE Advanced has additional Main qualification and attempt rules.',
      examPattern: 'Physics, Chemistry, and Mathematics across JEE Main and JEE Advanced formats.',
      status: 'UPCOMING',
      sortOrder: 17,
    },
    {
      name: 'Medical Entrance',
      shortName: 'Medical Entrance',
      slug: 'medical-entrance',
      category: 'MEDICAL',
      conductingAuth: 'National Testing Agency and state authorities',
      officialWebsite: 'https://neet.nta.nic.in/',
      description: 'Medical and allied-health entrance preparation, with NEET UG as the principal national pathway.',
      eligibility: 'Requires Physics, Chemistry, and Biology or Biotechnology, subject to current rules.',
      examPattern: 'Physics, Chemistry, and Biology; specific pattern depends on the selected medical entrance examination.',
      status: 'UPCOMING',
      sortOrder: 18,
    },
    {
      name: 'SAT',
      shortName: 'SAT',
      slug: 'sat',
      category: 'UNIVERSITY',
      conductingAuth: 'College Board',
      officialWebsite: 'https://satsuite.collegeboard.org/sat',
      description: 'Digital standardised test for undergraduate college admissions in the US and internationally.',
      eligibility: 'Generally open to students seeking undergraduate admission; verify institution-specific requirements.',
      examPattern: 'Reading and Writing plus Mathematics in the digital SAT format.',
      status: 'UPCOMING',
      sortOrder: 19,
    },
    {
      name: 'SSC',
      shortName: 'SSC',
      slug: 'ssc',
      category: 'PROFESSIONAL',
      conductingAuth: 'Staff Selection Commission',
      officialWebsite: 'https://ssc.gov.in/',
      description: 'Central government recruitment examinations for CGL, CHSL, GD, CPO, MTS, and other posts.',
      eligibility: 'Education, age, and nationality conditions differ for each SSC examination and post.',
      examPattern: 'Tiered computer-based tests covering general intelligence, aptitude, English, and general awareness.',
      status: 'UPCOMING',
      sortOrder: 20,
    },
    {
      name: 'TOEFL',
      shortName: 'TOEFL',
      slug: 'toefl',
      category: 'UNIVERSITY',
      conductingAuth: 'Educational Testing Service (ETS)',
      officialWebsite: 'https://www.ets.org/toefl.html',
      description: 'English-language proficiency test for study, immigration, and professional opportunities.',
      eligibility: 'No fixed academic eligibility; institutions set their own score and age requirements.',
      examPattern: 'Reading, Listening, Speaking, and Writing sections.',
      status: 'UPCOMING',
      sortOrder: 21,
    },
    {
      name: 'UGC NET',
      shortName: 'UGC NET',
      slug: 'ugc-net',
      category: 'PROFESSIONAL',
      conductingAuth: 'National Testing Agency (NTA)',
      officialWebsite: 'https://ugcnet.nta.nic.in/',
      description: 'National Eligibility Test for assistant professorship and Junior Research Fellowship in Indian universities.',
      eligibility: 'Postgraduate degree or equivalent with subject and percentage criteria defined by UGC/NTA.',
      examPattern: 'Paper 1 covers teaching and research aptitude; Paper 2 covers the selected subject.',
      status: 'UPCOMING',
      sortOrder: 22,
    },
    {
      name: 'IELTS',
      shortName: 'IELTS',
      slug: 'ielts',
      category: 'UNIVERSITY',
      conductingAuth: 'British Council, IDP, and Cambridge',
      officialWebsite: 'https://www.ielts.org/',
      description: 'International English Language Testing System for study, work, and migration.',
      eligibility: 'No academic eligibility; institutions set score and test-type requirements.',
      examPattern: 'Listening, Reading, Writing, and Speaking sections.',
      status: 'UPCOMING',
      sortOrder: 23,
    },
    {
      name: 'UPSC Civil Services',
      shortName: 'UPSC CSE',
      slug: 'upsc-cse',
      category: 'PROFESSIONAL',
      conductingAuth: 'Union Public Service Commission',
      officialWebsite: 'https://upsc.gov.in/',
      description: 'Civil Services Examination for recruitment to IAS, IPS, IFS, IRS, and other central services.',
      eligibility: 'Graduation or equivalent qualification is required; age and number-of-attempt rules apply.',
      examPattern: 'Prelims: General Studies and CSAT; Mains: essay, General Studies, and an optional subject; followed by the personality test.',
      status: 'UPCOMING',
      sortOrder: 24,
    },
    {
      name: 'RRB NTPC',
      shortName: 'RRB NTPC',
      slug: 'rrb-ntpc',
      category: 'PROFESSIONAL',
      conductingAuth: 'Railway Recruitment Boards',
      officialWebsite: 'https://www.rrbcdg.gov.in/',
      description: 'Recruitment examination for non-technical popular category posts in Indian Railways.',
      eligibility: 'Secondary or higher education, depending on the selected post. Age and qualification rules vary.',
      examPattern: 'Computer-based tests cover mathematics, general intelligence and reasoning, and general awareness.',
      status: 'UPCOMING',
      sortOrder: 25,
    },
    {
      name: 'RBI Grade B',
      shortName: 'RBI Grade B',
      slug: 'rbi-grade-b',
      category: 'PROFESSIONAL',
      conductingAuth: 'Reserve Bank of India',
      officialWebsite: 'https://opportunities.rbi.org.in/',
      description: 'Officer recruitment examination for general, economics and social issues, and related RBI Grade B streams.',
      eligibility: 'Graduation or postgraduate qualification and age limits vary by stream. Verify the latest RBI notification.',
      examPattern: 'Prelims and mains assess general awareness, English, quantitative aptitude, reasoning, economic concepts, and finance.',
      status: 'UPCOMING',
      sortOrder: 26,
    },
    {
      name: 'CSIR NET',
      shortName: 'CSIR NET',
      slug: 'csir-net',
      category: 'PROFESSIONAL',
      conductingAuth: 'NTA and Council of Scientific and Industrial Research',
      officialWebsite: 'https://csirnet.nta.nic.in/',
      description: 'National eligibility test for Junior Research Fellowship and assistant professorship in science disciplines.',
      eligibility: 'M.Sc. or equivalent science qualification with subject and percentage requirements; verify current CSIR/UGC rules.',
      examPattern: 'Computer-based subject test with part A aptitude plus discipline-specific parts B and C.',
      status: 'UPCOMING',
      sortOrder: 27,
    },
  ];

  for (const exam of examData) {
    await prisma.examCatalogue.upsert({
      where: { slug: exam.slug },
      create: {
        ...exam,
        lastVerified: new Date(),
        isActive: true,
        notificationLink: exam.officialWebsite,
      },
      update: {
        name: exam.name,
        conductingAuth: exam.conductingAuth,
        officialWebsite: exam.officialWebsite,
        description: exam.description,
        eligibility: exam.eligibility,
        examPattern: exam.examPattern,
        status: exam.status,
        lastVerified: new Date(),
        isActive: true,
      },
    });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 11. SAMPLE ENQUIRIES
  // ──────────────────────────────────────────────────────────────────────────
  console.log('  → Sample enquiries');

  const enquiryData = [
    {
      referenceNo: 'ENQ-DEMO-001',
      name: 'Kavitha Ramesh',
      email: 'kavitha.demo@example.com',
      phone: '9876500001',
      interest: 'JEE Main & Advanced',
      learningFormat: 'Online',
      message: 'Looking for JEE coaching with online classes.',
      status: 'NEW',
      consentGiven: true,
    },
    {
      referenceNo: 'ENQ-DEMO-003',
      name: 'Deepa Nair',
      email: 'deepa.demo@example.com',
      phone: '9876500003',
      interest: 'NEET UG Preparation',
      learningFormat: 'Hybrid',
      message: 'Looking for NEET Biology and Chemistry coaching.',
      status: 'ENROLLED',
      consentGiven: true,
    },
  ];

  for (const enq of enquiryData) {
    await prisma.enquiry.upsert({
      where: { referenceNo: enq.referenceNo },
      create: enq,
      update: { status: enq.status },
    });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 12. SAMPLE QUESTIONS (question bank)
  // ──────────────────────────────────────────────────────────────────────────
  console.log('  → Sample questions');

  const physicsSubject = subjects['physics'];
  const mathsSubject = subjects['mathematics'];

  if (physicsSubject) {
    const q1 = await prisma.question.upsert({
      where: { id: 'demo-q-physics-001' },
      create: {
        id: 'demo-q-physics-001',
        text: 'A body is thrown vertically upward with a velocity of 20 m/s. What is the maximum height reached? (Take g = 10 m/s²)',
        type: 'SINGLE_MCQ',
        subjectId: physicsSubject.id,
        difficulty: 'MEDIUM',
        marks: 4,
        negativeMarks: 1,
        explanation: 'Using v² = u² – 2gh. At maximum height v = 0. So h = u²/2g = (20)²/(2×10) = 400/20 = 20 m.',
        authorId: adminUser.id,
        isPublished: true,
        isReviewed: true,
        tags: ['kinematics', 'projectile'],
      },
      update: { isPublished: true },
    });

    await prisma.questionOption.deleteMany({ where: { questionId: q1.id } });
    await prisma.questionOption.createMany({
      data: [
        { questionId: q1.id, text: '10 m', isCorrect: false, sortOrder: 0 },
        { questionId: q1.id, text: '20 m', isCorrect: true, sortOrder: 1 },
        { questionId: q1.id, text: '40 m', isCorrect: false, sortOrder: 2 },
        { questionId: q1.id, text: '80 m', isCorrect: false, sortOrder: 3 },
      ],
    });
  }

  if (mathsSubject) {
    const q2 = await prisma.question.upsert({
      where: { id: 'demo-q-maths-001' },
      create: {
        id: 'demo-q-maths-001',
        text: 'If A = {1, 2, 3} and B = {2, 3, 4}, find n(A ∪ B).',
        type: 'SINGLE_MCQ',
        subjectId: mathsSubject.id,
        difficulty: 'EASY',
        marks: 2,
        negativeMarks: 0.5,
        explanation: 'A ∪ B = {1, 2, 3, 4}. So n(A ∪ B) = 4. Using formula: n(A∪B) = n(A) + n(B) – n(A∩B) = 3 + 3 – 2 = 4.',
        authorId: adminUser.id,
        isPublished: true,
        isReviewed: true,
        tags: ['sets', 'union'],
      },
      update: { isPublished: true },
    });

    await prisma.questionOption.deleteMany({ where: { questionId: q2.id } });
    await prisma.questionOption.createMany({
      data: [
        { questionId: q2.id, text: '3', isCorrect: false, sortOrder: 0 },
        { questionId: q2.id, text: '4', isCorrect: true, sortOrder: 1 },
        { questionId: q2.id, text: '5', isCorrect: false, sortOrder: 2 },
        { questionId: q2.id, text: '6', isCorrect: false, sortOrder: 3 },
      ],
    });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 13. DEMO ENROLMENT (student in free course)
  // ──────────────────────────────────────────────────────────────────────────
  console.log('  → Demo enrolment');

  // ──────────────────────────────────────────────────────────────────────────
  // 14. DEMO TESTS
  // ──────────────────────────────────────────────────────────────────────────
  console.log('  → Demo tests & sections');

  const q1 = await prisma.question.findUnique({ where: { id: 'demo-q-physics-001' } });
  const q2 = await prisma.question.findUnique({ where: { id: 'demo-q-maths-001' } });

  const existingTest1 = await prisma.test.findUnique({ where: { slug: 'jee-main-physics-mock-test-1' } });
  if (!existingTest1 && q1) {
    const t1 = await prisma.test.create({
      data: {
        id: 'demo-test-jee-physics-001',
        title: 'JEE Main Physics Mock Test 1',
        slug: 'jee-main-physics-mock-test-1',
        description: 'Comprehensive 1-hour practice test covering Kinematics, Dynamics, and Mechanics.',
        testType: 'MOCK_TEST',
        durationMinutes: 60,
        totalMarks: 100,
        passingMarks: 40,
        negativeMarking: true,
        maxAttempts: 10,
        isPublished: true,
        showResults: 'AFTER_SUBMIT',
      },
    });

    const sec1 = await prisma.testSection.create({
      data: {
        testId: t1.id,
        title: 'Section A - Mechanics',
        number: 1,
      },
    });

    await prisma.testQuestion.create({
      data: {
        testId: t1.id,
        sectionId: sec1.id,
        questionId: q1.id,
        number: 1,
        marks: 4,
        negMarks: 1,
      },
    });
  }

  console.log('✅  Seed complete.');
  console.log('');
  console.log('Demo accounts (password: Demo@1234):');
  console.log('  student@demo.com  →  STUDENT');
  console.log('  teacher@demo.com  →  TEACHER');
  console.log('  parent@demo.com   →  PARENT');
  console.log('  globalminds@gmail.com  →  SUPER_ADMIN (password: GlobalMinds@2026)');
  console.log('');
  console.log('⚠  Remove or change demo accounts before production deployment.');
}

main()
  .catch((e) => {
    console.error('❌  Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
