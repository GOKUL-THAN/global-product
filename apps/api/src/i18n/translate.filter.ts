import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { localeOf, translate } from './translate';

/** Error messages in the caller's language. English answers are left exactly as the framework builds them. */
@Catch(HttpException)
export class TranslateFilter extends BaseExceptionFilter {
  catch(error: HttpException, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const locale = localeOf(http.getRequest().headers['accept-language']);
    if (locale === 'en') return super.catch(error, host);
    const status = error.getStatus(), raw = error.getResponse();
    const body: any = typeof raw === 'string' ? { statusCode: status, message: raw } : { ...raw };
    if (typeof body.message === 'string') body.message = translate(body.message, locale);
    else if (Array.isArray(body.message)) body.message = body.message.map((m: unknown) => (typeof m === 'string' ? translate(m, locale) : m));
    http.getResponse().status(status).json(body);
  }
}
