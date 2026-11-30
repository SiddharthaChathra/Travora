'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import s from './messages.module.css';

export interface Conversation {
  user: { username: string; name: string; avatar: string | null };
  lastMessage: { text: string; fromMe: boolean; createdAt: string };
  unread: number;
}

interface Message {
  id: string;
  text: string;
  senderId: string;
  createdAt: string;
  kind?: 'text' | 'story_reply' | 'story_reaction' | 'story_share';
  /** The story a reply, reaction or share is about; unavailable when the reader can't see it. */
  story?: { available: true; id: string; mediaUrl: string; mediaType: 'image' | 'video'; owner: string } | { available: false } | null;
}

/** "Replied to your story" and similar, above a story message. */
function storyLabel(m: Message, mine: boolean) {
  if (m.kind === 'story_reply') return mine ? 'You replied to their story' : 'Replied to your story';
  if (m.kind === 'story_reaction') return mine ? 'You reacted to their story' : 'Reacted to your story';
  if (m.kind === 'story_share') return m.story?.available ? `Story by @${m.story.owner}` : 'Shared a story';
  return '';
}

const THREAD_POLL_MS = 5000;
const INBOX_POLL_MS = 15000;
const isUrl = (v: string | null) => !!v && (/^(https?:)?\/\//.test(v) || v.startsWith('/'));

function Avatar({ src, name }: { src: string | null; name: string }) {
  return isUrl(src) ? <img src={src!} alt="" className={s.avatar} /> : <span className={s.avatar} aria-hidden="true">{(name || '?').slice(0, 1).toUpperCase()}</span>;
}

function when(iso: string) {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/**
 * Direct messages from the server only: your real conversations, real threads (checked for new
 * messages every few seconds while open) and sending. Blocked people can't be messaged.
 */
export default function MessagesView({ meId, initialWith = null, onUnreadChange }: { meId: string; initialWith?: string | null; onUnreadChange?: (n: number) => void }) {
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [active, setActive] = useState<string | null>(initialWith);
  const [thread, setThread] = useState<Message[] | null>(null);
  const [threadError, setThreadError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [newTo, setNewTo] = useState('');
  const [newError, setNewError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const loadInbox = useCallback(async () => {
    const r = await apiFetch<{ conversations: Conversation[]; unreadTotal: number }>('/api/messages/conversations');
    if (!r.ok) return;
    setConversations(r.data.conversations);
    onUnreadChange?.(r.data.unreadTotal);
  }, [onUnreadChange]);

  useEffect(() => {
    let alive = true;
    const tick = () => alive && loadInbox();
    tick();
    const t = setInterval(tick, INBOX_POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [loadInbox]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const load = async () => {
      const r = await apiFetch<{ messages: Message[] }>(`/api/messages?with=${encodeURIComponent(active)}`);
      if (!alive) return;
      if (r.ok) {
        setThread(r.data.messages);
        setThreadError('');
      } else {
        setThread([]);
        setThreadError(r.status === 404 ? 'This account doesn’t exist or isn’t available.' : r.data.message ?? 'Couldn’t load this conversation.');
      }
    };
    load();
    const t = setInterval(load, THREAD_POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [active]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [thread?.length]);

  const open = (username: string) => {
    setThread(null);
    setSendError('');
    setThreadError('');
    setActive(username.toLowerCase());
  };

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!active || !text) return;
    setSending(true);
    setSendError('');
    const r = await apiFetch<{ message: Message }>('/api/messages', { method: 'POST', json: { receiverUsername: active, text } });
    setSending(false);
    if (!r.ok) return setSendError(r.data.message ?? 'Message not sent. Please try again.');
    setDraft('');
    setThread((prev) => [...(prev ?? []), r.data.message]);
    loadInbox();
  }

  async function startNew(e: React.FormEvent) {
    e.preventDefault();
    const username = newTo.trim().replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9._]{3,30}$/.test(username)) return setNewError('Enter a username like meera.travels');
    const r = await apiFetch(`/api/users/${encodeURIComponent(username)}`);
    if (!r.ok) return setNewError('No account with that username.');
    setNewError('');
    setNewTo('');
    open(username);
  }

  const activeConv = conversations?.find((c) => c.user.username === active);

  return (
    <div className={s.wrap}>
      <section className={`${s.pane} ${active ? s.hideOnPhone : ''}`} aria-labelledby="inbox-h">
        <div className={s.head}>
          <h1 id="inbox-h" className={s.title}>Messages</h1>
        </div>
        <form className={s.newForm} onSubmit={startNew}>
          <label htmlFor="new-msg-to" style={{ position: 'absolute', left: -9999 }}>Message someone by username</label>
          <input id="new-msg-to" className={s.input} placeholder="Message someone: @username" value={newTo} onChange={(e) => setNewTo(e.target.value)} autoComplete="off" />
          <button type="submit" className={s.btn}>Start</button>
        </form>
        {newError && <p className={s.error} role="alert">{newError}</p>}
        {conversations === null ? (
          <p className={s.empty} role="status">Loading…</p>
        ) : conversations.length === 0 ? (
          <div className={s.empty}>
            <strong>No messages yet</strong>
            Start a conversation above, or tap Message on someone’s profile.
          </div>
        ) : (
          <ul className={s.list}>
            {conversations.map((c) => (
              <li key={c.user.username}>
                <button type="button" className={`${s.row} ${c.user.username === active ? s.rowOn : ''}`} onClick={() => open(c.user.username)} aria-current={c.user.username === active ? 'true' : undefined}>
                  <Avatar src={c.user.avatar} name={c.user.name || c.user.username} />
                  <span className={s.rowText}>
                    <span className={s.name}>{c.user.name || c.user.username}</span>
                    <span className={`${s.preview} ${c.unread ? s.previewUnread : ''}`}>
                      {c.lastMessage.fromMe ? 'You: ' : ''}
                      {c.lastMessage.text}
                    </span>
                  </span>
                  {c.unread > 0 ? <span className={s.badge} aria-label={`${c.unread} unread`}>{c.unread}</span> : <span className={s.time}>{when(c.lastMessage.createdAt)}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${s.pane} ${active ? '' : s.hideOnPhone}`} aria-label="Conversation">
        {!active ? (
          <div className={s.empty}>
            <strong>Your messages</strong>
            Choose a conversation, or start a new one.
          </div>
        ) : (
          <>
            <div className={s.head}>
              <button type="button" className={s.back} onClick={() => setActive(null)} aria-label="Back to conversations">‹</button>
              <Link href={`/u/${active}`} className={s.profileLink}>
                <span className={s.rowText}>
                  <span className={s.name}>{activeConv?.user.name || active}</span>
                  <span className={s.preview}>@{active}</span>
                </span>
              </Link>
            </div>
            <div className={s.thread} aria-live="polite">
              {thread === null ? (
                <p className={s.stamp}>Loading…</p>
              ) : threadError ? (
                <p className={s.stamp}>{threadError}</p>
              ) : thread.length === 0 ? (
                <p className={s.stamp}>No messages yet. Say hello.</p>
              ) : (
                thread.map((m, i) => {
                  const showStamp = i === 0 || new Date(m.createdAt).getTime() - new Date(thread[i - 1].createdAt).getTime() > 30 * 60_000;
                  return (
                    <div key={m.id} style={{ display: 'contents' }}>
                      {showStamp && <span className={s.stamp}>{when(m.createdAt)}</span>}
                      {m.story && (
                        <div className={`${s.storyRef} ${m.senderId === meId ? s.storyMine : ''}`}>
                          <span className={s.storyLabel}>{storyLabel(m, m.senderId === meId)}</span>
                          {m.story.available ? (
                            m.story.mediaType === 'video' ? (
                              <video src={m.story.mediaUrl} className={s.storyThumb} muted playsInline preload="metadata" aria-label="Story" />
                            ) : (
                              <img src={m.story.mediaUrl} alt="Story" className={s.storyThumb} />
                            )
                          ) : (
                            <span className={s.storyGone}>Story unavailable</span>
                          )}
                        </div>
                      )}
                      {m.kind !== 'story_share' || m.text !== 'Shared a story' ? (
                        <span className={`${s.bubble} ${m.senderId === meId ? s.mine : s.theirs} ${m.kind === 'story_reaction' ? s.reaction : ''}`}>{m.text}</span>
                      ) : null}
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>
            {sendError && <p className={s.error} role="alert">{sendError}</p>}
            {!threadError && (
              <form className={s.compose} onSubmit={send}>
                <label htmlFor="msg-text" style={{ position: 'absolute', left: -9999 }}>Message</label>
                <input id="msg-text" className={s.input} placeholder="Message…" value={draft} maxLength={1000} onChange={(e) => setDraft(e.target.value)} autoComplete="off" />
                <button type="submit" className={s.btn} disabled={sending || !draft.trim()}>
                  {sending ? 'Sending…' : 'Send'}
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
