'use client';

import React, { useRef, useState } from 'react';
import { ImagePlus, Pencil, Plus, Search, Upload, X } from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { formatFCFA } from '@/lib/format';
import { getDefaultProductImage, PRODUCT_IMAGE_PRESETS } from '@/lib/product-images';
import { Product, ProductCategory } from '@/types/averon';
import { cn } from '@/lib/utils';

const CATEGORIES: ProductCategory[] = [
  'Cocktails',
  'Beers & Cider',
  'Soft & Water',
  'Spirits & Bottles',
  'Snacks',
];

export function ProductImageCardFrame({
  name,
  category,
  barName,
  price,
  stock,
  lowStockThreshold,
  isOutOfStock,
  imageUrl,
  inCartQty = 0,
  actionBadge,
}: {
  name: string;
  category: ProductCategory;
  barName: string;
  price: number;
  stock: number;
  lowStockThreshold: number;
  isOutOfStock: boolean;
  imageUrl?: string;
  inCartQty?: number;
  actionBadge?: React.ReactNode;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSrc = imageUrl || getDefaultProductImage(undefined, category);
  const disabled = isOutOfStock || stock <= 0;

  return (
    <div className="relative h-48 w-full overflow-hidden rounded-2xl bg-slate-900">
      {/* Full-bleed background photo with resilient gradient fallback */}
      {!imgFailed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={cn(
            'absolute inset-0 h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105',
            disabled && 'grayscale opacity-70'
          )}
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-emerald-950"
        />
      )}

      {/* Multi-stop dark scrim guaranteeing high-contrast legibility on any image */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-slate-950/40"
      />

      {/* Top Overlay: Stock status & Price surface */}
      <div className="relative z-10 flex items-start justify-between gap-2 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              'rounded-lg px-2 py-1 text-[11px] font-semibold shadow-sm backdrop-blur-md tabular-nums border',
              disabled
                ? 'border-rose-400/30 bg-rose-950/80 text-rose-200'
                : stock <= lowStockThreshold
                  ? 'border-amber-400/30 bg-amber-950/80 text-amber-200'
                  : 'border-emerald-400/30 bg-slate-950/70 text-emerald-300'
            )}
          >
            {disabled ? 'Out of stock' : `${stock} left`}
          </span>

          {inCartQty > 0 && (
            <span className="rounded-lg bg-emerald-500 px-2 py-1 text-[11px] font-bold text-white shadow-md tabular-nums">
              {inCartQty} in cart
            </span>
          )}
        </div>

        <span className="shrink-0 rounded-xl border border-white/15 bg-slate-950/80 px-2.5 py-1 font-display text-sm font-bold text-white shadow-md backdrop-blur-md tabular-nums">
          {formatFCFA(price)}
        </span>
      </div>

      {/* Bottom Overlay: Category, Bar & Title over deep shadow scrim */}
      <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-2 p-3.5">
        <div className="min-w-0 flex-1 text-left">
          <div className="truncate text-[11px] font-medium text-slate-200/90 [text-shadow:0_1px_3px_rgba(0,0,0,0.85)]">
            {category} · {barName}
          </div>
          <h3 className="mt-0.5 truncate text-sm sm:text-base font-bold text-white leading-snug [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]">
            {name}
          </h3>
        </div>
        {actionBadge}
      </div>
    </div>
  );
}

export function CashierCatalogView() {
  const { state, upsertProduct } = useAveron();
  const actor =
    state.team.find((m) => m.id === state.activeMemberId) ??
    state.team.find((m) => m.role === state.activeRole);
  // Price/stock administration is Owner-only (enforced server-side too);
  // cashiers get a read-only catalog to avoid bypassing stock approvals.
  const canEdit = actor?.role === 'owner';
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | ProductCategory>('All');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Cocktails');
  const [price, setPrice] = useState('5000');
  const [stock, setStock] = useState('30');
  const [lowStockThreshold, setLowStockThreshold] = useState('10');
  const [barId, setBarId] = useState(state.bars[0]?.id || 'bar-main');
  const [isOutOfStock, setIsOutOfStock] = useState(false);
  const [imageUrl, setImageUrl] = useState<string>(PRODUCT_IMAGE_PRESETS[0].url);
  const [prepSeconds, setPrepSeconds] = useState('45');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const openCreateForm = () => {
    setEditingId(null);
    setName('');
    setCategory('Cocktails');
    setPrice('5000');
    setStock('30');
    setLowStockThreshold('10');
    setBarId(state.bars[0]?.id || 'bar-main');
    setIsOutOfStock(false);
    setImageUrl(PRODUCT_IMAGE_PRESETS[0].url);
    setPrepSeconds('45');
    setShowForm(true);
  };

  const openEditForm = (p: Product) => {
    setEditingId(p.id);
    setName(p.name);
    setCategory(p.category);
    setPrice(String(p.price));
    setStock(String(p.stock));
    setLowStockThreshold(String(p.lowStockThreshold));
    setBarId(p.barId);
    setIsOutOfStock(p.isOutOfStock);
    setImageUrl(p.imageUrl || getDefaultProductImage(p.id, p.category));
    setPrepSeconds(String(p.prepSecondsEstimate || 45));
    setShowForm(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      const comma = reader.result.indexOf(',');
      const base64 = comma >= 0 ? reader.result.slice(comma + 1) : reader.result;
      try {
        const res = await fetch('/api/uploads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ actorId: actor?.id, fileName: file.name, mimeType: file.type, dataBase64: base64, maxMb: 2 }),
        });
        if (res.ok) {
          const data = (await res.json()) as { dataUrl?: string };
          if (data.dataUrl) {
            setImageUrl(data.dataUrl);
            return;
          }
        }
        // Backend unavailable (local demo mode): keep the client-side data URL.
        setImageUrl(reader.result as string);
      } catch {
        setImageUrl(reader.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const numericStock = Math.max(0, Number(stock) || 0);
    upsertProduct({
      id: editingId || undefined,
      name: name.trim(),
      category,
      price: Math.max(0, Number(price) || 0),
      barId,
      stock: numericStock,
      lowStockThreshold: Math.max(1, Number(lowStockThreshold) || 5),
      isOutOfStock: isOutOfStock || numericStock === 0,
      prepSecondsEstimate: Math.max(5, Number(prepSeconds) || 45),
      imageUrl: imageUrl.trim() || getDefaultProductImage(editingId || undefined, category),
    });
    setShowForm(false);
    setEditingId(null);
  };

  const filtered = state.products.filter((p) => {
    const catOk = catFilter === 'All' || p.category === catFilter;
    const qOk = !search.trim() || p.name.toLowerCase().includes(search.toLowerCase());
    return catOk && qOk;
  });

  const selectedBarName = state.bars.find((b) => b.id === barId)?.name || 'Bar';

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[180px] max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search catalog items..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <select
            aria-label="Filter catalog category"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as 'All' | ProductCategory)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="All">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Plus className="h-4 w-4" />
            Add New Item
          </button>
        )}
      </div>

      {!canEdit && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          Read-only catalog: prices and stock are managed by the Owner. Stock problems go through
          the bartender adjustment flow or a manager/owner review.
        </p>
      )}

      {/* Product Visual Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filtered.map((p) => {
          const barName = state.bars.find((b) => b.id === p.barId)?.name || 'Bar';
          return (
            <div
              key={p.id}
              className="group relative rounded-2xl border border-slate-200/80 shadow-sm transition-shadow hover:shadow-lg dark:border-slate-800"
            >
              <ProductImageCardFrame
                name={p.name}
                category={p.category}
                barName={barName}
                price={p.price}
                stock={p.stock}
                lowStockThreshold={p.lowStockThreshold}
                isOutOfStock={p.isOutOfStock}
                imageUrl={p.imageUrl}
                actionBadge={
                  canEdit ? (
                    <button
                      type="button"
                      onClick={() => openEditForm(p)}
                      aria-label={`Edit ${p.name}`}
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-white/20 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-md backdrop-blur-md transition-colors hover:bg-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  ) : undefined
                }
              />
            </div>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          No items match your filter. Add a new item to display it immediately in Point of Sale.
        </div>
      )}

      {/* Add / Edit Item Modal */}
      {showForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="catalog-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2
                  id="catalog-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-white"
                >
                  {editingId ? 'Edit Sellable Item' : 'Add New Sellable Item'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Changes sync instantly to the Point of Sale grid and local offline storage.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close catalog editor"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-5">
              {/* Live Full-Bleed Preview & Image Picker */}
              <div className="md:col-span-5 space-y-3">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  POS Card Preview
                </div>
                <div className="group rounded-2xl border border-slate-200 shadow-sm dark:border-slate-700">
                  <ProductImageCardFrame
                    name={name.trim() || 'Product Name'}
                    category={category}
                    barName={selectedBarName}
                    price={Number(price) || 0}
                    stock={Number(stock) || 0}
                    lowStockThreshold={Number(lowStockThreshold) || 5}
                    isOutOfStock={isOutOfStock}
                    imageUrl={imageUrl}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                    <span>Choose Photo Preset</span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      <Upload className="h-3 w-3" /> Upload
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {PRODUCT_IMAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setImageUrl(preset.url)}
                        title={preset.label}
                        className={cn(
                          'relative h-12 overflow-hidden rounded-lg border-2 transition-all',
                          imageUrl === preset.url
                            ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                            : 'border-transparent opacity-80 hover:opacity-100'
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={preset.url}
                          alt={preset.label}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Or paste Image URL
                  </label>
                  <div className="relative mt-1">
                    <ImagePlus className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="/images/mojito.jpg or https://..."
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Product Details Fields */}
              <div className="md:col-span-7 space-y-3.5">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Item Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Daiquiri Fraise"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ProductCategory)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Assigned Bar
                    </label>
                    <select
                      value={barId}
                      onChange={(e) => setBarId(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {state.bars.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Price (FCFA)
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Available Stock
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={stock}
                      onChange={(e) => {
                        setStock(e.target.value);
                        if (Number(e.target.value) > 0) setIsOutOfStock(false);
                      }}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Low Stock Alert At
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={lowStockThreshold}
                      onChange={(e) => setLowStockThreshold(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Est. Prep (sec)
                    </label>
                    <input
                      type="number"
                      min={5}
                      value={prepSeconds}
                      onChange={(e) => setPrepSeconds(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 pt-1 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isOutOfStock}
                    onChange={(e) => setIsOutOfStock(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Mark temporarily out of stock (disables ordering in POS)</span>
                </label>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                  >
                    {editingId ? 'Save Changes' : 'Add to Catalog'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
