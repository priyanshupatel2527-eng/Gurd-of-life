import crypto from 'node:crypto';

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function generateOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function hashSecret(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(value, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifySecret(value: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(value, salt, 32);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function maskIdentifier(raw: string, visibleEnd = 4): string {
  const cleaned = raw.replace(/\s+/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.length <= visibleEnd) return '*'.repeat(cleaned.length);
  return `${'X'.repeat(Math.max(4, cleaned.length - visibleEnd))}${cleaned.slice(-visibleEnd)}`;
}

export function calculateAgeFromDob(dob: string): number {
  if (!dob) return 0;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

export function makeCode(prefix: string): string {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

export function computeBookingPricing(params: {
  durationType: string;
  durationHours: number;
  providerCount: number;
  hourlyRate: number;
  dailyRate: number;
  weeklyRate: number;
  monthlyRate: number;
  commissionPct: number;
  gstPct: number;
  additionalCharges?: number;
}) {
  const count = Math.max(1, Math.min(10, Math.round(params.providerCount)));
  const hours = Math.max(1, Math.round(params.durationHours));
  let perProviderBase = 0;

  switch (params.durationType) {
    case '1h':
      perProviderBase = params.hourlyRate * 1;
      break;
    case '2h':
      perProviderBase = params.hourlyRate * 2;
      break;
    case '4h':
      perProviderBase = params.hourlyRate * 4;
      break;
    case '8h':
      perProviderBase = params.hourlyRate * 8;
      break;
    case '12h':
      perProviderBase = Math.round(params.dailyRate * 0.8);
      break;
    case '24h':
      perProviderBase = params.dailyRate;
      break;
    case 'multi_day': {
      const days = Math.max(2, Math.ceil(hours / 24));
      perProviderBase = params.dailyRate * days;
      break;
    }
    case 'weekly':
      perProviderBase = params.weeklyRate;
      break;
    case 'monthly':
      perProviderBase = params.monthlyRate;
      break;
    default:
      perProviderBase = params.hourlyRate * hours;
      break;
  }

  const baseSubtotal = Math.round(perProviderBase * count);
  const additionalCharges = Math.max(0, Math.round(params.additionalCharges ?? 0));
  const clampedCommission = Math.max(15, Math.min(20, params.commissionPct));
  const commissionAmount = Math.round((baseSubtotal * clampedCommission) / 100);
  const taxable = commissionAmount + additionalCharges;
  const taxAmount = Math.round((taxable * params.gstPct) / 100);
  const providerEarnings = Math.max(0, baseSubtotal - commissionAmount);
  const totalAmount = baseSubtotal + taxAmount + additionalCharges;

  return {
    baseSubtotal,
    commissionPct: clampedCommission,
    commissionAmount,
    taxAmount,
    additionalCharges,
    providerEarnings,
    totalAmount,
  };
}
