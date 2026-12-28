import { useState } from 'react';
import { X } from 'lucide-react';

interface LegalModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: string;
}

const POLICIES = [
  {
    id: 'privacy',
    title: 'Privacy Policy (DPDP Act)',
    body: 'GUARD OF LIFE processes personal data strictly for identity verification, safety coordination, and booking fulfillment in alignment with India’s Digital Personal Data Protection Act, 2023. Aadhaar, PAN, and bank details are stored masked and never displayed on public profiles. Users may request data erasure at any time from Profile Settings.',
  },
  {
    id: 'psara',
    title: 'PSARA Security Compliance',
    body: 'Under the Private Security Agencies (Regulation) Act, 2005 (PSARA), personal bodyguards and security specialists cannot become publicly bookable until applicable state licensing, training, police verification, and Admin approval are recorded. This platform blocks unverified security profiles from search results.',
  },
  {
    id: 'companion',
    title: 'Professional Companionship Code',
    body: 'All Companion Services are strictly professional, consensual, public-safe, and non-sexual. Any harassment, unlawful request, or boundary violation triggers immediate booking cancellation without penalty to the provider, account blocking, and escalation to safety authorities.',
  },
  {
    id: 'terms',
    title: 'Terms & Conditions',
    body: 'All customers and service providers must be at least 18 years old. Female providers retain absolute autonomy to decline or cancel unsafe bookings with zero penalty, and optional guardian approval workflows respect adult legal rights under Indian law.',
  },
  {
    id: 'refund',
    title: 'Refund & Cancellation Policy',
    body: 'Requests cancelled before provider acceptance carry ₹0 fee. Confirmed customer cancellations incur the published platform cancellation percentage (default 10%). Provider safety cancellations incur ₹0 fee and qualify customers for full gateway refunds upon merchant settlement.',
  },
  {
    id: 'agreements',
    title: 'Customer & Provider Agreements',
    body: 'Platform commission is transparently disclosed between 15% and 20%, plus applicable GST on platform fees. Direct phone numbers are never exposed without consent. Payments in production require verified Razorpay or Cashfree server-side webhooks.',
  },
];

export function LegalModal({ open, onClose, initialTab = 'privacy' }: LegalModalProps) {
  const [active, setActive] = useState(initialTab);
  if (!open) return null;

  const current = POLICIES.find((p) => p.id === active) ?? POLICIES[0];

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#070E1C]/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
        <div className="px-6 py-4 bg-[#0B1426] text-white flex items-center justify-between">
          <h2 className="font-display font-semibold text-base">Legal, Safety & Compliance</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal policies"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex overflow-x-auto border-b border-slate-200 px-4 py-2 gap-1 bg-slate-50 no-scrollbar">
          {POLICIES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActive(p.id)}
              className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active === p.id
                  ? 'bg-[#0B1426] text-white'
                  : 'text-slate-600 hover:text-[#0B1426] hover:bg-slate-200/70'
              }`}
            >
              {p.title.split(' (')[0]}
            </button>
          ))}
        </div>
        <div className="p-6 overflow-y-auto space-y-4">
          <h3 className="font-display font-bold text-lg text-[#0B1426]">{current.title}</h3>
          <p className="text-sm text-slate-700 leading-relaxed">{current.body}</p>
          <p className="text-xs text-slate-500 border-t border-slate-200 pt-4">
            Note: Before commercial launch across India, review these templates with qualified Indian
            legal counsel for state-specific PSARA licensing, DPDP Act notices, and RBI/GST rules.
          </p>
        </div>
      </div>
    </div>
  );
}
