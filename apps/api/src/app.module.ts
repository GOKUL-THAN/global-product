import { UnsubscribeController, UnsubscribeService } from './campaigns/unsubscribe';
import { DeskWatch } from './desk/desk-watch';
import { MailboxController, MailboxService } from './mailbox/mailbox';
import { SearchController, SearchService } from './search/search';
import { PublicPortalsController, PublicPortalsService } from './public/public-portals';
import { AiController, AiService } from './ai/ai';
import { AiModel } from './ai/model';
import { AiTools } from './ai/tools';
import { CreatorController, CreatorService } from './creator/creator';
import { CommerceController, CommerceService, PublicShopController } from './commerce/commerce';
import { BillingController, BillingService } from './billing/billing';
import { FlowController, FlowService } from './automation/flow';
import { ExpenseController } from './expense/expense.controller';
import { ExpenseService } from './expense/expense.service';
import { RecruitController } from './recruit/recruit.controller';
import { RecruitService } from './recruit/recruit.service';
import { FormsController, FormsService, PublicFormsController } from './forms/forms';
import { DriveIntegration } from './integration/drive-integration.service';
import { CrmIntegration } from './integration/crm-integration.service';
import { NotificationsController } from './notifications/notifications.controller';
import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule, PrismaService } from './prisma/prisma.service';
import { CommonModule } from './common/common.module';
import { CatalogService } from './common/catalog.service';
import { JwtAuthGuard, PermissionsGuard } from './common/guards';
import { Public } from './common/auth.types';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { TestMailboxController } from './common/test-mailbox.controller';
import { BooksController } from './books/books.controller';
import { BooksService } from './books/books.service';
import { ReportsService } from './books/reports.service';
import { LedgerService } from './books/ledger.service';
import { InventoryController } from './inventory/inventory.controller';
import { InventoryService } from './inventory/inventory.service';
import { StockService } from './inventory/stock.service';
import { IntegrationController } from './integration/integration.controller';
import { OutboxService } from './integration/outbox.service';
import { BooksIntegration } from './integration/books-integration.service';
import { ProjectsController } from './projects/projects.controller';
import { ProjectsService } from './projects/projects.service';
import { PeopleController } from './people/people.controller';
import { PeopleService } from './people/people.service';
import { DeskController } from './desk/desk.controller';
import { DeskService } from './desk/desk.service';
import { BooksExtraService } from './books/notes.service';
import { CrmQuotesService } from './crm/quotes.service';
import { BooksReconService } from './books/recon.service';
import { AnalyticsController } from './analytics/analytics.controller';
import { AnalyticsService } from './analytics/analytics.service';
import { CrmController } from './crm/crm.controller';
import { CrmService } from './crm/crm.service';
import { CampaignsController } from './campaigns/campaigns.controller';
import { CampaignsService } from './campaigns/campaigns.service';
import { WorkDriveController } from './workdrive/workdrive.controller';
import { WorkDriveService } from './workdrive/workdrive.service';
import { SignController, SignPublicController } from './sign/sign.controller';
import { SignService } from './sign/sign.service';

import { WebhookController, WebhookService } from './platform/webhooks';

import { PlanningController, PlanningService } from './projects/planning';

import { DeskExtrasController, DeskExtrasService, PublicCsatController } from './desk/desk-extras';

import { StockTakeController, StockTakeService } from './inventory/stocktake';
import { BooksPlanningController, BooksPlanningService } from './books/planning';

import { CronController } from './platform/cron';
import { FileLinkController, PublicLinkController, QuoteLinkController, ShareLinkService } from './public/share-links';

@Controller()
class HealthController {
  constructor(private prisma: PrismaService) {}
  @Public() @Get('health')
  async health() { await this.prisma.$queryRaw`SELECT 1`; return { status: 'ok', db: 'up', time: new Date().toISOString() }; }
}

if (process.env.ENABLE_TEST_MAILBOX === 'true' && process.env.NODE_ENV === 'production') throw new Error('ENABLE_TEST_MAILBOX must never be enabled in production');

@Module({
  imports: [
    PrismaModule, CommonModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: Number(process.env.THROTTLE_LIMIT ?? 100) }]),
  ],
  controllers: [HealthController, CronController, QuoteLinkController, FileLinkController, PublicLinkController, DeskExtrasController, PublicCsatController, WebhookController, UnsubscribeController, PublicPortalsController, SearchController, MailboxController, AiController, CreatorController, CommerceController, PublicShopController, BillingController, FlowController, ExpenseController, RecruitController, FormsController, PublicFormsController, NotificationsController, AuthController, AdminController, CrmController, BooksController, StockTakeController, InventoryController, BooksPlanningController, PlanningController, ProjectsController, PeopleController, DeskController, AnalyticsController, CampaignsController, WorkDriveController, SignController, SignPublicController, IntegrationController, ...(process.env.ENABLE_TEST_MAILBOX === 'true' ? [TestMailboxController] : [])],
  providers: [
    AuthService, AdminService, ShareLinkService, StockTakeService, BooksPlanningService, DeskExtrasService, WebhookService, UnsubscribeService, DeskWatch, PublicPortalsService, SearchService, MailboxService, AiService, AiModel, AiTools, CreatorService, CommerceService, BillingService, FlowService, ExpenseService, RecruitService, FormsService, DriveIntegration, CrmIntegration, CatalogService, CrmService, BooksService, ReportsService, LedgerService, InventoryService, StockService, OutboxService, BooksIntegration, ProjectsService, PlanningService, PeopleService, DeskService, BooksExtraService, CrmQuotesService, BooksReconService, AnalyticsService, CampaignsService, WorkDriveService, SignService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
