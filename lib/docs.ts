export const DOC = {
  sale: { table: 'sales', itemsTable: 'sale_items', fk: 'sale_id', partyTable: 'customers', partyFk: 'customer_id', ref: 'invoice_no',
    dateCol: 'sale_date', base: '/sales', title: 'Sales', noun: 'Invoice', partyLabel: 'Customer', newLabel: 'Create New Sale', cancelRpc: 'cancel_sale', createRpc: 'create_sale', updateRpc: 'update_sale' },
  purchase: { table: 'purchases', itemsTable: 'purchase_items', fk: 'purchase_id', partyTable: 'suppliers', partyFk: 'supplier_id', ref: 'ref_no',
    dateCol: 'purchase_date', base: '/purchases', title: 'Purchases', noun: 'Purchase', partyLabel: 'Supplier', newLabel: 'Create New Purchase', cancelRpc: 'cancel_purchase', createRpc: 'create_purchase', updateRpc: 'update_purchase' },
} as const
export type Kind = keyof typeof DOC
export const PARTY = {
  customers: { label: 'Customer', docTable: 'sales', fk: 'customer_id', ref: 'invoice_no', dateCol: 'sale_date', docBase: '/sales', base: '/customers' },
  suppliers: { label: 'Supplier', docTable: 'purchases', fk: 'supplier_id', ref: 'ref_no', dateCol: 'purchase_date', docBase: '/purchases', base: '/suppliers' },
} as const
export type PartyKind = keyof typeof PARTY
