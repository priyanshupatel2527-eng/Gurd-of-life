import { useCallback, useEffect, useState } from 'react';
import { LogOut, Mail, RefreshCw, Send } from 'lucide-react';
import {
  GmailAuthError,
  connectGmail,
  disconnectGmail,
  getGmailAccount,
  getGmailToken,
  listGmailMessages,
  sendGmailMessage,
  type GmailMessageSummary,
} from '../lib/gmail.ts';

function GoogleGlyph() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-5 h-5 shrink-0 block"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export function AdminGmailPanel() {
  const [accessToken, setAccessToken] = useState<string | null>(() => getGmailToken());
  const [accountEmail, setAccountEmail] = useState<string>(() => getGmailAccount() || '');
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null,
  );
  const [draft, setDraft] = useState({ to: '', subject: '', body: '' });
  const [confirmOpen, setConfirmOpen] = useState(false);

  const loadInbox = useCallback(async (token: string) => {
    setLoading(true);
    setStatusMessage(null);
    try {
      const items = await listGmailMessages(token, 12);
      setMessages(items);
    } catch (err) {
      if (err instanceof GmailAuthError) {
        setAccessToken(null);
        setAccountEmail('');
        setMessages([]);
        setStatusMessage({ kind: 'error', text: err.message });
      } else {
        setStatusMessage({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Unable to fetch Gmail inbox.',
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (accessToken) {
      loadInbox(accessToken);
    }
  }, [accessToken, loadInbox]);

  const handleConnect = async () => {
    setConnecting(true);
    setStatusMessage(null);
    try {
      const connected = await connectGmail();
      setAccessToken(connected.accessToken);
      setAccountEmail(connected.email);
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gmail connection was cancelled or blocked. Please allow pop-ups and try again.',
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    disconnectGmail();
    setAccessToken(null);
    setAccountEmail('');
    setMessages([]);
    setConfirmOpen(false);
    setStatusMessage(null);
  };

  const handleSubmitDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.to.trim() || !draft.subject.trim() || !draft.body.trim()) return;
    setConfirmOpen(true);
  };

  const handleConfirmSend = async () => {
    if (!accessToken) return;
    setSending(true);
    setStatusMessage(null);
    try {
      await sendGmailMessage(accessToken, draft);
      setConfirmOpen(false);
      setDraft({ to: '', subject: '', body: '' });
      setStatusMessage({ kind: 'ok', text: 'Email sent from your Gmail account.' });
      await loadInbox(accessToken);
    } catch (err) {
      setConfirmOpen(false);
      if (err instanceof GmailAuthError) {
        setAccessToken(null);
        setAccountEmail('');
        setMessages([]);
      }
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to send email via Gmail.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-[#0B1426]">Gmail Console</h1>
          <p className="text-xs text-slate-600 mt-1">
            Read recent inbox messages and send official updates directly from your connected Gmail
            account. Automatic sign-in OTP emails continue to use the server email service.
          </p>
        </div>
        {accessToken && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadInbox(accessToken)}
              disabled={loading}
              className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-[#0B1426] flex items-center gap-1.5 cursor-pointer hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 flex items-center gap-1.5 cursor-pointer hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          </div>
        )}
      </div>

      {statusMessage && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium ${
            statusMessage.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {!accessToken ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center max-w-xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#0B1426] text-[#DFBC4F] flex items-center justify-center mx-auto">
            <Mail className="w-6 h-6" />
          </div>
          <h2 className="font-display font-bold text-lg text-[#0B1426]">Connect Your Gmail</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign in with Google to view your inbox and send emails directly from this console, with
            your explicit permission. Access stays in memory only for this session.
          </p>
          <button
            type="button"
            onClick={handleConnect}
            disabled={connecting}
            className="min-h-[44px] px-5 rounded-lg border border-[#747775] bg-white hover:bg-slate-50 text-[#1f1f1f] text-sm font-medium inline-flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
          >
            <GoogleGlyph />
            <span>{connecting ? 'Connecting…' : 'Sign in with Google'}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          {/* Inbox */}
          <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-sm text-[#0B1426]">Recent Inbox</h2>
              {accountEmail && (
                <span className="text-[11px] font-mono text-slate-500 truncate">{accountEmail}</span>
              )}
            </div>
            {loading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3, 4].map((row) => (
                  <div key={row} className="space-y-2 animate-pulse">
                    <div className="h-3.5 bg-slate-200 rounded w-1/3" />
                    <div className="h-3 bg-slate-100 rounded w-3/4" />
                  </div>
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No messages found in your inbox.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {messages.map((msg) => (
                  <li key={msg.id} className="px-5 py-3.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p
                        className={`text-xs truncate ${
                          msg.unread ? 'font-bold text-[#0B1426]' : 'font-semibold text-slate-700'
                        }`}
                      >
                        {msg.subject}
                      </p>
                      <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                        {msg.date || '—'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{msg.from}</p>
                    <p className="text-xs text-slate-600 line-clamp-2">{msg.snippet}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Compose */}
          <form
            onSubmit={handleSubmitDraft}
            className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start"
          >
            <h2 className="font-display font-bold text-sm text-[#0B1426]">Send Email via Gmail</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">To</label>
              <input
                type="email"
                required
                placeholder="recipient@example.com"
                value={draft.to}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
              <input
                type="text"
                required
                placeholder="GUARD OF LIFE — Update"
                value={draft.subject}
                onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
              <textarea
                required
                rows={5}
                placeholder="Write your message here…"
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs resize-y"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] px-4 rounded-lg bg-[#0B1426] hover:bg-[#13223D] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Review &amp; Send Email</span>
            </button>
          </form>
        </div>
      )}

      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200">
            <h3 className="font-display font-bold text-base text-[#0B1426]">
              Confirm Sending Email
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will send an email from <strong>{accountEmail || 'your Gmail account'}</strong> to{' '}
              <strong>{draft.to}</strong> with subject <strong>{draft.subject}</strong>.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={sending}
                className="min-h-[38px] px-4 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSend}
                disabled={sending}
                className="min-h-[38px] px-4 rounded-lg bg-[#0B1426] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {sending ? 'Sending…' : 'Confirm & Send'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
