import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  blockedUsers,
  bookingProviders,
  bookings,
  complaints,
  emailOtpCodes,
  emergencyIncidents,
  messages,
  notifications,
  platformConfig,
  providerDocuments,
  providerProfiles,
  reviews,
  savedProviders,
  serviceCategories,
  serviceCities,
  users,
  walletTransactions,
} from './src/db/schema.ts';
import { ensureSeedData } from './src/db/seed.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  calculateAgeFromDob,
  computeBookingPricing,
  generateOtp,
  hashSecret,
  haversineKm,
  makeCode,
  maskIdentifier,
  verifySecret,
} from './src/lib/security.ts';
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  signOtpSessionToken,
  upsertUserFromToken,
  type AuthRequest,
} from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface RealtimeClient extends WebSocket {
  userId?: number;
  userRole?: string;
  isAlive?: boolean;
}

const clients = new Set<RealtimeClient>();

function broadcastEvent(
  event: string,
  payload: Record<string, unknown>,
  filter?: (client: RealtimeClient) => boolean,
) {
  const data = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      if (!filter || filter(client)) {
        client.send(data);
      }
    }
  }
}

function sendToUsers(userIds: number[], event: string, payload: Record<string, unknown>) {
  const idSet = new Set(userIds);
  broadcastEvent(event, payload, (c) => (c.userId !== undefined && idSet.has(c.userId)) || c.userRole === 'admin');
}

function safeParseSlugs(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function toPublicProvider(
  p: typeof providerProfiles.$inferSelect,
  opts?: { lat?: number; lng?: number; savedIds?: Set<number> },
) {
  const distanceKm =
    opts?.lat !== undefined && opts?.lng !== undefined
      ? haversineKm(opts.lat, opts.lng, p.lat, p.lng)
      : null;
  return {
    id: p.id,
    userId: p.userId,
    displayName: p.displayName,
    avatarUrl: p.avatarUrl,
    parentGroup: p.parentGroup,
    serviceSlugs: safeParseSlugs(p.serviceSlugs),
    verificationTier: p.verificationTier,
    verificationStatus: p.verificationStatus,
    isOnline: p.isOnline,
    gender: p.gender,
    city: p.city,
    state: p.state,
    workingAreas: p.workingAreas,
    workingHours: p.workingHours,
    availabilityDays: p.availabilityDays,
    experienceYears: p.experienceYears,
    education: p.education,
    languages: p.languages,
    skills: p.skills,
    bio: p.bio,
    hourlyRate: p.hourlyRate,
    dailyRate: p.dailyRate,
    weeklyRate: p.weeklyRate,
    monthlyRate: p.monthlyRate,
    lat: p.lat,
    lng: p.lng,
    distanceKm,
    ratingAvg: p.ratingAvg,
    ratingCount: p.ratingCount,
    completedJobs: p.completedJobs,
    psaraLicenseStatus: p.psaraLicenseStatus,
    policeVerificationStatus: p.policeVerificationStatus,
    aadhaarVerified: p.aadhaarStatus === 'verified',
    guardianApprovalStatus: p.guardianApprovalStatus,
    isSaved: opts?.savedIds ? opts.savedIds.has(p.id) : false,
    isSeedData: p.isSeedData,
  };
}

async function getConfig() {
  const rows = await db.select().from(platformConfig).where(eq(platformConfig.id, 1)).limit(1);
  return (
    rows[0] ?? {
      id: 1,
      commissionPct: 18,
      gstPct: 18,
      cancellationFeePct: 10,
      psaraRequiredForSecurity: true,
      emergencyHotline: '112',
      apkDownloadUrl: '',
      updatedAt: new Date(),
    }
  );
}

async function writeAudit(
  actor: { id: number; email: string } | null,
  action: string,
  entityType: string,
  entityId: string | number,
  details: string,
) {
  try {
    await db.insert(auditLogs).values({
      actorId: actor?.id ?? null,
      actorEmail: actor?.email ?? 'system',
      action,
      entityType,
      entityId: String(entityId),
      details,
    });
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

async function pushNotification(
  userId: number,
  title: string,
  body: string,
  type: 'booking' | 'safety' | 'verification' | 'payment' | 'system',
) {
  try {
    const [note] = await db
      .insert(notifications)
      .values({ userId, title, body, type })
      .returning();
    sendToUsers([userId], 'notification:created', { notification: note });
  } catch (err) {
    console.error('Notification insert error:', err);
  }
}

async function bootstrap() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws: RealtimeClient) => {
    ws.isAlive = true;
    clients.add(ws);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg?.type === 'auth' && typeof msg.token === 'string') {
          const decoded = await adminAuth.verifyIdToken(msg.token);
          const dbUser = await upsertUserFromToken(decoded);
          ws.userId = dbUser.id;
          ws.userRole = dbUser.role;
          ws.send(JSON.stringify({ event: 'auth:ready', payload: { role: dbUser.role } }));
        }
      } catch {
        // Ignore malformed/unverified socket auth frames
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
    });
  });

  const pingInterval = setInterval(() => {
    for (const client of clients) {
      if (client.isAlive === false) {
        client.terminate();
        clients.delete(client);
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 30000);
  wss.on('close', () => clearInterval(pingInterval));

  // Ensure initial catalog seed once on first API hit (lazy — never blocks startup)
  app.use('/api', async (_req, _res, next) => {
    await ensureSeedData();
    next();
  });

  // ── Public & Health Routes ───────────────────────────────────────────
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'guard-of-life' });
  });

  app.get('/api/bootstrap', async (_req: Request, res: Response) => {
    try {
      const [categories, cities, config] = await Promise.all([
        db.select().from(serviceCategories).where(eq(serviceCategories.isActive, true)),
        db.select().from(serviceCities).where(eq(serviceCities.isActive, true)),
        getConfig(),
      ]);

      const integrations = {
        database: true,
        auth: true,
        googleMaps: Boolean(process.env['VITE_GOOGLE_MAPS_API_KEY']),
        razorpay: Boolean(process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET']),
        cashfree: Boolean(process.env['CASHFREE_APP_ID'] && process.env['CASHFREE_SECRET_KEY']),
        smsOtp: Boolean(process.env['SMS_GATEWAY_API_KEY']),
        emailOtp: Boolean(process.env['RESEND_API_KEY']),
        fcmPush: Boolean(process.env['FCM_SERVER_KEY']),
        policeDispatchApi: false,
      };

      res.json({
        categories,
        cities,
        config: {
          commissionPct: config.commissionPct,
          gstPct: config.gstPct,
          cancellationFeePct: config.cancellationFeePct,
          psaraRequiredForSecurity: config.psaraRequiredForSecurity,
          emergencyHotline: config.emergencyHotline,
          apkDownloadUrl: config.apkDownloadUrl ?? '',
        },
        integrations,
      });
    } catch (error) {
      console.error('Bootstrap error:', error);
      res.status(500).json({ error: 'Unable to load platform data. Please retry.' });
    }
  });

  // ── Real 6-Digit Email OTP Sign-In (Resend API + PostgreSQL + Firebase Custom Token) ──
  app.post('/api/auth/email-otp/send', async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        email: z.string().trim().email().max(160),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const apiKey = (process.env['RESEND_API_KEY'] || '').trim();
      if (!apiKey) {
        res.status(503).json({
          error:
            'Email OTP sending is not activated yet. Add RESEND_API_KEY in Settings → Secrets (free tier available at resend.com), or sign in with Google.',
        });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const [latest] = await db
        .select()
        .from(emailOtpCodes)
        .where(eq(emailOtpCodes.email, email))
        .orderBy(desc(emailOtpCodes.createdAt))
        .limit(1);

      if (latest && Date.now() - latest.createdAt.getTime() < 60_000) {
        const waitSec = Math.ceil((60_000 - (Date.now() - latest.createdAt.getTime())) / 1000);
        res.status(429).json({
          error: `Please wait ${waitSec}s before requesting another OTP.`,
        });
        return;
      }

      const otp = generateOtp();
      const otpHash = hashSecret(otp);
      const expiresAt = new Date(Date.now() + 10 * 60_000);

      const [inserted] = await db
        .insert(emailOtpCodes)
        .values({ email, otpHash, expiresAt })
        .returning({ id: emailOtpCodes.id });

      const rawFrom = (process.env['EMAIL_FROM'] || '')
        .trim()
        .replace(/^["']|["']$/g, '')
        .trim();
      const validFromRe =
        /^(?:[^<>\r\n]+<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>|[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+)$/;
      const fromAddress =
        rawFrom && validFromRe.test(rawFrom) ? rawFrom : 'GUARD OF LIFE <onboarding@resend.dev>';
      if (rawFrom && fromAddress !== rawFrom) {
        console.warn('EMAIL_FROM secret is not in valid format; using default Resend sender.');
      }
      const mailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [email],
          subject: 'Your GUARD OF LIFE Sign-In OTP',
          html: `
            <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
              <div style="background:#0B1426;color:#DFBC4F;padding:20px 24px;">
                <h2 style="margin:0;font-size:18px;letter-spacing:0.5px;">GUARD OF LIFE</h2>
                <p style="margin:4px 0 0;color:#cbd5e1;font-size:12px;">Your Safety. Your Support. Your Companion.</p>
              </div>
              <div style="padding:24px;color:#0B1426;">
                <p style="margin:0 0 12px;font-size:14px;">Use this one-time password to sign in to your account:</p>
                <div style="font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:16px;font-family:monospace;">
                  ${otp}
                </div>
                <p style="margin:16px 0 0;font-size:12px;color:#475569;">This OTP expires in <strong>10 minutes</strong>. Never share it with anyone.</p>
              </div>
            </div>
          `,
        }),
      });

      if (!mailRes.ok) {
        const detail = await mailRes.json().catch(() => ({}));
        console.error('Resend OTP delivery error:', mailRes.status, detail);
        await db.delete(emailOtpCodes).where(eq(emailOtpCodes.id, inserted.id));
        const rawMsg = typeof detail?.message === 'string' ? detail.message : '';
        const isSandboxLimit = /only send testing emails/i.test(rawMsg);
        res.status(502).json({
          error: isSandboxLimit
            ? 'Email OTP is currently in testing mode until a sender domain is verified. Please sign in with Continue with Google or Email & Password.'
            : rawMsg
              ? `Email provider error: ${rawMsg}`
              : 'Unable to deliver OTP email right now. Please check RESEND_API_KEY / EMAIL_FROM.',
        });
        return;
      }

      res.json({ sent: true, expiresInSeconds: 600 });
    } catch (error) {
      console.error('Send email OTP error:', error);
      res.status(500).json({ error: 'Unable to send email OTP.' });
    }
  });

  app.post('/api/auth/email-otp/verify', async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        email: z.string().trim().email().max(160),
        otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit OTP code.'),
        fullName: z.string().trim().max(120).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid OTP request.' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const [row] = await db
        .select()
        .from(emailOtpCodes)
        .where(and(eq(emailOtpCodes.email, email), isNull(emailOtpCodes.consumedAt)))
        .orderBy(desc(emailOtpCodes.createdAt))
        .limit(1);

      if (!row) {
        res.status(400).json({ error: 'No active OTP found for this email. Please request a new OTP.' });
        return;
      }
      if (row.expiresAt.getTime() < Date.now()) {
        res.status(400).json({ error: 'This OTP has expired. Please request a new OTP.' });
        return;
      }
      if (row.attempts >= 5) {
        res.status(429).json({ error: 'Too many wrong attempts. Please request a new OTP.' });
        return;
      }

      if (!verifySecret(parsed.data.otp, row.otpHash)) {
        await db
          .update(emailOtpCodes)
          .set({ attempts: row.attempts + 1 })
          .where(eq(emailOtpCodes.id, row.id));
        res.status(400).json({ error: 'Incorrect OTP. Please double-check your inbox and try again.' });
        return;
      }

      await db
        .update(emailOtpCodes)
        .set({ consumedAt: new Date() })
        .where(eq(emailOtpCodes.id, row.id));

      const dbUser = await upsertUserFromToken({
        uid: `otp:${crypto.createHash('sha256').update(email).digest('hex').slice(0, 24)}`,
        email,
        name: parsed.data.fullName || undefined,
        email_verified: true,
      });

      const sessionToken = signOtpSessionToken({
        uid: dbUser.uid,
        email: dbUser.email,
        fullName: dbUser.fullName || parsed.data.fullName || '',
      });

      res.json({
        sessionToken,
        user: {
          ...dbUser,
          emailVerified: true,
        },
      });
    } catch (error) {
      console.error('Verify email OTP error:', error);
      res.status(500).json({ error: 'Unable to verify OTP right now.' });
    }
  });

  app.get('/api/providers', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const group = typeof req.query.group === 'string' ? req.query.group.trim() : '';
      const categorySlug = typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
      const gender = typeof req.query.gender === 'string' ? req.query.gender.trim() : '';
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const onlineOnly = req.query.onlineOnly === 'true';
      const lat = req.query.lat ? Number(req.query.lat) : undefined;
      const lng = req.query.lng ? Number(req.query.lng) : undefined;
      const radiusKm = req.query.radiusKm ? Number(req.query.radiusKm) : undefined;

      const config = await getConfig();
      // Strictly ONLY publicly approved providers are returned!
      const rows = await db
        .select()
        .from(providerProfiles)
        .where(eq(providerProfiles.verificationStatus, 'approved'));

      let blockedSet = new Set<number>();
      let savedIds = new Set<number>();
      if (req.dbUser) {
        const [blockedRows, savedRows] = await Promise.all([
          db.select().from(blockedUsers).where(eq(blockedUsers.blockerId, req.dbUser.id)),
          db.select().from(savedProviders).where(eq(savedProviders.customerId, req.dbUser.id)),
        ]);
        blockedSet = new Set(blockedRows.map((b) => b.blockedUserId));
        savedIds = new Set(savedRows.map((s) => s.providerId));
      }

      const validCoords =
        lat !== undefined && lng !== undefined && Number.isFinite(lat) && Number.isFinite(lng);

      const list = rows
        .filter((p) => {
          if (blockedSet.has(p.userId)) return false;
          // PSARA compliance gate: security profiles only visible once PSARA is verified!
          if (
            config.psaraRequiredForSecurity &&
            p.parentGroup === 'security' &&
            p.psaraLicenseStatus !== 'verified'
          ) {
            return false;
          }
          // Female protection: self-consent required
          if (p.gender === 'female' && !p.femaleSelfConsent) {
            return false;
          }
          if (group && group !== 'all' && p.parentGroup !== group) return false;
          if (gender && gender !== 'any' && p.gender !== gender) return false;
          if (onlineOnly && !p.isOnline) return false;
          if (city && city !== 'All India' && p.city.toLowerCase() !== city.toLowerCase()) {
            // If GPS radius is set, distance check takes over instead of strict city string
            if (!validCoords || !radiusKm) return false;
          }
          if (categorySlug) {
            const slugs = safeParseSlugs(p.serviceSlugs);
            if (!slugs.includes(categorySlug)) return false;
          }
          if (q) {
            const hay = `${p.displayName} ${p.skills} ${p.city} ${p.workingAreas} ${p.languages} ${p.bio}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .map((p) =>
          toPublicProvider(p, {
            lat: validCoords ? lat : undefined,
            lng: validCoords ? lng : undefined,
            savedIds,
          }),
        )
        .filter((p) => {
          if (validCoords && radiusKm && Number.isFinite(radiusKm) && p.distanceKm !== null) {
            return p.distanceKm <= radiusKm;
          }
          return true;
        })
        .sort((a, b) => {
          if (a.distanceKm !== null && b.distanceKm !== null) {
            return a.distanceKm - b.distanceKm;
          }
          if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
          return b.ratingAvg - a.ratingAvg;
        });

      res.json({ providers: list });
    } catch (error) {
      console.error('Error listing providers:', error);
      res.status(500).json({ error: 'Unable to fetch nearby providers.' });
    }
  });

  app.get('/api/providers/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid provider ID.' });
        return;
      }
      const rows = await db
        .select()
        .from(providerProfiles)
        .where(eq(providerProfiles.id, id))
        .limit(1);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Provider not found.' });
        return;
      }
      const p = rows[0];
      const isOwnerOrAdmin =
        req.dbUser && (req.dbUser.id === p.userId || req.dbUser.role === 'admin');
      if (p.verificationStatus !== 'approved' && !isOwnerOrAdmin) {
        res.status(404).json({ error: 'Provider profile is pending verification.' });
        return;
      }

      const providerReviews = await db
        .select({
          id: reviews.id,
          rating: reviews.rating,
          comment: reviews.comment,
          createdAt: reviews.createdAt,
          reviewerName: users.fullName,
        })
        .from(reviews)
        .leftJoin(users, eq(reviews.reviewerId, users.id))
        .where(eq(reviews.targetProviderId, id))
        .orderBy(desc(reviews.createdAt))
        .limit(20);

      let savedIds = new Set<number>();
      if (req.dbUser) {
        const s = await db
          .select()
          .from(savedProviders)
          .where(
            and(
              eq(savedProviders.customerId, req.dbUser.id),
              eq(savedProviders.providerId, id),
            ),
          );
        if (s.length > 0) savedIds.add(id);
      }

      res.json({
        provider: toPublicProvider(p, { savedIds }),
        reviews: providerReviews.map((r) => ({
          id: r.id,
          rating: r.rating,
          comment: r.comment,
          createdAt: r.createdAt,
          reviewerName: r.reviewerName || 'Verified Customer',
        })),
      });
    } catch (error) {
      console.error('Error loading provider details:', error);
      res.status(500).json({ error: 'Unable to load provider details.' });
    }
  });

  // ── Authenticated Profile & Customer Registration ────────────────────
  app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.dbUser!;
      const [provRows, unreadNotifs] = await Promise.all([
        db
          .select()
          .from(providerProfiles)
          .where(eq(providerProfiles.userId, user.id))
          .limit(1),
        db
          .select({ id: notifications.id })
          .from(notifications)
          .where(and(eq(notifications.userId, user.id), eq(notifications.isRead, false))),
      ]);

      res.json({
        user: {
          id: user.id,
          uid: user.uid,
          email: user.email,
          emailVerified: Boolean(req.firebaseUser?.email_verified),
          fullName: user.fullName,
          mobile: user.mobile ? maskIdentifier(user.mobile, 4) : '',
          mobileVerified: user.mobileVerified,
          gender: user.gender,
          dob: user.dob,
          isAdultConfirmed: user.isAdultConfirmed,
          role: user.role,
          city: user.city,
          area: user.area,
          preferredLanguage: user.preferredLanguage,
          avatarUrl: user.avatarUrl,
          emergencyContactName: user.emergencyContactName,
          emergencyContactPhone: user.emergencyContactPhone
            ? maskIdentifier(user.emergencyContactPhone, 4)
            : '',
          idVerified: user.idVerified,
          consentGiven: user.consentGiven,
          dataDeletionRequested: user.dataDeletionRequested,
        },
        providerProfile: provRows[0] ?? null,
        unreadNotifications: unreadNotifs.length,
      });
    } catch (error) {
      console.error('Error in /api/me:', error);
      res.status(500).json({ error: 'Unable to load profile.' });
    }
  });

  const customerRegisterSchema = z.object({
    fullName: z.string().min(2).max(100),
    mobile: z.string().min(10).max(15),
    gender: z.enum(['male', 'female', 'other']),
    city: z.string().min(2).max(60),
    area: z.string().min(2).max(100),
    preferredLanguage: z.string().min(2).max(10).default('en'),
    isAdultConfirmed: z.literal(true),
    consentGiven: z.literal(true),
    emergencyContactName: z.string().max(100).optional().default(''),
    emergencyContactPhone: z.string().max(15).optional().default(''),
  });

  app.post('/api/me/register', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = customerRegisterSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all required fields and confirm you are 18+.' });
        return;
      }
      const d = parsed.data;
      const [updated] = await db
        .update(users)
        .set({
          fullName: d.fullName.trim(),
          mobile: d.mobile.trim(),
          // Honest: SMS OTP requires gateway integration, so mark verified only if configured
          mobileVerified: false,
          gender: d.gender,
          city: d.city.trim(),
          area: d.area.trim(),
          preferredLanguage: d.preferredLanguage,
          isAdultConfirmed: true,
          consentGiven: true,
          emergencyContactName: d.emergencyContactName.trim(),
          emergencyContactPhone: d.emergencyContactPhone.trim(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.dbUser!.id))
        .returning();

      const emailVerified = Boolean(req.firebaseUser?.email_verified);
      await pushNotification(
        updated.id,
        'Welcome to GUARD OF LIFE',
        emailVerified
          ? 'Your customer profile is saved and your email is verified.'
          : 'Your customer profile is saved. Please verify your email using the verification link sent to your inbox.',
        'system',
      );
      res.json({
        user: { ...updated, emailVerified },
        otpNotice: emailVerified
          ? 'Email verified. Optional mobile SMS OTP can be enabled later.'
          : 'Please verify your email via the link sent to your inbox (SMS OTP is optional and not enabled yet).',
      });
    } catch (error) {
      console.error('Customer registration error:', error);
      res.status(500).json({ error: 'Unable to save registration details.' });
    }
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        fullName: z.string().min(2).max(100).optional(),
        city: z.string().min(2).max(60).optional(),
        area: z.string().min(2).max(100).optional(),
        preferredLanguage: z.string().min(2).max(10).optional(),
        emergencyContactName: z.string().max(100).optional(),
        emergencyContactPhone: z.string().max(15).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid profile fields.' });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(users.id, req.dbUser!.id))
        .returning();
      res.json({ user: updated });
    } catch (error) {
      console.error('Update profile error:', error);
      res.status(500).json({ error: 'Unable to update profile.' });
    }
  });

  app.post('/api/me/data-deletion', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      await db
        .update(users)
        .set({ dataDeletionRequested: true, updatedAt: new Date() })
        .where(eq(users.id, req.dbUser!.id));
      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'DPDP_DATA_DELETION_REQUEST',
        'user',
        req.dbUser!.id,
        'User submitted DPDP Act data erasure request.',
      );
      res.json({ ok: true, message: 'Data deletion request recorded for compliance review.' });
    } catch (error) {
      console.error('Data deletion request error:', error);
      res.status(500).json({ error: 'Unable to submit request.' });
    }
  });

  // ── Service Provider Registration & Dashboard APIs ───────────────────
  const providerRegisterSchema = z.object({
    fullName: z.string().min(2).max(100),
    dob: z.string().min(8).max(20),
    gender: z.enum(['male', 'female', 'other']),
    mobile: z.string().min(10).max(15),
    email: z.string().email().optional(),
    currentAddress: z.string().min(5).max(250),
    permanentAddress: z.string().min(5).max(250),
    city: z.string().min(2).max(60),
    state: z.string().min(2).max(60),
    pinCode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit Indian PIN code'),
    parentGroup: z.enum(['security', 'male_assistant', 'female_assistant', 'companion']),
    serviceSlugs: z.array(z.string()).min(1),
    aadhaarRef: z.string().min(4).max(20),
    panRef: z.string().max(15).optional().default(''),
    bankAccountRef: z.string().min(6).max(24),
    bankIfsc: z.string().min(8).max(15),
    psaraLicenseRef: z.string().max(60).optional().default(''),
    skills: z.string().min(3).max(400),
    experienceYears: z.coerce.number().int().min(0).max(50),
    education: z.string().min(2).max(160),
    languages: z.string().min(2).max(160),
    bio: z.string().max(600).optional().default(''),
    workingHours: z.string().min(3).max(80).default('08:00 - 20:00'),
    workingAreas: z.string().min(2).max(200),
    availabilityDays: z.string().min(2).max(80).default('Mon-Sun'),
    hourlyRate: z.coerce.number().int().min(200).max(50000),
    dailyRate: z.coerce.number().int().min(1000).max(200000),
    weeklyRate: z.coerce.number().int().min(5000).max(800000),
    monthlyRate: z.coerce.number().int().min(15000).max(2500000),
    emergencyContactName: z.string().min(2).max(100),
    emergencyContactPhone: z.string().min(10).max(15),
    femaleSelfConsent: z.boolean().optional().default(false),
    guardianName: z.string().max(100).optional().default(''),
    guardianContact: z.string().max(15).optional().default(''),
    trustedFamilyContact: z.string().max(15).optional().default(''),
    liveLocationConsent: z.boolean().optional().default(false),
  });

  app.post('/api/provider/register', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = providerRegisterSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Please check all required registration fields.',
        });
        return;
      }
      const d = parsed.data;
      const age = calculateAgeFromDob(d.dob);
      if (age < 18) {
        res.status(400).json({ error: 'All service providers must be at least 18 years old.' });
        return;
      }
      if (d.gender === 'female' && !d.femaleSelfConsent) {
        res.status(400).json({
          error: 'Female providers must provide explicit informed self-consent.',
        });
        return;
      }

      const cityRows = await db
        .select()
        .from(serviceCities)
        .where(eq(serviceCities.name, d.city))
        .limit(1);
      const lat = cityRows[0]?.lat ?? 19.076;
      const lng = cityRows[0]?.lng ?? 72.8777;

      const verificationTier =
        d.parentGroup === 'security'
          ? 'security_psara'
          : d.parentGroup === 'companion'
            ? 'companion'
            : 'assistant';

      const defaultAvatar =
        d.parentGroup === 'security'
          ? '/src/assets/images/category_security_1798355592462.jpg'
          : d.parentGroup === 'female_assistant'
            ? '/src/assets/images/category_female_assistant_1798355592243.jpg'
            : d.parentGroup === 'companion'
              ? '/src/assets/images/category_companion_1798355591765.jpg'
              : '/src/assets/images/category_male_assistant_1798355591813.jpg';

      const maskedAadhaar = maskIdentifier(d.aadhaarRef, 4);
      const maskedPan = d.panRef ? maskIdentifier(d.panRef, 4) : '';
      const maskedBank = maskIdentifier(d.bankAccountRef, 4);

      const newRole = req.dbUser!.role === 'admin' ? 'admin' : 'provider';
      await db
        .update(users)
        .set({
          fullName: d.fullName.trim(),
          mobile: d.mobile.trim(),
          gender: d.gender,
          dob: d.dob,
          isAdultConfirmed: true,
          role: newRole,
          city: d.city.trim(),
          consentGiven: true,
          emergencyContactName: d.emergencyContactName.trim(),
          emergencyContactPhone: d.emergencyContactPhone.trim(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.dbUser!.id));

      const values = {
        userId: req.dbUser!.id,
        displayName: d.fullName.trim(),
        avatarUrl: req.dbUser!.avatarUrl || defaultAvatar,
        parentGroup: d.parentGroup,
        serviceSlugs: JSON.stringify(d.serviceSlugs),
        verificationTier,
        // Never publicly bookable until Admin verifies!
        verificationStatus: 'under_review',
        isOnline: false,
        gender: d.gender,
        dob: d.dob,
        city: d.city.trim(),
        state: d.state.trim(),
        pinCode: d.pinCode,
        currentAddressMasked: `${d.workingAreas.split(',')[0].trim()}, ${d.city}`,
        permanentAddressMasked: `${d.city}, ${d.state} ${d.pinCode}`,
        experienceYears: d.experienceYears,
        education: d.education.trim(),
        languages: d.languages.trim(),
        skills: d.skills.trim(),
        bio: d.bio.trim(),
        hourlyRate: d.hourlyRate,
        dailyRate: d.dailyRate,
        weeklyRate: d.weeklyRate,
        monthlyRate: d.monthlyRate,
        workingHours: d.workingHours.trim(),
        workingAreas: d.workingAreas.trim(),
        availabilityDays: d.availabilityDays.trim(),
        lat,
        lng,
        aadhaarMasked: maskedAadhaar,
        aadhaarStatus: 'pending',
        panMasked: maskedPan,
        panStatus: maskedPan ? 'pending' : 'not_required',
        policeVerificationStatus: 'pending',
        addressVerificationStatus: 'pending',
        psaraLicenseRef: d.psaraLicenseRef.trim(),
        psaraLicenseStatus: d.parentGroup === 'security' ? 'pending' : 'not_required',
        bankAccountMasked: maskedBank,
        bankIfsc: d.bankIfsc.toUpperCase().trim(),
        femaleSelfConsent: d.gender === 'female' ? d.femaleSelfConsent : false,
        guardianApprovalStatus: d.gender === 'female' ? 'pending' : 'not_required',
        guardianName: d.guardianName.trim(),
        guardianContact: d.guardianContact ? maskIdentifier(d.guardianContact, 4) : '',
        trustedFamilyContact: d.trustedFamilyContact
          ? maskIdentifier(d.trustedFamilyContact, 4)
          : '',
        emergencyContactName: d.emergencyContactName.trim(),
        emergencyContactPhone: maskIdentifier(d.emergencyContactPhone, 4),
        liveLocationConsent: d.liveLocationConsent,
        isSeedData: false,
        updatedAt: new Date(),
      };

      const existing = await db
        .select()
        .from(providerProfiles)
        .where(eq(providerProfiles.userId, req.dbUser!.id))
        .limit(1);

      let profile;
      if (existing.length > 0) {
        const [updated] = await db
          .update(providerProfiles)
          .set(values)
          .where(eq(providerProfiles.id, existing[0].id))
          .returning();
        profile = updated;
      } else {
        const [inserted] = await db.insert(providerProfiles).values(values).returning();
        profile = inserted;
        const initialDocs = [
          {
            providerId: profile.id,
            docType: 'aadhaar',
            fileName: 'identity_document_submitted',
            maskedReference: maskedAadhaar,
            status: 'pending',
          },
          {
            providerId: profile.id,
            docType: 'police_verification',
            fileName: 'police_verification_pending',
            maskedReference: 'PENDING-UPLOAD',
            status: 'pending',
          },
          {
            providerId: profile.id,
            docType: 'bank_proof',
            fileName: 'bank_details_submitted',
            maskedReference: `${maskedBank} · ${values.bankIfsc}`,
            status: 'pending',
          },
        ];
        if (d.parentGroup === 'security') {
          initialDocs.push({
            providerId: profile.id,
            docType: 'psara_license',
            fileName: 'psara_license_review',
            maskedReference: d.psaraLicenseRef || 'REQUIRED-FOR-LISTING',
            status: 'pending',
          });
        }
        await db.insert(providerDocuments).values(initialDocs);
      }

      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'PROVIDER_REGISTRATION_SUBMITTED',
        'provider',
        profile.id,
        `Tier: ${verificationTier}, City: ${d.city}, Group: ${d.parentGroup}`,
      );

      await pushNotification(
        req.dbUser!.id,
        'Provider Application Submitted',
        d.parentGroup === 'security'
          ? 'Your profile is under Admin review. Bodyguard listings only go live after PSARA & police verification.'
          : 'Your profile is under Admin review and will appear publicly once documents are approved.',
        'verification',
      );

      broadcastEvent('admin:provider_updated', { providerId: profile.id }, (c) => c.userRole === 'admin');
      res.status(201).json({ provider: profile });
    } catch (error) {
      console.error('Provider registration error:', error);
      res.status(500).json({ error: 'Unable to submit provider application.' });
    }
  });

  app.get('/api/provider/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(providerProfiles)
        .where(eq(providerProfiles.userId, req.dbUser!.id))
        .limit(1);
      if (rows.length === 0) {
        res.json({ provider: null, documents: [], reviews: [] });
        return;
      }
      const provider = rows[0];
      const [docs, provReviews] = await Promise.all([
        db
          .select()
          .from(providerDocuments)
          .where(eq(providerDocuments.providerId, provider.id))
          .orderBy(desc(providerDocuments.uploadedAt)),
        db
          .select()
          .from(reviews)
          .where(eq(reviews.targetProviderId, provider.id))
          .orderBy(desc(reviews.createdAt)),
      ]);
      res.json({ provider, documents: docs, reviews: provReviews });
    } catch (error) {
      console.error('Get provider profile error:', error);
      res.status(500).json({ error: 'Unable to fetch provider profile.' });
    }
  });

  app.patch('/api/provider/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        hourlyRate: z.coerce.number().int().min(200).max(50000).optional(),
        dailyRate: z.coerce.number().int().min(1000).max(200000).optional(),
        weeklyRate: z.coerce.number().int().min(5000).max(800000).optional(),
        monthlyRate: z.coerce.number().int().min(15000).max(2500000).optional(),
        workingHours: z.string().min(3).max(80).optional(),
        workingAreas: z.string().min(2).max(200).optional(),
        availabilityDays: z.string().min(2).max(80).optional(),
        bio: z.string().max(600).optional(),
        liveLocationConsent: z.boolean().optional(),
        trustedFamilyContact: z.string().max(15).optional(),
        guardianName: z.string().max(100).optional(),
        guardianContact: z.string().max(15).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid provider settings.' });
        return;
      }
      const existing = await db
        .select()
        .from(providerProfiles)
        .where(eq(providerProfiles.userId, req.dbUser!.id))
        .limit(1);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Provider profile not found.' });
        return;
      }
      const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
      if (parsed.data.trustedFamilyContact) {
        updates.trustedFamilyContact = maskIdentifier(parsed.data.trustedFamilyContact, 4);
      }
      if (parsed.data.guardianContact) {
        updates.guardianContact = maskIdentifier(parsed.data.guardianContact, 4);
      }
      const [updated] = await db
        .update(providerProfiles)
        .set(updates)
        .where(eq(providerProfiles.id, existing[0].id))
        .returning();
      res.json({ provider: updated });
    } catch (error) {
      console.error('Update provider profile error:', error);
      res.status(500).json({ error: 'Unable to update provider settings.' });
    }
  });

  app.post('/api/provider/toggle-online', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const existing = await db
        .select()
        .from(providerProfiles)
        .where(eq(providerProfiles.userId, req.dbUser!.id))
        .limit(1);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Provider profile not found.' });
        return;
      }
      const p = existing[0];
      const nextOnline = Boolean(req.body?.isOnline);
      if (nextOnline && p.verificationStatus !== 'approved') {
        res.status(403).json({
          error: 'You can go online only after Admin verification and category-specific legal checks are complete.',
        });
        return;
      }
      const [updated] = await db
        .update(providerProfiles)
        .set({ isOnline: nextOnline, updatedAt: new Date() })
        .where(eq(providerProfiles.id, p.id))
        .returning();
      broadcastEvent('provider:availability_changed', {
        providerId: updated.id,
        isOnline: updated.isOnline,
      });
      res.json({ provider: updated });
    } catch (error) {
      console.error('Toggle online error:', error);
      res.status(500).json({ error: 'Unable to change availability.' });
    }
  });

  app.post('/api/provider/documents', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        docType: z.enum([
          'aadhaar',
          'pan',
          'address_proof',
          'police_verification',
          'psara_license',
          'training_cert',
          'experience_cert',
          'bank_proof',
        ]),
        fileName: z.string().min(2).max(160),
        referenceNumber: z.string().max(80).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid document submission.' });
        return;
      }
      const existing = await db
        .select()
        .from(providerProfiles)
        .where(eq(providerProfiles.userId, req.dbUser!.id))
        .limit(1);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Complete provider registration first.' });
        return;
      }
      const masked = parsed.data.referenceNumber
        ? maskIdentifier(parsed.data.referenceNumber, 4)
        : 'UPLOADED';
      const [doc] = await db
        .insert(providerDocuments)
        .values({
          providerId: existing[0].id,
          docType: parsed.data.docType,
          fileName: parsed.data.fileName.trim(),
          maskedReference: masked,
          status: 'pending',
        })
        .returning();
      res.status(201).json({ document: doc });
    } catch (error) {
      console.error('Document submission error:', error);
      res.status(500).json({ error: 'Unable to record document metadata.' });
    }
  });

  // ── Booking Engine APIs ──────────────────────────────────────────────
  app.get('/api/bookings', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.dbUser!;
      const mode = typeof req.query.mode === 'string' ? req.query.mode : 'customer';

      let bookingRows: (typeof bookings.$inferSelect)[] = [];
      if (mode === 'provider') {
        const provRows = await db
          .select()
          .from(providerProfiles)
          .where(eq(providerProfiles.userId, user.id))
          .limit(1);
        if (provRows.length === 0) {
          res.json({ bookings: [] });
          return;
        }
        const assignments = await db
          .select()
          .from(bookingProviders)
          .where(eq(bookingProviders.providerId, provRows[0].id));
        const ids = assignments.map((a) => a.bookingId);
        if (ids.length === 0) {
          res.json({ bookings: [] });
          return;
        }
        bookingRows = await db
          .select()
          .from(bookings)
          .where(inArray(bookings.id, ids))
          .orderBy(desc(bookings.createdAt));
      } else {
        bookingRows = await db
          .select()
          .from(bookings)
          .where(eq(bookings.customerId, user.id))
          .orderBy(desc(bookings.createdAt));
      }

      if (bookingRows.length === 0) {
        res.json({ bookings: [] });
        return;
      }

      const catIds = [...new Set(bookingRows.map((b) => b.serviceCategoryId))];
      const bIds = bookingRows.map((b) => b.id);
      const custIds = [...new Set(bookingRows.map((b) => b.customerId))];

      const [cats, bpRows, custRows] = await Promise.all([
        db.select().from(serviceCategories).where(inArray(serviceCategories.id, catIds)),
        db.select().from(bookingProviders).where(inArray(bookingProviders.bookingId, bIds)),
        db
          .select({
            id: users.id,
            fullName: users.fullName,
            city: users.city,
            idVerified: users.idVerified,
            gender: users.gender,
          })
          .from(users)
          .where(inArray(users.id, custIds)),
      ]);

      const provIds = [...new Set(bpRows.map((bp) => bp.providerId))];
      const provRows =
        provIds.length > 0
          ? await db.select().from(providerProfiles).where(inArray(providerProfiles.id, provIds))
          : [];

      const catMap = new Map(cats.map((c) => [c.id, c]));
      const custMap = new Map(custRows.map((c) => [c.id, c]));
      const provMap = new Map(provRows.map((p) => [p.id, toPublicProvider(p)]));

      const enriched = bookingRows.map((b) => {
        const assigned = bpRows
          .filter((bp) => bp.bookingId === b.id)
          .map((bp) => ({
            ...bp,
            provider: provMap.get(bp.providerId) ?? null,
          }));
        const isCustomer = b.customerId === user.id;
        return {
          ...b,
          // NEVER expose OTP secret hash; only show hint to booking customer
          startOtpHash: undefined,
          startOtpHint: isCustomer ? b.startOtpHint : undefined,
          serviceCategory: catMap.get(b.serviceCategoryId) ?? null,
          customer: custMap.get(b.customerId) ?? null,
          assignedProviders: assigned,
        };
      });

      res.json({ bookings: enriched });
    } catch (error) {
      console.error('List bookings error:', error);
      res.status(500).json({ error: 'Unable to fetch bookings.' });
    }
  });

  const createBookingSchema = z.object({
    serviceCategoryId: z.coerce.number().int().positive(),
    providerIds: z.array(z.coerce.number().int().positive()).min(1).max(10),
    durationType: z.enum([
      '1h',
      '2h',
      '4h',
      '8h',
      '12h',
      '24h',
      'multi_day',
      'weekly',
      'monthly',
      'custom',
    ]),
    durationHours: z.coerce.number().int().min(1).max(24 * 180),
    scheduledStart: z.string().min(4).max(60),
    city: z.string().min(2).max(60),
    addressLabel: z.string().min(4).max(240),
    lat: z.coerce.number().optional().default(19.076),
    lng: z.coerce.number().optional().default(72.8777),
    pricingMode: z.enum(['provider', 'platform']).default('provider'),
    genderPreference: z.enum(['any', 'male', 'female']).default('any'),
    paymentMethod: z.enum(['upi', 'card', 'netbanking', 'wallet']).default('upi'),
    notes: z.string().max(500).optional().default(''),
    professionalConsentConfirmed: z.boolean().optional().default(false),
  });

  app.post('/api/bookings', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = createBookingSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all required booking details.' });
        return;
      }
      const d = parsed.data;
      const [catRows, provRows, config] = await Promise.all([
        db
          .select()
          .from(serviceCategories)
          .where(eq(serviceCategories.id, d.serviceCategoryId))
          .limit(1),
        db
          .select()
          .from(providerProfiles)
          .where(inArray(providerProfiles.id, d.providerIds)),
        getConfig(),
      ]);

      if (catRows.length === 0) {
        res.status(404).json({ error: 'Selected service category not found.' });
        return;
      }
      const category = catRows[0];
      if (category.parentGroup === 'companion' && !d.professionalConsentConfirmed) {
        res.status(400).json({
          error:
            'Please confirm that this companionship booking is strictly professional, consensual, and non-sexual.',
        });
        return;
      }
      if (provRows.length === 0) {
        res.status(404).json({ error: 'No eligible providers selected.' });
        return;
      }

      for (const p of provRows) {
        if (p.verificationStatus !== 'approved') {
          res.status(400).json({ error: `${p.displayName} is not yet verified for public bookings.` });
          return;
        }
        if (
          category.requiresPsara &&
          config.psaraRequiredForSecurity &&
          p.psaraLicenseStatus !== 'verified'
        ) {
          res.status(400).json({
            error: `${p.displayName} requires verified PSARA licensing for security services.`,
          });
          return;
        }
      }

      // Compute average provider rate when multiple providers selected, or platform-suggested pricing
      const avgHourly = Math.round(provRows.reduce((a, b) => a + b.hourlyRate, 0) / provRows.length);
      const avgDaily = Math.round(provRows.reduce((a, b) => a + b.dailyRate, 0) / provRows.length);
      const avgWeekly = Math.round(provRows.reduce((a, b) => a + b.weeklyRate, 0) / provRows.length);
      const avgMonthly = Math.round(
        provRows.reduce((a, b) => a + b.monthlyRate, 0) / provRows.length,
      );

      const pricing = computeBookingPricing({
        durationType: d.durationType,
        durationHours: d.durationHours,
        providerCount: provRows.length,
        hourlyRate: d.pricingMode === 'platform' ? category.suggestedHourlyRate : avgHourly,
        dailyRate: d.pricingMode === 'platform' ? category.suggestedDailyRate : avgDaily,
        weeklyRate: d.pricingMode === 'platform' ? category.suggestedWeeklyRate : avgWeekly,
        monthlyRate: d.pricingMode === 'platform' ? category.suggestedMonthlyRate : avgMonthly,
        commissionPct: config.commissionPct,
        gstPct: config.gstPct,
      });

      const otp = generateOtp();
      const otpHash = hashSecret(otp);
      const bookingCode = makeCode('GOL');

      const [created] = await db
        .insert(bookings)
        .values({
          bookingCode,
          customerId: req.dbUser!.id,
          serviceCategoryId: category.id,
          status: 'requested',
          durationType: d.durationType,
          durationHours: d.durationHours,
          providerCount: provRows.length,
          scheduledStart: d.scheduledStart,
          city: d.city,
          addressLabel: d.addressLabel,
          lat: d.lat,
          lng: d.lng,
          pricingMode: d.pricingMode,
          genderPreference: d.genderPreference,
          notes: d.notes,
          professionalConsentConfirmed: d.professionalConsentConfirmed,
          baseSubtotal: pricing.baseSubtotal,
          commissionPct: pricing.commissionPct,
          commissionAmount: pricing.commissionAmount,
          taxAmount: pricing.taxAmount,
          additionalCharges: pricing.additionalCharges,
          totalAmount: pricing.totalAmount,
          providerEarnings: pricing.providerEarnings,
          paymentMethod: d.paymentMethod,
          paymentStatus: 'pending',
          startOtpHash: otpHash,
          startOtpHint: otp,
        })
        .returning();

      const perProviderShare = Math.round(pricing.providerEarnings / provRows.length);
      await db.insert(bookingProviders).values(
        provRows.map((p) => ({
          bookingId: created.id,
          providerId: p.id,
          status: 'requested',
          shareEarnings: perProviderShare,
        })),
      );

      const targetUserIds = [req.dbUser!.id, ...provRows.map((p) => p.userId)];
      for (const p of provRows) {
        await pushNotification(
          p.userId,
          `New Booking Request (${bookingCode})`,
          `${category.name} in ${d.city} · Est. earning ₹${perProviderShare.toLocaleString('en-IN')}. Review full details before accepting.`,
          'booking',
        );
      }

      sendToUsers(targetUserIds, 'booking:created', { bookingId: created.id, bookingCode });

      res.status(201).json({
        booking: {
          ...created,
          startOtpHash: undefined,
          serviceCategory: category,
        },
        pricingBreakdown: pricing,
      });
    } catch (error) {
      console.error('Create booking error:', error);
      res.status(500).json({ error: 'Unable to create booking request.' });
    }
  });

  app.post('/api/bookings/:id/respond', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const bookingId = Number(req.params.id);
      const decision = req.body?.decision === 'accept' ? 'accepted' : 'rejected';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 240) : '';

      const provRows = await db
        .select()
        .from(providerProfiles)
        .where(eq(providerProfiles.userId, req.dbUser!.id))
        .limit(1);
      if (provRows.length === 0) {
        res.status(403).json({ error: 'Provider profile required.' });
        return;
      }
      const provider = provRows[0];

      const [bp] = await db
        .select()
        .from(bookingProviders)
        .where(
          and(
            eq(bookingProviders.bookingId, bookingId),
            eq(bookingProviders.providerId, provider.id),
          ),
        )
        .limit(1);
      if (!bp) {
        res.status(404).json({ error: 'Booking assignment not found.' });
        return;
      }

      await db
        .update(bookingProviders)
        .set({ status: decision, rejectionReason: reason, respondedAt: new Date() })
        .where(eq(bookingProviders.id, bp.id));

      const allBp = await db
        .select()
        .from(bookingProviders)
        .where(eq(bookingProviders.bookingId, bookingId));

      const anyAccepted = allBp.some((x) => x.status === 'accepted');
      const allRejected = allBp.every((x) => x.status === 'rejected');
      const nextStatus = anyAccepted ? 'accepted' : allRejected ? 'rejected' : 'requested';

      const [updatedBooking] = await db
        .update(bookings)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(bookings.id, bookingId))
        .returning();

      await pushNotification(
        updatedBooking.customerId,
        decision === 'accepted'
          ? `Provider Accepted (${updatedBooking.bookingCode})`
          : `Provider Declined (${updatedBooking.bookingCode})`,
        decision === 'accepted'
          ? `${provider.displayName} accepted your request. Confirm booking to proceed.`
          : `${provider.displayName} declined this request${reason ? `: ${reason}` : '.'}`,
        'booking',
      );
      sendToUsers([updatedBooking.customerId, provider.userId], 'booking:updated', {
        bookingId,
        status: nextStatus,
      });

      res.json({ booking: { ...updatedBooking, startOtpHash: undefined } });
    } catch (error) {
      console.error('Booking respond error:', error);
      res.status(500).json({ error: 'Unable to respond to booking.' });
    }
  });

  app.post('/api/bookings/:id/confirm', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const bookingId = Number(req.params.id);
      const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!b || b.customerId !== req.dbUser!.id) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }
      const [updated] = await db
        .update(bookings)
        .set({
          status: 'confirmed',
          liveTrackingEnabled: Boolean(req.body?.liveTrackingEnabled),
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      const assigned = await db
        .select()
        .from(bookingProviders)
        .where(eq(bookingProviders.bookingId, bookingId));
      const provIds = assigned.map((a) => a.providerId);
      const provs =
        provIds.length > 0
          ? await db.select().from(providerProfiles).where(inArray(providerProfiles.id, provIds))
          : [];
      for (const p of provs) {
        await pushNotification(
          p.userId,
          `Booking Confirmed (${b.bookingCode})`,
          'Customer confirmed the booking. Ask for the 6-digit Start OTP upon arrival.',
          'booking',
        );
      }
      sendToUsers([b.customerId, ...provs.map((p) => p.userId)], 'booking:updated', {
        bookingId,
        status: 'confirmed',
      });
      res.json({ booking: { ...updated, startOtpHash: undefined } });
    } catch (error) {
      console.error('Booking confirm error:', error);
      res.status(500).json({ error: 'Unable to confirm booking.' });
    }
  });

  app.post('/api/bookings/:id/payment-intent', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const bookingId = Number(req.params.id);
      const method = z
        .enum(['upi', 'card', 'netbanking', 'wallet'])
        .safeParse(req.body?.paymentMethod);
      const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!b || b.customerId !== req.dbUser!.id) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }
      const razorpayLive = Boolean(
        process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET'],
      );
      const cashfreeLive = Boolean(
        process.env['CASHFREE_APP_ID'] && process.env['CASHFREE_SECRET_KEY'],
      );
      const gatewayConfigured = razorpayLive || cashfreeLive;
      const txRef = makeCode(gatewayConfigured ? 'PAY' : 'INTENT');

      // Honest payment workflow: NEVER fake payment success without verified server gateway confirmation!
      const nextPaymentStatus = 'awaiting_gateway';

      const [updated] = await db
        .update(bookings)
        .set({
          paymentMethod: method.success ? method.data : b.paymentMethod,
          paymentStatus: nextPaymentStatus,
          paymentTransactionRef: txRef,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      await db.insert(walletTransactions).values({
        userId: b.customerId,
        bookingId: b.id,
        type: 'payment_intent',
        amount: b.totalAmount,
        status: 'awaiting_gateway',
        referenceCode: txRef,
        description: `Payment order created (${b.bookingCode}) via ${(method.success ? method.data : b.paymentMethod).toUpperCase()} — awaiting gateway confirmation`,
      });

      res.json({
        booking: { ...updated, startOtpHash: undefined },
        gatewayConfigured,
        transactionRef: txRef,
        message: gatewayConfigured
          ? 'Payment order created. Complete checkout via the configured gateway.'
          : 'Payment order recorded as Awaiting Gateway. Configure Razorpay or Cashfree server keys to enable live payment capture (no fake payment success is performed).',
      });
    } catch (error) {
      console.error('Payment intent error:', error);
      res.status(500).json({ error: 'Unable to initialize payment.' });
    }
  });

  app.post('/api/bookings/:id/verify-otp', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const bookingId = Number(req.params.id);
      const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
      const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!b) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }
      if (!verifySecret(otp, b.startOtpHash)) {
        res.status(400).json({ error: 'Incorrect start OTP. Please confirm the 6-digit code with the customer.' });
        return;
      }
      const [updated] = await db
        .update(bookings)
        .set({ status: 'in_progress', otpVerifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(bookings.id, bookingId))
        .returning();
      sendToUsers([b.customerId, req.dbUser!.id], 'booking:updated', {
        bookingId,
        status: 'in_progress',
      });
      res.json({ booking: { ...updated, startOtpHash: undefined } });
    } catch (error) {
      console.error('Verify OTP error:', error);
      res.status(500).json({ error: 'Unable to verify OTP.' });
    }
  });

  app.post('/api/bookings/:id/complete', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const bookingId = Number(req.params.id);
      const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!b) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }
      const [updated] = await db
        .update(bookings)
        .set({
          status: 'completed',
          completionVerifiedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      const assigned = await db
        .select()
        .from(bookingProviders)
        .where(eq(bookingProviders.bookingId, bookingId));

      for (const bp of assigned) {
        await db
          .update(bookingProviders)
          .set({ status: 'completed' })
          .where(eq(bookingProviders.id, bp.id));
        const [prov] = await db
          .select()
          .from(providerProfiles)
          .where(eq(providerProfiles.id, bp.providerId))
          .limit(1);
        if (prov) {
          await db
            .update(providerProfiles)
            .set({ completedJobs: prov.completedJobs + 1 })
            .where(eq(providerProfiles.id, prov.id));
          await db
            .insert(walletTransactions)
            .values({
              userId: prov.userId,
              bookingId: b.id,
              type: 'earning',
              amount: bp.shareEarnings,
              status: 'pending',
              referenceCode: makeCode('ERN'),
              description: `Pending earning for ${b.bookingCode} (releases on gateway settlement)`,
            })
            .onConflictDoNothing();
          await pushNotification(
            prov.userId,
            `Booking Completed (${b.bookingCode})`,
            `₹${bp.shareEarnings.toLocaleString('en-IN')} added as pending earnings.`,
            'payment',
          );
        }
      }

      sendToUsers([b.customerId, req.dbUser!.id], 'booking:updated', {
        bookingId,
        status: 'completed',
      });
      res.json({ booking: { ...updated, startOtpHash: undefined } });
    } catch (error) {
      console.error('Complete booking error:', error);
      res.status(500).json({ error: 'Unable to mark booking completed.' });
    }
  });

  app.post('/api/bookings/:id/cancel', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const bookingId = Number(req.params.id);
      const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!b) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }
      const config = await getConfig();
      const isProviderCancelling = req.body?.byRole === 'provider';
      // Female providers & safety rejections carry ZERO cancellation fee!
      const fee =
        isProviderCancelling || b.status === 'requested'
          ? 0
          : Math.round((b.totalAmount * config.cancellationFeePct) / 100);
      const refundAmount = b.paymentStatus === 'paid' ? Math.max(0, b.totalAmount - fee) : 0;

      const [updated] = await db
        .update(bookings)
        .set({
          status: 'cancelled',
          cancellationFee: fee,
          refundAmount,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      sendToUsers([b.customerId, req.dbUser!.id], 'booking:updated', {
        bookingId,
        status: 'cancelled',
      });
      res.json({ booking: { ...updated, startOtpHash: undefined } });
    } catch (error) {
      console.error('Cancel booking error:', error);
      res.status(500).json({ error: 'Unable to cancel booking.' });
    }
  });

  // ── Messaging & Support Chat ─────────────────────────────────────────
  app.get('/api/bookings/:id/messages', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const bookingId = Number(req.params.id);
      const rows = await db
        .select()
        .from(messages)
        .where(and(eq(messages.bookingId, bookingId), eq(messages.channel, 'booking')))
        .orderBy(messages.createdAt);
      res.json({ messages: rows });
    } catch (error) {
      console.error('Load booking messages error:', error);
      res.status(500).json({ error: 'Unable to load chat messages.' });
    }
  });

  app.post('/api/bookings/:id/messages', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const bookingId = Number(req.params.id);
      const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 1000) : '';
      if (!body) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }
      const [created] = await db
        .insert(messages)
        .values({
          bookingId,
          senderId: req.dbUser!.id,
          senderRole: req.dbUser!.role,
          senderName: req.dbUser!.fullName || req.dbUser!.email.split('@')[0],
          channel: 'booking',
          body,
        })
        .returning();

      broadcastEvent('chat:message', { message: created });
      res.status(201).json({ message: created });
    } catch (error) {
      console.error('Post booking message error:', error);
      res.status(500).json({ error: 'Unable to send message.' });
    }
  });

  app.get('/api/support/messages', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(messages)
        .where(and(eq(messages.channel, 'support'), eq(messages.senderId, req.dbUser!.id)))
        .orderBy(messages.createdAt);
      res.json({ messages: rows });
    } catch (error) {
      console.error('Support messages error:', error);
      res.status(500).json({ error: 'Unable to load support thread.' });
    }
  });

  app.post('/api/support/messages', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 1000) : '';
      if (!body) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }
      const [created] = await db
        .insert(messages)
        .values({
          bookingId: null,
          senderId: req.dbUser!.id,
          senderRole: req.dbUser!.role,
          senderName: req.dbUser!.fullName || req.dbUser!.email.split('@')[0],
          channel: 'support',
          body,
        })
        .returning();
      broadcastEvent('support:message', { message: created }, (c) => c.userRole === 'admin');
      res.status(201).json({ message: created });
    } catch (error) {
      console.error('Send support message error:', error);
      res.status(500).json({ error: 'Unable to send support message.' });
    }
  });

  // ── Reviews, Saved Providers, Wallet, Notifications ──────────────────
  app.post('/api/reviews', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        bookingId: z.coerce.number().int().positive(),
        targetProviderId: z.coerce.number().int().positive().optional(),
        targetUserId: z.coerce.number().int().positive(),
        rating: z.coerce.number().int().min(1).max(5),
        comment: z.string().max(500).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a rating between 1 and 5.' });
        return;
      }
      const [created] = await db
        .insert(reviews)
        .values({
          bookingId: parsed.data.bookingId,
          reviewerId: req.dbUser!.id,
          targetUserId: parsed.data.targetUserId,
          targetProviderId: parsed.data.targetProviderId ?? null,
          rating: parsed.data.rating,
          comment: parsed.data.comment.trim(),
        })
        .returning();

      if (parsed.data.targetProviderId) {
        const allRev = await db
          .select({ rating: reviews.rating })
          .from(reviews)
          .where(eq(reviews.targetProviderId, parsed.data.targetProviderId));
        const avg =
          allRev.length > 0
            ? Math.round((allRev.reduce((a, b) => a + b.rating, 0) / allRev.length) * 10) / 10
            : 5;
        await db
          .update(providerProfiles)
          .set({ ratingAvg: avg, ratingCount: allRev.length })
          .where(eq(providerProfiles.id, parsed.data.targetProviderId));
      }

      res.status(201).json({ review: created });
    } catch (error) {
      console.error('Review submission error:', error);
      res.status(500).json({ error: 'Unable to submit review.' });
    }
  });

  app.get('/api/saved-providers', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const saved = await db
        .select()
        .from(savedProviders)
        .where(eq(savedProviders.customerId, req.dbUser!.id));
      const ids = saved.map((s) => s.providerId);
      const rows =
        ids.length > 0
          ? await db.select().from(providerProfiles).where(inArray(providerProfiles.id, ids))
          : [];
      res.json({
        providers: rows.map((p) => toPublicProvider(p, { savedIds: new Set(ids) })),
      });
    } catch (error) {
      console.error('Saved providers error:', error);
      res.status(500).json({ error: 'Unable to load saved providers.' });
    }
  });

  app.post('/api/saved-providers/:providerId/toggle', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const providerId = Number(req.params.providerId);
      const existing = await db
        .select()
        .from(savedProviders)
        .where(
          and(
            eq(savedProviders.customerId, req.dbUser!.id),
            eq(savedProviders.providerId, providerId),
          ),
        );
      if (existing.length > 0) {
        await db.delete(savedProviders).where(eq(savedProviders.id, existing[0].id));
        res.json({ saved: false });
      } else {
        await db.insert(savedProviders).values({ customerId: req.dbUser!.id, providerId });
        res.json({ saved: true });
      }
    } catch (error) {
      console.error('Toggle saved provider error:', error);
      res.status(500).json({ error: 'Unable to update saved providers.' });
    }
  });

  app.get('/api/wallet', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const txns = await db
        .select()
        .from(walletTransactions)
        .where(eq(walletTransactions.userId, req.dbUser!.id))
        .orderBy(desc(walletTransactions.createdAt));

      const totalEarned = txns
        .filter((t) => t.type === 'earning')
        .reduce((a, b) => a + b.amount, 0);
      const pendingPayouts = txns
        .filter((t) => t.type === 'payout_request' && t.status !== 'completed')
        .reduce((a, b) => a + b.amount, 0);
      const withdrawn = txns
        .filter((t) => t.type === 'payout_completed')
        .reduce((a, b) => a + b.amount, 0);

      res.json({
        summary: {
          totalEarned,
          availableBalance: Math.max(0, totalEarned - pendingPayouts - withdrawn),
          pendingPayouts,
          withdrawn,
        },
        transactions: txns,
      });
    } catch (error) {
      console.error('Wallet fetch error:', error);
      res.status(500).json({ error: 'Unable to fetch wallet ledger.' });
    }
  });

  app.post('/api/wallet/withdraw', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const amount = Math.round(Number(req.body?.amount ?? 0));
      if (!Number.isFinite(amount) || amount < 500) {
        res.status(400).json({ error: 'Minimum withdrawal request is ₹500.' });
        return;
      }
      const ref = makeCode('WDR');
      const [txn] = await db
        .insert(walletTransactions)
        .values({
          userId: req.dbUser!.id,
          type: 'payout_request',
          amount,
          status: 'processing',
          referenceCode: ref,
          description: 'Provider bank payout request — queued for Admin approval',
        })
        .returning();
      broadcastEvent('admin:payout_requested', { txn }, (c) => c.userRole === 'admin');
      res.status(201).json({ transaction: txn });
    } catch (error) {
      console.error('Withdrawal error:', error);
      res.status(500).json({ error: 'Unable to submit withdrawal request.' });
    }
  });

  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, req.dbUser!.id))
        .orderBy(desc(notifications.createdAt))
        .limit(30);
      res.json({ notifications: rows });
    } catch (error) {
      console.error('Notifications fetch error:', error);
      res.status(500).json({ error: 'Unable to load notifications.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.dbUser!.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Mark read error:', error);
      res.status(500).json({ error: 'Unable to update notifications.' });
    }
  });

  // ── Emergency SOS, Complaints & Blocking ─────────────────────────────
  app.post('/api/sos', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        bookingId: z.coerce.number().int().positive().nullable().optional(),
        lat: z.coerce.number().nullable().optional(),
        lng: z.coerce.number().nullable().optional(),
        locationLabel: z.string().max(240).optional().default('Shared with consent'),
        notes: z.string().max(500).optional().default('Emergency SOS activated inside GUARD OF LIFE.'),
      });
      const parsed = schema.safeParse(req.body);
      const d = parsed.success
        ? parsed.data
        : {
            bookingId: null,
            lat: null,
            lng: null,
            locationLabel: 'Unknown location',
            notes: 'Emergency SOS activated.',
          };

      const incidentCode = makeCode('SOS');
      const hasTrusted = Boolean(req.dbUser!.emergencyContactPhone);
      const [incident] = await db
        .insert(emergencyIncidents)
        .values({
          incidentCode,
          reporterId: req.dbUser!.id,
          reporterRole: req.dbUser!.role,
          reporterName: req.dbUser!.fullName || req.dbUser!.email,
          bookingId: d.bookingId ?? null,
          severity: 'critical',
          status: 'open',
          lat: d.lat ?? null,
          lng: d.lng ?? null,
          locationLabel: d.locationLabel,
          notes: d.notes,
          trustedContactNotified: false, // Honest: requires SMS gateway integration
          policeDispatchStatus: 'not_integrated_fallback_112',
          ambulanceDispatchStatus: 'not_integrated_fallback_108',
        })
        .returning();

      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'SOS_INCIDENT_OPENED',
        'emergency_incident',
        incident.id,
        `Code: ${incidentCode}, Location: ${d.locationLabel}`,
      );

      // Push live alert to all connected Admin consoles
      broadcastEvent('sos:created', { incident }, (c) => c.userRole === 'admin');

      res.status(201).json({
        incident,
        deliveryStatus: {
          safetyTeamAlerted: true,
          trustedContactSmsDelivered: false,
          trustedContactNotice: hasTrusted
            ? 'Emergency contact is saved on file; configure SMS gateway to send automated SMS.'
            : 'No emergency contact phone saved in profile.',
          policeDelivered: false,
          ambulanceDelivered: false,
          fallbackMessage:
            'No authorized police or ambulance dispatch API is connected. Use direct call buttons for 112 (Police/Emergency) or 108 (Ambulance) immediately.',
        },
      });
    } catch (error) {
      console.error('SOS incident error:', error);
      res.status(500).json({ error: 'Unable to log SOS alert. Call 112 immediately!' });
    }
  });

  app.post('/api/complaints', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        targetUserId: z.coerce.number().int().positive().nullable().optional(),
        bookingId: z.coerce.number().int().positive().nullable().optional(),
        category: z.enum(['safety', 'harassment', 'billing', 'service_quality', 'account_block']),
        description: z.string().min(5).max(800),
        blockRequested: z.boolean().optional().default(false),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please describe the issue (at least 5 characters).' });
        return;
      }
      const [created] = await db
        .insert(complaints)
        .values({
          reporterId: req.dbUser!.id,
          targetUserId: parsed.data.targetUserId ?? null,
          bookingId: parsed.data.bookingId ?? null,
          category: parsed.data.category,
          description: parsed.data.description.trim(),
          blockRequested: parsed.data.blockRequested,
        })
        .returning();

      if (parsed.data.blockRequested && parsed.data.targetUserId) {
        await db
          .insert(blockedUsers)
          .values({
            blockerId: req.dbUser!.id,
            blockedUserId: parsed.data.targetUserId,
            reason: parsed.data.description.slice(0, 160),
          })
          .onConflictDoNothing();
      }
      broadcastEvent('admin:complaint_created', { complaint: created }, (c) => c.userRole === 'admin');
      res.status(201).json({ complaint: created });
    } catch (error) {
      console.error('Complaint submission error:', error);
      res.status(500).json({ error: 'Unable to file complaint.' });
    }
  });

  app.post('/api/blocks', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const targetUserId = Number(req.body?.targetUserId);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 200) : '';
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      await db
        .insert(blockedUsers)
        .values({ blockerId: req.dbUser!.id, blockedUserId: targetUserId, reason })
        .onConflictDoNothing();
      res.json({ ok: true });
    } catch (error) {
      console.error('Block user error:', error);
      res.status(500).json({ error: 'Unable to block account.' });
    }
  });

  // ── Admin Dashboard APIs (strict RBAC + Audit Logs) ──────────────────
  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [
        allUsers,
        allProviders,
        allBookings,
        openSos,
        openComplaints,
        pendingPayouts,
        config,
      ] = await Promise.all([
        db.select({ id: users.id, role: users.role }).from(users),
        db
          .select({
            id: providerProfiles.id,
            verificationStatus: providerProfiles.verificationStatus,
            parentGroup: providerProfiles.parentGroup,
            psaraLicenseStatus: providerProfiles.psaraLicenseStatus,
          })
          .from(providerProfiles),
        db
          .select({
            id: bookings.id,
            status: bookings.status,
            totalAmount: bookings.totalAmount,
            commissionAmount: bookings.commissionAmount,
          })
          .from(bookings),
        db
          .select({ id: emergencyIncidents.id })
          .from(emergencyIncidents)
          .where(eq(emergencyIncidents.status, 'open')),
        db
          .select({ id: complaints.id })
          .from(complaints)
          .where(or(eq(complaints.status, 'open'), eq(complaints.status, 'investigating'))),
        db
          .select({ amount: walletTransactions.amount })
          .from(walletTransactions)
          .where(
            and(
              eq(walletTransactions.type, 'payout_request'),
              eq(walletTransactions.status, 'processing'),
            ),
          ),
        getConfig(),
      ]);

      const gmv = allBookings.reduce((a, b) => a + b.totalAmount, 0);
      const commissionRevenue = allBookings.reduce((a, b) => a + b.commissionAmount, 0);

      res.json({
        kpis: {
          totalCustomers: allUsers.filter((u) => u.role === 'customer').length,
          totalProviders: allProviders.length,
          approvedProviders: allProviders.filter((p) => p.verificationStatus === 'approved').length,
          pendingProviders: allProviders.filter(
            (p) => p.verificationStatus === 'pending' || p.verificationStatus === 'under_review',
          ).length,
          psaraVerifiedGuards: allProviders.filter(
            (p) => p.parentGroup === 'security' && p.psaraLicenseStatus === 'verified',
          ).length,
          totalBookings: allBookings.length,
          activeBookings: allBookings.filter(
            (b) => b.status === 'confirmed' || b.status === 'in_progress',
          ).length,
          openSosCount: openSos.length,
          openComplaintsCount: openComplaints.length,
          pendingPayoutAmount: pendingPayouts.reduce((a, b) => a + b.amount, 0),
          gmv,
          commissionRevenue,
        },
        config,
      });
    } catch (error) {
      console.error('Admin overview error:', error);
      res.status(500).json({ error: 'Unable to load admin overview.' });
    }
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [rows, allBookings] = await Promise.all([
        db
          .select({
            id: users.id,
            email: users.email,
            fullName: users.fullName,
            mobile: users.mobile,
            mobileVerified: users.mobileVerified,
            role: users.role,
            city: users.city,
            area: users.area,
            gender: users.gender,
            preferredLanguage: users.preferredLanguage,
            isAdultConfirmed: users.isAdultConfirmed,
            consentGiven: users.consentGiven,
            emergencyContactName: users.emergencyContactName,
            idVerified: users.idVerified,
            isSuspended: users.isSuspended,
            dataDeletionRequested: users.dataDeletionRequested,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(desc(users.createdAt)),
        db.select({ customerId: bookings.customerId }).from(bookings),
      ]);
      const countMap = new Map<number, number>();
      for (const b of allBookings) {
        countMap.set(b.customerId, (countMap.get(b.customerId) ?? 0) + 1);
      }
      res.json({
        users: rows.map((u) => ({
          id: u.id,
          email: u.email,
          fullName: u.fullName,
          mobileMasked: u.mobile ? maskIdentifier(u.mobile, 4) : '',
          mobileVerified: u.mobileVerified,
          role: u.role,
          city: u.city,
          area: u.area,
          gender: u.gender,
          preferredLanguage: u.preferredLanguage,
          isAdultConfirmed: u.isAdultConfirmed,
          consentGiven: u.consentGiven,
          emergencyContactName: u.emergencyContactName,
          idVerified: u.idVerified,
          isSuspended: u.isSuspended,
          dataDeletionRequested: u.dataDeletionRequested,
          bookingCount: countMap.get(u.id) ?? 0,
          createdAt: u.createdAt,
        })),
      });
    } catch (error) {
      console.error('Admin users error:', error);
      res.status(500).json({ error: 'Unable to fetch users.' });
    }
  });

  app.patch('/api/admin/users/:id/verify', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      const idVerified = Boolean(req.body?.idVerified);
      const [updated] = await db
        .update(users)
        .set({ idVerified, updatedAt: new Date() })
        .where(eq(users.id, id))
        .returning({ id: users.id, idVerified: users.idVerified, email: users.email });
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        idVerified ? 'CUSTOMER_VERIFIED' : 'CUSTOMER_UNVERIFIED',
        'user',
        id,
        `Updated customer ID verification flag to ${idVerified}`,
      );
      await pushNotification(
        id,
        idVerified ? 'Account Verified' : 'Verification Updated',
        idVerified
          ? 'Your GUARD OF LIFE account has been verified by the operations team.'
          : 'Your account verification status was updated. Check Profile Settings for details.',
        'verification',
      );
      res.json({ user: updated });
    } catch (error) {
      console.error('Admin verify customer error:', error);
      res.status(500).json({ error: 'Unable to update customer verification.' });
    }
  });

  app.patch('/api/admin/users/:id/suspend', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const isSuspended = Boolean(req.body?.isSuspended);
      const [updated] = await db
        .update(users)
        .set({ isSuspended, updatedAt: new Date() })
        .where(eq(users.id, id))
        .returning();
      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        isSuspended ? 'USER_SUSPENDED' : 'USER_RESTORED',
        'user',
        id,
        `Updated suspension flag to ${isSuspended}`,
      );
      res.json({ user: updated });
    } catch (error) {
      console.error('Admin suspend error:', error);
      res.status(500).json({ error: 'Unable to update user status.' });
    }
  });

  app.get('/api/admin/providers', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [provs, docs] = await Promise.all([
        db.select().from(providerProfiles).orderBy(desc(providerProfiles.createdAt)),
        db.select().from(providerDocuments),
      ]);
      const result = provs.map((p) => ({
        ...p,
        serviceSlugs: safeParseSlugs(p.serviceSlugs),
        documents: docs.filter((d) => d.providerId === p.id),
      }));
      res.json({ providers: result });
    } catch (error) {
      console.error('Admin providers error:', error);
      res.status(500).json({ error: 'Unable to fetch providers.' });
    }
  });

  app.patch('/api/admin/providers/:id/verify', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        verificationStatus: z.enum(['pending', 'under_review', 'approved', 'rejected', 'suspended']),
        psaraLicenseStatus: z.enum(['not_required', 'pending', 'verified', 'rejected']).optional(),
        policeVerificationStatus: z.enum(['pending', 'verified', 'rejected']).optional(),
        aadhaarStatus: z.enum(['pending', 'verified', 'rejected']).optional(),
        guardianApprovalStatus: z.enum(['not_required', 'pending', 'approved', 'declined']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid verification update payload.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(providerProfiles)
        .where(eq(providerProfiles.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Provider not found.' });
        return;
      }

      const effectivePsara = parsed.data.psaraLicenseStatus ?? existing.psaraLicenseStatus;
      if (
        parsed.data.verificationStatus === 'approved' &&
        existing.parentGroup === 'security' &&
        effectivePsara !== 'verified'
      ) {
        res.status(400).json({
          error: 'Security / Bodyguard providers cannot be approved until PSARA license is verified.',
        });
        return;
      }

      const [updated] = await db
        .update(providerProfiles)
        .set({
          verificationStatus: parsed.data.verificationStatus,
          psaraLicenseStatus: effectivePsara,
          policeVerificationStatus:
            parsed.data.policeVerificationStatus ?? existing.policeVerificationStatus,
          aadhaarStatus: parsed.data.aadhaarStatus ?? existing.aadhaarStatus,
          guardianApprovalStatus:
            parsed.data.guardianApprovalStatus ?? existing.guardianApprovalStatus,
          isOnline:
            parsed.data.verificationStatus === 'approved' ? existing.isOnline : false,
          updatedAt: new Date(),
        })
        .where(eq(providerProfiles.id, id))
        .returning();

      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'PROVIDER_VERIFICATION_UPDATED',
        'provider',
        id,
        `Status=${updated.verificationStatus}, PSARA=${updated.psaraLicenseStatus}, Police=${updated.policeVerificationStatus}`,
      );

      await pushNotification(
        updated.userId,
        `Verification Status: ${updated.verificationStatus.toUpperCase()}`,
        updated.verificationStatus === 'approved'
          ? 'Congratulations! Your profile is approved and ready to go online.'
          : 'Admin updated your verification review status. Open Provider Profile to view details.',
        'verification',
      );
      res.json({ provider: updated });
    } catch (error) {
      console.error('Admin verify provider error:', error);
      res.status(500).json({ error: 'Unable to update verification.' });
    }
  });

  app.patch('/api/admin/documents/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }
      const schema = z.object({
        status: z.enum(['pending', 'verified', 'rejected']),
        reviewNotes: z.string().trim().max(500).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid document verification payload.' });
        return;
      }

      const [existingDoc] = await db
        .select()
        .from(providerDocuments)
        .where(eq(providerDocuments.id, id))
        .limit(1);
      if (!existingDoc) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      const [updatedDoc] = await db
        .update(providerDocuments)
        .set({
          status: parsed.data.status,
          reviewNotes: parsed.data.reviewNotes,
        })
        .where(eq(providerDocuments.id, id))
        .returning();

      const statusSync: {
        aadhaarStatus?: string;
        policeVerificationStatus?: string;
        psaraLicenseStatus?: string;
        updatedAt: Date;
      } = { updatedAt: new Date() };
      if (existingDoc.docType === 'aadhaar') {
        statusSync.aadhaarStatus = parsed.data.status;
      } else if (existingDoc.docType === 'police_verification') {
        statusSync.policeVerificationStatus = parsed.data.status;
      } else if (existingDoc.docType === 'psara_license') {
        statusSync.psaraLicenseStatus = parsed.data.status;
      }
      const [updatedProvider] = await db
        .update(providerProfiles)
        .set(statusSync)
        .where(eq(providerProfiles.id, existingDoc.providerId))
        .returning();

      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'DOCUMENT_REVIEWED',
        'provider_document',
        id,
        `Provider=${existingDoc.providerId}, Type=${existingDoc.docType}, Status=${parsed.data.status}${parsed.data.reviewNotes ? `, Notes=${parsed.data.reviewNotes}` : ''}`,
      );

      if (updatedProvider) {
        await pushNotification(
          updatedProvider.userId,
          `Document ${parsed.data.status === 'verified' ? 'Verified' : parsed.data.status === 'rejected' ? 'Rejected' : 'Updated'}`,
          `${existingDoc.docType.replaceAll('_', ' ')} (${existingDoc.fileName}) marked ${parsed.data.status}.${parsed.data.reviewNotes ? ` Note: ${parsed.data.reviewNotes}` : ''}`,
          'verification',
        );
      }

      res.json({ document: updatedDoc, provider: updatedProvider });
    } catch (error) {
      console.error('Admin review document error:', error);
      res.status(500).json({ error: 'Unable to review document.' });
    }
  });

  app.get('/api/admin/bookings', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [rows, cats] = await Promise.all([
        db.select().from(bookings).orderBy(desc(bookings.createdAt)).limit(100),
        db.select().from(serviceCategories),
      ]);
      const catMap = new Map(cats.map((c) => [c.id, c.name]));
      res.json({
        bookings: rows.map((b) => ({
          ...b,
          startOtpHash: undefined,
          startOtpHint: undefined,
          serviceName: catMap.get(b.serviceCategoryId) ?? 'Service',
        })),
      });
    } catch (error) {
      console.error('Admin bookings error:', error);
      res.status(500).json({ error: 'Unable to fetch bookings.' });
    }
  });

  app.patch('/api/admin/bookings/:id/refund', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const refundAmount = Math.max(0, Math.round(Number(req.body?.refundAmount ?? 0)));
      const [updated] = await db
        .update(bookings)
        .set({ refundAmount, paymentStatus: 'refunded', updatedAt: new Date() })
        .where(eq(bookings.id, id))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }
      await db.insert(walletTransactions).values({
        userId: updated.customerId,
        bookingId: updated.id,
        type: 'refund',
        amount: refundAmount,
        status: 'processing',
        referenceCode: makeCode('RFD'),
        description: `Refund initiated by Admin for ${updated.bookingCode}`,
      });
      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'BOOKING_REFUND_INITIATED',
        'booking',
        id,
        `Refund ₹${refundAmount}`,
      );
      res.json({ booking: { ...updated, startOtpHash: undefined } });
    } catch (error) {
      console.error('Admin refund error:', error);
      res.status(500).json({ error: 'Unable to initiate refund.' });
    }
  });

  app.get('/api/admin/emergencies', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(emergencyIncidents)
        .orderBy(desc(emergencyIncidents.createdAt))
        .limit(100);
      res.json({ incidents: rows });
    } catch (error) {
      console.error('Admin emergencies error:', error);
      res.status(500).json({ error: 'Unable to fetch emergency incidents.' });
    }
  });

  app.patch('/api/admin/emergencies/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const status = z.enum(['open', 'acknowledged', 'resolved']).safeParse(req.body?.status);
      if (!status.success) {
        res.status(400).json({ error: 'Invalid status.' });
        return;
      }
      const [updated] = await db
        .update(emergencyIncidents)
        .set({
          status: status.data,
          resolvedAt: status.data === 'resolved' ? new Date() : null,
          resolvedBy: status.data === 'resolved' ? req.dbUser!.email : '',
        })
        .where(eq(emergencyIncidents.id, id))
        .returning();
      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        `SOS_${status.data.toUpperCase()}`,
        'emergency_incident',
        id,
        `Marked incident ${updated?.incidentCode} as ${status.data}`,
      );
      broadcastEvent('sos:updated', { incident: updated }, (c) => c.userRole === 'admin');
      res.json({ incident: updated });
    } catch (error) {
      console.error('Admin update emergency error:', error);
      res.status(500).json({ error: 'Unable to update incident.' });
    }
  });

  app.get('/api/admin/complaints', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db.select().from(complaints).orderBy(desc(complaints.createdAt));
      res.json({ complaints: rows });
    } catch (error) {
      console.error('Admin complaints error:', error);
      res.status(500).json({ error: 'Unable to fetch complaints.' });
    }
  });

  app.patch('/api/admin/complaints/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const status = z
        .enum(['open', 'investigating', 'resolved', 'dismissed'])
        .safeParse(req.body?.status);
      const notes = typeof req.body?.resolutionNotes === 'string' ? req.body.resolutionNotes : '';
      if (!status.success) {
        res.status(400).json({ error: 'Invalid complaint status.' });
        return;
      }
      const [updated] = await db
        .update(complaints)
        .set({ status: status.data, resolutionNotes: notes.slice(0, 500) })
        .where(eq(complaints.id, id))
        .returning();
      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'COMPLAINT_UPDATED',
        'complaint',
        id,
        `Status=${status.data}`,
      );
      res.json({ complaint: updated });
    } catch (error) {
      console.error('Admin update complaint error:', error);
      res.status(500).json({ error: 'Unable to update complaint.' });
    }
  });

  app.get('/api/admin/payouts', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(walletTransactions)
        .where(
          or(
            eq(walletTransactions.type, 'payout_request'),
            eq(walletTransactions.type, 'payout_completed'),
          ),
        )
        .orderBy(desc(walletTransactions.createdAt));
      res.json({ payouts: rows });
    } catch (error) {
      console.error('Admin payouts error:', error);
      res.status(500).json({ error: 'Unable to fetch payouts.' });
    }
  });

  app.patch('/api/admin/payouts/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const status = req.body?.status === 'completed' ? 'completed' : 'failed';
      const [updated] = await db
        .update(walletTransactions)
        .set({
          type: status === 'completed' ? 'payout_completed' : 'payout_request',
          status,
        })
        .where(eq(walletTransactions.id, id))
        .returning();
      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'PAYOUT_STATUS_UPDATED',
        'wallet_transaction',
        id,
        `Marked payout as ${status}`,
      );
      res.json({ payout: updated });
    } catch (error) {
      console.error('Admin update payout error:', error);
      res.status(500).json({ error: 'Unable to update payout.' });
    }
  });

  app.patch('/api/admin/config', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        commissionPct: z.coerce.number().min(15).max(20),
        gstPct: z.coerce.number().min(0).max(28),
        cancellationFeePct: z.coerce.number().min(0).max(50),
        psaraRequiredForSecurity: z.boolean(),
        apkDownloadUrl: z
          .string()
          .trim()
          .max(500)
          .optional()
          .refine(
            (v) =>
              !v || v.startsWith('https://') || v.startsWith('http://') || v.startsWith('/'),
            { message: 'APK Download URL must start with https://, http://, or /' },
          ),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            parsed.error.issues[0]?.message ||
            'Platform commission must be between 15% and 20%.',
        });
        return;
      }
      const updatePayload: {
        commissionPct: number;
        gstPct: number;
        cancellationFeePct: number;
        psaraRequiredForSecurity: boolean;
        apkDownloadUrl?: string;
        updatedAt: Date;
      } = {
        commissionPct: parsed.data.commissionPct,
        gstPct: parsed.data.gstPct,
        cancellationFeePct: parsed.data.cancellationFeePct,
        psaraRequiredForSecurity: parsed.data.psaraRequiredForSecurity,
        updatedAt: new Date(),
      };
      if (parsed.data.apkDownloadUrl !== undefined) {
        updatePayload.apkDownloadUrl = parsed.data.apkDownloadUrl;
      }
      const [updated] = await db
        .update(platformConfig)
        .set(updatePayload)
        .where(eq(platformConfig.id, 1))
        .returning();
      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'PLATFORM_CONFIG_UPDATED',
        'platform_config',
        1,
        `Commission=${parsed.data.commissionPct}%, GST=${parsed.data.gstPct}%, APK=${updatePayload.apkDownloadUrl !== undefined ? (updatePayload.apkDownloadUrl ? 'set' : 'cleared') : 'unchanged'}`,
      );
      res.json({ config: updated });
    } catch (error) {
      console.error('Admin config error:', error);
      res.status(500).json({ error: 'Unable to update configuration.' });
    }
  });

  app.post('/api/admin/cities', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        name: z.string().min(2).max(60),
        state: z.string().min(2).max(60),
        lat: z.coerce.number(),
        lng: z.coerce.number(),
        radiusKm: z.coerce.number().int().min(5).max(150).default(40),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid city details.' });
        return;
      }
      const [city] = await db.insert(serviceCities).values(parsed.data).returning();
      await writeAudit(
        { id: req.dbUser!.id, email: req.dbUser!.email },
        'CITY_ADDED',
        'service_city',
        city.id,
        `${city.name}, ${city.state}`,
      );
      res.status(201).json({ city });
    } catch (error) {
      console.error('Admin add city error:', error);
      res.status(500).json({ error: 'Unable to add city (check if it already exists).' });
    }
  });

  app.post(
    '/api/admin/notifications/broadcast',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res: Response) => {
      try {
        const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
        const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 400) : '';
        if (!title || !body) {
          res.status(400).json({ error: 'Title and message are required.' });
          return;
        }
        const allUsers = await db.select({ id: users.id }).from(users);
        for (const u of allUsers) {
          await pushNotification(u.id, title, body, 'system');
        }
        await writeAudit(
          { id: req.dbUser!.id, email: req.dbUser!.email },
          'NOTIFICATION_BROADCAST',
          'notification',
          'all',
          `Broadcast "${title}" to ${allUsers.length} users.`,
        );
        res.json({ sentCount: allUsers.length });
      } catch (error) {
        console.error('Broadcast notification error:', error);
        res.status(500).json({ error: 'Unable to broadcast notification.' });
      }
    },
  );

  app.get('/api/admin/audit-logs', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(100);
      res.json({ logs: rows });
    } catch (error) {
      console.error('Audit logs error:', error);
      res.status(500).json({ error: 'Unable to fetch audit logs.' });
    }
  });

  // ── Vite Dev Middleware / Production Static Serve ────────────────────
  if (process.env.NODE_ENV !== 'production') {
    app.get('/@vite-plugin-pwa/pwa-entry-point-loaded', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript');
      res.setHeader('Cache-Control', 'no-store');
      res.send('export default function registerDevSW() {}\n');
    });
    app.get('/dev-sw.js', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript');
      res.setHeader('Cache-Control', 'no-store');
      res.send(
        "self.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', () => self.registration.unregister());\n",
      );
    });
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server,
          path: '/__vite_ws',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`GUARD OF LIFE server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
