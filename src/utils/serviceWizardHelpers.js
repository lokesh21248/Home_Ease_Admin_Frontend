export const WIZARD_STEPS = [
  { id: 1, key: 'details', title: 'Service Details', subtitle: 'Name, code, slug, media & scope' },
  { id: 2, key: 'pricing', title: 'Pricing & Duration', subtitle: 'Rates, GST, payout & commission' },
  { id: 3, key: 'booking', title: 'Booking Configuration', subtitle: 'Instant/scheduled, notice & policy' },
  { id: 4, key: 'workers', title: 'Worker & Availability', subtitle: 'Skills, partners, safety & pincodes' },
  { id: 5, key: 'review', title: 'Review & Publish', subtitle: 'Customer & worker previews' },
];

export const PRICING_TYPE_OPTIONS = [
  { value: 'FIXED', label: 'Fixed Price', hint: 'Single transparent price per visit' },
  { value: 'HOURLY', label: 'Hourly Rate', hint: 'Minimum block + interval extension pricing' },
  { value: 'STARTING_FROM', label: 'Starting From', hint: 'Inspection quote confirmed before checkout' },
];

export const GENDER_PREFERENCES = [
  { value: 'ANY', label: 'No Preference (Any)' },
  { value: 'MALE', label: 'Male Partner Preferred' },
  { value: 'FEMALE', label: 'Female Partner Preferred' },
];

export const CANCELLATION_PRESETS = [
  'Free cancellation up to 2 hours before scheduled slot.',
  'Free cancellation up to 4 hours before slot; 20% fee thereafter.',
  'Instant bookings free within 5 minutes of booking; ₹99 cancellation fee after dispatch.',
];

export const DEFAULT_SKILLS = [
  'General Home Cleaning',
  'Deep Kitchen & Appliance Care',
  'Bathroom Descaling',
  'Plumbing Repair',
  'Electrical Diagnostics',
  'AC Servicing & Gas Check',
  'Carpentry & Fitting',
  'Sofa & Carpet Shampooing',
];

export const roundMoney = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

export const formatInr = (val) => {
  const num = roundMoney(val);
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: num % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
};

export const slugify = (text) => {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-+|-+$)/g, '')
    .slice(0, 150);
};

export const generateServiceCode = (name, existingSuffix = null) => {
  const prefixRaw = String(name || 'SVC')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
  const prefix = (prefixRaw || 'SVC').slice(0, 8);
  const suffix = existingSuffix || String(Math.floor(1000 + Math.random() * 9000));
  return `SVC-${prefix}-${suffix}`;
};

export const normalizeCode = (code, name = 'SVC') => {
  if (!code || !String(code).trim()) {
    return generateServiceCode(name);
  }
  return String(code)
    .toUpperCase()
    .trim()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/(^-+|-+$)/g, '')
    .slice(0, 40);
};

export const parseStringArray = (val) => {
  if (Array.isArray(val)) return val.map((v) => String(v || '').trim()).filter(Boolean);
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v || '').trim()).filter(Boolean);
    } catch {
      return val.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return [];
};

export const emptyWizardState = (nextOrder = 0) => ({
  serviceId: null,
  version: null,
  pricingVersion: 1,
  status: 'DRAFT',

  // Step 1 — Service Details
  name: '',
  serviceCode: '',
  codeManuallyEdited: false,
  slug: '',
  slugManuallyEdited: false,
  shortDescription: '',
  description: '',
  imageUrl: '',
  bannerImageUrl: '',
  includedTasks: ['Site inspection & standard service checklist', 'Post-service workspace cleanup'],
  excludedTasks: ['Spare parts & hardware consumables (billed separately)'],

  // Step 2 — Pricing and Duration
  pricingType: 'FIXED',
  basePrice: '',
  mrp: '',
  minDurationMinutes: '60',
  maxDurationMinutes: '240',
  additionalIntervalMinutes: '30',
  additionalIntervalPrice: '0',
  gstPercentage: '18',
  workerPayout: '',
  payoutManuallyEdited: false,
  requireConfirmedQuote: false,

  // Step 3 — Booking Configuration
  instantBookingEnabled: true,
  scheduledBookingEnabled: true,
  advanceBookingDays: '14',
  minNoticeMinutes: '30',
  bufferDurationMinutes: '15',
  cancellationPolicy: 'Free cancellation up to 2 hours before scheduled slot.',

  // Step 4 — Worker and Availability
  eligibleSkills: [],
  approvedWorkerIds: [],
  workerEligibilities: [],
  genderPreference: 'ANY',
  equipmentRequirements: '',
  requireCompletionPhoto: false,
  requireStartPin: true,
  allPincodesEnabled: true,
  availablePincodes: [],

  // Step 5 — Review and Publish
  isActive: true,
  isFeatured: false,
  displayOrder: String(nextOrder),
});

export const mapServiceToWizardState = (svc) => {
  const basePriceNum = svc?.basePrice ?? svc?.startingPrice ?? '';
  const pricingType = svc?.pricingType || 'FIXED';
  const minDur = svc?.minDurationMinutes ?? svc?.estimatedMinutes ?? 60;
  const maxDur = svc?.maxDurationMinutes ?? Math.max(minDur, 240);
  const bookingTypesArr = Array.isArray(svc?.bookingTypes)
    ? svc.bookingTypes
    : typeof svc?.bookingTypes === 'string'
      ? svc.bookingTypes.split(',').map((s) => s.trim()).filter(Boolean)
      : ['INSTANT', 'SCHEDULED'];

  const instantEnabled = svc?.instantBookingEnabled ?? bookingTypesArr.includes('INSTANT');
  const scheduledEnabled = svc?.scheduledBookingEnabled ?? bookingTypesArr.includes('SCHEDULED');

  const eligibilities = Array.isArray(svc?.workerEligibilities) ? svc.workerEligibilities : [];
  const approvedFromElig = eligibilities
    .filter((e) => e.approvalStatus === 'APPROVED')
    .map((e) => e.workerId);
  const approvedIds = Array.isArray(svc?.approvedWorkerIds) && svc.approvedWorkerIds.length > 0
    ? svc.approvedWorkerIds
    : approvedFromElig;

  const pincodes = Array.isArray(svc?.availablePincodes)
    ? svc.availablePincodes
        .map((p) => (typeof p === 'string' ? p : p?.pincode))
        .filter((p) => /^\d{6}$/.test(String(p || '')))
    : [];

  return {
    ...emptyWizardState(svc?.displayOrder ?? 0),
    serviceId: svc?.serviceId || null,
    version: svc?.version ?? null,
    pricingVersion: svc?.pricingVersion ?? 1,
    status: svc?.status || (svc?.isActive === false ? 'ARCHIVED' : 'PUBLISHED'),

    name: svc?.name || '',
    serviceCode: svc?.serviceCode || generateServiceCode(svc?.name || 'SVC'),
    codeManuallyEdited: Boolean(svc?.serviceCode),
    slug: svc?.slug || slugify(svc?.name || ''),
    slugManuallyEdited: Boolean(svc?.slug),
    shortDescription: svc?.shortDescription || svc?.subtitle || '',
    description: svc?.description || '',
    imageUrl: svc?.imageUrl || '',
    bannerImageUrl: svc?.bannerImageUrl || svc?.bannerImage || '',
    includedTasks: parseStringArray(svc?.includedTasks).length > 0
      ? parseStringArray(svc?.includedTasks)
      : ['Standard inspection & completion checklist'],
    excludedTasks: parseStringArray(svc?.excludedTasks),

    pricingType,
    basePrice: basePriceNum !== '' && basePriceNum !== null ? String(basePriceNum) : '',
    mrp: svc?.mrp !== null && svc?.mrp !== undefined ? String(svc.mrp) : '',
    minDurationMinutes: String(minDur),
    maxDurationMinutes: String(maxDur),
    additionalIntervalMinutes: String(svc?.additionalIntervalMinutes ?? 30),
    additionalIntervalPrice: String(svc?.additionalIntervalPrice ?? (pricingType === 'HOURLY' && basePriceNum ? roundMoney(Number(basePriceNum) / 2) : 0)),
    gstPercentage: svc?.gstPercentage !== null && svc?.gstPercentage !== undefined ? String(svc.gstPercentage) : '18',
    workerPayout: svc?.workerPayout !== null && svc?.workerPayout !== undefined
      ? String(svc.workerPayout)
      : (basePriceNum ? String(roundMoney(Number(basePriceNum) * 0.8)) : ''),
    payoutManuallyEdited: svc?.workerPayout !== null && svc?.workerPayout !== undefined,
    requireConfirmedQuote: pricingType === 'STARTING_FROM' ? true : Boolean(svc?.requireConfirmedQuote),

    instantBookingEnabled: Boolean(instantEnabled),
    scheduledBookingEnabled: Boolean(scheduledEnabled),
    advanceBookingDays: String(svc?.advanceBookingDays ?? 14),
    minNoticeMinutes: String(svc?.minNoticeMinutes ?? 30),
    bufferDurationMinutes: String(svc?.bufferDurationMinutes ?? 15),
    cancellationPolicy: svc?.cancellationPolicy || 'Free cancellation up to 2 hours before scheduled slot.',

    eligibleSkills: parseStringArray(svc?.eligibleSkills),
    approvedWorkerIds: approvedIds,
    workerEligibilities: eligibilities,
    genderPreference: svc?.genderPreference || 'ANY',
    equipmentRequirements: svc?.equipmentRequirements || '',
    requireCompletionPhoto: Boolean(svc?.requireCompletionPhoto),
    requireStartPin: svc?.requireStartPin !== undefined && svc?.requireStartPin !== null ? Boolean(svc.requireStartPin) : true,
    allPincodesEnabled: svc?.allPincodesEnabled !== undefined && svc?.allPincodesEnabled !== null ? Boolean(svc.allPincodesEnabled) : pincodes.length === 0,
    availablePincodes: pincodes,

    isActive: svc?.isActive !== false,
    isFeatured: Boolean(svc?.isFeatured),
    displayOrder: String(svc?.displayOrder ?? 0),
  };
};

export const isPositiveMinute = (value) =>
  value !== '' && value !== null && value !== undefined &&
  Number.isSafeInteger(Number(value)) && Number(value) > 0 && Number(value) <= 2147483647;

export const calculatePricingPreview = (form) => {
  const basePrice = Math.max(0, roundMoney(form?.basePrice || 0));
  const mrpRaw = form?.mrp !== '' && form?.mrp !== null && form?.mrp !== undefined ? roundMoney(form.mrp) : null;
  const mrp = mrpRaw !== null && mrpRaw > basePrice ? mrpRaw : null;
  const gstPercentage = Math.min(100, Math.max(0, roundMoney(form?.gstPercentage ?? 0)));
  const taxAmount = roundMoney((basePrice * gstPercentage) / 100);
  const customerTotal = roundMoney(basePrice + taxAmount);

  const workerPayout = form?.workerPayout !== '' && form?.workerPayout !== null && form?.workerPayout !== undefined
    ? Math.max(0, roundMoney(form.workerPayout))
    : roundMoney(basePrice * 0.8);
  const platformCommission = Math.max(0, roundMoney(basePrice - workerPayout));
  const commissionPct = basePrice > 0 ? Math.round((platformCommission / basePrice) * 1000) / 10 : 0;
  const discountPct = mrp && mrp > basePrice ? Math.round(((mrp - basePrice) / mrp) * 100) : 0;

  const minDur = isPositiveMinute(form?.minDurationMinutes) ? Number(form.minDurationMinutes) : 60;
  const maxDur = Math.max(minDur, isPositiveMinute(form?.maxDurationMinutes) ? Number(form.maxDurationMinutes) : minDur);
  const intervalMins = isPositiveMinute(form?.additionalIntervalMinutes) ? Number(form.additionalIntervalMinutes) : 30;
  const intervalPrice = form?.pricingType === 'HOURLY'
    ? Math.max(0, roundMoney(form?.additionalIntervalPrice || 0))
    : 0;
  const oneExtensionSubtotal = roundMoney(basePrice + intervalPrice);
  const oneExtensionTotal = roundMoney(oneExtensionSubtotal + roundMoney((oneExtensionSubtotal * gstPercentage) / 100));

  return {
    basePrice,
    mrp,
    discountPct,
    gstPercentage,
    taxAmount,
    customerTotal,
    workerPayout,
    platformCommission,
    commissionPct,
    minDur,
    maxDur,
    intervalMins,
    intervalPrice,
    oneExtensionTotal,
  };
};

export const validateWizardStep = (step, form) => {
  if (step === 1) {
    if (!String(form.name || '').trim()) return 'Service name is required.';
    if (!String(form.slug || '').trim() && !slugify(form.name)) return 'A valid URL slug is required.';
    if (String(form.serviceCode || '').trim().length > 40) return 'Service code must be 40 characters or fewer.';
  }
  if (step === 2) {
    const bp = Number(form.basePrice);
    if (form.basePrice === '' || !Number.isFinite(bp) || bp < 0) return 'Valid base price (>= ₹0) is required.';
    if (form.mrp !== '' && Number(form.mrp) < bp) return 'MRP cannot be lower than the base price.';
    const minDur = Number(form.minDurationMinutes);
    if (!isPositiveMinute(form.minDurationMinutes)) return 'Minimum duration must be a positive whole number of minutes.';
    if (form.pricingType === 'HOURLY') {
      const maxDur = Number(form.maxDurationMinutes);
      if (!isPositiveMinute(form.maxDurationMinutes) || maxDur < minDur) return 'Maximum duration must be >= minimum duration.';
      if (!isPositiveMinute(form.additionalIntervalMinutes)) return 'Additional interval must be a positive whole number of minutes.';
      if (Number(form.additionalIntervalPrice) < 0) return 'Additional interval price cannot be negative.';
    }
    const gst = Number(form.gstPercentage);
    if (Number.isFinite(gst) && (gst < 0 || gst > 100)) return 'GST must be between 0% and 100%.';
    if (form.workerPayout !== '' && Number(form.workerPayout) > bp) return 'Worker payout cannot exceed base price.';
  }
  if (step === 3) {
    if (!form.instantBookingEnabled && !form.scheduledBookingEnabled) {
      return 'Enable at least one booking mode (Instant Booking or Scheduled Booking).';
    }
    if ((parseInt(form.advanceBookingDays, 10) || 0) < 1) return 'Advance booking window must be at least 1 day.';
    if ((parseInt(form.minNoticeMinutes, 10) || 0) < 0) return 'Minimum notice cannot be negative.';
    if ((parseInt(form.bufferDurationMinutes, 10) || 0) < 0) return 'Buffer duration cannot be negative.';
    if (!String(form.cancellationPolicy || '').trim()) return 'Cancellation policy is required.';
  }
  if (step === 4) {
    if (!form.allPincodesEnabled && (!Array.isArray(form.availablePincodes) || form.availablePincodes.length === 0)) {
      return 'Select at least one serviceable pincode, or switch to All Serviceable Pincodes.';
    }
  }
  return null;
};

export const buildServiceUpsertPayload = (form, intent = 'PUBLISH') => {
  const pricing = calculatePricingPreview(form);
  const bookingTypes = [];
  if (form.instantBookingEnabled) bookingTypes.push('INSTANT');
  if (form.scheduledBookingEnabled) bookingTypes.push('SCHEDULED');
  if (bookingTypes.length === 0) bookingTypes.push('INSTANT');

  const status = intent === 'DRAFT'
    ? 'DRAFT'
    : intent === 'PUBLISH'
      ? 'PUBLISHED'
      : (form.status || (form.isActive ? 'PUBLISHED' : 'ARCHIVED'));

  const isActive = intent === 'DRAFT'
    ? false
    : intent === 'PUBLISH'
      ? true
      : Boolean(form.isActive);

  return {
    name: String(form.name || '').trim(),
    serviceCode: normalizeCode(form.serviceCode, form.name),
    status,
    slug: slugify(form.slug || form.name),
    shortDescription: String(form.shortDescription || '').trim() || null,
    description: String(form.description || '').trim() || null,
    imageUrl: String(form.imageUrl || '').trim() || null,
    bannerImageUrl: String(form.bannerImageUrl || '').trim() || null,
    includedTasks: (form.includedTasks || []).map((t) => String(t || '').trim()).filter(Boolean),
    excludedTasks: (form.excludedTasks || []).map((t) => String(t || '').trim()).filter(Boolean),

    pricingType: form.pricingType || 'FIXED',
    basePrice: pricing.basePrice,
    mrp: form.mrp !== '' && form.mrp !== null ? roundMoney(form.mrp) : null,
    estimatedMinutes: pricing.minDur,
    minDurationMinutes: pricing.minDur,
    maxDurationMinutes: form.pricingType === 'HOURLY' ? pricing.maxDur : pricing.minDur,
    additionalIntervalMinutes: form.pricingType === 'HOURLY' ? pricing.intervalMins : 30,
    ...(form.pricingType === 'HOURLY' ? { durationIntervalMinutes: pricing.intervalMins } : {}),
    additionalIntervalPrice: form.pricingType === 'HOURLY' ? pricing.intervalPrice : 0,
    gstPercentage: form.gstPercentage !== '' ? roundMoney(form.gstPercentage) : 0,
    workerPayout: pricing.workerPayout,
    requireConfirmedQuote: form.pricingType === 'STARTING_FROM' ? true : Boolean(form.requireConfirmedQuote),

    bookingTypes,
    instantBookingEnabled: Boolean(form.instantBookingEnabled),
    scheduledBookingEnabled: Boolean(form.scheduledBookingEnabled),
    advanceBookingDays: Math.max(1, parseInt(form.advanceBookingDays, 10) || 14),
    minNoticeMinutes: Math.max(0, parseInt(form.minNoticeMinutes, 10) || 30),
    bufferDurationMinutes: Math.max(0, parseInt(form.bufferDurationMinutes, 10) || 15),
    cancellationPolicy: String(form.cancellationPolicy || '').trim(),

    eligibleSkills: (form.eligibleSkills || []).map((s) => String(s || '').trim()).filter(Boolean),
    approvedWorkerIds: Array.isArray(form.approvedWorkerIds) ? form.approvedWorkerIds : [],
    genderPreference: form.genderPreference || 'ANY',
    equipmentRequirements: String(form.equipmentRequirements || '').trim() || null,
    requireCompletionPhoto: Boolean(form.requireCompletionPhoto),
    requireStartPin: Boolean(form.requireStartPin),
    allPincodesEnabled: Boolean(form.allPincodesEnabled),
    availablePincodes: form.allPincodesEnabled ? [] : Array.from(new Set(form.availablePincodes || [])),

    isActive,
    isFeatured: Boolean(form.isFeatured),
    displayOrder: parseInt(form.displayOrder, 10) || 0,
    ...(form.serviceId && form.version !== null && form.version !== undefined ? { expectedVersion: form.version } : {}),
  };
};
