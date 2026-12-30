import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

const MAXQ = 1_000_000, MAXP = 1_000_000_000_000;
const str = (a: number, b: number) => Length(a, b);

export class CategoryDto { @IsString() @str(1, 80) name: string }
export class ProductDto {
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._\-\/]{0,39}$/, { message: 'sku: letters, digits, . _ - / (max 40)' }) sku: string;
  @IsString() @str(1, 160) name: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsString() @str(1, 20) unit?: string;
  @IsOptional() @IsString() @Matches(/^[0-9A-Za-z\-]{4,32}$/, { message: 'barcode: 4-32 alphanumeric characters' }) barcode?: string;
  @IsOptional() @IsIn(['NONE', 'BATCH', 'SERIAL']) tracking?: string;
  @IsOptional() @IsInt() @Min(0) @Max(MAXP) costPaise?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAXP) sellPaise?: number;
  @IsOptional() @IsString() @Matches(/^[0-9]{4,8}$/) hsn?: string;
  @IsOptional() @IsIn([0, 5, 12, 18, 28]) gstRate?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAXQ) reorderLevel?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAXQ) reorderQty?: number;
}
export class ProductPatchDto {
  @IsOptional() @IsString() @str(1, 160) name?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsString() @str(1, 20) unit?: string;
  @IsOptional() @IsString() @Matches(/^[0-9A-Za-z\-]{4,32}$/) barcode?: string;
  @IsOptional() @IsIn(['NONE', 'BATCH', 'SERIAL']) tracking?: string;
  @IsOptional() @IsInt() @Min(0) @Max(MAXP) costPaise?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAXP) sellPaise?: number;
  @IsOptional() @IsString() @Matches(/^[0-9]{4,8}$/) hsn?: string;
  @IsOptional() @IsIn([0, 5, 12, 18, 28]) gstRate?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAXQ) reorderLevel?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAXQ) reorderQty?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class WarehouseDto {
  @IsString() @Matches(/^[A-Za-z0-9\-]{1,12}$/, { message: 'code: 1-12 letters/digits/dash' }) code: string;
  @IsString() @str(1, 100) name: string;
  @IsOptional() @IsString() @str(1, 300) address?: string;
}
export class WarehousePatchDto {
  @IsOptional() @IsString() @str(1, 100) name?: string;
  @IsOptional() @IsString() @str(1, 300) address?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() autoReorder?: boolean;
}
export class PartnerDto {
  @IsIn(['SUPPLIER', 'CUSTOMER']) kind: string;
  @IsString() @str(1, 120) name: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @str(5, 20) phone?: string;
  @IsOptional() @IsString() @str(1, 300) address?: string;
}

export class StockLineDto {
  @IsUUID() productId: string;
  @IsInt() @Min(1) @Max(MAXQ) qty: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAXP) unitCostPaise?: number;
  @IsOptional() @IsString() @str(1, 60) batchNo?: string;
  @IsOptional() @IsDateString() mfgDate?: string;
  @IsOptional() @IsDateString() expiryDate?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(1000) @IsString({ each: true }) @Length(1, 64, { each: true }) serialNos?: string[];
}
class Lines { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => StockLineDto) lines: StockLineDto[] }
export class ReceiptDto extends Lines { @IsUUID() warehouseId: string; @IsOptional() @IsString() @str(1, 200) note?: string }
export class IssueDto extends Lines { @IsUUID() warehouseId: string; @IsOptional() @IsString() @str(1, 200) note?: string }
export class TransferDto extends Lines { @IsUUID() fromWarehouseId: string; @IsUUID() toWarehouseId: string; @IsOptional() @IsString() @str(1, 200) note?: string }
export class AdjustmentDto {
  @IsUUID() warehouseId: string;
  @IsUUID() productId: string;
  @IsInt() @Min(-MAXQ) @Max(MAXQ) delta: number;
  @IsString() @str(2, 200) reason: string;
  @IsOptional() @IsInt() @Min(0) @Max(MAXP) unitCostPaise?: number;
  @IsOptional() @IsString() @str(1, 60) batchNo?: string;
  @IsOptional() @IsDateString() expiryDate?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(1000) @IsString({ each: true }) serialNos?: string[];
}

export class PoLineDto { @IsUUID() productId: string; @IsInt() @Min(1) @Max(MAXQ) qty: number; @IsInt() @Min(0) @Max(MAXP) unitCostPaise: number; /** An alternate unit of the product; qty and cost are then per that unit. */ @IsOptional() @IsString() @str(1, 20) uom?: string }
export class SoLineDto { @IsUUID() productId: string; @IsInt() @Min(1) @Max(MAXQ) qty: number; /** Left out: the customer's price list, else the product's selling price. */ @IsOptional() @IsInt() @Min(0) @Max(MAXP) unitPricePaise?: number; @IsOptional() @IsString() @str(1, 20) uom?: string }
export class PurchaseOrderDto {
  @IsUUID() supplierId: string; @IsUUID() warehouseId: string;
  @IsOptional() @IsDateString() expectedDate?: string; @IsOptional() @IsString() @str(1, 500) notes?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => PoLineDto) lines: PoLineDto[];
}
export class SalesOrderDto {
  @IsUUID() customerId: string; @IsUUID() warehouseId: string; @IsOptional() @IsString() @str(1, 500) notes?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => SoLineDto) lines: SoLineDto[];
}
export class MoveLineDto {
  @IsUUID() lineId: string; @IsInt() @Min(1) @Max(MAXQ) qty: number;
  @IsOptional() @IsString() @str(1, 60) batchNo?: string; @IsOptional() @IsDateString() mfgDate?: string; @IsOptional() @IsDateString() expiryDate?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(1000) @IsString({ each: true }) serialNos?: string[];
}
export class OrderMoveDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => MoveLineDto) lines: MoveLineDto[] }
export class ReorderPoDto { @IsUUID() supplierId: string; @IsUUID() warehouseId: string; @IsArray() @ArrayMinSize(1) @IsUUID('4', { each: true }) productIds: string[] }

export class ListQ {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsOptional() @IsUUID() productId?: string;
  @IsOptional() @IsIn(['SUPPLIER', 'CUSTOMER']) kind?: string;
  @IsOptional() @IsIn(['true']) lowStock?: string;
  @IsOptional() @IsIn(['true']) activeOnly?: string;
  @IsOptional() @IsString() type?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) days?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
