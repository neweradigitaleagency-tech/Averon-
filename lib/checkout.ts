import type { OrderItem, Product } from '@/types/averon';

/**
 * Group cart items by the bar that prepares them.
 * The server creates exactly one order per bar (one prep ticket),
 * so mixed-bar carts must be split client-side before checkout.
 */
export function splitCartByBar(
  items: OrderItem[],
  products: Product[],
): { barId: string; items: OrderItem[] }[] {
  const barOf = new Map(products.map((p) => [p.id, p.barId]));
  const groups = new Map<string, OrderItem[]>();
  for (const item of items) {
    const barId = barOf.get(item.productId) ?? 'unknown';
    const list = groups.get(barId) ?? [];
    list.push(item);
    groups.set(barId, list);
  }
  return [...groups.entries()].map(([barId, groupItems]) => ({ barId, items: groupItems }));
}
