import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  mobile: text('mobile').notNull().default(''),
  mobileVerified: boolean('mobile_verified').notNull().default(false),
  gender: text('gender').notNull().default('unspecified'), // male | female | other | unspecified
  dob: text('dob').notNull().default(''),
  isAdultConfirmed: boolean('is_adult_confirmed').notNull().default(false),
  role: text('role').notNull().default('customer'), // customer | provider | admin
  city: text('city').notNull().default('Mumbai'),
  area: text('area').notNull().default('Bandra West'),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  avatarUrl: text('avatar_url').notNull().default(''),
  emergencyContactName: text('emergency_contact_name').notNull().default(''),
  emergencyContactPhone: text('emergency_contact_phone').notNull().default(''),
  idVerified: boolean('id_verified').notNull().default(false),
  consentGiven: boolean('consent_given').notNull().default(false),
  dataDeletionRequested: boolean('data_deletion_requested').notNull().default(false),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const serviceCategories = pgTable('service_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  parentGroup: text('parent_group').notNull(), // security | male_assistant | female_assistant | companion
  name: text('name').notNull(),
  description: text('description').notNull(),
  requiresPsara: boolean('requires_psara').notNull().default(false),
  suggestedHourlyRate: integer('suggested_hourly_rate').notNull(),
  suggestedDailyRate: integer('suggested_daily_rate').notNull(),
  suggestedWeeklyRate: integer('suggested_weekly_rate').notNull(),
  suggestedMonthlyRate: integer('suggested_monthly_rate').notNull(),
  defaultCommissionPct: doublePrecision('default_commission_pct').notNull().default(18),
  isActive: boolean('is_active').notNull().default(true),
});

export const serviceCities = pgTable('service_cities', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  state: text('state').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  radiusKm: integer('radius_km').notNull().default(40),
  isActive: boolean('is_active').notNull().default(true),
});

export const platformConfig = pgTable('platform_config', {
  id: integer('id').primaryKey(), // singleton 1
  commissionPct: doublePrecision('commission_pct').notNull().default(18),
  gstPct: doublePrecision('gst_pct').notNull().default(18),
  cancellationFeePct: doublePrecision('cancellation_fee_pct').notNull().default(10),
  psaraRequiredForSecurity: boolean('psara_required_for_security').notNull().default(true),
  emergencyHotline: text('emergency_hotline').notNull().default('112'),
  apkDownloadUrl: text('apk_download_url').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const providerProfiles = pgTable('provider_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url').notNull().default(''),
  parentGroup: text('parent_group').notNull(), // security | male_assistant | female_assistant | companion
  serviceSlugs: text('service_slugs').notNull().default('[]'), // JSON array of slugs
  verificationTier: text('verification_tier').notNull().default('assistant'), // assistant | companion | security_psara
  verificationStatus: text('verification_status').notNull().default('pending'), // pending | under_review | approved | rejected | suspended
  isOnline: boolean('is_online').notNull().default(false),
  gender: text('gender').notNull(),
  dob: text('dob').notNull().default(''),
  city: text('city').notNull(),
  state: text('state').notNull().default('Maharashtra'),
  pinCode: text('pin_code').notNull().default(''),
  currentAddressMasked: text('current_address_masked').notNull().default(''),
  permanentAddressMasked: text('permanent_address_masked').notNull().default(''),
  experienceYears: integer('experience_years').notNull().default(1),
  education: text('education').notNull().default(''),
  languages: text('languages').notNull().default('English, Hindi'),
  skills: text('skills').notNull().default(''),
  bio: text('bio').notNull().default(''),
  hourlyRate: integer('hourly_rate').notNull().default(800),
  dailyRate: integer('daily_rate').notNull().default(5000),
  weeklyRate: integer('weekly_rate').notNull().default(28000),
  monthlyRate: integer('monthly_rate').notNull().default(95000),
  workingHours: text('working_hours').notNull().default('08:00 - 20:00'),
  workingAreas: text('working_areas').notNull().default(''),
  availabilityDays: text('availability_days').notNull().default('Mon-Sun'),
  lat: doublePrecision('lat').notNull().default(19.076),
  lng: doublePrecision('lng').notNull().default(72.8777),
  ratingAvg: doublePrecision('rating_avg').notNull().default(4.8),
  ratingCount: integer('rating_count').notNull().default(0),
  completedJobs: integer('completed_jobs').notNull().default(0),
  // Compliance & verification (masked refs only — raw documents never stored publicly)
  aadhaarMasked: text('aadhaar_masked').notNull().default(''),
  aadhaarStatus: text('aadhaar_status').notNull().default('pending'), // pending | verified | rejected
  panMasked: text('pan_masked').notNull().default(''),
  panStatus: text('pan_status').notNull().default('pending'),
  policeVerificationStatus: text('police_verification_status').notNull().default('pending'),
  addressVerificationStatus: text('address_verification_status').notNull().default('pending'),
  psaraLicenseRef: text('psara_license_ref').notNull().default(''),
  psaraLicenseStatus: text('psara_license_status').notNull().default('not_required'), // not_required | pending | verified | rejected
  bankAccountMasked: text('bank_account_masked').notNull().default(''),
  bankIfsc: text('bank_ifsc').notNull().default(''),
  // Female provider enhanced safety
  femaleSelfConsent: boolean('female_self_consent').notNull().default(false),
  guardianApprovalStatus: text('guardian_approval_status').notNull().default('not_required'), // not_required | pending | approved | declined
  guardianName: text('guardian_name').notNull().default(''),
  guardianContact: text('guardian_contact').notNull().default(''),
  trustedFamilyContact: text('trusted_family_contact').notNull().default(''),
  emergencyContactName: text('emergency_contact_name').notNull().default(''),
  emergencyContactPhone: text('emergency_contact_phone').notNull().default(''),
  liveLocationConsent: boolean('live_location_consent').notNull().default(false),
  isSeedData: boolean('is_seed_data').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const providerDocuments = pgTable('provider_documents', {
  id: serial('id').primaryKey(),
  providerId: integer('provider_id')
    .references(() => providerProfiles.id, { onDelete: 'cascade' })
    .notNull(),
  docType: text('doc_type').notNull(), // aadhaar | pan | address_proof | police_verification | psara_license | training_cert | experience_cert | bank_proof
  fileName: text('file_name').notNull(),
  maskedReference: text('masked_reference').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | verified | rejected
  reviewNotes: text('review_notes').notNull().default(''),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
  reviewedBy: text('reviewed_by').notNull().default(''),
});

export const bookings = pgTable('bookings', {
  id: serial('id').primaryKey(),
  bookingCode: text('booking_code').notNull().unique(),
  customerId: integer('customer_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  serviceCategoryId: integer('service_category_id')
    .references(() => serviceCategories.id)
    .notNull(),
  status: text('status').notNull().default('requested'), // requested | accepted | confirmed | in_progress | completed | cancelled | rejected
  durationType: text('duration_type').notNull().default('2h'), // 1h|2h|4h|8h|12h|24h|multi_day|weekly|monthly|custom
  durationHours: integer('duration_hours').notNull().default(2),
  providerCount: integer('provider_count').notNull().default(1),
  scheduledStart: text('scheduled_start').notNull(),
  scheduledEnd: text('scheduled_end').notNull().default(''),
  city: text('city').notNull(),
  addressLabel: text('address_label').notNull(),
  lat: doublePrecision('lat').notNull().default(19.076),
  lng: doublePrecision('lng').notNull().default(72.8777),
  pricingMode: text('pricing_mode').notNull().default('provider'), // provider | platform
  genderPreference: text('gender_preference').notNull().default('any'), // any | male | female
  notes: text('notes').notNull().default(''),
  professionalConsentConfirmed: boolean('professional_consent_confirmed').notNull().default(false),
  baseSubtotal: integer('base_subtotal').notNull(),
  commissionPct: doublePrecision('commission_pct').notNull(),
  commissionAmount: integer('commission_amount').notNull(),
  taxAmount: integer('tax_amount').notNull(),
  additionalCharges: integer('additional_charges').notNull().default(0),
  totalAmount: integer('total_amount').notNull(),
  providerEarnings: integer('provider_earnings').notNull(),
  cancellationFee: integer('cancellation_fee').notNull().default(0),
  refundAmount: integer('refund_amount').notNull().default(0),
  paymentMethod: text('payment_method').notNull().default('upi'), // upi | card | netbanking | wallet
  paymentStatus: text('payment_status').notNull().default('pending'), // pending | awaiting_gateway | authorized | paid | refunded
  paymentTransactionRef: text('payment_transaction_ref').notNull().default(''),
  startOtpHash: text('start_otp_hash').notNull(),
  startOtpHint: text('start_otp_hint').notNull(), // Shown ONLY to booking customer on server auth check
  otpVerifiedAt: timestamp('otp_verified_at'),
  completionVerifiedAt: timestamp('completion_verified_at'),
  liveTrackingEnabled: boolean('live_tracking_enabled').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const bookingProviders = pgTable(
  'booking_providers',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull(),
    providerId: integer('provider_id')
      .references(() => providerProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('requested'), // requested | accepted | rejected | cancelled | completed
    shareEarnings: integer('share_earnings').notNull().default(0),
    rejectionReason: text('rejection_reason').notNull().default(''),
    respondedAt: timestamp('responded_at'),
  },
  (table) => [uniqueIndex('booking_provider_unique').on(table.bookingId, table.providerId)],
);

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'cascade' }),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  senderRole: text('sender_role').notNull().default('customer'),
  senderName: text('sender_name').notNull().default(''),
  channel: text('channel').notNull().default('booking'), // booking | support
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  reviewerId: integer('reviewer_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetUserId: integer('target_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetProviderId: integer('target_provider_id').references(() => providerProfiles.id, {
    onDelete: 'set null',
  }),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedProviders = pgTable(
  'saved_providers',
  {
    id: serial('id').primaryKey(),
    customerId: integer('customer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    providerId: integer('provider_id')
      .references(() => providerProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('saved_provider_unique').on(table.customerId, table.providerId)],
);

export const walletTransactions = pgTable('wallet_transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
  type: text('type').notNull(), // earning | payout_request | payout_completed | refund | payment_intent
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('completed'), // pending | processing | completed | awaiting_gateway | failed
  referenceCode: text('reference_code').notNull().unique(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emergencyIncidents = pgTable('emergency_incidents', {
  id: serial('id').primaryKey(),
  incidentCode: text('incident_code').notNull().unique(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reporterRole: text('reporter_role').notNull().default('customer'),
  reporterName: text('reporter_name').notNull().default(''),
  bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
  severity: text('severity').notNull().default('critical'), // critical | high
  status: text('status').notNull().default('open'), // open | acknowledged | resolved
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  locationLabel: text('location_label').notNull().default('Unknown location'),
  notes: text('notes').notNull().default(''),
  trustedContactNotified: boolean('trusted_contact_notified').notNull().default(false),
  policeDispatchStatus: text('police_dispatch_status')
    .notNull()
    .default('not_integrated_fallback_112'),
  ambulanceDispatchStatus: text('ambulance_dispatch_status')
    .notNull()
    .default('not_integrated_fallback_108'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
  resolvedBy: text('resolved_by').notNull().default(''),
});

export const complaints = pgTable('complaints', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'set null' }),
  bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
  category: text('category').notNull().default('safety'), // safety | harassment | billing | service_quality | account_block
  description: text('description').notNull(),
  status: text('status').notNull().default('open'), // open | investigating | resolved | dismissed
  resolutionNotes: text('resolution_notes').notNull().default(''),
  blockRequested: boolean('block_requested').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const blockedUsers = pgTable(
  'blocked_users',
  {
    id: serial('id').primaryKey(),
    blockerId: integer('blocker_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    blockedUserId: integer('blocked_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reason: text('reason').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('blocked_users_unique').on(table.blockerId, table.blockedUserId)],
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  type: text('type').notNull().default('system'), // booking | safety | verification | payment | system
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emailOtpCodes = pgTable('email_otp_codes', {
  id: serial('id').primaryKey(),
  email: text('email').notNull(),
  otpHash: text('otp_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at').notNull(),
  consumedAt: timestamp('consumed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
