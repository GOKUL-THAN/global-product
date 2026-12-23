export const kindInfo = (kind: string) => kind === 'purchase'
  ? { api: 'purchase-orders', title: 'Purchase orders', partner: 'supplier', partnerKind: 'SUPPLIER', priceField: 'unitCostPaise', partnerField: 'supplierId', priceLabel: 'Unit cost (₹)' }
  : { api: 'sales-orders', title: 'Sales orders', partner: 'customer', partnerKind: 'CUSTOMER', priceField: 'unitPricePaise', partnerField: 'customerId', priceLabel: 'Unit price (₹)' };
