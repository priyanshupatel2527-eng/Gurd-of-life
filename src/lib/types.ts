export type ParentGroup = 'security' | 'male_assistant' | 'female_assistant' | 'companion';
export type UserRole = 'customer' | 'provider' | 'admin';
export type AppInterface = 'customer' | 'provider' | 'admin';

export interface ServiceCategory {
  id: number;
  slug: string;
  parentGroup: ParentGroup;
  name: string;
  description: string;
  requiresPsara: boolean;
  suggestedHourlyRate: number;
  suggestedDailyRate: number;
  suggestedWeeklyRate: number;
  suggestedMonthlyRate: number;
  defaultCommissionPct: number;
  isActive: boolean;
}

export interface ServiceCity {
  id: number;
  name: string;
  state: string;
  lat: number;
  lng: number;
  radiusKm: number;
  isActive: boolean;
}

export interface PlatformConfig {
  commissionPct: number;
  gstPct: number;
  cancellationFeePct: number;
  psaraRequiredForSecurity: boolean;
  emergencyHotline: string;
  apkDownloadUrl?: string;
}

export interface IntegrationStatus {
  database: boolean;
  auth: boolean;
  googleMaps: boolean;
  razorpay: boolean;
  cashfree: boolean;
  smsOtp: boolean;
  emailOtp?: boolean;
  fcmPush: boolean;
  policeDispatchApi: boolean;
}

export interface PublicProvider {
  id: number;
  userId: number;
  displayName: string;
  avatarUrl: string;
  parentGroup: ParentGroup;
  serviceSlugs: string[];
  verificationTier: 'assistant' | 'companion' | 'security_psara';
  verificationStatus: 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended';
  isOnline: boolean;
  gender: string;
  city: string;
  state: string;
  workingAreas: string;
  workingHours: string;
  availabilityDays: string;
  experienceYears: number;
  education: string;
  languages: string;
  skills: string;
  bio: string;
  hourlyRate: number;
  dailyRate: number;
  weeklyRate: number;
  monthlyRate: number;
  lat: number;
  lng: number;
  distanceKm: number | null;
  ratingAvg: number;
  ratingCount: number;
  completedJobs: number;
  psaraLicenseStatus: string;
  policeVerificationStatus: string;
  aadhaarVerified: boolean;
  guardianApprovalStatus: string;
  isSaved: boolean;
  isSeedData?: boolean;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  emailVerified?: boolean;
  fullName: string;
  mobile: string;
  mobileVerified: boolean;
  gender: string;
  dob: string;
  isAdultConfirmed: boolean;
  role: UserRole;
  city: string;
  area: string;
  preferredLanguage: string;
  avatarUrl: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  idVerified: boolean;
  consentGiven: boolean;
  dataDeletionRequested: boolean;
}

export interface BookingAssignment {
  id: number;
  bookingId: number;
  providerId: number;
  status: string;
  shareEarnings: number;
  rejectionReason: string;
  provider: PublicProvider | null;
}

export interface BookingItem {
  id: number;
  bookingCode: string;
  customerId: number;
  serviceCategoryId: number;
  status: string;
  durationType: string;
  durationHours: number;
  providerCount: number;
  scheduledStart: string;
  city: string;
  addressLabel: string;
  lat: number;
  lng: number;
  pricingMode: string;
  genderPreference: string;
  notes: string;
  professionalConsentConfirmed: boolean;
  baseSubtotal: number;
  commissionPct: number;
  commissionAmount: number;
  taxAmount: number;
  additionalCharges: number;
  totalAmount: number;
  providerEarnings: number;
  cancellationFee: number;
  refundAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  paymentTransactionRef: string;
  startOtpHint?: string;
  otpVerifiedAt: string | null;
  completionVerifiedAt: string | null;
  liveTrackingEnabled: boolean;
  createdAt: string;
  serviceCategory?: ServiceCategory | null;
  customer?: {
    id: number;
    fullName: string;
    city: string;
    idVerified: boolean;
    gender: string;
  } | null;
  assignedProviders?: BookingAssignment[];
}

export interface ChatMessage {
  id: number;
  bookingId: number | null;
  senderId: number;
  senderRole: string;
  senderName: string;
  channel: string;
  body: string;
  createdAt: string;
}

export interface WalletTransaction {
  id: number;
  userId: number;
  bookingId: number | null;
  type: string;
  amount: number;
  status: string;
  referenceCode: string;
  description: string;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface EmergencyIncident {
  id: number;
  incidentCode: string;
  reporterId: number;
  reporterRole: string;
  reporterName: string;
  bookingId: number | null;
  severity: string;
  status: string;
  lat: number | null;
  lng: number | null;
  locationLabel: string;
  notes: string;
  trustedContactNotified: boolean;
  policeDispatchStatus: string;
  ambulanceDispatchStatus: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string;
}

export interface ProviderDocument {
  id: number;
  providerId: number;
  docType: string;
  fileName: string;
  maskedReference: string;
  status: string;
  reviewNotes: string;
  uploadedAt: string;
}
