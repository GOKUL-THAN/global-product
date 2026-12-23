import { Controller, Get, Query } from '@nestjs/common';
import { Public } from './auth.types';
import { MailService } from './mail.service';

/** E2E-only helper. Registered ONLY when ENABLE_TEST_MAILBOX=true; app refuses to boot with it in production. */
@Controller('__test')
export class TestMailboxController {
  constructor(private mail: MailService) {}
  @Public() @Get('mail')
  last(@Query('to') to: string, @Query('subject') subject?: string) {
    const m = [...this.mail.sent].reverse().find((x) => x.to === (to ?? '').toLowerCase() && (!subject || x.subject.includes(subject)));
    return m ?? null;
  }
}
