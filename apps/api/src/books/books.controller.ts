import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Header } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BooksService } from './books.service';
import { ReportsService } from './reports.service';
import * as d from './books.dto';
import * as n from './notes.dto';
import { BooksExtraService } from './notes.service';
import { BooksReconService } from './recon.service';
import * as rc from './recon.dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const R = RequirePermissions('books.read'), W = RequirePermissions('books.write'), A = RequirePermissions('books.admin');
type U = AuthUser;
const id = () => Param('id', ParseUUIDPipe);

@ApiTags('books') @ApiBearerAuth() @RequireProduct('books')
@Controller('books')
export class BooksController {
  constructor(private s: BooksService, private r: ReportsService, private x: BooksExtraService, private rec: BooksReconService) {}
  @Get('bank/accounts') @R bAcc(@CurrentUser() u: U) { return this.rec.accounts(u); }
  @Post('bank/import') @W bImp(@CurrentUser() u: U, @Body() b: rc.ImportDto) { return this.rec.import(u, b); }
  @Post('bank/import-file') @W bImpFile(@CurrentUser() u: U, @Body() b: rc.StatementFileDto) { return this.rec.importFile(u, b); }
  @Get('bank/lines') @R bLines(@CurrentUser() u: U, @Query() q: rc.BankListQ) { return this.rec.list(u, q); }
  @Get('bank/summary') @R bSum(@CurrentUser() u: U, @Query() q: rc.AccountQ) { return this.rec.summary(u, q); }
  @Post('bank/auto-match') @W bAuto(@CurrentUser() u: U, @Body() b: rc.AccountQ) { return this.rec.autoMatch(u, b); }
  @Get('bank/lines/:id/candidates') @R bCand(@CurrentUser() u: U, @id() i: string) { return this.rec.candidates(u, i); }
  @Post('bank/lines/:id/match') @W bMatch(@CurrentUser() u: U, @id() i: string, @Body() b: rc.MatchDto) { return this.rec.match(u, i, b); }
  @Post('bank/lines/:id/unmatch') @W bUn(@CurrentUser() u: U, @id() i: string) { return this.rec.unmatch(u, i); }
  @Post('bank/lines/:id/entry') @W bEntry(@CurrentUser() u: U, @id() i: string, @Body() b: rc.EntryFromLineDto) { return this.rec.createEntry(u, i, b); }
  @Post('year-close') @A closeYear(@CurrentUser() u: U, @Body() b: rc.YearCloseDto) { return this.rec.closeYear(u, b.yearEnd); }
  @Get('period-lock') @R getLock(@CurrentUser() u: U) { return this.rec.getLock(u); }
  @Put('period-lock') @A setLock(@CurrentUser() u: U, @Body() b: rc.LockDto) { return this.rec.setLock(u, b); }
  @Get('credit-notes') @R cns(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.x.listNotes(u, 'CREDIT', q); }
  @Post('credit-notes') @W mkCn(@CurrentUser() u: U, @Body() b: n.NoteDto) { return this.x.createNote(u, 'CREDIT', b); }
  @Get('credit-notes/:id') @R cn(@CurrentUser() u: U, @id() i: string) { return this.x.getNote(u, 'CREDIT', i); }
  @Post('credit-notes/:id/void') @W voidCn(@CurrentUser() u: U, @id() i: string) { return this.x.voidNote(u, 'CREDIT', i); }
  @Get('debit-notes') @R dns(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.x.listNotes(u, 'DEBIT', q); }
  @Post('debit-notes') @W mkDn(@CurrentUser() u: U, @Body() b: n.NoteDto) { return this.x.createNote(u, 'DEBIT', b); }
  @Get('debit-notes/:id') @R dn(@CurrentUser() u: U, @id() i: string) { return this.x.getNote(u, 'DEBIT', i); }
  @Post('debit-notes/:id/void') @W voidDn(@CurrentUser() u: U, @id() i: string) { return this.x.voidNote(u, 'DEBIT', i); }
  @Get('purchase-orders/unbilled') @R unb(@CurrentUser() u: U) { return this.x.unbilledPOs(u); }
  @Post('bills/from-po') @W poBill(@CurrentUser() u: U, @Body() b: n.PoBillDto) { return this.x.billFromPO(u, b); }
  @Get('salary-payments') @A salRuns(@CurrentUser() u: U) { return this.x.salaryRuns(u); }
  @Post('salary-payments') @A paySal(@CurrentUser() u: U, @Body() b: n.SalaryPaymentDto) { return this.x.paySalary(u, b); }
  @Get('reports/payables-aging') @R pAging(@CurrentUser() u: U) { return this.x.payablesAging(u); }
  @Get('reports/grni') @R grni(@CurrentUser() u: U) { return this.x.grniReport(u); }

  @Get('dashboard') @R dash(@CurrentUser() u: U) { return this.r.dashboard(u); }

  @Get('accounts') @R accounts(@CurrentUser() u: U) { return this.s.accounts(u); }
  @Post('accounts') @A mkAcct(@CurrentUser() u: U, @Body() b: d.AccountDto) { return this.s.createAccount(u, b); }
  @Patch('accounts/:id') @A upAcct(@CurrentUser() u: U, @id() i: string, @Body() b: d.AccountPatchDto) { return this.s.patchAccount(u, i, b); }

  @Get('parties') @R parties(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listParties(u, q); }
  @Post('parties') @W mkParty(@CurrentUser() u: U, @Body() b: d.PartyDto) { return this.s.createParty(u, b); }
  @Patch('parties/:id') @W upParty(@CurrentUser() u: U, @id() i: string, @Body() b: d.PartyPatchDto) { return this.s.patchParty(u, i, b); }
  @Delete('parties/:id') @W rmParty(@CurrentUser() u: U, @id() i: string) { return this.s.deleteParty(u, i); }

  @Get('invoices') @R invoices(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listDocs(u, 'invoice', q); }
  @Post('invoices') @W mkInv(@CurrentUser() u: U, @Body() b: d.InvoiceDto) { return this.s.createInvoice(u, b); }
  @Get('invoices/:id') @R inv(@CurrentUser() u: U, @id() i: string) { return this.s.getDoc(u, 'invoice', i); }
  @Patch('invoices/:id') @W upInv(@CurrentUser() u: U, @id() i: string, @Body() b: d.InvoicePatchDto) { return this.s.updateDraft(u, 'invoice', i, b); }
  @Delete('invoices/:id') @W rmInv(@CurrentUser() u: U, @id() i: string) { return this.s.deleteDraft(u, 'invoice', i); }
  @Post('invoices/:id/send') @W sendInv(@CurrentUser() u: U, @id() i: string) { return this.s.finalize(u, 'invoice', i); }
  @Post('invoices/:id/void') @W voidInv(@CurrentUser() u: U, @id() i: string) { return this.s.voidDoc(u, 'invoice', i); }

  @Get('bills') @R bills(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listDocs(u, 'bill', q); }
  @Post('bills') @W mkBill(@CurrentUser() u: U, @Body() b: d.BillDto) { return this.s.createBill(u, b); }
  @Get('bills/:id') @R bill(@CurrentUser() u: U, @id() i: string) { return this.s.getDoc(u, 'bill', i); }
  @Patch('bills/:id') @W upBill(@CurrentUser() u: U, @id() i: string, @Body() b: d.InvoicePatchDto) { return this.s.updateDraft(u, 'bill', i, b); }
  @Delete('bills/:id') @W rmBill(@CurrentUser() u: U, @id() i: string) { return this.s.deleteDraft(u, 'bill', i); }
  @Post('bills/:id/approve') @W apprBill(@CurrentUser() u: U, @id() i: string) { return this.s.finalize(u, 'bill', i); }
  @Post('bills/:id/void') @W voidBill(@CurrentUser() u: U, @id() i: string) { return this.s.voidDoc(u, 'bill', i); }

  @Get('payments') @R pays(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listPayments(u, q); }
  @Post('payments') @W pay(@CurrentUser() u: U, @Body() b: d.PaymentDto) { return this.s.recordPayment(u, b); }

  @Get('expenses') @R exps(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listExpenses(u, q); }
  @Post('expenses') @W mkExp(@CurrentUser() u: U, @Body() b: d.ExpenseDto) { return this.s.createExpense(u, b); }

  @Get('journal') @R journal(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listJournal(u, q); }
  @Post('journal') @A mkJe(@CurrentUser() u: U, @Body() b: d.JournalDto) { return this.s.manualJournal(u, b); }
  @Post('journal/opening-balances') @A opening(@CurrentUser() u: U, @Body() b: d.OpeningBalancesDto) { return this.s.openingBalances(u, b); }
  @Post('journal/:id/reverse') @A revJe(@CurrentUser() u: U, @id() i: string) { return this.s.reverseJournal(u, i); }

  @Get('reports/trial-balance') @R tb(@CurrentUser() u: U, @Query() q: d.RangeQ) { return this.r.trialBalance(u, q.to); }
  @Get('reports/profit-loss') @R pl(@CurrentUser() u: U, @Query() q: d.RangeQ) { return this.r.profitAndLoss(u, q.from, q.to); }
  @Get('reports/balance-sheet') @R bs(@CurrentUser() u: U, @Query() q: d.RangeQ) { return this.r.balanceSheet(u, q.to); }
  @Get('reports/general-ledger') @R gl(@CurrentUser() u: U, @Query() q: d.RangeQ) { return this.r.generalLedger(u, q.accountId, q.from, q.to); }
  @Get('reports/receivables-aging') @R aging(@CurrentUser() u: U) { return this.r.receivablesAging(u); }
  @Get('reports/gst-summary') @R gst(@CurrentUser() u: U, @Query() q: d.RangeQ) { return this.r.gstSummary(u, q.from, q.to); }
  @Get('reports/gstr1.csv') @R @Header('Content-Type', 'text/csv; charset=utf-8') gstr1(@CurrentUser() u: U, @Query() q: d.RangeQ) { return this.r.outwardSupplies(u, q.from, q.to); }
  @Get('reports/cash-movements') @R cf(@CurrentUser() u: U, @Query() q: d.RangeQ) { return this.r.cashFlow(u, q.from, q.to); }
}
