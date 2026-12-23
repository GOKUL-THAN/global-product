import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import * as d from './inventory.dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const R = RequirePermissions('inventory.read'), W = RequirePermissions('inventory.write'), A = RequirePermissions('inventory.admin');
type U = AuthUser;
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('inventory') @ApiBearerAuth() @RequireProduct('inventory')
@Controller('inventory')
export class InventoryController {
  constructor(private s: InventoryService) {}
  @Get('dashboard') @R dash(@CurrentUser() u: U) { return this.s.dashboard(u); }

  @Get('categories') @R cats(@CurrentUser() u: U) { return this.s.categories(u); }
  @Post('categories') @W mkCat(@CurrentUser() u: U, @Body() b: d.CategoryDto) { return this.s.createCategory(u, b); }
  @Delete('categories/:id') @W rmCat(@CurrentUser() u: U, @Id() i: string) { return this.s.deleteCategory(u, i); }

  @Get('products') @R prods(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listProducts(u, q); }
  @Get('products/lookup') @R look(@CurrentUser() u: U, @Query('code') code: string) { return this.s.lookup(u, code); }
  @Post('products') @W mkProd(@CurrentUser() u: U, @Body() b: d.ProductDto) { return this.s.createProduct(u, b); }
  @Get('products/:id') @R prod(@CurrentUser() u: U, @Id() i: string) { return this.s.getProduct(u, i); }
  @Patch('products/:id') @W upProd(@CurrentUser() u: U, @Id() i: string, @Body() b: d.ProductPatchDto) { return this.s.patchProduct(u, i, b); }
  @Delete('products/:id') @W rmProd(@CurrentUser() u: U, @Id() i: string) { return this.s.deleteProduct(u, i); }

  @Get('warehouses') @R whs(@CurrentUser() u: U) { return this.s.warehouses(u); }
  @Post('warehouses') @A mkWh(@CurrentUser() u: U, @Body() b: d.WarehouseDto) { return this.s.createWarehouse(u, b); }
  @Patch('warehouses/:id') @A upWh(@CurrentUser() u: U, @Id() i: string, @Body() b: d.WarehousePatchDto) { return this.s.patchWarehouse(u, i, b); }

  @Get('partners') @R partners(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.partners(u, q); }
  @Post('partners') @W mkPartner(@CurrentUser() u: U, @Body() b: d.PartnerDto) { return this.s.createPartner(u, b); }

  @Post('receipts') @W receipt(@CurrentUser() u: U, @Body() b: d.ReceiptDto) { return this.s.receipt(u, b); }
  @Post('issues') @W issue(@CurrentUser() u: U, @Body() b: d.IssueDto) { return this.s.issueStock(u, b); }
  @Post('transfers') @W transfer(@CurrentUser() u: U, @Body() b: d.TransferDto) { return this.s.transfer(u, b); }
  @Post('adjustments') @A adjust(@CurrentUser() u: U, @Body() b: d.AdjustmentDto) { return this.s.adjust(u, b); }
  @Get('movements') @R moves(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.movements(u, q); }

  @Get('purchase-orders') @R pos(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listPOs(u, q); }
  @Post('purchase-orders') @W mkPo(@CurrentUser() u: U, @Body() b: d.PurchaseOrderDto) { return this.s.createPO(u, b); }
  @Get('purchase-orders/:id') @R po(@CurrentUser() u: U, @Id() i: string) { return this.s.getPO(u, i); }
  @Patch('purchase-orders/:id') @W upPo(@CurrentUser() u: U, @Id() i: string, @Body() b: d.PurchaseOrderDto) { return this.s.patchPO(u, i, b); }
  @Post('purchase-orders/:id/place') @W placePo(@CurrentUser() u: U, @Id() i: string) { return this.s.placePO(u, i); }
  @Post('purchase-orders/:id/receive') @W recvPo(@CurrentUser() u: U, @Id() i: string, @Body() b: d.OrderMoveDto) { return this.s.receivePO(u, i, b); }
  @Post('purchase-orders/:id/return') @W retPo(@CurrentUser() u: U, @Id() i: string, @Body() b: d.OrderMoveDto) { return this.s.returnPO(u, i, b); }
  @Post('purchase-orders/:id/cancel') @W canPo(@CurrentUser() u: U, @Id() i: string) { return this.s.cancelPO(u, i); }

  @Get('sales-orders') @R sos(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listSOs(u, q); }
  @Post('sales-orders') @W mkSo(@CurrentUser() u: U, @Body() b: d.SalesOrderDto) { return this.s.createSO(u, b); }
  @Get('sales-orders/:id') @R so(@CurrentUser() u: U, @Id() i: string) { return this.s.getSO(u, i); }
  @Patch('sales-orders/:id') @W upSo(@CurrentUser() u: U, @Id() i: string, @Body() b: d.SalesOrderDto) { return this.s.patchSO(u, i, b); }
  @Post('sales-orders/:id/confirm') @W confSo(@CurrentUser() u: U, @Id() i: string) { return this.s.confirmSO(u, i); }
  @Post('sales-orders/:id/fulfil') @W fulSo(@CurrentUser() u: U, @Id() i: string, @Body() b: d.OrderMoveDto) { return this.s.fulfilSO(u, i, b); }
  @Post('sales-orders/:id/return') @W retSo(@CurrentUser() u: U, @Id() i: string, @Body() b: d.OrderMoveDto) { return this.s.returnSO(u, i, b); }
  @Post('sales-orders/:id/cancel') @W canSo(@CurrentUser() u: U, @Id() i: string) { return this.s.cancelSO(u, i); }

  @Get('reports/valuation') @R val(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.valuation(u, q); }
  @Get('reports/stock') @R sum(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.stockSummary(u, q); }
  @Get('reports/reorder') @R reo(@CurrentUser() u: U) { return this.s.reorder(u); }
  @Post('reorder/purchase-order') @W reoPo(@CurrentUser() u: U, @Body() b: d.ReorderPoDto) { return this.s.reorderPO(u, b); }
  @Get('reports/expiring') @R exp(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.expiring(u, q.days); }
}
