import { NotificationService } from './notification.service';
import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { MailService } from './mail.service';
import { AccessService } from './access.service';
import { StorageService } from './storage.service';

@Global()
@Module({ providers: [AuditService, MailService, AccessService, StorageService, NotificationService], exports: [AuditService, MailService, AccessService, StorageService, NotificationService] })
export class CommonModule {}
