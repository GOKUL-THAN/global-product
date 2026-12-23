import { SetMetadata } from '@nestjs/common';
export interface AuthUser { id: string; email: string; isSuperAdmin: boolean; organizationId: string; sessionId: string; permissions: Set<string> }
export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const PERMS = 'perms';
export const RequirePermissions = (...p: string[]) => SetMetadata(PERMS, p);
export const PRODUCT = 'product';
export const RequireProduct = (key: string) => SetMetadata(PRODUCT, key);
