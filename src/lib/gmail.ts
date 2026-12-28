import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { auth } from './firebase.ts';

export const GMAIL_SCOPES = [
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
] as const;

const gmailProvider = new GoogleAuthProvider();
for (const scope of GMAIL_SCOPES) {
  gmailProvider.addScope(scope);
}
gmailProvider.setCustomParameters({ prompt: 'select_account' });

// Strict in-memory token cache (never stored in localStorage/sessionStorage).
let cachedGmailAccessToken: string | null = null;
let cachedGmailAccount: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedGmailAccessToken = null;
    cachedGmailAccount = null;
  }
});

export function getGmailToken(): string | null {
  return cachedGmailAccessToken;
}

export function getGmailAccount(): string | null {
  return cachedGmailAccount;
}

export function disconnectGmail(): void {
  cachedGmailAccessToken = null;
  cachedGmailAccount = null;
}

export async function connectGmail(): Promise<{ accessToken: string; email: string }> {
  const result = await signInWithPopup(auth, gmailProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Google did not return a Gmail access token. Please allow pop-ups and try again.');
  }
  cachedGmailAccessToken = credential.accessToken;
  cachedGmailAccount = result.user.email || '';
  return { accessToken: cachedGmailAccessToken, email: cachedGmailAccount };
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  unread: boolean;
}

export class GmailAuthError extends Error {
  constructor(message = 'Your Gmail session expired. Please reconnect.') {
    super(message);
    this.name = 'GmailAuthError';
  }
}

function getHeader(
  headers: Array<{ name?: string; value?: string }> | undefined,
  target: string,
): string {
  const hit = headers?.find((h) => h.name?.toLowerCase() === target.toLowerCase());
  return hit?.value?.trim() || '';
}

export async function listGmailMessages(
  accessToken: string,
  maxResults = 12,
): Promise<GmailMessageSummary[]> {
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${encodeURIComponent(
      String(maxResults),
    )}&q=${encodeURIComponent('in:inbox')}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (listRes.status === 401 || listRes.status === 403) {
    disconnectGmail();
    throw new GmailAuthError();
  }
  if (!listRes.ok) {
    const err = await listRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Unable to load Gmail messages.');
  }
  const data = (await listRes.json()) as { messages?: Array<{ id: string; threadId: string }> };
  const ids = data.messages ?? [];
  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map(async (item) => {
      const res = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          item.id,
        )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (res.status === 401 || res.status === 403) {
        disconnectGmail();
        throw new GmailAuthError();
      }
      if (!res.ok) return null;
      const msg = (await res.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        labelIds?: string[];
        payload?: { headers?: Array<{ name?: string; value?: string }> };
      };
      return {
        id: msg.id,
        threadId: msg.threadId,
        subject: getHeader(msg.payload?.headers, 'Subject') || '(No subject)',
        from: getHeader(msg.payload?.headers, 'From') || 'Unknown sender',
        date: getHeader(msg.payload?.headers, 'Date'),
        snippet: msg.snippet || '',
        unread: Array.isArray(msg.labelIds) && msg.labelIds.includes('UNREAD'),
      } satisfies GmailMessageSummary;
    }),
  );

  return details.filter((m): m is GmailMessageSummary => m !== null);
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export async function sendGmailMessage(
  accessToken: string,
  params: { to: string; subject: string; body: string },
): Promise<{ id: string }> {
  const to = sanitizeHeaderValue(params.to);
  const subject = sanitizeHeaderValue(params.subject);
  const mime = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.body,
  ].join('\r\n');

  const raw = encodeBase64UrlUtf8(mime);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (res.status === 401 || res.status === 403) {
    disconnectGmail();
    throw new GmailAuthError();
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Unable to send email via Gmail.');
  }
  return (await res.json()) as { id: string };
}
