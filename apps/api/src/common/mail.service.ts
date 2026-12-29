import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { decrypt, encrypt } from './crypto.util';
import { isLocale, translate } from '../i18n/translate';
import { createTransport, type Transporter } from 'nodemailer';

export interface MailMessage {
  to: string; subject: string; text: string;
  html?: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
  /** Person the message is from: shown as the sender's name, and replies go to them. */
  sender?: { name: string; email: string };
  /** Header lines, when they differ from the one address being delivered to. */
  headers?: { to: string[]; cc: string[] };
  /** Organization whose administrators may see this message in the delivery log. */
  organizationId?: string;
}

const MAX_ATTEMPTS = 5;
const KEEP_SENT_DAYS = 90;
/** Wait before attempt n+1: 1, 5, 30 minutes, then 2 hours. */
const backoffMs = (attempts: number) => [1, 5, 30, 120][Math.min(attempts, 4) - 1] * 60_000;

/**
 * Sends through SMTP when SMTP_HOST and MAIL_FROM are set; otherwise only the subject is written to the server log.
 * Bodies hold password-reset and signing links: MAIL_LOG_BODY=true shows them on a development machine, never in production.
 * Recent messages are kept in memory (capped) so tests can read them.
 */
@Injectable()
export class MailService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.OUTBOX_POLL_MS === '0') return; // tests call retryDue() themselves
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = true;
      this.retryDue().catch((e) => this.log.error(e)).finally(() => (this.running = false));
    }, 60_000);
  }
  onModuleDestroy() { clearInterval(this.timer); }

  private readonly log = new Logger('Mail');
  readonly sent: MailMessage[] = [];
  private transport?: Transporter;

  get delivers() { return !!(process.env.SMTP_HOST && process.env.MAIL_FROM); }

  /** Throws when the mail server refuses the message. */
  async deliver(m: MailMessage) {
    if (!this.delivers) throw new Error('No mail server is configured');
    const host = process.env.SMTP_HOST!, port = Number(process.env.SMTP_PORT ?? 587);
    this.transport ??= createTransport({
      host, port, secure: port === 465, requireTLS: port !== 465 && !['localhost', '127.0.0.1'].includes(host),
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
    });
    // The From address is always ours: sending as a user's own domain would be forging it.
    const from = process.env.MAIL_FROM!;
    await this.transport.sendMail({
      from: m.sender ? { name: m.sender.name, address: from } : from, replyTo: m.sender?.email,
      to: m.headers?.to ?? m.to, cc: m.headers?.cc, envelope: { from, to: m.to }, subject: m.subject, text: m.text, html: m.html, attachments: m.attachments,
    });
  }

  /** Our own plain-text messages in the recipient's language (else the organization's). Text a person wrote is never changed. */
  private async localized(m: MailMessage): Promise<MailMessage> {
    if (m.html || m.sender) return m;
    try {
      const user = await this.prisma.user.findUnique({ where: { email: m.to.toLowerCase() }, select: { locale: true } });
      const org = !user?.locale && m.organizationId ? await this.prisma.organization.findUnique({ where: { id: m.organizationId }, select: { locale: true } }) : null;
      const locale = user?.locale ?? org?.locale;
      return isLocale(locale) && locale !== 'en' ? { ...m, subject: translate(m.subject, locale), text: translate(m.text, locale) } : m;
    } catch { return m; }
  }

  /**
   * For system messages: a mail server fault is never passed to the caller. A failed message is queued and retried
   * unless `retry` is false (for senders that track failures themselves). Returns whether it went out now.
   */
  async send(message: MailMessage, opts: { retry?: boolean } = {}): Promise<boolean> {
    const m = await this.localized(message);
    this.sent.push(m);
    if (this.sent.length > 200) this.sent.shift();
    if (!this.delivers) {
      if (process.env.MAIL_LOG_BODY === 'true' && process.env.NODE_ENV !== 'production') this.log.log(`To: ${m.to} | ${m.subject}\n${m.text}`);
      else this.log.log(`Not sent (no mail server configured): ${m.subject}`);
      return true;
    }
    let error: string | null = null;
    try { await this.deliver(m); }
    catch (e) { error = (e as Error).message.slice(0, 500); this.log.error(`could not send "${m.subject}": ${error}`); }
    const retry = !!error && opts.retry !== false;
    try {
      await this.prisma.systemEmail.create({
        data: {
          organizationId: m.organizationId, to: m.to, subject: m.subject.slice(0, 300), attempts: 1, lastError: error,
          status: !error ? 'SENT' : retry ? 'QUEUED' : 'FAILED',
          sentAt: error ? null : new Date(),
          nextAttemptAt: retry ? new Date(Date.now() + backoffMs(1)) : null,
          // Bodies can hold sign-in and signing links: kept only while delivery is outstanding, and encrypted.
          payload: error ? encrypt(JSON.stringify(m)) : null,
        },
      });
    } catch (e) { this.log.error(`could not record delivery: ${(e as Error).message}`); }
    return !error;
  }

  /** Delivers queued messages that are due, and drops old log rows. */
  async retryDue(now = new Date()) {
    if (!this.delivers) return { sent: 0, failed: 0 };
    let sent = 0, failed = 0;
    const due = await this.prisma.systemEmail.findMany({ where: { status: 'QUEUED', nextAttemptAt: { lte: now } }, orderBy: { nextAttemptAt: 'asc' }, take: 50 });
    for (const row of due) {
      // Leased before sending, so two servers cannot both take it.
      const claim = await this.prisma.systemEmail.updateMany({ where: { id: row.id, status: 'QUEUED', attempts: row.attempts, nextAttemptAt: { lte: now } }, data: { nextAttemptAt: new Date(now.getTime() + 5 * 60_000) } });
      if (!claim.count) continue;
      const attempts = row.attempts + 1;
      try {
        await this.deliver(JSON.parse(decrypt(row.payload!)));
        await this.prisma.systemEmail.update({ where: { id: row.id }, data: { status: 'SENT', attempts, sentAt: new Date(), nextAttemptAt: null, lastError: null, payload: null } });
        sent++;
      } catch (e) {
        const last = attempts >= MAX_ATTEMPTS;
        await this.prisma.systemEmail.update({ where: { id: row.id }, data: { status: last ? 'FAILED' : 'QUEUED', attempts, lastError: (e as Error).message.slice(0, 500), nextAttemptAt: last ? null : new Date(now.getTime() + backoffMs(attempts)) } });
        if (last) failed++;
      }
    }
    await this.prisma.systemEmail.deleteMany({ where: { status: 'SENT', sentAt: { lt: new Date(now.getTime() - KEEP_SENT_DAYS * 86_400_000) } } });
    return { sent, failed };
  }
}
