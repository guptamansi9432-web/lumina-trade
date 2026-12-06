export const PRODUCT_UNITS = ['pcs', 'pack', 'box', 'sachet', 'bottle', 'kg', 'g', 'L', 'ml', 'dozen'] as const
export type ProductUnit = (typeof PRODUCT_UNITS)[number]
