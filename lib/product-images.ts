import { ProductCategory } from '@/types/averon';

export interface ImagePreset {
  id: string;
  label: string;
  url: string;
}

export const PRODUCT_IMAGE_PRESETS: ImagePreset[] = [
  { id: 'mojito', label: 'Mojito & Mint', url: '/images/mojito.jpg' },
  { id: 'spritz', label: 'Citrus Spritz', url: '/images/spritz.jpg' },
  { id: 'beer', label: 'Draft Beer', url: '/images/beer.jpg' },
  { id: 'champagne', label: 'Champagne & VIP', url: '/images/champagne.jpg' },
  { id: 'soft', label: 'Soft & Iced Drinks', url: '/images/soft.jpg' },
  { id: 'tapas', label: 'Grilled Tapas', url: '/images/tapas.jpg' },
];

const PRODUCT_ID_IMAGE_MAP: Record<string, string> = {
  'prd-mojito': '/images/mojito.jpg',
  'prd-passion': '/images/spritz.jpg',
  'prd-sunset': '/images/spritz.jpg',
  'prd-heineken': '/images/beer.jpg',
  'prd-flag': '/images/beer.jpg',
  'prd-savanna': '/images/beer.jpg',
  'prd-moet': '/images/champagne.jpg',
  'prd-greygoose': '/images/champagne.jpg',
  'prd-redbull': '/images/soft.jpg',
  'prd-cola': '/images/soft.jpg',
  'prd-evian': '/images/soft.jpg',
  'prd-tapas': '/images/tapas.jpg',
};

const CATEGORY_FALLBACK_MAP: Record<ProductCategory, string> = {
  Cocktails: '/images/mojito.jpg',
  'Beers & Cider': '/images/beer.jpg',
  'Soft & Water': '/images/soft.jpg',
  'Spirits & Bottles': '/images/champagne.jpg',
  Snacks: '/images/tapas.jpg',
};

export function getDefaultProductImage(productId?: string, category?: ProductCategory): string {
  if (productId && PRODUCT_ID_IMAGE_MAP[productId]) {
    return PRODUCT_ID_IMAGE_MAP[productId];
  }
  if (category && CATEGORY_FALLBACK_MAP[category]) {
    return CATEGORY_FALLBACK_MAP[category];
  }
  return '/images/mojito.jpg';
}
