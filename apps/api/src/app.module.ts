import { UnsubscribeController, UnsubscribeService } from './campaigns/unsubscribe';
import { BooksTaxController, BooksTaxService } from './books/tax/tax';
import { DeskWatch } from './desk/desk-watch';
import { CrmPipelineService } from './crm/pipelines';
import { MailboxController, MailboxService } from './mailbox/mailbox';
import { SearchController, SearchService } from './search/search';
import { PublicPortalsController, PublicPortalsService } from './public/public-portals';
import { AiController, AiService } from './ai/ai';
import { SsoController, SsoService } from './auth/sso';
import { AiHelpersController, AiHelpersService } from './ai/helpers';
import { AiModel } from './ai/model';
import { AiTools } from './ai/tools';
import { CreatorController, CreatorService } from './creator/creator';
import { CommerceController, CommerceService, PublicShopController } from './commerce/commerce';
import { BillingController, BillingPortalController, BillingService } from './billing/billing';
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
import { BooksTaxController, BooksTaxService } from './books/tax/tax';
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
import { InsightsController, InsightsService } from './insights/insights';
import { PurchaseRequestController, PurchaseRequestService } from './inventory/purchase-requests';
import { ExecutiveController, ExecutiveService } from './analytics/executive';
import { ComplianceController, ComplianceService } from './compliance/compliance';
import { WorkspaceController, WorkspaceService } from './platform/workspace';
import { CustomAnalyticsController, CustomAnalyticsService } from './analytics/custom';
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
import { CustomersController, CustomersService } from './customers/customers';
import { TrackingController, TrackingService } from './campaigns/tracking';
import { DeskChannelsController, DeskInboundService, PublicDeskController } from './desk/inbound';
import { PublicOfferController, RecruitOffersController, RecruitOffersService } from './recruit/offers';
import { InventoryExtrasController, InventoryExtrasService } from './inventory/extras';
import { HrExtrasController, HrExtrasService } from './people/hr-extras';
import { ProjectPortalController, ProjectPortalService, PublicProjectController } from './projects/portal';
import { ExpenseExtrasController, ExpenseExtrasService } from './expense/extras';
import { RecurringController, RecurringService } from './books/recurring';
import { AssetsController, AssetsService } from './books/assets';
import { CrmSalesController, CrmSalesService } from './crm/sales';
import { FileLinkController, PublicLinkController, QuoteLinkController, ShareLinkService } from './public/share-links';

@Controller()
class HealthController {
  constructor(private prisma: PrismaService) {}
  @Public() @Get('health')
  async health() { await this.prisma.$queryRaw`SELECT 1`; return { status: 'ok', db: 'up', time: new Date().toISOString() }; }
}

if (process.env.ENABLE_TEST_MAILBOX === 'true' && process.env.NODE_ENV === 'production') throw new Error('ENABLE_TEST_MAILBOX must never be enabled in production');

import { FulfilmentController, FulfilmentService } from './inventory/fulfilment';
import { BooksMoreController, BooksMoreService } from './books/extras';
import { PeopleMoreController, PeopleMoreService } from './people/more';
import { ReferralController, ReferralService } from './recruit/referrals';
import { ProjectExtrasController, ProjectExtrasService } from './projects/more';
import { DeskRoutingController, DeskRoutingService } from './desk/routing';
import { CrmRulesController, CrmRulesService } from './crm/stage-rules';
import { JourneyController, PublicPageController, JourneyService } from './campaigns/journeys';
import { WorkDriveMoreController, WorkDriveMoreService } from './workdrive/more';
import { CreatorMoreController, PublicCreatorController, CreatorMoreService } from './creator/more';
import { MailRulesController, MailRulesService } from './mailbox/rules';
import { AiInstructionsController, AiInstructionsService } from './ai/instructions';
import { BookingsController, PublicBookingsController, BookingsService } from './bookings/bookings';
import { ChatController, ChatService } from './chat/chat';
import { SurveysController, PublicSurveysController, SurveysService } from './surveys/surveys';
import { customFieldControllers, CustomFieldsService } from './common/custom-fields';

@Module({
  imports: [
    PrismaModule, CommonModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: Number(process.env.THROTTLE_LIMIT ?? 100) }]),
  ],
  controllers: [...customFieldControllers, BooksTaxController, CustomersController, SurveysController, PublicSurveysController, ChatController, BookingsController, PublicBookingsController, AiInstructionsController, MailRulesController, CreatorMoreController, PublicCreatorController, WorkDriveMoreController, JourneyController, PublicPageController, CrmRulesController, DeskRoutingController, ProjectExtrasController, ReferralController, PeopleMoreController, BooksMoreController, FulfilmentController, HealthController, PurchaseRequestController, ExecutiveController, ComplianceController, SsoController, AiHelpersController, InsightsController, WorkspaceController, CustomAnalyticsController, TrackingController, DeskChannelsController, PublicDeskController, RecruitOffersController, PublicOfferController, InventoryExtrasController, HrExtrasController, ProjectPortalController, PublicProjectController, ExpenseExtrasController, CronController, RecurringController, AssetsController, CrmSalesController, QuoteLinkController, FileLinkController, PublicLinkController, DeskExtrasController, PublicCsatController, WebhookController, UnsubscribeController, PublicPortalsController, SearchController, MailboxController, AiController, CreatorController, CommerceController, PublicShopController, BillingController, BillingPortalController, FlowController, ExpenseController, RecruitController, FormsController, PublicFormsController, NotificationsController, AuthController, AdminController, CrmController, BooksController, StockTakeController, InventoryController, BooksPlanningController, PlanningController, ProjectsController, PeopleController, DeskController, AnalyticsController, CampaignsController, WorkDriveController, SignController, SignPublicController, IntegrationController, ...(process.env.ENABLE_TEST_MAILBOX === 'true' ? [TestMailboxController] : [])],
  providers: [
    BooksTaxService, CustomFieldsService, CustomersService, SurveysService, ChatService, BookingsService, AiInstructionsService, MailRulesService, CreatorMoreService, WorkDriveMoreService, JourneyService, CrmRulesService, DeskRoutingService, ProjectExtrasService, ReferralService, PeopleMoreService, BooksMoreService, FulfilmentService, AuthService, PurchaseRequestService, ExecutiveService, ComplianceService, SsoService, AiHelpersService, InsightsService, WorkspaceService, CustomAnalyticsService, AdminService, TrackingService, DeskInboundService, RecruitOffersService, InventoryExtrasService, HrExtrasService, ProjectPortalService, ExpenseExtrasService, RecurringService, AssetsService, CrmSalesService, ShareLinkService, StockTakeService, BooksPlanningService, DeskExtrasService, WebhookService, UnsubscribeService, DeskWatch, PublicPortalsService, SearchService, MailboxService, AiService, AiModel, AiTools, CreatorService, CommerceService, BillingService, FlowService, ExpenseService, RecruitService, FormsService, DriveIntegration, CrmIntegration, CatalogService, CrmService, BooksService, ReportsService, LedgerService, InventoryService, StockService, OutboxService, BooksIntegration, ProjectsService, PlanningService, PeopleService, DeskService, BooksExtraService, CrmQuotesService, CrmPipelineService, BooksReconService, AnalyticsService, CampaignsService, WorkDriveService, SignService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
