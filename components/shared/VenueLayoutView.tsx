'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Compass,
  Link2,
  Lock,
  MapPin,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { hasPermission } from '@/lib/rbac';
import {
  EventSpace,
  SpaceAccessRestriction,
  SpaceCategory,
  SpaceRouteType,
} from '@/types/averon';
import { cn } from '@/lib/utils';

const SPACE_CATEGORIES: SpaceCategory[] = [
  'Main Hall',
  'VIP Area',
  'Outdoor Area',
  'Entrance',
  'Reception',
  'Main Bar',
  'Secondary Bar',
  'Kitchen',
  'Storage Room',
  'Restrooms',
  'Backstage',
  'Emergency Exit',
  'Staff Area',
  'Custom',
];

const ROUTE_META: Record<SpaceRouteType, { label: string; color: string; dash?: string }> = {
  guest_route: { label: 'Guest Route', color: '#10b981' },
  staff_corridor: { label: 'Staff Corridor', color: '#0ea5e9', dash: '6 4' },
  supply_route: { label: 'Supply Route', color: '#f59e0b', dash: '4 4' },
  emergency_exit: { label: 'Emergency Exit', color: '#ef4444' },
};

const RESTRICTION_META: Record<SpaceAccessRestriction, { label: string; badge: string }> = {
  public: {
    label: 'Public',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
  },
  vip: {
    label: 'VIP Access',
    badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
  },
  staff_only: {
    label: 'Staff Only',
    badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900/60',
  },
  restricted: {
    label: 'Restricted',
    badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60',
  },
};

export function VenueLayoutView({
  mode,
  initialSpaceId,
}: {
  mode: 'owner' | 'manager' | 'staff';
  initialSpaceId?: string | null;
}) {
  const {
    state,
    upsertEventSpace,
    deleteEventSpace,
    setEventFloorPlan,
    updateSpacePosition,
    addSpaceConnection,
    deleteSpaceConnection,
    assignStaffToSpace,
    pushToast,
  } = useAveron();

  const canEditSpaces =
    mode !== 'staff' && hasPermission(state.activeRole, 'spaces:manage', state.managerDelegation);
  const canAssignSpaces =
    mode !== 'staff' && hasPermission(state.activeRole, 'spaces:assign', state.managerDelegation);

  const actor = useMemo(
    () => state.team.find((m) => m.role === state.activeRole) || state.team[0],
    [state.team, state.activeRole]
  );

  const activeEvent = useMemo(
    () => state.events.find((e) => e.id === state.activeEventId) || state.events[0],
    [state.events, state.activeEventId]
  );

  const spaces = useMemo(
    () => state.eventSpaces.filter((s) => s.eventId === state.activeEventId),
    [state.eventSpaces, state.activeEventId]
  );

  const connections = useMemo(
    () => state.spaceConnections.filter((c) => c.eventId === state.activeEventId),
    [state.spaceConnections, state.activeEventId]
  );

  const [selectedId, setSelectedId] = useState<string | null>(
    initialSpaceId || spaces[0]?.id || null
  );
  const [placingSpaceId, setPlacingSpaceId] = useState<string | null>(null);

  // Space create/edit modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSpace, setEditingSpace] = useState<EventSpace | null>(null);

  // Route connection form
  const [fromId, setFromId] = useState(spaces[0]?.id || '');
  const [toId, setToId] = useState(spaces[1]?.id || '');
  const [routeType, setRouteType] = useState<SpaceRouteType>('guest_route');
  const [routeLabel, setRouteLabel] = useState('');

  const floorInputRef = useRef<HTMLInputElement | null>(null);
  const mapRef = useRef<HTMLDivElement | null>(null);

  const selectedSpace = useMemo(
    () => spaces.find((s) => s.id === selectedId) || spaces[0] || null,
    [spaces, selectedId]
  );

  const myAssignedSpaces = useMemo(
    () => (actor ? spaces.filter((s) => s.assignedStaffIds.includes(actor.id)) : []),
    [spaces, actor]
  );

  const unassignedSpaces = useMemo(
    () => spaces.filter((s) => s.isActive && s.assignedStaffIds.length === 0),
    [spaces]
  );

  const handleFloorPlanUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast({ title: 'Invalid File', description: 'Please upload a PNG/JPG floor plan.', tone: 'error' });
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      pushToast({ title: 'Image Too Large', description: 'Keep floor plan images under 3 MB.', tone: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setEventFloorPlan(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!placingSpaceId || !canEditSpaces || !mapRef.current) return;
    const rect = mapRef.current.getBoundingClientRect();
    const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    updateSpacePosition(placingSpaceId, xPct, yPct);
    setPlacingSpaceId(null);
    pushToast({ title: 'Space Repositioned', description: 'Pin updated on interactive floor plan.', tone: 'success' });
  };

  const toggleStaffInSpace = (space: EventSpace, memberId: string) => {
    const next = space.assignedStaffIds.includes(memberId)
      ? space.assignedStaffIds.filter((id) => id !== memberId)
      : [...space.assignedStaffIds, memberId];
    assignStaffToSpace(space.id, next, space.responsibleManagerId);
  };

  const nearbyConnections = useMemo(
    () =>
      selectedSpace
        ? connections.filter(
            (c) => c.fromSpaceId === selectedSpace.id || c.toSpaceId === selectedSpace.id
          )
        : [],
    [connections, selectedSpace]
  );

  return (
    <div className="space-y-5">
      {/* Staff Assigned Working Area Spotlight */}
      {mode === 'staff' && myAssignedSpaces.length > 0 && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
          <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 mb-2">
            Your Assigned Working Area{myAssignedSpaces.length > 1 ? 's' : ''}
          </div>
          <div className="flex flex-wrap gap-2">
            {myAssignedSpaces.map((spc) => (
              <button
                key={spc.id}
                type="button"
                onClick={() => setSelectedId(spc.id)}
                className={cn(
                  'inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors',
                  selectedSpace?.id === spc.id
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200'
                )}
              >
                <MapPin className="h-3.5 w-3.5" />
                {spc.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Header Controls */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Compass className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Interactive Venue Layout & Spaces
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {spaces.length} spaces · {connections.length} circulation routes
            {mode !== 'staff' && unassignedSpaces.length > 0 && (
              <span className="ml-2 font-semibold text-amber-600 dark:text-amber-400">
                · {unassignedSpaces.length} unassigned
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canEditSpaces ? (
            <>
              <input
                ref={floorInputRef}
                type="file"
                accept="image/*"
                onChange={handleFloorPlanUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => floorInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Floor Plan
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingSpace(null);
                  setEditorOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                <Plus className="h-4 w-4" />
                Add Space
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Lock className="h-3.5 w-3.5" />
              {canAssignSpaces ? 'View & Assigned Staff Controls' : 'Read-only Venue Map'}
            </span>
          )}
        </div>
      </section>

      {/* Main Split: Interactive Map + Selected Space Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-4">
          <div
            ref={mapRef}
            onClick={handleMapClick}
            className={cn(
              'relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-slate-200 bg-[#f8fafc] dark:border-slate-800 dark:bg-slate-950',
              placingSpaceId && 'cursor-crosshair ring-2 ring-emerald-500'
            )}
          >
            {/* Floor Plan Image or Clean Blueprint Grid */}
            {activeEvent?.floorPlanImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={activeEvent.floorPlanImageUrl}
                alt="Event floor plan"
                className="absolute inset-0 h-full w-full object-cover opacity-85"
              />
            ) : (
              <div
                className="absolute inset-0 opacity-50 dark:opacity-25"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, #cbd5e1 1px, transparent 1px), linear-gradient(to bottom, #cbd5e1 1px, transparent 1px)',
                  backgroundSize: '36px 36px',
                }}
              />
            )}

            {/* Connections Layer */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              {connections.map((conn) => {
                const from = spaces.find((s) => s.id === conn.fromSpaceId);
                const to = spaces.find((s) => s.id === conn.toSpaceId);
                if (!from || !to) return null;
                const meta = ROUTE_META[conn.routeType];
                return (
                  <line
                    key={conn.id}
                    x1={from.mapX ?? 50}
                    y1={from.mapY ?? 50}
                    x2={to.mapX ?? 50}
                    y2={to.mapY ?? 50}
                    stroke={meta.color}
                    strokeWidth="0.9"
                    strokeDasharray={meta.dash}
                    strokeOpacity="0.85"
                  />
                );
              })}
            </svg>

            {/* Space Pins */}
            {spaces.map((spc) => {
              const isSelected = selectedSpace?.id === spc.id;
              const isMine = actor && spc.assignedStaffIds.includes(actor.id);
              const isRestricted = spc.accessRestriction === 'restricted';
              return (
                <button
                  key={spc.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(spc.id);
                  }}
                  style={{ left: `${spc.mapX ?? 50}%`, top: `${spc.mapY ?? 50}%` }}
                  className={cn(
                    'absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold shadow-sm transition-transform hover:scale-105 whitespace-nowrap',
                    isSelected
                      ? 'z-20 scale-105 border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-600'
                      : isMine
                        ? 'z-10 border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                        : isRestricted
                          ? 'z-10 border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/90 dark:text-rose-200'
                          : 'z-10 border-slate-300 bg-white/95 text-slate-800 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100',
                    !spc.isActive && 'opacity-50'
                  )}
                >
                  <span className="flex items-center gap-1">
                    {isRestricted && <ShieldAlert className="h-3 w-3 shrink-0" />}
                    {spc.name}
                    {mode !== 'staff' && spc.assignedStaffIds.length > 0 && (
                      <span className="ml-0.5 opacity-75 tabular-nums">({spc.assignedStaffIds.length})</span>
                    )}
                  </span>
                </button>
              );
            })}

            {placingSpaceId && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg">
                Click anywhere on the layout to move this zone pin
              </div>
            )}
          </div>

          {/* Route Legend */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-900">
            {(Object.keys(ROUTE_META) as SpaceRouteType[]).map((type) => (
              <span key={type} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span
                  className="h-2 w-4 rounded-full"
                  style={{ backgroundColor: ROUTE_META[type].color }}
                />
                {ROUTE_META[type].label}
              </span>
            ))}
          </div>

          {/* Owner Route Connection Builder */}
          {canEditSpaces && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                <Link2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Connect Spaces & Define Circulation Routes
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <select
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {spaces.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {spaces.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={routeType}
                  onChange={(e) => setRouteType(e.target.value as SpaceRouteType)}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="guest_route">Guest Route</option>
                  <option value="staff_corridor">Staff Corridor</option>
                  <option value="supply_route">Supply Route</option>
                  <option value="emergency_exit">Emergency Exit</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (fromId && toId) addSpaceConnection(fromId, toId, routeType, routeLabel);
                    setRouteLabel('');
                  }}
                  className="min-h-[44px] rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
                >
                  Add Route
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Selected Space Detail Card */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4 h-fit dark:border-slate-800 dark:bg-slate-900">
          {selectedSpace ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold text-slate-500 dark:text-slate-400">
                      {selectedSpace.category === 'Custom'
                        ? selectedSpace.customCategory || 'Custom'
                        : selectedSpace.category}
                    </span>
                    <span
                      className={cn(
                        'rounded-md border px-2 py-0.5 font-semibold',
                        RESTRICTION_META[selectedSpace.accessRestriction].badge
                      )}
                    >
                      {RESTRICTION_META[selectedSpace.accessRestriction].label}
                    </span>
                    {!selectedSpace.isActive && (
                      <span className="text-slate-400 font-semibold">Inactive</span>
                    )}
                  </div>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {selectedSpace.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedSpace.location}
                    {selectedSpace.capacity ? ` · Capacity ${selectedSpace.capacity}` : ''}
                  </p>
                </div>

                {canEditSpaces && (
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPlacingSpaceId(selectedSpace.id)}
                      className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      Move Pin
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSpace(selectedSpace);
                        setEditorOpen(true);
                      }}
                      className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteEventSpace(selectedSpace.id)}
                      aria-label="Delete space"
                      className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {selectedSpace.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedSpace.imageUrl}
                  alt={selectedSpace.name}
                  className="h-40 w-full rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                />
              )}

              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {selectedSpace.description}
              </p>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-800/60">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Operational Instructions
                </div>
                <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                  {selectedSpace.instructions}
                </p>
              </div>

              {selectedSpace.equipment.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
                    Equipment & Resources
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSpace.equipment.map((eq, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 dark:border-slate-700 dark:text-slate-300"
                      >
                        {eq}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Nearby Connected Spaces & Routes */}
              {nearbyConnections.length > 0 && (
                <div className="border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="text-[11px] font-semibold text-slate-500 mb-2">
                    Connected Spaces & Routes
                  </div>
                  <div className="space-y-1.5">
                    {nearbyConnections.map((c) => {
                      const otherId =
                        c.fromSpaceId === selectedSpace.id ? c.toSpaceId : c.fromSpaceId;
                      const other = spaces.find((s) => s.id === otherId);
                      return (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60"
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedId(otherId)}
                            className="font-medium text-slate-800 hover:text-emerald-600 dark:text-slate-200 truncate"
                          >
                            {other?.name} ·{' '}
                            <span style={{ color: ROUTE_META[c.routeType].color }} className="font-semibold">
                              {ROUTE_META[c.routeType].label}
                            </span>
                          </button>
                          {canEditSpaces && (
                            <button
                              type="button"
                              onClick={() => deleteSpaceConnection(c.id)}
                              className="text-slate-400 hover:text-rose-500"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Staff Assignments */}
              <div className="border-t border-slate-100 pt-3.5 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Users className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Assigned Team ({selectedSpace.assignedStaffIds.length})
                  </span>
                </div>
                {canAssignSpaces ? (
                  <div className="flex flex-wrap gap-1.5">
                    {state.team.map((m) => {
                      const assigned = selectedSpace.assignedStaffIds.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleStaffInSpace(selectedSpace, m.id)}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors',
                            assigned
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                          )}
                        >
                          {assigned && <Check className="h-3 w-3" />}
                          {m.name.split(' ')[0]} ({m.role})
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {selectedSpace.assignedStaffIds.length > 0
                      ? selectedSpace.assignedStaffIds
                          .map((id) => state.team.find((m) => m.id === id)?.name)
                          .filter(Boolean)
                          .join(', ')
                      : 'No personnel currently assigned to this zone.'}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">
              Select a space on the venue map to view operational details.
            </div>
          )}
        </section>
      </div>

      {/* Create / Edit Space Modal */}
      {editorOpen && (
        <SpaceEditorModal
          initial={editingSpace}
          team={state.team}
          onClose={() => setEditorOpen(false)}
          onSave={(payload) => {
            upsertEventSpace(payload);
            setEditorOpen(false);
          }}
        />
      )}
    </div>
  );
}

function SpaceEditorModal({
  initial,
  team,
  onClose,
  onSave,
}: {
  initial: EventSpace | null;
  team: ReturnType<typeof useAveron>['state']['team'];
  onClose: () => void;
  onSave: (space: Omit<EventSpace, 'id' | 'eventId' | 'updatedAt'> & { id?: string }) => void;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [category, setCategory] = useState<SpaceCategory>(initial?.category || 'Main Hall');
  const [customCategory, setCustomCategory] = useState(initial?.customCategory || '');
  const [location, setLocation] = useState(initial?.location || '');
  const [capacity, setCapacity] = useState(initial?.capacity ? String(initial.capacity) : '');
  const [restriction, setRestriction] = useState<SpaceAccessRestriction>(
    initial?.accessRestriction || 'public'
  );
  const [instructions, setInstructions] = useState(initial?.instructions || '');
  const [equipmentStr, setEquipmentStr] = useState(initial?.equipment.join(', ') || '');
  const [managerId, setManagerId] = useState(initial?.responsibleManagerId || '');
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl || '');
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const imgRef = useRef<HTMLInputElement | null>(null);

  const handleImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onSave({
            id: initial?.id,
            name: name.trim(),
            description: description.trim(),
            category,
            customCategory: category === 'Custom' ? customCategory.trim() : undefined,
            location: location.trim() || 'Main Venue',
            capacity: capacity ? Number(capacity) : undefined,
            accessRestriction: restriction,
            instructions: instructions.trim(),
            responsibleManagerId: managerId || undefined,
            assignedStaffIds: initial?.assignedStaffIds || [],
            equipment: equipmentStr
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            imageUrl: imageUrl || undefined,
            isActive,
            mapX: initial?.mapX ?? 50,
            mapY: initial?.mapY ?? 50,
          });
        }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 space-y-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {initial ? 'Edit Event Space' : 'Create Event Space'}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <input
          type="text"
          required
          placeholder="Space name (e.g. VIP Lounge)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        <div className="grid grid-cols-2 gap-3">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as SpaceCategory)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            {SPACE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={restriction}
            onChange={(e) => setRestriction(e.target.value as SpaceAccessRestriction)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="public">Public Access</option>
            <option value="vip">VIP Only</option>
            <option value="staff_only">Staff Only</option>
            <option value="restricted">Restricted Area</option>
          </select>
        </div>

        {category === 'Custom' && (
          <input
            type="text"
            placeholder="Custom category name"
            value={customCategory}
            onChange={(e) => setCustomCategory(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        )}

        <div className="grid grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Position / Floor"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <input
            type="number"
            placeholder="Capacity (optional)"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <textarea
          rows={2}
          placeholder="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        <textarea
          rows={2}
          required
          placeholder="Operational instructions for this space"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        <input
          type="text"
          placeholder="Equipment (comma separated)"
          value={equipmentStr}
          onChange={(e) => setEquipmentStr(e.target.value)}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        <select
          value={managerId}
          onChange={(e) => setManagerId(e.target.value)}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          <option value="">No responsible manager assigned</option>
          {team
            .filter((m) => m.role === 'owner' || m.role === 'manager')
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.role})
              </option>
            ))}
        </select>

        <div className="flex items-center justify-between gap-2">
          <input ref={imgRef} type="file" accept="image/*" onChange={handleImage} className="hidden" />
          <button
            type="button"
            onClick={() => imgRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
          >
            <Camera className="h-3.5 w-3.5" />
            {imageUrl ? 'Change Photo' : 'Reference Photo'}
          </button>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded border-slate-300"
            />
            Active Space
          </label>
        </div>

        <button
          type="submit"
          className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
        >
          Save Event Space
        </button>
      </form>
    </div>
  );
}
