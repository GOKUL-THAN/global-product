import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { enquirySchema } from '@/lib/validations';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { classifyEnquiry } from '@/lib/enquiry-classification';
import { buildWhatsAppLink } from '@/lib/whatsapp';
import { getContact } from '@/lib/content/server';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request.headers);
    const rate = checkRateLimit(`enquiry:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many enquiries submitted. Please wait a few minutes or call us directly.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
      );
    }

    const body = await request.json();
    const parsed = enquirySchema.safeParse({
      ...body,
      consentGiven: body?.consentGiven ?? true,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message, details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const duplicate = await prisma.enquiry.findFirst({
      where: { phone: data.phone, createdAt: { gte: since24h } },
      select: { id: true, referenceNo: true },
    });

    const enquiry = await prisma.enquiry.create({
      data: {
        name: data.name,
        email: data.email || null,
        phone: data.phone,
        interest: data.interest || null,
        studentClass: data.studentClass || null,
        board: data.board || null,
        classification: classifyEnquiry(data),
        learningFormat: data.learningFormat || null,
        message: data.message || null,
        consentGiven: data.consentGiven,
        source: data.source || 'WEBSITE',
        notes: duplicate ? `Possible duplicate of ${duplicate.referenceNo} within 24 hours.` : null,
      },
      select: { id: true, referenceNo: true, name: true, phone: true, interest: true, message: true, createdAt: true },
    });

    // Build WhatsApp deep-link so academy can receive enquiry via WhatsApp in one click
    const whatsappLink = buildWhatsAppLink({
      id: enquiry.id,
      referenceNo: enquiry.referenceNo,
      name: enquiry.name,
      phone: enquiry.phone,
      interest: enquiry.interest,
      message: enquiry.message,
      createdAt: enquiry.createdAt,
    }, (await getContact()).whatsapp);

    return NextResponse.json(
      {
        message: 'Thank you for your enquiry! We will get back to you soon.',
        referenceNo: enquiry.referenceNo,
        duplicateDetected: Boolean(duplicate),
        whatsappLink,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Enquiry error:', error);
    return NextResponse.json(
      { error: 'Failed to submit enquiry. Please try again.' },
      { status: 500 }
    );
  }
}