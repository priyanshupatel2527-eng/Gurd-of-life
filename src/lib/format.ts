import type { ParentGroup } from './types.ts';

export const CATEGORY_IMAGES: Record<ParentGroup, string> = {
  security: '/src/assets/images/category_security_1798355592462.jpg',
  male_assistant: '/src/assets/images/category_male_assistant_1798355591813.jpg',
  female_assistant: '/src/assets/images/category_female_assistant_1798355592243.jpg',
  companion: '/src/assets/images/category_companion_1798355591765.jpg',
};

export const HERO_IMAGE = '/src/assets/images/hero_security_escort_1798355592002.jpg';

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount || 0));
}

export function groupLabel(group: string): string {
  switch (group) {
    case 'security':
      return 'Personal Security';
    case 'male_assistant':
      return 'Male Personal Assistant';
    case 'female_assistant':
      return 'Female Personal Assistant';
    case 'companion':
      return 'Companion Services';
    default:
      return group;
  }
}

export function verificationLabel(tier: string, psaraStatus?: string): string {
  if (tier === 'security_psara') {
    return psaraStatus === 'verified' ? 'PSARA Licensed · Verified' : 'PSARA Pending';
  }
  if (tier === 'companion') return 'ID & Police Verified · Companion';
  return 'ID & Police Verified · Assistant';
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'requested':
      return 'Awaiting Response';
    case 'accepted':
      return 'Accepted';
    case 'confirmed':
      return 'Confirmed';
    case 'in_progress':
      return 'In Progress';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    case 'rejected':
      return 'Declined';
    case 'under_review':
      return 'Under Admin Review';
    case 'approved':
      return 'Approved';
    case 'suspended':
      return 'Suspended';
    case 'awaiting_gateway':
      return 'Awaiting Payment Gateway';
    case 'processing':
      return 'Processing';
    case 'open':
      return 'Open';
    case 'acknowledged':
      return 'Acknowledged';
    case 'resolved':
      return 'Resolved';
    default:
      return status.replace(/_/g, ' ');
  }
}

export function statusColorClass(status: string): string {
  switch (status) {
    case 'approved':
    case 'verified':
    case 'completed':
    case 'resolved':
    case 'paid':
    case 'confirmed':
      return 'text-emerald-700';
    case 'in_progress':
    case 'accepted':
      return 'text-[#0B1426]';
    case 'pending':
    case 'under_review':
    case 'requested':
    case 'processing':
    case 'awaiting_gateway':
    case 'acknowledged':
      return 'text-amber-700';
    case 'open':
    case 'critical':
    case 'rejected':
    case 'suspended':
    case 'cancelled':
    case 'failed':
      return 'text-red-700';
    default:
      return 'text-slate-600';
  }
}

export const DURATION_OPTIONS = [
  { id: '1h', label: '1 Hour', hours: 1 },
  { id: '2h', label: '2 Hours', hours: 2 },
  { id: '4h', label: '4 Hours', hours: 4 },
  { id: '8h', label: '8 Hours', hours: 8 },
  { id: '12h', label: '12 Hours', hours: 12 },
  { id: '24h', label: '24 Hours', hours: 24 },
  { id: 'multi_day', label: 'Multi-Day (3d)', hours: 72 },
  { id: 'weekly', label: 'Weekly', hours: 168 },
  { id: 'monthly', label: 'Monthly', hours: 720 },
  { id: 'custom', label: 'Custom Hours', hours: 6 },
];

export function estimatePricing(params: {
  durationType: string;
  durationHours: number;
  providerCount: number;
  hourlyRate: number;
  dailyRate: number;
  weeklyRate: number;
  monthlyRate: number;
  commissionPct: number;
  gstPct: number;
}) {
  const count = Math.max(1, params.providerCount);
  const hours = Math.max(1, params.durationHours);
  let perProviderBase = 0;
  switch (params.durationType) {
    case '1h':
      perProviderBase = params.hourlyRate;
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
    case 'multi_day':
      perProviderBase = params.dailyRate * Math.max(2, Math.ceil(hours / 24));
      break;
    case 'weekly':
      perProviderBase = params.weeklyRate;
      break;
    case 'monthly':
      perProviderBase = params.monthlyRate;
      break;
    default:
      perProviderBase = params.hourlyRate * hours;
  }
  const baseSubtotal = Math.round(perProviderBase * count);
  const clampedComm = Math.max(15, Math.min(20, params.commissionPct));
  const commissionAmount = Math.round((baseSubtotal * clampedComm) / 100);
  const taxAmount = Math.round((commissionAmount * params.gstPct) / 100);
  const providerEarnings = Math.max(0, baseSubtotal - commissionAmount);
  const totalAmount = baseSubtotal + taxAmount;
  return {
    baseSubtotal,
    commissionPct: clampedComm,
    commissionAmount,
    taxAmount,
    providerEarnings,
    totalAmount,
  };
}
