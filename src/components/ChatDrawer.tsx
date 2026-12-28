import { useCallback, useEffect, useRef, useState } from 'react';
import { Phone, Send, ShieldCheck, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRealtime } from '../hooks/useRealtime.ts';
import type { ChatMessage } from '../lib/types.ts';

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  bookingId?: number | null;
  channel: 'booking' | 'support';
}

export function ChatDrawer({ open, onClose, title, bookingId, channel }: ChatDrawerProps) {
  const { profile, signIn } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [callNotice, setCallNotice] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(async () => {
    if (!open || !profile) return;
    setLoading(true);
    try {
      const url =
        channel === 'booking' && bookingId
          ? `/api/bookings/${bookingId}/messages`
          : '/api/support/messages';
      const res = await authFetch(url);
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [open, profile, channel, bookingId]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useRealtime((evt) => {
    if (!open) return;
    if (evt.event === 'chat:message' && channel === 'booking') {
      const incoming = evt.payload.message as ChatMessage | undefined;
      if (incoming && incoming.bookingId === bookingId) {
        setMessages((prev) =>
          prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
        );
      }
    }
  }, open && Boolean(profile));

  if (!open) return null;

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !profile) return;
    setDraft('');
    const url =
      channel === 'booking' && bookingId
        ? `/api/bookings/${bookingId}/messages`
        : '/api/support/messages';
    const res = await authFetch(url, {
      method: 'POST',
      body: JSON.stringify({ body: text }),
    });
    if (res.ok) {
      const data = await res.json();
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message],
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#070E1C]/60 backdrop-blur-sm">
      <div className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
        <div className="bg-[#0B1426] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display font-semibold text-base truncate">{title}</h3>
            <p className="text-xs text-slate-300 flex items-center gap-1.5 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#DFBC4F]" />
              Phone numbers stay private
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setCallNotice((v) => !v)}
              aria-label="In-app masked audio call"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/10 text-[#DFBC4F] cursor-pointer"
            >
              <Phone className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {callNotice && (
          <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-950">
            Masked audio calling requires connecting a WebRTC / Exotel / Twilio voice relay in
            production so neither party sees a personal mobile number.
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F6F8FB]">
          {!profile ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-3 p-6">
              <p className="text-sm text-slate-600">Sign in to message privately inside GUARD OF LIFE.</p>
              <button
                type="button"
                onClick={signIn}
                className="px-5 py-2.5 rounded-lg bg-[#0B1426] text-white text-sm font-medium cursor-pointer"
              >
                Sign In
              </button>
            </div>
          ) : loading ? (
            <p className="text-xs text-slate-500 text-center py-8">Loading conversation...</p>
          ) : messages.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">
              {channel === 'support'
                ? 'Write to our India safety and support team. Responses appear in your account.'
                : 'Coordinate pickup timing and dress code securely here.'}
            </p>
          ) : (
            messages.map((m) => {
              const mine = m.senderId === profile.id;
              return (
                <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  <span className="text-[11px] text-slate-500 mb-1">
                    {mine ? 'You' : m.senderName}
                  </span>
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 rounded-xl text-sm ${
                      mine
                        ? 'bg-[#0B1426] text-white'
                        : 'bg-white border border-slate-200 text-[#0B1426]'
                    }`}
                  >
                    {m.body}
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {profile && (
          <form onSubmit={sendMessage} className="p-3 bg-white border-t border-slate-200 flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a message..."
              className="flex-1 min-h-[44px] px-3.5 rounded-lg border border-slate-300 text-sm focus:border-[#C9A227] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send message"
              className="min-h-[44px] min-w-[44px] px-4 rounded-lg bg-[#0B1426] text-[#DFBC4F] flex items-center justify-center hover:bg-[#13223D] cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
