import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type DbUser = typeof users.$inferSelect;

export interface VerifiedUserClaims {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
  email_verified?: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: VerifiedUserClaims;
  dbUser?: DbUser;
}

const ADMIN_EMAILS = new Set(
  (process.env['ADMIN_EMAILS'] || process.env['ADMIN_EMAIL'] || 'manshuusystuum@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

const OTP_SESSION_PREFIX = 'otp.';
const OTP_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured =
    process.env['SESSION_SECRET'] ||
    process.env['DATABASE_URL'] ||
    process.env['PGPASSWORD'] ||
    process.env['RESEND_API_KEY'] ||
    '';
  return crypto
    .createHash('sha256')
    .update(`guard-of-life-otp-session-v1:${configured || EPHEMERAL_FALLBACK_KEY}`)
    .digest('hex');
}

interface OtpSessionPayload {
  uid: string;
  email: string;
  name: string;
  email_verified: true;
  exp: number;
}

export function signOtpSessionToken(user: {
  uid: string;
  email: string;
  fullName?: string;
}): string {
  const payload: OtpSessionPayload = {
    uid: user.uid,
    email: user.email.toLowerCase(),
    name: (user.fullName || '').trim(),
    email_verified: true,
    exp: Date.now() + OTP_SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${OTP_SESSION_PREFIX}${encoded}.${sig}`;
}

export function verifyOtpSessionToken(rawToken: string): VerifiedUserClaims | null {
  if (!rawToken || !rawToken.startsWith(OTP_SESSION_PREFIX)) return null;
  const body = rawToken.slice(OTP_SESSION_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as OtpSessionPayload;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.email !== 'string' ||
      parsed.email_verified !== true ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      uid: parsed.uid,
      email: parsed.email.toLowerCase(),
      name: parsed.name || undefined,
      email_verified: true,
    };
  } catch {
    return null;
  }
}

export async function upsertUserFromToken(decoded: VerifiedUserClaims): Promise<DbUser> {
  const uid = decoded.uid;
  const email = (decoded.email ?? '').toLowerCase();
  const displayName =
    typeof decoded.name === 'string' && decoded.name.trim() ? decoded.name.trim() : '';
  const picture =
    typeof decoded.picture === 'string' && decoded.picture.trim() ? decoded.picture.trim() : '';
  const isOwnerAdmin = Boolean(
    email && ADMIN_EMAILS.has(email) && decoded.email_verified === true,
  );

  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      if (isOwnerAdmin && current.role !== 'admin') {
        const updated = await db
          .update(users)
          .set({ role: 'admin', email, updatedAt: new Date() })
          .where(eq(users.id, current.id))
          .returning();
        return updated[0];
      }
      // Never expose admin role to an unverified session or non-owner email.
      if (current.role === 'admin' && !isOwnerAdmin) {
        return { ...current, role: 'customer' };
      }
      return current;
    }

    // Also match existing verified-email account (e.g. created earlier via password signup)
    if (email) {
      const byEmail = await db
        .select()
        .from(users)
        .where(sql`LOWER(${users.email}) = ${email}`)
        .limit(1);
      if (byEmail.length > 0) {
        const current = byEmail[0];
        if (isOwnerAdmin && current.role !== 'admin') {
          const updated = await db
            .update(users)
            .set({ role: 'admin', email, updatedAt: new Date() })
            .where(eq(users.id, current.id))
            .returning();
          return updated[0];
        }
        if (current.role === 'admin' && !isOwnerAdmin) {
          return { ...current, role: 'customer' };
        }
        return current;
      }
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: displayName,
        avatarUrl: picture,
        role: isOwnerAdmin ? 'admin' : 'customer',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Unable to load account profile. Please try again.', { cause: error });
  }
}

export async function verifyIncomingToken(token: string): Promise<VerifiedUserClaims> {
  if (token.startsWith(OTP_SESSION_PREFIX)) {
    const otpDecoded = verifyOtpSessionToken(token);
    if (!otpDecoded) {
      throw new Error('Invalid or expired OTP session token.');
    }
    return otpDecoded;
  }
  const fbDecoded: DecodedIdToken = await adminAuth.verifyIdToken(token);
  return fbDecoded;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token missing.' });
    return;
  }

  try {
    const decoded = await verifyIncomingToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await upsertUserFromToken(decoded);
    if (req.dbUser.isSuspended && req.dbUser.role !== 'admin') {
      res.status(403).json({ error: 'Your account is currently suspended. Contact support.' });
      return;
    }
    next();
  } catch (error) {
    console.error('Token verification error:', error);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = await verifyIncomingToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await upsertUserFromToken(decoded);
  } catch {
    // Proceed unauthenticated for optional public routes
  }
  next();
}

export function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.dbUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const email = (req.firebaseUser?.email ?? '').toLowerCase();
  const isVerifiedOwner = Boolean(
    email && ADMIN_EMAILS.has(email) && req.firebaseUser?.email_verified === true,
  );
  if (req.dbUser.role !== 'admin' || !isVerifiedOwner) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  next();
}
