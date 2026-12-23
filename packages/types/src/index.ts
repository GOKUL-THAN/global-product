export type ProductKey =
  | 'crm'
  | 'books'
  | 'inventory'
  | 'people'
  | 'projects'
  | 'desk'
  | 'campaigns'
  | 'analytics'
  | 'sign'
  | 'workdrive'
  | 'forms'
  | 'automation'
  | 'creator'
  | 'mail'
  | 'expense'
  | 'recruit'
  | 'billing'
  | 'commerce'
  | 'ai';

export interface SearchHit {
  product: string;
  type: string;
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

export interface PaginatedResponse<T> {
  total: number;
  page: number;
  pageSize: number;
  items: T[];
}
