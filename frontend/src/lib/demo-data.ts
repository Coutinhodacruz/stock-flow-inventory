export type Product = {
  id: string
  name: string
  sku: string
  category: string
  variant: string
  stock: number
  threshold: number
  cost: number
  price: number
  supplier: string
  status: 'In stock' | 'Low stock' | 'Out of stock'
}

export type Order = {
  id: string
  customer: string
  date: string
  items: number
  total: number
  status: 'Draft' | 'Confirmed' | 'Fulfilled' | 'Cancelled'
  channel: string
}

export const products: Product[] = [
  { id: 'PRD-1048', name: 'Everyday tote bag', sku: 'BAG-TOT-001', category: 'Bags', variant: 'Natural / Large', stock: 124, threshold: 20, cost: 4500, price: 12500, supplier: 'Lagos Leather Co.', status: 'In stock' },
  { id: 'PRD-1047', name: 'Linen wrap dress', sku: 'APP-LIN-042', category: 'Apparel', variant: 'Terracotta / M', stock: 8, threshold: 12, cost: 18000, price: 42000, supplier: 'Aso Textiles', status: 'Low stock' },
  { id: 'PRD-1046', name: 'Ceramic pour-over set', sku: 'HOM-CER-018', category: 'Homeware', variant: 'Sage / 2-piece', stock: 36, threshold: 8, cost: 7200, price: 18500, supplier: 'Clay House Studio', status: 'In stock' },
  { id: 'PRD-1045', name: 'Leather card holder', sku: 'ACC-LEA-006', category: 'Accessories', variant: 'Cognac / One size', stock: 5, threshold: 10, cost: 3500, price: 9500, supplier: 'Lagos Leather Co.', status: 'Low stock' },
  { id: 'PRD-1044', name: 'Cloud-knit cardigan', sku: 'APP-KNT-021', category: 'Apparel', variant: 'Oat / L', stock: 0, threshold: 6, cost: 22000, price: 56000, supplier: 'Aso Textiles', status: 'Out of stock' },
  { id: 'PRD-1043', name: 'Botanical candle', sku: 'HOM-CND-013', category: 'Homeware', variant: 'Cedar / 250g', stock: 42, threshold: 10, cost: 2800, price: 7500, supplier: 'Good Things NG', status: 'In stock' },
  { id: 'PRD-1042', name: 'Weekend duffel', sku: 'BAG-DUF-004', category: 'Bags', variant: 'Olive / 30L', stock: 17, threshold: 8, cost: 16000, price: 39000, supplier: 'Lagos Leather Co.', status: 'In stock' },
  { id: 'PRD-1041', name: 'Ribbed cotton tee', sku: 'APP-RIB-008', category: 'Apparel', variant: 'Ink / S', stock: 6, threshold: 15, cost: 6500, price: 16000, supplier: 'Aso Textiles', status: 'Low stock' },
  { id: 'PRD-1040', name: 'Stoneware breakfast bowl', sku: 'HOM-STN-003', category: 'Homeware', variant: 'Chalk / 14cm', stock: 63, threshold: 12, cost: 3200, price: 8500, supplier: 'Clay House Studio', status: 'In stock' },
]

export const salesOrders: Order[] = [
  { id: 'SO-2025-084', customer: 'The Goodlife Store', date: 'Today, 10:42 AM', items: 4, total: 127500, status: 'Confirmed', channel: 'WhatsApp' },
  { id: 'SO-2025-083', customer: 'Adaeze Okafor', date: 'Today, 9:18 AM', items: 2, total: 54500, status: 'Fulfilled', channel: 'Instagram' },
  { id: 'SO-2025-082', customer: 'Maison Lagos', date: 'Yesterday, 4:36 PM', items: 8, total: 318000, status: 'Confirmed', channel: 'Direct' },
  { id: 'SO-2025-081', customer: 'Kemi’s Closet', date: 'Yesterday, 2:12 PM', items: 3, total: 98000, status: 'Draft', channel: 'Instagram' },
  { id: 'SO-2025-080', customer: 'Urban Market NG', date: 'Jun 16, 11:05 AM', items: 12, total: 642000, status: 'Fulfilled', channel: 'Direct' },
  { id: 'SO-2025-079', customer: 'Zara Bello', date: 'Jun 15, 3:21 PM', items: 1, total: 42000, status: 'Cancelled', channel: 'WhatsApp' },
]

export const purchaseOrders: Order[] = [
  { id: 'PO-2025-031', customer: 'Aso Textiles', date: 'Today, 8:30 AM', items: 6, total: 285000, status: 'Confirmed', channel: 'Due Jun 21' },
  { id: 'PO-2025-030', customer: 'Clay House Studio', date: 'Yesterday, 1:15 PM', items: 4, total: 96000, status: 'Draft', channel: 'Due Jun 24' },
  { id: 'PO-2025-029', customer: 'Lagos Leather Co.', date: 'Jun 16, 10:05 AM', items: 3, total: 174000, status: 'Fulfilled', channel: 'Received' },
  { id: 'PO-2025-028', customer: 'Good Things NG', date: 'Jun 14, 9:42 AM', items: 5, total: 68000, status: 'Fulfilled', channel: 'Received' },
]

export const ledger = [
  { id: 'MOV-0892', product: 'Everyday tote bag', sku: 'BAG-TOT-001', type: 'Stock in', change: '+40', balance: 124, reference: 'PO-2025-029', by: 'Tomi Adeyemi', time: 'Today, 10:38 AM' },
  { id: 'MOV-0891', product: 'Linen wrap dress', sku: 'APP-LIN-042', type: 'Stock out', change: '−2', balance: 8, reference: 'SO-2025-084', by: 'Tomi Adeyemi', time: 'Today, 10:42 AM' },
  { id: 'MOV-0890', product: 'Leather card holder', sku: 'ACC-LEA-006', type: 'Stock out', change: '−1', balance: 5, reference: 'SO-2025-083', by: 'Tomi Adeyemi', time: 'Today, 9:18 AM' },
  { id: 'MOV-0889', product: 'Botanical candle', sku: 'HOM-CND-013', type: 'Adjustment', change: '−3', balance: 42, reference: 'Manual count', by: 'Chidi Nwosu', time: 'Yesterday, 4:10 PM' },
  { id: 'MOV-0888', product: 'Ceramic pour-over set', sku: 'HOM-CER-018', type: 'Stock out', change: '−4', balance: 36, reference: 'SO-2025-082', by: 'Tomi Adeyemi', time: 'Yesterday, 4:36 PM' },
  { id: 'MOV-0887', product: 'Ribbed cotton tee', sku: 'APP-RIB-008', type: 'Stock in', change: '+12', balance: 6, reference: 'PO-2025-027', by: 'Chidi Nwosu', time: 'Yesterday, 11:02 AM' },
  { id: 'MOV-0886', product: 'Weekend duffel', sku: 'BAG-DUF-004', type: 'Stock out', change: '−1', balance: 17, reference: 'SO-2025-080', by: 'Tomi Adeyemi', time: 'Jun 16, 11:05 AM' },
]

export const suppliers = [
  { name: 'Lagos Leather Co.', initials: 'LL', contact: 'Bola Akinyemi', email: 'orders@lagosleather.co', products: 12, balance: 174000, status: 'Active' },
  { name: 'Aso Textiles', initials: 'AT', contact: 'Fatima Musa', email: 'hello@asotextiles.ng', products: 18, balance: 285000, status: 'Active' },
  { name: 'Clay House Studio', initials: 'CH', contact: 'Dayo Eze', email: 'studio@clayhouse.ng', products: 9, balance: 0, status: 'Active' },
  { name: 'Good Things NG', initials: 'GT', contact: 'Nneka Okoro', email: 'wholesale@goodthings.ng', products: 7, balance: 68000, status: 'Active' },
]

export const team = [
  { name: 'Tomi Adeyemi', email: 'tomi@studioade.com', role: 'Admin', initials: 'TA', color: 'olive' },
  { name: 'Chidi Nwosu', email: 'chidi@studioade.com', role: 'Manager', initials: 'CN', color: 'sand' },
  { name: 'Zainab Bello', email: 'zainab@studioade.com', role: 'Viewer', initials: 'ZB', color: 'blue' },
]

export const formatNaira = (amount: number) => `₦${amount.toLocaleString('en-NG')}`
