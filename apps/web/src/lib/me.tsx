'use client';
import { createContext, useContext } from 'react';
export interface Me { user: { id: string; fullName: string; email: string; emailVerified: boolean; mfaEnabled: boolean; locale?: string | null; timeZone?: string | null }; organizationId: string; mfaRequired: boolean; organizations: { id: string; name: string; slug: string; gstin?: string | null; stateCode?: string | null; locale?: string | null; timeZone?: string | null }[]; products: { key: string; name: string }[]; permissions: string[]; roles: { name: string }[] }
export const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx)!;

