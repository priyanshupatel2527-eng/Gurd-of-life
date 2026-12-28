import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

const ADMIN_EMAILS = new Set(
  (process.env['ADMIN_EMAILS'] || process.env['ADMIN_EMAIL'] || 'manshuusystuum@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

export async function upsertUserFromToken(decoded: DecodedIdToken): Promise<DbUser> {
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
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await upsertUserFromToken(decoded);
    if (req.dbUser.isSuspended && req.dbUser.role !== 'admin') {
      res.status(403).json({ error: 'Your account is currently suspended. Contact support.' });
      return;
    }
    next();
  } catch (error) {
    console.error('Firebase token verification error:', error);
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
    const decoded = await adminAuth.verifyIdToken(token);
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
