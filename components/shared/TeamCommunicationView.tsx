'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCheck,
  Lock,
  Megaphone,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { canAccessConversation, hasPermission } from '@/lib/rbac';
import { formatDateTime } from '@/lib/format';
import { AnnouncementType, ConversationType, Role } from '@/types/averon';
import { cn } from '@/lib/utils';

export function TeamCommunicationView({
  initialConversationId,
  initialMode = 'chats',
}: {
  initialConversationId?: string | null;
  initialMode?: 'chats' | 'announcements';
}) {
  const {
    state,
    createConversation,
    sendMessage,
    markConversationRead,
    publishAnnouncement,
    markAnnouncementRead,
    pushToast,
  } = useAveron();

  const actor = useMemo(
    () => state.team.find((m) => m.role === state.activeRole) || state.team[0],
    [state.team, state.activeRole]
  );

  const canPublishAnnouncements = hasPermission(state.activeRole, 'announcements:publish');
  const canCreateGroup = hasPermission(state.activeRole, 'communication:group');

  const visibleConversations = useMemo(
    () =>
      state.conversations
        .filter(
          (c) =>
            c.eventId === state.activeEventId &&
            actor &&
            canAccessConversation(state.activeRole, actor.id, c)
        )
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [state.conversations, state.activeEventId, state.activeRole, actor]
  );

  const [mode, setMode] = useState<'chats' | 'announcements'>(initialMode);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialConversationId || visibleConversations[0]?.id || null
  );
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<{ url: string; name: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // New conversation modal
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [convType, setConvType] = useState<ConversationType>('direct');
  const [convTitle, setConvTitle] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  // Announcement composer
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annType, setAnnType] = useState<AnnouncementType>('Operational');
  const [annRoles, setAnnRoles] = useState<Role[]>(['staff', 'cashier', 'bartender', 'manager']);

  const activeConv = useMemo(
    () => visibleConversations.find((c) => c.id === selectedId) || visibleConversations[0] || null,
    [visibleConversations, selectedId]
  );

  const activeMessages = useMemo(
    () => (activeConv ? state.messages.filter((m) => m.conversationId === activeConv.id) : []),
    [state.messages, activeConv]
  );

  const eventAnnouncements = useMemo(
    () =>
      state.announcements
        .filter((a) => a.eventId === state.activeEventId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.announcements, state.activeEventId]
  );

  const handleSelectConversation = (id: string) => {
    setSelectedId(id);
    markConversationRead(id);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || (!draft.trim() && !attachment)) return;
    sendMessage(activeConv.id, draft, attachment?.url, attachment?.name);
    setDraft('');
    setAttachment(null);
  };

  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      pushToast({ title: 'File Too Large', description: 'Attachments must be under 2 MB.', tone: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachment({ url: reader.result, name: file.name });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateConversation = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMembers.length === 0) return;
    const label =
      convType === 'direct'
        ? `${actor.name} ↔ ${state.team.find((m) => m.id === selectedMembers[0])?.name || 'Member'}`
        : convTitle.trim() || 'Team Operational Thread';
    const id = createConversation(convType, label, selectedMembers);
    if (id) {
      setSelectedId(id);
      setNewConvOpen(false);
      setConvTitle('');
      setSelectedMembers([]);
      setMode('chats');
    }
  };

  const toggleMember = (id: string) => {
    if (convType === 'direct') {
      setSelectedMembers([id]);
    } else {
      setSelectedMembers((prev) =>
        prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
      );
    }
  };

  const handlePublishAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    const ok = publishAnnouncement(annTitle, annBody, annType, annRoles);
    if (ok) {
      setAnnTitle('');
      setAnnBody('');
    }
  };

  const toggleAnnRole = (role: Role) => {
    setAnnRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  return (
    <div className="space-y-4">
      {/* Mode Switch Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMode('chats')}
            className={cn(
              'inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors',
              mode === 'chats'
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            <MessageSquare className="h-4 w-4" />
            Private & Group Chats ({visibleConversations.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('announcements')}
            className={cn(
              'inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors',
              mode === 'announcements'
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            <Megaphone className="h-4 w-4" />
            Event Announcements ({eventAnnouncements.length})
          </button>
        </div>

        {mode === 'chats' && (
          <button
            type="button"
            onClick={() => setNewConvOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <Plus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            New Conversation
          </button>
        )}
      </div>

      {mode === 'chats' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Conversations List */}
          <aside className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-3 space-y-1.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="px-2 py-1.5 text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
              <Lock className="h-3 w-3" />
              Authorized Conversations Only
            </div>
            {visibleConversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No conversations yet. Start a direct or group message.
              </div>
            ) : (
              visibleConversations.map((conv) => {
                const msgs = state.messages.filter((m) => m.conversationId === conv.id);
                const lastMsg = msgs[msgs.length - 1];
                const unread = msgs.filter((m) => actor && !m.readByIds.includes(actor.id)).length;
                const isActive = activeConv?.id === conv.id;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConversation(conv.id)}
                    className={cn(
                      'flex w-full items-start justify-between gap-2.5 rounded-xl p-3 text-left transition-colors',
                      isActive
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {conv.type === 'management' ? (
                          <Shield className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                        ) : conv.type === 'group' ? (
                          <Users className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        ) : (
                          <MessageSquare className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                        )}
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {conv.title}
                        </span>
                      </div>
                      {lastMsg && (
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {lastMsg.senderName.split(' ')[0]}: {lastMsg.body}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {formatDateTime(conv.updatedAt)}
                      </span>
                      {unread > 0 && (
                        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-md bg-emerald-600 px-1 text-[10px] font-bold text-white tabular-nums">
                          {unread}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </aside>

          {/* Active Message Thread */}
          <section className="lg:col-span-8 flex min-h-[480px] flex-col rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            {activeConv ? (
              <>
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {activeConv.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {activeConv.type === 'management'
                        ? 'Restricted Management Channel'
                        : activeConv.type === 'group'
                          ? 'Group Conversation'
                          : 'Private Direct Message'}{' '}
                      ·{' '}
                      {activeConv.participantIds
                        .map((id) => state.team.find((m) => m.id === id)?.name)
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  </div>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-5 max-h-[400px]">
                  {activeMessages.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400">
                      No messages in this conversation yet. Send the first operational instruction.
                    </div>
                  ) : (
                    activeMessages.map((msg) => {
                      const isMine = msg.senderId === actor.id;
                      const seenByOthers = msg.readByIds.length > 1;
                      return (
                        <div
                          key={msg.id}
                          className={cn('flex flex-col', isMine ? 'items-end' : 'items-start')}
                        >
                          <div className="mb-1 flex items-center gap-1.5 text-[10px] text-slate-400">
                            <span className="font-semibold text-slate-600 dark:text-slate-300">
                              {isMine ? 'You' : msg.senderName}
                            </span>
                            <span className="capitalize">({msg.senderRole})</span>
                            <span>·</span>
                            <span className="tabular-nums">{formatDateTime(msg.createdAt)}</span>
                          </div>
                          <div
                            className={cn(
                              'max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed',
                              isMine
                                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                                : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
                            )}
                          >
                            <p>{msg.body}</p>
                            {msg.attachmentUrl && msg.attachmentUrl.startsWith('data:image') && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={msg.attachmentUrl}
                                alt={msg.attachmentName || 'Attachment'}
                                className="mt-2 max-h-48 rounded-xl border border-white/20 object-cover"
                              />
                            )}
                            {msg.attachmentName && !msg.attachmentUrl?.startsWith('data:image') && (
                              <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] opacity-85 underline">
                                <Paperclip className="h-3 w-3" /> {msg.attachmentName}
                              </div>
                            )}
                          </div>
                          {isMine && (
                            <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-slate-400">
                              <CheckCheck className={cn('h-3 w-3', seenByOthers && 'text-emerald-500')} />
                              {seenByOthers ? 'Read' : 'Sent'}
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Composer */}
                <form
                  onSubmit={handleSend}
                  className="border-t border-slate-100 bg-slate-50/70 p-3 space-y-2 dark:border-slate-800 dark:bg-slate-900/80"
                >
                  {attachment && (
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800">
                      <span className="truncate text-slate-700 dark:text-slate-200">
                        {attachment.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttachment(null)}
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*,.pdf,.txt"
                      onChange={handleAttachFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      aria-label="Attach file"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder="Write a message or operational instruction..."
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <button
                      type="submit"
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-10 text-xs text-slate-400">
                Select or start a conversation.
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Public Event-Wide Announcements (strictly separate from private chats) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {canPublishAnnouncements && (
            <form
              onSubmit={handlePublishAnnouncement}
              className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-5 space-y-3 h-fit dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Megaphone className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>Publish Event Announcement</span>
              </div>
              <input
                type="text"
                required
                placeholder="Announcement headline"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <select
                value={annType}
                onChange={(e) => setAnnType(e.target.value as AnnouncementType)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="General">General</option>
                <option value="Operational">Operational Instruction</option>
                <option value="Urgent">Urgent Alert</option>
                <option value="Schedule Change">Schedule Change</option>
              </select>
              <textarea
                rows={4}
                required
                placeholder="Full operational announcement details..."
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <div>
                <div className="text-[11px] font-semibold text-slate-500 mb-1.5">Target Roles</div>
                <div className="flex flex-wrap gap-1.5">
                  {(['staff', 'cashier', 'bartender', 'manager'] as Role[]).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => toggleAnnRole(role)}
                      className={cn(
                        'rounded-lg border px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors',
                        annRoles.includes(role)
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                      )}
                    >
                      {role}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                Broadcast Announcement
              </button>
            </form>
          )}

          <div className={cn('space-y-3', canPublishAnnouncements ? 'lg:col-span-7' : 'lg:col-span-12')}>
            {eventAnnouncements.map((ann) => {
              const isRead = actor ? ann.readByIds.includes(actor.id) : true;
              return (
                <article
                  key={ann.id}
                  className={cn(
                    'rounded-2xl border border-slate-200/80 border-l-4 bg-white p-5 dark:border-slate-800 dark:bg-slate-900',
                    ann.type === 'Urgent'
                      ? 'border-l-rose-500'
                      : ann.type === 'Operational'
                        ? 'border-l-amber-500'
                        : ann.type === 'Schedule Change'
                          ? 'border-l-sky-500'
                          : 'border-l-emerald-500'
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {ann.type}
                        </span>
                        <span>·</span>
                        <span>
                          {ann.publishedByName} ({ann.publishedByRole})
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">{formatDateTime(ann.createdAt)}</span>
                      </div>
                      <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
                        {ann.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {ann.body}
                      </p>
                      <div className="mt-2 text-[11px] text-slate-400">
                        Read by {ann.readByIds.length} member(s)
                      </div>
                    </div>
                    {!isRead && (
                      <button
                        type="button"
                        onClick={() => markAnnouncementRead(ann.id)}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* New Conversation Modal */}
      {newConvOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setNewConvOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateConversation}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Start Conversation
              </h3>
              <button
                type="button"
                onClick={() => setNewConvOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-2">
              {(
                [
                  { value: 'direct', label: 'Direct Message' },
                  ...(canCreateGroup ? [{ value: 'group', label: 'Group Thread' }] : []),
                  ...(state.activeRole === 'owner' || state.activeRole === 'manager'
                    ? [{ value: 'management', label: 'Management Only' }]
                    : []),
                ] as { value: ConversationType; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setConvType(opt.value);
                    setSelectedMembers([]);
                  }}
                  className={cn(
                    'flex-1 rounded-xl border py-2 text-xs font-semibold',
                    convType === opt.value
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {convType !== 'direct' && (
              <input
                type="text"
                placeholder="Group title (e.g. VIP Service Crew)"
                value={convTitle}
                onChange={(e) => setConvTitle(e.target.value)}
                required
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            )}

            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
              {state.team
                .filter((m) => m.id !== actor.id)
                .map((m) => {
                  const selected = selectedMembers.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMember(m.id)}
                      className={cn(
                        'flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs',
                        selected
                          ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      )}
                    >
                      <span>
                        <strong className="font-semibold">{m.name}</strong>{' '}
                        <span className="text-slate-400 capitalize">({m.role})</span>
                      </span>
                      <span className="font-semibold">{selected ? 'Selected' : ''}</span>
                    </button>
                  );
                })}
            </div>

            <button
              type="submit"
              disabled={selectedMembers.length === 0}
              className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-emerald-600"
            >
              Open Conversation
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
