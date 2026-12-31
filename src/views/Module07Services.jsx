import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Plus, Search, RefreshCw, Edit3, Power, Trash2, Star, Clock, CheckCircle2,
  AlertCircle, Upload, Image as ImageIcon, X, ChevronLeft, ChevronRight,
  ShieldCheck, MapPin, Users, DollarSign, Check, Eye
} from 'lucide-react';
import {
  getCompleteServiceCatalog,
  getServiceById,
  createService,
  updateService,
  updateServicePricing,
  publishService,
  toggleServiceStatus,
  deleteService,
  decideWorkerEligibility,
  getWorkers,
  getStates,
  getCities,
  getPincodes,
  lookupPincodeLocation,
  uploadServiceImage,
  uploadBannerImage,
} from '../api/adminApi';
import {
  WIZARD_STEPS,
  PRICING_TYPE_OPTIONS,
  GENDER_PREFERENCES,
  CANCELLATION_PRESETS,
  DEFAULT_SKILLS,
  formatInr,
  roundMoney,
  slugify,
  generateServiceCode,
  normalizeCode,
  emptyWizardState,
  mapServiceToWizardState,
  calculatePricingPreview,
  validateWizardStep,
  buildServiceUpsertPayload,
} from '../utils/serviceWizardHelpers';
import { filterServiceCatalog, serviceCatalogStats } from '../utils/serviceCatalog.js';

const inputCls =
  'w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#155EEF]/20 focus:border-[#155EEF] transition-colors placeholder:text-slate-400';

const labelCls = 'block text-xs font-semibold text-slate-700 mb-1';

const StatusPill = ({ status, isActive }) => {
  const s = (status || (isActive === false ? 'ARCHIVED' : 'PUBLISHED')).toUpperCase();
  const styles =
    s === 'PUBLISHED' && isActive !== false
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : s === 'DRAFT'
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-slate-100 text-slate-600 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border ${styles}`}>
      {s === 'PUBLISHED' && isActive === false ? 'INACTIVE' : s}
    </span>
  );
};

export const Module07Services = ({ services: initialServices = [], workers: propWorkers = [], onRefresh }) => {
  const [items, setItems] = useState(() => Array.isArray(initialServices) ? initialServices : []);
  const [workersList, setWorkersList] = useState(propWorkers);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [hasLoaded, setHasLoaded] = useState(false);
  const requestSequence = useRef(0);

  // Catalog filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL, PUBLISHED, DRAFT, ARCHIVED
  const [featuredOnly, setFeaturedOnly] = useState(false);

  // Notifications
  const [toast, setToast] = useState(null);
  const showToast = useCallback((type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  }, []);

  // Five-step Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [form, setForm] = useState(emptyWizardState(0));
  const [formError, setFormError] = useState('');
  const [versionConflict, setVersionConflict] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  // Dynamic input drafts inside Step 1 & Step 4
  const [newIncludedTask, setNewIncludedTask] = useState('');
  const [newExcludedTask, setNewExcludedTask] = useState('');
  const [newSkillInput, setNewSkillInput] = useState('');
  const [manualPincodeInput, setManualPincodeInput] = useState('');
  const [lookingUpPin, setLookingUpPin] = useState(false);
  const [workerSearch, setWorkerSearch] = useState('');

  // Service Area picker state for Step 4
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [areaPincodes, setAreaPincodes] = useState([]);
  const [selectedStateId, setSelectedStateId] = useState('');
  const [selectedCityId, setSelectedCityId] = useState('');

  // Quick Pricing Atomic Modal
  const [pricingModalSvc, setPricingModalSvc] = useState(null);
  const [pricingForm, setPricingForm] = useState({});
  const [savingPricing, setSavingPricing] = useState(false);

  // Delete / Archive confirmation
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    if (Array.isArray(propWorkers) && propWorkers.length > 0) {
      setWorkersList(propWorkers);
    }
  }, [propWorkers]);

  const loadServices = useCallback(async () => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    setLoadError('');
    try {
      const list = await getCompleteServiceCatalog();
      if (sequence !== requestSequence.current) return;
      setItems(list);
      setHasLoaded(true);
    } catch (err) {
      if (sequence === requestSequence.current) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load service catalog.');
      }
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServices();
    return () => { requestSequence.current += 1; };
  }, [loadServices]);

  const loadReferenceData = useCallback(async () => {
    try {
      const [wRes, sRes] = await Promise.allSettled([getWorkers(), getStates()]);
      if (wRes.status === 'fulfilled' && Array.isArray(wRes.value)) {
        setWorkersList(wRes.value);
      }
      if (sRes.status === 'fulfilled') {
        const st = Array.isArray(sRes.value) ? sRes.value : (sRes.value?.states || sRes.value?.data || []);
        setStates(st);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!wizardOpen || !selectedStateId) {
      setCities([]);
      return;
    }
    getCities(selectedStateId)
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.cities || res?.data || []);
        setCities(list);
      })
      .catch(() => setCities([]));
  }, [wizardOpen, selectedStateId]);

  useEffect(() => {
    if (!wizardOpen) return;
    if (!selectedStateId && !selectedCityId) {
      getPincodes({ active: true, size: 500 })
        .then((res) => {
          const list = Array.isArray(res) ? res : (res?.content || res?.pincodes || res?.data || []);
          setAreaPincodes(list);
        })
        .catch(() => setAreaPincodes([]));
      return;
    }
    getPincodes({
      ...(selectedStateId ? { stateId: selectedStateId } : {}),
      ...(selectedCityId ? { cityId: selectedCityId } : {}),
      size: 500,
    })
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.content || res?.pincodes || res?.data || []);
        setAreaPincodes(list);
      })
      .catch(() => setAreaPincodes([]));
  }, [wizardOpen, selectedStateId, selectedCityId]);

  // Stats
  const stats = useMemo(() => serviceCatalogStats(items), [items]);
  const visibleItems = useMemo(() => filterServiceCatalog(items, {
    search: searchQuery, status: statusFilter, featured: featuredOnly,
  }), [items, searchQuery, statusFilter, featuredOnly]);
  const showCount = (value) => hasLoaded || items.length > 0 ? value : '—';

  const openCreateWizard = () => {
    const nextOrder = items.reduce((m, s) => Math.max(m, Number(s.displayOrder || 0)), -1) + 1;
    setForm(emptyWizardState(nextOrder));
    setWizardStep(1);
    setFormError('');
    setVersionConflict(false);
    setWizardOpen(true);
    loadReferenceData();
  };

  const openEditWizard = async (service) => {
    setFormError('');
    setVersionConflict(false);
    setWizardStep(1);
    setForm(mapServiceToWizardState(service));
    setWizardOpen(true);
    loadReferenceData();
    try {
      const full = await getServiceById(service.serviceId);
      if (full && full.serviceId) {
        setForm(mapServiceToWizardState(full));
      }
    } catch {}
  };

  const updateField = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'name') {
        if (!prev.slugManuallyEdited) next.slug = slugify(value);
        if (!prev.codeManuallyEdited) next.serviceCode = generateServiceCode(value);
      }
      if (key === 'basePrice' && !prev.payoutManuallyEdited) {
        const bp = Number(value);
        next.workerPayout = value !== '' && Number.isFinite(bp) && bp >= 0 ? String(roundMoney(bp * 0.8)) : '';
      }
      if (key === 'pricingType') {
        if (value === 'STARTING_FROM') {
          next.requireConfirmedQuote = true;
        }
        if (value === 'HOURLY' && (!prev.additionalIntervalPrice || Number(prev.additionalIntervalPrice) === 0)) {
          const bp = Number(prev.basePrice);
          if (Number.isFinite(bp) && bp > 0) {
            next.additionalIntervalPrice = String(roundMoney(bp / 2));
          }
        }
      }
      return next;
    });
  };

  const handleUploadImage = async (e, field) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isBanner = field === 'bannerImageUrl';
    isBanner ? setUploadingBanner(true) : setUploadingThumb(true);
    try {
      const url = isBanner ? await uploadBannerImage(file) : await uploadServiceImage(file);
      updateField(field, url);
      showToast('success', `${isBanner ? 'Banner' : 'Thumbnail'} uploaded.`);
    } catch (err) {
      showToast('error', `Image upload failed: ${err.message}`);
    } finally {
      isBanner ? setUploadingBanner(false) : setUploadingThumb(false);
    }
  };

  const addTask = (type) => {
    const val = (type === 'included' ? newIncludedTask : newExcludedTask).trim();
    if (!val) return;
    const key = type === 'included' ? 'includedTasks' : 'excludedTasks';
    setForm((prev) => ({
      ...prev,
      [key]: prev[key].includes(val) ? prev[key] : [...prev[key], val],
    }));
    if (type === 'included') setNewIncludedTask('');
    else setNewExcludedTask('');
  };

  const removeTask = (type, idx) => {
    const key = type === 'included' ? 'includedTasks' : 'excludedTasks';
    setForm((prev) => ({
      ...prev,
      [key]: prev[key].filter((_, i) => i !== idx),
    }));
  };

  const toggleSkill = (skill) => {
    const trimmed = String(skill || '').trim();
    if (!trimmed) return;
    setForm((prev) => ({
      ...prev,
      eligibleSkills: prev.eligibleSkills.includes(trimmed)
        ? prev.eligibleSkills.filter((s) => s !== trimmed)
        : [...prev.eligibleSkills, trimmed],
    }));
  };

  const toggleApprovedWorker = (workerId) => {
    setForm((prev) => ({
      ...prev,
      approvedWorkerIds: prev.approvedWorkerIds.includes(workerId)
        ? prev.approvedWorkerIds.filter((id) => id !== workerId)
        : [...prev.approvedWorkerIds, workerId],
    }));
  };

  const handleDecideWorkerEligibility = async (workerId, decision) => {
    if (!form.serviceId) return;
    try {
      await decideWorkerEligibility(form.serviceId, workerId, { approvalStatus: decision });
      const refreshed = await getServiceById(form.serviceId);
      setForm(mapServiceToWizardState(refreshed));
      showToast('success', `Worker eligibility marked ${decision}.`);
    } catch (err) {
      showToast('error', `Failed to update eligibility: ${err.message}`);
    }
  };

  const togglePincode = (pin) => {
    const clean = String(pin || '').replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) return;
    setForm((prev) => ({
      ...prev,
      allPincodesEnabled: false,
      availablePincodes: prev.availablePincodes.includes(clean)
        ? prev.availablePincodes.filter((p) => p !== clean)
        : [...prev.availablePincodes, clean],
    }));
  };

  const handleAddManualPincode = async () => {
    const clean = manualPincodeInput.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setFormError('Enter a valid 6-digit pincode.');
      return;
    }
    setLookingUpPin(true);
    try {
      await lookupPincodeLocation(clean);
    } catch {} finally {
      setLookingUpPin(false);
    }
    if (!form.availablePincodes.includes(clean)) {
      setForm((prev) => ({
        ...prev,
        allPincodesEnabled: false,
        availablePincodes: [...prev.availablePincodes, clean],
      }));
    }
    setManualPincodeInput('');
    setFormError('');
  };

  const handleNextStep = () => {
    const err = validateWizardStep(wizardStep, form);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError('');
    setWizardStep((s) => Math.min(5, s + 1));
  };

  const handleSubmitWizard = async (intent) => {
    const stepsToValidate = intent === 'DRAFT' ? [1] : [1, 2, 3, 4];
    for (const st of stepsToValidate) {
      const err = validateWizardStep(st, form);
      if (err) {
        setWizardStep(st);
        setFormError(err);
        return;
      }
    }
    if (intent === 'PUBLISH' && !String(form.imageUrl || '').trim()) {
      setWizardStep(1);
      setFormError('Service thumbnail image URL is required before publishing.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    setVersionConflict(false);
    try {
      const payload = buildServiceUpsertPayload(form, intent);
      let saved;
      if (form.serviceId) {
        saved = await updateService(form.serviceId, payload);
        if (intent === 'PUBLISH') {
          saved = await publishService(form.serviceId, { isFeatured: payload.isFeatured, displayOrder: payload.displayOrder });
        }
      } else {
        saved = await createService(payload);
      }
      setWizardOpen(false);
      await loadServices();
      if (onRefresh) onRefresh();
      showToast(
        'success',
        intent === 'DRAFT'
          ? `Saved "${saved?.name || form.name}" as draft.`
          : `Published "${saved?.name || form.name}" (v${saved?.pricingVersion || 1}).`
      );
    } catch (err) {
      if (/409|modified by another admin|optimistic/i.test(err.message)) {
        setVersionConflict(true);
      }
      setFormError(err.message || 'Failed to save service.');
    } finally {
      setSubmitting(false);
    }
  };

  const reloadLatestOnConflict = async () => {
    if (!form.serviceId) return;
    try {
      const latest = await getServiceById(form.serviceId);
      setForm(mapServiceToWizardState(latest));
      setVersionConflict(false);
      setFormError('');
      showToast('success', 'Reloaded latest service version from server.');
    } catch (err) {
      showToast('error', err.message);
    }
  };

  // Quick Pricing Modal handlers
  const openPricingModal = (svc) => {
    setPricingModalSvc(svc);
    const bp = svc.basePrice ?? svc.startingPrice ?? 0;
    setPricingForm({
      pricingType: svc.pricingType || 'FIXED',
      basePrice: String(bp),
      mrp: svc.mrp !== null && svc.mrp !== undefined ? String(svc.mrp) : '',
      minDurationMinutes: String(svc.minDurationMinutes ?? svc.estimatedMinutes ?? 60),
      maxDurationMinutes: String(svc.maxDurationMinutes ?? 240),
      additionalIntervalMinutes: String(svc.additionalIntervalMinutes ?? 30),
      additionalIntervalPrice: String(svc.additionalIntervalPrice ?? 0),
      gstPercentage: String(svc.gstPercentage ?? 18),
      workerPayout: String(svc.workerPayout ?? roundMoney(Number(bp) * 0.8)),
      requireConfirmedQuote: svc.pricingType === 'STARTING_FROM' ? true : Boolean(svc.requireConfirmedQuote),
      expectedVersion: svc.version ?? 0,
    });
  };

  const handleSaveQuickPricing = async (e) => {
    e.preventDefault();
    if (!pricingModalSvc) return;
    const validationError = validateWizardStep(2, pricingForm);
    if (validationError) {
      showToast('error', validationError);
      return;
    }
    setSavingPricing(true);
    try {
      const updated = await updateServicePricing(pricingModalSvc.serviceId, {
        pricingType: pricingForm.pricingType,
        basePrice: roundMoney(pricingForm.basePrice),
        mrp: pricingForm.mrp !== '' ? roundMoney(pricingForm.mrp) : null,
        minDurationMinutes: Number(pricingForm.minDurationMinutes),
        maxDurationMinutes: pricingForm.pricingType === 'HOURLY' ? Number(pricingForm.maxDurationMinutes) : Number(pricingForm.minDurationMinutes),
        additionalIntervalMinutes: pricingForm.pricingType === 'HOURLY' ? Number(pricingForm.additionalIntervalMinutes) : 30,
        ...(pricingForm.pricingType === 'HOURLY' ? { durationIntervalMinutes: Number(pricingForm.additionalIntervalMinutes) } : {}),
        additionalIntervalPrice: roundMoney(pricingForm.additionalIntervalPrice || 0),
        gstPercentage: pricingForm.gstPercentage !== '' ? roundMoney(pricingForm.gstPercentage) : 0,
        workerPayout: roundMoney(pricingForm.workerPayout),
        requireConfirmedQuote: pricingForm.pricingType === 'STARTING_FROM' ? true : Boolean(pricingForm.requireConfirmedQuote),
        expectedVersion: pricingForm.expectedVersion,
      });
      setPricingModalSvc(null);
      await loadServices();
      if (onRefresh) onRefresh();
      showToast('success', `Pricing updated for "${updated.name}" (v${updated.pricingVersion}). Existing bookings unaffected.`);
    } catch (err) {
      showToast('error', `Pricing update failed: ${err.message}`);
    } finally {
      setSavingPricing(false);
    }
  };

  const handleQuickToggleStatus = async (svc) => {
    try {
      if (svc.status === 'DRAFT') {
        await publishService(svc.serviceId, { isFeatured: svc.isFeatured, displayOrder: svc.displayOrder });
        showToast('success', `"${svc.name}" published.`);
      } else {
        await toggleServiceStatus(svc.serviceId, !svc.isActive);
        showToast('success', `"${svc.name}" ${!svc.isActive ? 'activated' : 'deactivated'}.`);
      }
      await loadServices();
      if (onRefresh) onRefresh();
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteService(deleteTarget.serviceId);
      showToast('success', `"${deleteTarget.name}" deactivated & archived cleanly. Historical bookings preserved.`);
      setDeleteTarget(null);
      await loadServices();
      if (onRefresh) onRefresh();
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const pricingPreview = useMemo(() => calculatePricingPreview(form), [form]);
  const quickPricingPreview = useMemo(() => calculatePricingPreview(pricingForm), [pricingForm]);

  const filteredWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    return workersList.filter((w) => {
      if (!q) return true;
      const name = String(w.fullName || w.name || '').toLowerCase();
      const phone = String(w.phoneNumber || '').toLowerCase();
      const pins = String(w.workingPincodes || '').toLowerCase();
      return name.includes(q) || phone.includes(q) || pins.includes(q);
    });
  }, [workersList, workerSearch]);

  const skillOptions = useMemo(() => {
    return Array.from(new Set([...DEFAULT_SKILLS, ...(form.eligibleSkills || [])]));
  }, [form.eligibleSkills]);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Header Bar */}
      <div className="border-b border-slate-200 bg-white px-6 py-5">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Service Management</h1>
              <span className="text-xs font-medium text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                Services-Only Catalog
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              Single source of truth for pricing versions, booking rules, worker eligibility, and pincode availability.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadServices}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={openCreateWizard}
              disabled={loading || !!loadError || !hasLoaded}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#124ED1] rounded-md transition-colors disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Add Service
            </button>
          </div>
        </div>
      </div>

      {/* Inline Notification */}
      {toast && (
        <div className="max-w-7xl mx-auto px-6 pt-4">
          <div
            role="alert"
            className={`flex items-center justify-between px-4 py-2.5 text-sm rounded-md border ${
              toast.type === 'error'
                ? 'bg-red-50 text-red-800 border-red-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {toast.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {toast.text}
            </span>
            <button type="button" onClick={() => setToast(null)} className="text-current opacity-70 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Filter & Summary Strip */}
      <div className="max-w-7xl mx-auto px-6 py-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            {['ALL', 'PUBLISHED', 'DRAFT', 'ARCHIVED'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
                  statusFilter === st
                    ? 'bg-[#155EEF] text-white border-[#155EEF]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st === 'ALL' ? `All (${showCount(stats.total)})` : st === 'PUBLISHED' ? `Published (${showCount(stats.published)})` : st === 'DRAFT' ? `Drafts (${showCount(stats.draft)})` : `Archived (${showCount(stats.archived)})`}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setFeaturedOnly((v) => !v)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md border ${
                featuredOnly
                  ? 'bg-blue-50 text-[#155EEF] border-blue-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${featuredOnly ? 'fill-[#155EEF]' : ''}`} />
              Featured ({showCount(stats.featured)})
            </button>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search service name, code or slug..."
              className={`${inputCls} pl-9`}
            />
          </div>
        </div>

        {loadError && (
          <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Could not load services</p>
                <p className="break-words">{loadError}</p>
                <p className="mt-1">{hasLoaded || items.length > 0 ? 'Showing last loaded catalog. Refresh before making changes.' : 'The service count is unavailable until the API responds.'}</p>
              </div>
            </div>
            <button type="button" onClick={loadServices} disabled={loading} className="rounded-md border border-red-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-50">
              Retry
            </button>
          </div>
        )}

        {/* Clean Structured Catalog Table */}
        <div className="mt-4 border border-slate-200 rounded-md overflow-x-auto bg-white">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4">Pricing & Split</th>
                <th className="py-3 px-4">Duration & Booking</th>
                <th className="py-3 px-4">Coverage & Workers</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    Loading service catalog...
                  </td>
                </tr>
              ) : loadError && visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">Catalog unavailable. Retry the request above.</td>
                </tr>
              ) : visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    {items.length === 0
                      ? 'No services exist in the catalog. Use Add Service to create your first service.'
                      : 'No services match the current filters.'}
                  </td>
                </tr>
              ) : (
                visibleItems.map((svc) => {
                  const base = roundMoney(svc.basePrice ?? svc.startingPrice ?? 0);
                  const payout = roundMoney(svc.workerPayout ?? base * 0.8);
                  const commission = roundMoney(svc.platformCommission ?? Math.max(0, base - payout));
                  const pendingReqs = Array.isArray(svc.workerEligibilities)
                    ? svc.workerEligibilities.filter((e) => e.approvalStatus === 'PENDING').length
                    : 0;
                  const approvedWorkersCount = Array.isArray(svc.approvedWorkerIds) ? svc.approvedWorkerIds.length : 0;
                  const pinCount = Array.isArray(svc.availablePincodes) ? svc.availablePincodes.length : 0;

                  return (
                    <tr key={svc.serviceId} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 align-top">
                        <div className="flex items-start gap-3">
                          {svc.imageUrl ? (
                            <img
                              src={svc.imageUrl}
                              alt={svc.name}
                              className="w-11 h-11 rounded border border-slate-200 object-cover shrink-0 bg-slate-50"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 text-slate-400">
                              <ImageIcon className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-slate-900">{svc.name}</span>
                              {svc.isFeatured && (
                                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" title="Featured on Customer Home" />
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500 font-mono">
                              <span>{svc.serviceCode || 'NO-CODE'}</span>
                              <span className="text-slate-300">·</span>
                              <span className="truncate max-w-[180px]">/{svc.slug}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{formatInr(base)}</span>
                          {svc.mrp && Number(svc.mrp) > base && (
                            <span className="text-xs text-slate-400 line-through">{formatInr(svc.mrp)}</span>
                          )}
                          <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            v{svc.pricingVersion || 1}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {svc.pricingType || 'FIXED'} · GST {svc.gstPercentage ?? 0}%
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Partner {formatInr(payout)} · Fee {formatInr(commission)}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top text-xs text-slate-600">
                        <div className="flex items-center gap-1 font-medium text-slate-800">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {svc.pricingType === 'HOURLY'
                            ? `${svc.minDurationMinutes || svc.estimatedMinutes || 60}–${svc.maxDurationMinutes || 240} min`
                            : `${svc.minDurationMinutes || svc.estimatedMinutes || 60} min`}
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {svc.instantBookingEnabled !== false && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-blue-50 text-[#155EEF] border border-blue-200 rounded">
                              Instant
                            </span>
                          )}
                          {svc.scheduledBookingEnabled !== false && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded">
                              Scheduled
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top text-xs text-slate-600">
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          {svc.allPincodesEnabled === false ? `${pinCount} pincodes` : 'All serviceable'}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          <span>{approvedWorkersCount} approved</span>
                          {pendingReqs > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 rounded">
                              {pendingReqs} pending
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <StatusPill status={svc.status} isActive={svc.isActive} />
                        <div className="text-[11px] text-slate-400 mt-1">Order #{svc.displayOrder ?? 0}</div>
                      </td>

                      <td className="py-3.5 px-4 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditWizard(svc)}
                            disabled={loading || !!loadError || !hasLoaded}
                            className="p-1.5 text-slate-600 hover:text-[#155EEF] hover:bg-blue-50 rounded border border-transparent hover:border-blue-200"
                            title="Edit 5-Step Service Wizard"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openPricingModal(svc)}
                            disabled={loading || !!loadError || !hasLoaded}
                            className="p-1.5 text-slate-600 hover:text-[#155EEF] hover:bg-blue-50 rounded border border-transparent hover:border-blue-200"
                            title="Atomic Pricing Update"
                          >
                            <DollarSign className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickToggleStatus(svc)}
                            disabled={loading || !!loadError || !hasLoaded}
                            className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded border border-transparent hover:border-emerald-200"
                            title={svc.status === 'DRAFT' ? 'Publish Service' : svc.isActive ? 'Deactivate Service' : 'Activate Service'}
                          >
                            <Power className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(svc)}
                            disabled={loading || !!loadError || !hasLoaded}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded border border-transparent hover:border-red-200"
                            title="Archive Service"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* FIVE-STEP WIZARD MODAL */}
      {wizardOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-md w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Wizard Top Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {form.serviceId ? `Edit Service · ${form.name || 'Untitled'}` : 'Create New Service'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Step {wizardStep} of 5 — {WIZARD_STEPS[wizardStep - 1].title}
                  {form.serviceId ? ` · Pricing v${form.pricingVersion}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100"
                aria-label="Close wizard"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 5-Step Progress Bar */}
            <nav aria-label="Service setup steps" className="px-6 py-3 border-b border-slate-200 bg-slate-50/70">
              <ol className="grid grid-cols-5 gap-2">
                {WIZARD_STEPS.map((st) => {
                  const isActive = st.id === wizardStep;
                  const isDone = st.id < wizardStep;
                  return (
                    <li key={st.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (st.id <= wizardStep || !validateWizardStep(wizardStep, form)) {
                            setFormError('');
                            setWizardStep(st.id);
                          }
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded border transition-colors ${
                          isActive
                            ? 'bg-white border-[#155EEF] text-slate-900'
                            : isDone
                              ? 'bg-white border-emerald-200 text-slate-700'
                              : 'bg-transparent border-transparent text-slate-500 hover:bg-white hover:border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <span
                            className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[11px] shrink-0 ${
                              isActive
                                ? 'bg-[#155EEF] text-white'
                                : isDone
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {isDone ? <Check className="w-3 h-3" /> : st.id}
                          </span>
                          <span className="truncate">{st.title}</span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            {/* Conflict or Validation Alert */}
            {(formError || versionConflict) && (
              <div className="mx-6 mt-4 px-4 py-2.5 text-sm bg-red-50 border border-red-200 text-red-800 rounded-md flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {formError}
                </span>
                {versionConflict && (
                  <button
                    type="button"
                    onClick={reloadLatestOnConflict}
                    className="px-3 py-1 text-xs font-semibold bg-white border border-red-300 text-red-700 rounded hover:bg-red-50 shrink-0"
                  >
                    Reload Latest Version
                  </button>
                )}
              </div>
            )}

            {/* Wizard Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 bg-white">
              {/* STEP 1 — SERVICE DETAILS */}
              {wizardStep === 1 && (
                <div className="space-y-5 max-w-4xl">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="md:col-span-1">
                      <label htmlFor="svc-name" className={labelCls}>
                        Service Name *
                      </label>
                      <input
                        id="svc-name"
                        type="text"
                        value={form.name}
                        onChange={(e) => updateField('name', e.target.value)}
                        placeholder="e.g. Deep Bathroom Cleaning"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label htmlFor="svc-code" className={labelCls}>
                        Unique Service Code
                      </label>
                      <input
                        id="svc-code"
                        type="text"
                        value={form.serviceCode}
                        onChange={(e) => {
                          setForm((p) => ({ ...p, codeManuallyEdited: true, serviceCode: normalizeCode(e.target.value, p.name) }));
                        }}
                        placeholder="SVC-BATH-101"
                        className={`${inputCls} font-mono uppercase`}
                      />
                    </div>
                    <div>
                      <label htmlFor="svc-slug" className={labelCls}>
                        URL Slug
                      </label>
                      <input
                        id="svc-slug"
                        type="text"
                        value={form.slug}
                        onChange={(e) => {
                          setForm((p) => ({ ...p, slugManuallyEdited: true, slug: slugify(e.target.value) }));
                        }}
                        placeholder="deep-bathroom-cleaning"
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="svc-short-desc" className={labelCls}>
                      Short Description
                    </label>
                    <input
                      id="svc-short-desc"
                      type="text"
                      maxLength={255}
                      value={form.shortDescription}
                      onChange={(e) => updateField('shortDescription', e.target.value)}
                      placeholder="Concise summary displayed on customer home cards"
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label htmlFor="svc-full-desc" className={labelCls}>
                      Full Description
                    </label>
                    <textarea
                      id="svc-full-desc"
                      rows={3}
                      value={form.description}
                      onChange={(e) => updateField('description', e.target.value)}
                      placeholder="Complete overview of the service workflow, standards, and safety protocols..."
                      className={inputCls}
                    />
                  </div>

                  {/* Media Upload Row */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="border border-slate-200 rounded-md p-3.5">
                      <label htmlFor="svc-thumb" className={labelCls}>
                        Service Thumbnail Image URL
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="svc-thumb"
                          type="url"
                          value={form.imageUrl}
                          onChange={(e) => updateField('imageUrl', e.target.value)}
                          placeholder="https://..."
                          className={inputCls}
                        />
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md cursor-pointer hover:bg-slate-100 shrink-0">
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingThumb ? '...' : 'Upload'}
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadImage(e, 'imageUrl')} />
                        </label>
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-md p-3.5">
                      <label htmlFor="svc-banner" className={labelCls}>
                        Optional Banner Image URL
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="svc-banner"
                          type="url"
                          value={form.bannerImageUrl}
                          onChange={(e) => updateField('bannerImageUrl', e.target.value)}
                          placeholder="https://..."
                          className={inputCls}
                        />
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md cursor-pointer hover:bg-slate-100 shrink-0">
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingBanner ? '...' : 'Upload'}
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadImage(e, 'bannerImageUrl')} />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Included & Excluded Tasks */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="border border-slate-200 rounded-md p-3.5">
                      <div className="text-xs font-semibold text-slate-800 mb-2">Included Tasks ({form.includedTasks.length})</div>
                      <div className="flex gap-2 mb-2.5">
                        <input
                          type="text"
                          value={newIncludedTask}
                          onChange={(e) => setNewIncludedTask(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addTask('included');
                            }
                          }}
                          placeholder="Add included task..."
                          className={inputCls}
                        />
                        <button
                          type="button"
                          onClick={() => addTask('included')}
                          className="px-3 py-2 text-xs font-semibold text-white bg-[#155EEF] rounded-md hover:bg-[#124ED1] shrink-0"
                        >
                          Add
                        </button>
                      </div>
                      <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                        {form.includedTasks.map((task, idx) => (
                          <li key={idx} className="flex items-center justify-between gap-2 text-xs text-slate-700 px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50/50">
                            <span>{task}</span>
                            <button type="button" onClick={() => removeTask('included', idx)} className="text-slate-400 hover:text-red-600">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="border border-slate-200 rounded-md p-3.5">
                      <div className="text-xs font-semibold text-slate-800 mb-2">Excluded Tasks ({form.excludedTasks.length})</div>
                      <div className="flex gap-2 mb-2.5">
                        <input
                          type="text"
                          value={newExcludedTask}
                          onChange={(e) => setNewExcludedTask(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addTask('excluded');
                            }
                          }}
                          placeholder="Add excluded item..."
                          className={inputCls}
                        />
                        <button
                          type="button"
                          onClick={() => addTask('excluded')}
                          className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 shrink-0"
                        >
                          Add
                        </button>
                      </div>
                      <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                        {form.excludedTasks.map((task, idx) => (
                          <li key={idx} className="flex items-center justify-between gap-2 text-xs text-slate-700 px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50/50">
                            <span>{task}</span>
                            <button type="button" onClick={() => removeTask('excluded', idx)} className="text-slate-400 hover:text-red-600">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2 — PRICING AND DURATION */}
              {wizardStep === 2 && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 space-y-5">
                    <div>
                      <span className={labelCls}>Pricing Model *</span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {PRICING_TYPE_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => updateField('pricingType', opt.value)}
                            className={`text-left p-3 rounded-md border transition-colors ${
                              form.pricingType === opt.value
                                ? 'border-[#155EEF] bg-blue-50/50'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="text-sm font-semibold text-slate-900">{opt.label}</div>
                            <div className="text-xs text-slate-500 mt-0.5">{opt.hint}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="svc-base-price" className={labelCls}>
                          {form.pricingType === 'HOURLY'
                            ? 'Minimum Block Base Price (₹) *'
                            : form.pricingType === 'STARTING_FROM'
                              ? 'Starting Base Price (₹) *'
                              : 'Fixed Base Price (₹) *'}
                        </label>
                        <input
                          id="svc-base-price"
                          type="number"
                          min="0"
                          step="1"
                          value={form.basePrice}
                          onChange={(e) => updateField('basePrice', e.target.value)}
                          placeholder="499"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label htmlFor="svc-mrp" className={labelCls}>
                          Optional MRP (₹)
                        </label>
                        <input
                          id="svc-mrp"
                          type="number"
                          min="0"
                          step="1"
                          value={form.mrp}
                          onChange={(e) => updateField('mrp', e.target.value)}
                          placeholder="699"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label htmlFor="svc-gst" className={labelCls}>
                          Applicable GST (%)
                        </label>
                        <input
                          id="svc-gst"
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={form.gstPercentage}
                          onChange={(e) => updateField('gstPercentage', e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="svc-min-dur" className={labelCls}>
                          {form.pricingType === 'HOURLY' ? 'Minimum Duration (minutes) *' : 'Service Duration (minutes) *'}
                        </label>
                        <input
                          id="svc-min-dur"
                          type="number"
                          min="1"
                          step="1"
                          value={form.minDurationMinutes}
                          onChange={(e) => updateField('minDurationMinutes', e.target.value)}
                          className={inputCls}
                        />
                      </div>

                      {form.pricingType === 'HOURLY' && (
                        <div>
                          <label htmlFor="svc-max-dur" className={labelCls}>
                            Maximum Duration (minutes) *
                          </label>
                          <input
                            id="svc-max-dur"
                            type="number"
                            min={form.minDurationMinutes || 1}
                            step="1"
                            value={form.maxDurationMinutes}
                            onChange={(e) => updateField('maxDurationMinutes', e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      )}
                    </div>

                    {/* HOURLY-ONLY Interval Extension Inputs */}
                    {form.pricingType === 'HOURLY' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 border border-slate-200 rounded-md bg-slate-50/50">
                        <div>
                          <label htmlFor="svc-int-mins" className={labelCls}>
                            Additional Duration Interval (minutes)
                          </label>
                          <input
                            id="svc-int-mins"
                            type="number"
                            min="1"
                            step="1"
                            value={form.additionalIntervalMinutes}
                            onChange={(e) => updateField('additionalIntervalMinutes', e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label htmlFor="svc-int-price" className={labelCls}>
                            Additional Interval Price (₹)
                          </label>
                          <input
                            id="svc-int-price"
                            type="number"
                            min="0"
                            step="1"
                            value={form.additionalIntervalPrice}
                            onChange={(e) => updateField('additionalIntervalPrice', e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>
                    )}

                    {/* STARTING_FROM Confirmation Rule */}
                    {form.pricingType === 'STARTING_FROM' && (
                      <div className="p-3.5 border border-blue-200 bg-blue-50/40 rounded-md flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-semibold text-slate-900">Final Confirmed Quote Required Before Checkout</div>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Customers viewing Starting From pricing must acknowledge/confirm a final inspected quote before placing a binding booking.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={true}
                          readOnly
                          className="mt-1 h-4 w-4 accent-[#155EEF]"
                          aria-label="Require confirmed quote"
                        />
                      </div>
                    )}

                    {/* Worker Payout & Calculated Platform Commission */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="svc-worker-payout" className={labelCls}>
                          Worker Payout (₹)
                        </label>
                        <input
                          id="svc-worker-payout"
                          type="number"
                          min="0"
                          step="1"
                          value={form.workerPayout}
                          onChange={(e) => {
                            setForm((p) => ({ ...p, payoutManuallyEdited: true, workerPayout: e.target.value }));
                          }}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Calculated Platform Commission</label>
                        <div className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-800 font-semibold flex items-center justify-between">
                          <span>{formatInr(pricingPreview.platformCommission)}</span>
                          <span className="text-xs font-normal text-slate-500">{pricingPreview.commissionPct}%</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Live Pricing Preview */}
                  <div className="border border-slate-200 rounded-md p-4 bg-slate-50/40 h-fit">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                      Live Backend Pricing Preview
                    </div>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between text-slate-600">
                        <span>Base Price ({form.pricingType})</span>
                        <span className="font-medium text-slate-900">{formatInr(pricingPreview.basePrice)}</span>
                      </div>
                      {pricingPreview.mrp && (
                        <div className="flex justify-between text-slate-500 text-xs">
                          <span>MRP / Savings</span>
                          <span>
                            <span className="line-through mr-1">{formatInr(pricingPreview.mrp)}</span>
                            <span className="text-emerald-700 font-semibold">({pricingPreview.discountPct}% off)</span>
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-600">
                        <span>GST ({pricingPreview.gstPercentage}%)</span>
                        <span className="font-medium text-slate-900">{formatInr(pricingPreview.taxAmount)}</span>
                      </div>
                      <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                        <span>Customer Total</span>
                        <span className="text-[#155EEF]">{formatInr(pricingPreview.customerTotal)}</span>
                      </div>
                      {form.pricingType === 'HOURLY' && (
                        <div className="text-xs text-slate-600 pt-1">
                          +{pricingPreview.intervalMins} min extension: {formatInr(pricingPreview.intervalPrice)} → Total {formatInr(pricingPreview.oneExtensionTotal)}
                        </div>
                      )}
                      <div className="pt-3 mt-2 border-t border-slate-200 space-y-1 text-xs">
                        <div className="flex justify-between text-slate-600">
                          <span>Partner Payout</span>
                          <span className="font-semibold text-emerald-700">{formatInr(pricingPreview.workerPayout)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>Platform Commission</span>
                          <span className="font-semibold text-slate-800">{formatInr(pricingPreview.platformCommission)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3 — BOOKING CONFIGURATION */}
              {wizardStep === 3 && (
                <div className="space-y-5 max-w-3xl">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="flex items-start justify-between p-4 border border-slate-200 rounded-md cursor-pointer hover:bg-slate-50/50">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">Instant Booking</div>
                        <div className="text-xs text-slate-500 mt-0.5">Dispatch nearby online workers immediately.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={form.instantBookingEnabled}
                        onChange={(e) => updateField('instantBookingEnabled', e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#155EEF]"
                      />
                    </label>

                    <label className="flex items-start justify-between p-4 border border-slate-200 rounded-md cursor-pointer hover:bg-slate-50/50">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">Scheduled Booking</div>
                        <div className="text-xs text-slate-500 mt-0.5">Allow customers to pick date & time slots.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={form.scheduledBookingEnabled}
                        onChange={(e) => updateField('scheduledBookingEnabled', e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#155EEF]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label htmlFor="svc-adv-days" className={labelCls}>
                        Advance Booking Window (days)
                      </label>
                      <input
                        id="svc-adv-days"
                        type="number"
                        min="1"
                        max="90"
                        value={form.advanceBookingDays}
                        onChange={(e) => updateField('advanceBookingDays', e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label htmlFor="svc-min-notice" className={labelCls}>
                        Minimum Notice (minutes)
                      </label>
                      <input
                        id="svc-min-notice"
                        type="number"
                        min="0"
                        step="15"
                        value={form.minNoticeMinutes}
                        onChange={(e) => updateField('minNoticeMinutes', e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label htmlFor="svc-buffer-mins" className={labelCls}>
                        Buffer Duration Between Jobs (min)
                      </label>
                      <input
                        id="svc-buffer-mins"
                        type="number"
                        min="0"
                        step="5"
                        value={form.bufferDurationMinutes}
                        onChange={(e) => updateField('bufferDurationMinutes', e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="svc-cancel-policy" className={labelCls}>
                      Cancellation Policy *
                    </label>
                    <textarea
                      id="svc-cancel-policy"
                      rows={3}
                      value={form.cancellationPolicy}
                      onChange={(e) => updateField('cancellationPolicy', e.target.value)}
                      className={inputCls}
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {CANCELLATION_PRESETS.map((preset, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => updateField('cancellationPolicy', preset)}
                          className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded hover:bg-slate-100"
                        >
                          Use preset {i + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 4 — WORKER AND AVAILABILITY */}
              {wizardStep === 4 && (
                <div className="space-y-6">
                  {/* Eligible Worker Skills */}
                  <div className="border border-slate-200 rounded-md p-4">
                    <div className="text-xs font-semibold text-slate-800 mb-2">Eligible Worker Skills</div>
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {skillOptions.map((skill) => {
                        const selected = form.eligibleSkills.includes(skill);
                        return (
                          <button
                            key={skill}
                            type="button"
                            onClick={() => toggleSkill(skill)}
                            className={`px-2.5 py-1 text-xs rounded border transition-colors ${
                              selected
                                ? 'bg-[#155EEF] text-white border-[#155EEF]'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {skill}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2 max-w-md">
                      <input
                        type="text"
                        value={newSkillInput}
                        onChange={(e) => setNewSkillInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            toggleSkill(newSkillInput);
                            setNewSkillInput('');
                          }
                        }}
                        placeholder="Add custom required skill..."
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          toggleSkill(newSkillInput);
                          setNewSkillInput('');
                        }}
                        className="px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                      >
                        Add Skill
                      </button>
                    </div>
                  </div>

                  {/* Approved Worker Assignments & Pending Requests */}
                  <div className="border border-slate-200 rounded-md p-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                      <div>
                        <div className="text-xs font-semibold text-slate-800">
                          Approved Worker Assignments ({form.approvedWorkerIds.length} selected)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Workers approved here receive instant & scheduled dispatches for this service.
                        </div>
                      </div>
                      <input
                        type="text"
                        value={workerSearch}
                        onChange={(e) => setWorkerSearch(e.target.value)}
                        placeholder="Filter partners by name or pincode..."
                        className={`${inputCls} sm:w-64`}
                      />
                    </div>

                    {Array.isArray(form.workerEligibilities) &&
                      form.workerEligibilities.some((e) => e.approvalStatus === 'PENDING') && (
                        <div className="mb-3 p-3 bg-amber-50/70 border border-amber-200 rounded-md">
                          <div className="text-xs font-semibold text-amber-900 mb-2">Pending Worker Approval Requests</div>
                          <div className="space-y-1.5">
                            {form.workerEligibilities
                              .filter((e) => e.approvalStatus === 'PENDING')
                              .map((req) => (
                                <div key={req.workerId} className="flex items-center justify-between text-xs bg-white px-3 py-2 border border-amber-200 rounded">
                                  <div>
                                    <span className="font-semibold text-slate-900">{req.workerName || req.fullName || 'Partner'}</span>
                                    {req.workingPincodes && <span className="text-slate-500 ml-2">Pins: {req.workingPincodes}</span>}
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleDecideWorkerEligibility(req.workerId, 'APPROVED')}
                                      className="px-2.5 py-1 bg-[#155EEF] text-white font-semibold rounded"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDecideWorkerEligibility(req.workerId, 'REJECTED')}
                                      className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 font-semibold rounded"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                      {filteredWorkers.length === 0 ? (
                        <div className="text-xs text-slate-500 py-3 col-span-full">No partners loaded yet.</div>
                      ) : (
                        filteredWorkers.map((w) => {
                          const wId = w.workerId || w.id;
                          const checked = form.approvedWorkerIds.includes(wId);
                          return (
                            <label
                              key={wId}
                              className={`flex items-center justify-between gap-2 p-2.5 text-xs border rounded cursor-pointer ${
                                checked ? 'border-[#155EEF] bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">{w.fullName || w.user?.fullName || w.name || 'Partner'}</div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {w.kycStatus || (w.isVerified ? 'VERIFIED' : 'PENDING')} {w.workingPincodes ? `· ${w.workingPincodes}` : '· No PINs'}
                                </div>
                              </div>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleApprovedWorker(wId)}
                                className="h-4 w-4 accent-[#155EEF] shrink-0"
                              />
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Execution Rules & Gender Preference */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="svc-gender" className={labelCls}>
                        Optional Gender Preference
                      </label>
                      <select
                        id="svc-gender"
                        value={form.genderPreference}
                        onChange={(e) => updateField('genderPreference', e.target.value)}
                        className={inputCls}
                      >
                        {GENDER_PREFERENCES.map((g) => (
                          <option key={g.value} value={g.value}>
                            {g.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="svc-equipment" className={labelCls}>
                        Equipment Requirements
                      </label>
                      <input
                        id="svc-equipment"
                        type="text"
                        value={form.equipmentRequirements}
                        onChange={(e) => updateField('equipmentRequirements', e.target.value)}
                        placeholder="e.g. Multimeter, vacuum kit, PPE gloves"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="flex items-center justify-between p-3.5 border border-slate-200 rounded-md cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">Require Completion Photo</div>
                        <div className="text-[11px] text-slate-500">Partner must upload proof before completing job.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={form.requireCompletionPhoto}
                        onChange={(e) => updateField('requireCompletionPhoto', e.target.checked)}
                        className="h-4 w-4 accent-[#155EEF]"
                      />
                    </label>
                    <label className="flex items-center justify-between p-3.5 border border-slate-200 rounded-md cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">Require Service Start PIN</div>
                        <div className="text-[11px] text-slate-500">Verify 4-digit customer PIN before starting work.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={form.requireStartPin}
                        onChange={(e) => updateField('requireStartPin', e.target.checked)}
                        className="h-4 w-4 accent-[#155EEF]"
                      />
                    </label>
                  </div>

                  {/* State, City and Pincode Availability */}
                  <div className="border border-slate-200 rounded-md p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-800">State, City & Pincode Availability</div>
                        <div className="text-[11px] text-slate-500">Control exact serviceability for customer home & checkout.</div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => updateField('allPincodesEnabled', true)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded border ${
                            form.allPincodesEnabled
                              ? 'bg-[#155EEF] text-white border-[#155EEF]'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          All Serviceable Pincodes
                        </button>
                        <button
                          type="button"
                          onClick={() => updateField('allPincodesEnabled', false)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded border ${
                            !form.allPincodesEnabled
                              ? 'bg-[#155EEF] text-white border-[#155EEF]'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          Specific Pincodes ({form.availablePincodes.length})
                        </button>
                      </div>
                    </div>

                    {!form.allPincodesEnabled && (
                      <div className="space-y-3 pt-2 border-t border-slate-200">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <select
                            aria-label="Filter by State"
                            value={selectedStateId}
                            onChange={(e) => {
                              setSelectedStateId(e.target.value);
                              setSelectedCityId('');
                            }}
                            className={inputCls}
                          >
                            <option value="">All States</option>
                            {states.map((s) => (
                              <option key={s.stateId || s.id} value={s.stateId || s.id}>
                                {s.stateName || s.name}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="Filter by City"
                            value={selectedCityId}
                            onChange={(e) => setSelectedCityId(e.target.value)}
                            disabled={!selectedStateId}
                            className={inputCls}
                          >
                            <option value="">All Cities</option>
                            {cities.map((c) => (
                              <option key={c.cityId || c.id} value={c.cityId || c.id}>
                                {c.cityName || c.name}
                              </option>
                            ))}
                          </select>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              maxLength={6}
                              value={manualPincodeInput}
                              onChange={(e) => setManualPincodeInput(e.target.value.replace(/\D/g, ''))}
                              placeholder="Enter 6-digit pincode"
                              className={inputCls}
                            />
                            <button
                              type="button"
                              onClick={handleAddManualPincode}
                              disabled={lookingUpPin}
                              className="px-3 py-2 text-xs font-semibold text-white bg-[#155EEF] rounded-md shrink-0"
                            >
                              {lookingUpPin ? '...' : 'Add'}
                            </button>
                          </div>
                        </div>

                        {areaPincodes.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-slate-50/50 border border-slate-200 rounded">
                            {areaPincodes.map((ap) => {
                              const pin = ap.pincode || ap.code;
                              if (!pin) return null;
                              const active = form.availablePincodes.includes(pin);
                              return (
                                <button
                                  key={pin}
                                  type="button"
                                  onClick={() => togglePincode(pin)}
                                  className={`px-2 py-1 text-xs font-mono rounded border ${
                                    active
                                      ? 'bg-[#155EEF] text-white border-[#155EEF]'
                                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {pin} {ap.cityName ? `(${ap.cityName})` : ''}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1.5">
                          {form.availablePincodes.map((pin) => (
                            <span
                              key={pin}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono bg-blue-50 text-[#155EEF] border border-blue-200 rounded"
                            >
                              {pin}
                              <button type="button" onClick={() => togglePincode(pin)}>
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 5 — REVIEW AND PUBLISH */}
              {wizardStep === 5 && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Customer-Facing Preview */}
                    <div className="border border-slate-200 rounded-md p-4 bg-white">
                      <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#155EEF]">
                          <Eye className="w-3.5 h-3.5" />
                          Customer App Preview
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">/{form.slug || 'service-slug'}</span>
                      </div>
                      <div className="flex gap-3.5">
                        {form.imageUrl ? (
                          <img src={form.imageUrl} alt={form.name} className="w-20 h-20 rounded border border-slate-200 object-cover shrink-0" />
                        ) : (
                          <div className="w-20 h-20 rounded border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                            <ImageIcon className="w-6 h-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-slate-900 text-base">{form.name || 'Service Name'}</div>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                            {form.shortDescription || form.description || 'Service description'}
                          </p>
                          <div className="flex items-baseline gap-2 mt-2">
                            <span className="text-base font-bold text-slate-900">
                              {form.pricingType === 'STARTING_FROM' ? 'Starts at ' : ''}
                              {formatInr(pricingPreview.basePrice)}
                            </span>
                            {pricingPreview.mrp && (
                              <span className="text-xs text-slate-400 line-through">{formatInr(pricingPreview.mrp)}</span>
                            )}
                            <span className="text-xs text-slate-500">
                              +{pricingPreview.gstPercentage}% GST ({formatInr(pricingPreview.customerTotal)} incl. GST)
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {pricingPreview.minDur} min
                            {form.pricingType === 'HOURLY' ? ` (up to ${pricingPreview.maxDur} min)` : ''}
                            {' · '}
                            {[
                              form.instantBookingEnabled && 'Instant Booking',
                              form.scheduledBookingEnabled && 'Scheduled Slot',
                            ]
                              .filter(Boolean)
                              .join(' & ')}
                          </div>
                        </div>
                      </div>
                      {form.pricingType === 'STARTING_FROM' && (
                        <div className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded">
                          Requires customer quote confirmation before booking confirmation.
                        </div>
                      )}
                      {form.includedTasks.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
                          <span className="font-semibold text-slate-800">Included: </span>
                          {form.includedTasks.slice(0, 3).join(' · ')}
                        </div>
                      )}
                    </div>

                    {/* Worker-Facing Preview */}
                    <div className="border border-slate-200 rounded-md p-4 bg-white">
                      <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#155EEF]" />
                          Worker Dispatch Card Preview
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">{form.serviceCode || 'SVC-CODE'}</span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <div>
                          <div className="font-bold text-slate-900">{form.name || 'Service Name'}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            Duration: {pricingPreview.minDur} min · Buffer: {form.bufferDurationMinutes} min · Gender: {form.genderPreference}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] text-slate-500">Your Payout</div>
                          <div className="text-base font-bold text-emerald-700">{formatInr(pricingPreview.workerPayout)}</div>
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                        <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                          <span className="text-slate-500">Start PIN:</span>{' '}
                          <span className="font-semibold text-slate-800">{form.requireStartPin ? 'Required' : 'Optional'}</span>
                        </div>
                        <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                          <span className="text-slate-500">Completion Photo:</span>{' '}
                          <span className="font-semibold text-slate-800">{form.requireCompletionPhoto ? 'Mandatory' : 'Optional'}</span>
                        </div>
                      </div>
                      {form.equipmentRequirements && (
                        <div className="mt-2.5 text-xs text-slate-600">
                          <span className="font-semibold text-slate-800">Equipment: </span>
                          {form.equipmentRequirements}
                        </div>
                      )}
                      <div className="mt-2.5 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">Coverage: </span>
                        {form.allPincodesEnabled
                          ? 'All serviceable pincodes'
                          : `${form.availablePincodes.length} selected pincodes (${form.availablePincodes.slice(0, 4).join(', ')})`}
                        {' · '}
                        {form.approvedWorkerIds.length} approved partner(s)
                      </div>
                    </div>
                  </div>

                  {/* Publishing Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 border border-slate-200 rounded-md">
                    <label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                      <span className="font-semibold text-slate-800">Active Visibility</span>
                      <input
                        type="checkbox"
                        checked={form.isActive}
                        onChange={(e) => updateField('isActive', e.target.checked)}
                        className="h-4 w-4 accent-[#155EEF]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                      <span className="font-semibold text-slate-800">Featured on Home</span>
                      <input
                        type="checkbox"
                        checked={form.isFeatured}
                        onChange={(e) => updateField('isFeatured', e.target.checked)}
                        className="h-4 w-4 accent-[#155EEF]"
                      />
                    </label>
                    <div>
                      <label htmlFor="svc-display-order" className={labelCls}>
                        Display Order
                      </label>
                      <input
                        id="svc-display-order"
                        type="number"
                        value={form.displayOrder}
                        onChange={(e) => updateField('displayOrder', e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Wizard Footer Navigation */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  wizardStep === 1 ? setWizardOpen(false) : setWizardStep((s) => s - 1);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                <ChevronLeft className="w-4 h-4" />
                {wizardStep === 1 ? 'Cancel' : 'Back'}
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmitWizard('DRAFT')}
                  className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save Draft'}
                </button>

                {wizardStep < 5 ? (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#124ED1] rounded-md"
                  >
                    Next Step
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSubmitWizard('PUBLISH')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#124ED1] rounded-md disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {submitting ? 'Publishing...' : 'Publish Service'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ATOMIC QUICK PRICING MODAL */}
      {pricingModalSvc && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveQuickPricing}
            className="bg-white border border-slate-200 rounded-md w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Atomic Pricing Update · {pricingModalSvc.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Current version v{pricingModalSvc.pricingVersion || 1}. Updates price, GST, worker payout & invalidates Redis atomically.
                </p>
              </div>
              <button type="button" onClick={() => setPricingModalSvc(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Pricing Type</label>
                  <select
                    value={pricingForm.pricingType}
                    onChange={(e) => setPricingForm((p) => ({ ...p, pricingType: e.target.value }))}
                    className={inputCls}
                  >
                    {PRICING_TYPE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Base Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={pricingForm.basePrice}
                    onChange={(e) => setPricingForm((p) => ({ ...p, basePrice: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Optional MRP (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={pricingForm.mrp}
                    onChange={(e) => setPricingForm((p) => ({ ...p, mrp: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>GST (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={pricingForm.gstPercentage}
                    onChange={(e) => setPricingForm((p) => ({ ...p, gstPercentage: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Min Duration (min)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={pricingForm.minDurationMinutes}
                    onChange={(e) => setPricingForm((p) => ({ ...p, minDurationMinutes: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Worker Payout (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={pricingForm.workerPayout}
                    onChange={(e) => setPricingForm((p) => ({ ...p, workerPayout: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              </div>
              {pricingForm.pricingType === 'HOURLY' && (
                <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded">
                  <div>
                    <label className={labelCls}>Max Dur (min)</label>
                    <input
                      type="number"
                      min={pricingForm.minDurationMinutes || 1}
                      step="1"
                      value={pricingForm.maxDurationMinutes}
                      onChange={(e) => setPricingForm((p) => ({ ...p, maxDurationMinutes: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Interval (min)</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={pricingForm.additionalIntervalMinutes}
                      onChange={(e) => setPricingForm((p) => ({ ...p, additionalIntervalMinutes: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Interval Rate (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={pricingForm.additionalIntervalPrice}
                      onChange={(e) => setPricingForm((p) => ({ ...p, additionalIntervalPrice: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded p-3 flex justify-between">
                <span>Customer Total: <strong>{formatInr(quickPricingPreview.customerTotal)}</strong></span>
                <span>Commission: <strong>{formatInr(quickPricingPreview.platformCommission)}</strong></span>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPricingModalSvc(null)}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPricing}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#124ED1] rounded-md disabled:opacity-50"
              >
                {savingPricing ? 'Updating...' : 'Update Pricing Version'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ARCHIVE CONFIRMATION */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-md w-full max-w-md p-5">
            <h3 className="text-base font-bold text-slate-900">Archive Service?</h3>
            <p className="text-sm text-slate-600 mt-1.5">
              Deactivating and archiving <strong>{deleteTarget.name}</strong> hides it from new customer bookings while preserving all historical bookings and worker payouts.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
              >
                Archive Service
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Module07Services;
