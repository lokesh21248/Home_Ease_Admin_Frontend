import React, { useState, useEffect, useCallback } from 'react';
import {
  Wrench, Plus, Search, RefreshCw, Edit3, Power, Trash2,
  Star, Clock, CheckCircle2, AlertCircle, Upload, Image as ImageIcon,
  X, ChevronLeft, ChevronRight, ShieldCheck, Layers, ArrowUpDown
} from 'lucide-react';
import {
  getServices,
  getServiceById,
  createService,
  updateService,
  toggleServiceStatus,
  deleteService,
  getCatalogMigrationAudit,
  uploadServiceImage,
  uploadBannerImage,
} from '../api/adminApi';

const PRICING_TYPES = [
  { value: 'FIXED', label: 'Fixed Price' },
  { value: 'STARTING_FROM', label: 'Starting From' },
  { value: 'HOURLY', label: 'Hourly Rate' },
];

const ALL_BOOKING_TYPES = [
  { value: 'INSTANT', label: 'Instant Booking' },
  { value: 'SCHEDULED', label: 'Scheduled Slot' },
];

const slugify = (text) => {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-+|-+$)/g, '')
    .slice(0, 150);
};

const emptyFormState = (nextOrder = 0) => ({
  serviceId: null,
  name: '',
  slug: '',
  slugManuallyEdited: false,
  shortDescription: '',
  description: '',
  imageUrl: '',
  bannerImageUrl: '',
  basePrice: '',
  pricingType: 'FIXED',
  estimatedMinutes: '60',
  bookingTypes: ['INSTANT', 'SCHEDULED'],
  cancellationPolicy: 'Free cancellation up to 2 hours before scheduled slot.',
  isActive: true,
  isFeatured: false,
  displayOrder: String(nextOrder),
});

export const Module07Services = ({ services: initialServices = [], onRefresh }) => {
  const [items, setItems] = useState(initialServices);
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState(null);
  const [toast, setToast] = useState(null);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | ACTIVE | INACTIVE
  const [featuredFilter, setFeaturedFilter] = useState('ALL'); // ALL | FEATURED | STANDARD
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(12);
  const [totalItems, setTotalItems] = useState(initialServices.length);
  const [totalPages, setTotalPages] = useState(1);

  // Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyFormState(0));
  const [formError, setFormError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [busyRowId, setBusyRowId] = useState(null);

  // Migration Audit Drawer
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditRows, setAuditRows] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchPagedServices = useCallback(async (targetPage = page) => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const params = {
        paginated: true,
        page: targetPage,
        size: pageSize,
      };
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (statusFilter === 'ACTIVE') params.active = true;
      if (statusFilter === 'INACTIVE') params.active = false;
      if (featuredFilter === 'FEATURED') params.featured = true;
      if (featuredFilter === 'STANDARD') params.featured = false;

      const res = await getServices(params);
      if (res && Array.isArray(res.items)) {
        setItems(res.items);
        setTotalItems(res.totalItems ?? res.items.length);
        setTotalPages(Math.max(1, res.totalPages ?? 1));
      } else if (Array.isArray(res)) {
        setItems(res);
        setTotalItems(res.length);
        setTotalPages(1);
      }
    } catch (err) {
      setErrorBanner(err.message || 'Failed to load services from backend.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, searchQuery, statusFilter, featuredFilter]);

  useEffect(() => {
    fetchPagedServices(page);
  }, [fetchPagedServices, page]);

  const loadAudit = async () => {
    setAuditLoading(true);
    try {
      const data = await getCatalogMigrationAudit();
      setAuditRows(Array.isArray(data) ? data : []);
    } catch (err) {
      showToast(err.message || 'Could not load migration audit log.', 'error');
    } finally {
      setAuditLoading(false);
    }
  };

  const openCreateModal = () => {
    setForm(emptyFormState(totalItems + 1));
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = async (svc) => {
    const id = svc.serviceId || svc.id;
    setFormError(null);
    setModalOpen(true);
    try {
      const fresh = await getServiceById(id);
      const source = fresh || svc;
      setForm({
        serviceId: source.serviceId || id,
        name: source.name || '',
        slug: source.slug || slugify(source.name),
        slugManuallyEdited: true,
        shortDescription: source.shortDescription || source.subtitle || '',
        description: source.description || '',
        imageUrl: source.imageUrl || '',
        bannerImageUrl: source.bannerImageUrl || source.bannerImage || '',
        basePrice: source.basePrice !== undefined && source.basePrice !== null
          ? String(source.basePrice)
          : String(source.startingPrice ?? ''),
        pricingType: source.pricingType || 'FIXED',
        estimatedMinutes: String(source.estimatedMinutes ?? 60),
        bookingTypes: Array.isArray(source.bookingTypes) && source.bookingTypes.length > 0
          ? source.bookingTypes
          : ['INSTANT', 'SCHEDULED'],
        cancellationPolicy: source.cancellationPolicy || 'Free cancellation up to 2 hours before scheduled slot.',
        isActive: source.isActive !== false,
        isFeatured: Boolean(source.isFeatured),
        displayOrder: String(source.displayOrder ?? 0),
      });
    } catch (err) {
      setFormError(err.message || 'Failed to load service details for editing.');
    }
  };

  const handleFieldChange = (field, value) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'name' && !prev.slugManuallyEdited) {
        next.slug = slugify(value);
      }
      if (field === 'slug') {
        next.slugManuallyEdited = true;
      }
      return next;
    });
  };

  const handleBookingTypeToggle = (typeValue) => {
    setForm((prev) => {
      const exists = prev.bookingTypes.includes(typeValue);
      const nextTypes = exists
        ? prev.bookingTypes.filter((t) => t !== typeValue)
        : [...prev.bookingTypes, typeValue];
      return { ...prev, bookingTypes: nextTypes };
    });
  };

  const handleUploadImage = async (file, targetField) => {
    if (!file) return;
    if (targetField === 'imageUrl') setUploadingImage(true);
    else setUploadingBanner(true);
    setFormError(null);
    try {
      const url = targetField === 'imageUrl'
        ? await uploadServiceImage(file)
        : await uploadBannerImage(file);
      if (!url) throw new Error('Image upload returned an empty URL.');
      setForm((prev) => ({ ...prev, [targetField]: url }));
      showToast('Image uploaded to storage.');
    } catch (err) {
      setFormError(err.message || 'Image upload failed.');
    } finally {
      if (targetField === 'imageUrl') setUploadingImage(false);
      else setUploadingBanner(false);
    }
  };

  const validateForm = () => {
    if (!form.name.trim()) return 'Service Name is required.';
    if (!form.slug.trim()) return 'Service Slug is required.';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())) {
      return 'Slug may only contain lowercase letters, numbers, and single hyphens.';
    }
    if (!form.imageUrl.trim()) return 'Service Image URL is required (upload an image or provide a URL).';
    const priceNum = Number(form.basePrice);
    if (form.basePrice === '' || Number.isNaN(priceNum) || priceNum < 0) {
      return 'Base Price must be a valid non-negative number.';
    }
    const minsNum = Number(form.estimatedMinutes);
    if (!Number.isInteger(minsNum) || minsNum < 1) {
      return 'Estimated Duration must be a whole number of at least 1 minute.';
    }
    if (!Array.isArray(form.bookingTypes) || form.bookingTypes.length === 0) {
      return 'Select at least one available booking type (Instant or Scheduled).';
    }
    const orderNum = Number(form.displayOrder);
    if (Number.isNaN(orderNum) || orderNum < 0) {
      return 'Display Order must be 0 or greater.';
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;

    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsSaving(true);
    setFormError(null);

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim().toLowerCase(),
      shortDescription: form.shortDescription.trim() || null,
      description: form.description.trim() || null,
      imageUrl: form.imageUrl.trim(),
      bannerImageUrl: form.bannerImageUrl.trim() || null,
      basePrice: Number(Number(form.basePrice).toFixed(2)),
      pricingType: form.pricingType || 'FIXED',
      estimatedMinutes: parseInt(form.estimatedMinutes, 10),
      bookingTypes: form.bookingTypes,
      cancellationPolicy: form.cancellationPolicy.trim() || null,
      isActive: Boolean(form.isActive),
      isFeatured: Boolean(form.isFeatured),
      displayOrder: parseInt(form.displayOrder || '0', 10),
    };

    try {
      if (form.serviceId) {
        await updateService(form.serviceId, payload);
        showToast(`"${payload.name}" updated and default pricing synced.`);
      } else {
        await createService(payload);
        showToast(`"${payload.name}" created and ready for bookings.`);
      }
      setModalOpen(false);
      await fetchPagedServices(form.serviceId ? page : 0);
      if (!form.serviceId) setPage(0);
      if (onRefresh) onRefresh();
    } catch (err) {
      setFormError(err.message || 'Server rejected the service save request.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async (svc) => {
    const id = svc.serviceId || svc.id;
    const targetActive = !Boolean(svc.isActive);
    setBusyRowId(id);
    try {
      await toggleServiceStatus(id, targetActive);
      showToast(`"${svc.name}" ${targetActive ? 'activated' : 'deactivated'}.`);
      await fetchPagedServices(page);
      if (onRefresh) onRefresh();
    } catch (err) {
      showToast(err.message || 'Could not update status.', 'error');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleDeactivate = async (svc) => {
    const id = svc.serviceId || svc.id;
    setBusyRowId(id);
    try {
      const res = await deleteService(id);
      showToast(res?.message || `"${svc.name}" deactivated safely.`);
      await fetchPagedServices(page);
      if (onRefresh) onRefresh();
    } catch (err) {
      showToast(err.message || 'Failed to deactivate service.', 'error');
    } finally {
      setBusyRowId(null);
    }
  };

  const activeCount = items.filter((i) => i.isActive !== false).length;
  const featuredCount = items.filter((i) => Boolean(i.isFeatured)).length;

  return (
    <div className="space-y-6">
      {/* Toast Feedback */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium ${
            toast.type === 'error'
              ? 'bg-red-50 text-red-800 border-red-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#155EEF] text-white flex items-center justify-center shadow-xs">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Manage Services</h1>
              <p className="text-sm text-slate-500">
                Single canonical services catalog for Customer, Worker, and Booking checkout (Services-Only Architecture)
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setAuditOpen((v) => !v);
              if (!auditOpen) loadAudit();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-sm font-medium"
          >
            <Layers className="w-4 h-4 text-[#155EEF]" />
            <span>Migration Audit</span>
          </button>

          <button
            type="button"
            onClick={() => fetchPagedServices(page)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-sm font-medium disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#155EEF] hover:bg-[#114FCC] text-white text-sm font-semibold shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Service</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Catalog Services</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{totalItems}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Active on Page</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{activeCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Featured Services</p>
          <p className="text-2xl font-bold text-[#155EEF] mt-1">{featuredCount}</p>
        </div>
      </div>

      {/* Optional Migration Audit Panel */}
      {auditOpen && (
        <div className="bg-white rounded-2xl border border-blue-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#155EEF]" />
                Flyway V28 Catalog Migration & Legacy Sub-Service Audit
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Historical bookings and multi-variant legacy services are preserved intact; services with multiple sub-services are flagged here for explicit admin split review.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAuditOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {auditLoading ? (
            <p className="text-sm text-slate-500">Loading audit entries...</p>
          ) : auditRows.length === 0 ? (
            <p className="text-sm text-slate-500">No migration audit records found.</p>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
              {auditRows.map((row) => (
                <div key={row.auditId} className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                  <div>
                    <span className="inline-block px-2 py-0.5 rounded bg-blue-50 text-[#155EEF] font-semibold mr-2">
                      {row.actionTaken}
                    </span>
                    <span className="text-slate-700">{row.details}</span>
                  </div>
                  <span className="text-slate-400 font-mono text-[11px]">{row.canonicalServiceId}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setPage(0);
              setSearchQuery(e.target.value);
            }}
            placeholder="Search bookable services by name, slug, or description..."
            className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-[#155EEF]/20 focus:border-[#155EEF]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(0);
              setStatusFilter(e.target.value);
            }}
            className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-700"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>

          <select
            value={featuredFilter}
            onChange={(e) => {
              setPage(0);
              setFeaturedFilter(e.target.value);
            }}
            className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-700"
          >
            <option value="ALL">All Placements</option>
            <option value="FEATURED">Featured Only</option>
            <option value="STANDARD">Standard Only</option>
          </select>

          <select
            value={pageSize}
            onChange={(e) => {
              setPage(0);
              setPageSize(Number(e.target.value));
            }}
            className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-700"
          >
            <option value={12}>12 / page</option>
            <option value={24}>24 / page</option>
            <option value={50}>50 / page</option>
          </select>
        </div>
      </div>

      {/* Error State */}
      {errorBanner && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 flex items-center justify-between text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchPagedServices(page)}
            className="px-3 py-1 rounded-lg bg-red-100 hover:bg-red-200 font-medium"
          >
            Retry
          </button>
        </div>
      )}

      {/* Services Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-4">Service</th>
                <th className="py-3.5 px-4">Price</th>
                <th className="py-3.5 px-4">Duration</th>
                <th className="py-3.5 px-4">Booking Types</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Featured</th>
                <th className="py-3.5 px-4">
                  <span className="inline-flex items-center gap-1">
                    <ArrowUpDown className="w-3.5 h-3.5" /> Order
                  </span>
                </th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    Loading bookable services...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    No bookable services match the current filters.
                  </td>
                </tr>
              ) : (
                items.map((svc) => {
                  const id = svc.serviceId || svc.id;
                  const active = svc.isActive !== false;
                  const basePrice = Number(svc.basePrice ?? svc.startingPrice ?? 0);
                  const mins = Number(svc.estimatedMinutes ?? 60);
                  const bookingTypes = Array.isArray(svc.bookingTypes)
                    ? svc.bookingTypes
                    : String(svc.bookingTypes || 'INSTANT,SCHEDULED').split(',').filter(Boolean);
                  const isBusy = busyRowId === id;

                  return (
                    <tr key={id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          {svc.imageUrl ? (
                            <img
                              src={svc.imageUrl}
                              alt={svc.name}
                              className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                              <ImageIcon className="w-5 h-5 text-slate-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{svc.name}</p>
                            <p className="text-xs text-slate-500 font-mono truncate">/{svc.slug || id}</p>
                            {svc.shortDescription && (
                              <p className="text-xs text-slate-500 truncate max-w-xs">{svc.shortDescription}</p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {svc.pricingType === 'STARTING_FROM' ? 'From ' : ''}₹{basePrice.toFixed(0)}
                          {svc.pricingType === 'HOURLY' ? '/hr' : ''}
                        </div>
                        <span className="text-[11px] text-slate-500">{svc.pricingType || 'FIXED'}</span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {mins} mins
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1">
                          {bookingTypes.map((t) => (
                            <span
                              key={t}
                              className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-50 text-[#155EEF] border border-blue-100"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            active
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {active ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {svc.isFeatured ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-xs font-medium">
                            <Star className="w-3 h-3 fill-amber-500 text-amber-500" /> Featured
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Standard</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap font-mono text-slate-600">
                        #{svc.displayOrder ?? 0}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(svc)}
                            disabled={isBusy}
                            title="Edit service"
                            className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-[#155EEF]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleStatus(svc)}
                            disabled={isBusy}
                            title={active ? 'Deactivate service' : 'Activate service'}
                            className={`p-2 rounded-lg border ${
                              active
                                ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            <Power className="w-4 h-4" />
                          </button>

                          {active && (
                            <button
                              type="button"
                              onClick={() => handleDeactivate(svc)}
                              disabled={isBusy}
                              title="Archive / Safe Deactivate"
                              className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between text-sm text-slate-600">
          <span>
            Showing page <strong>{page + 1}</strong> of <strong>{totalPages}</strong> ({totalItems} services)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" /> Prev
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Service Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {form.serviceId ? 'Edit Bookable Service' : 'Add New Bookable Service'}
                </h2>
                <p className="text-xs text-slate-500">
                  Updates synchronize pricing and duration across Customer, Worker, and booking pricing atomically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isSaving && setModalOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {formError && (
                <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3.5 text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Name & Slug */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    1. Service Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => handleFieldChange('name', e.target.value)}
                    placeholder="e.g., Fan Installation"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-[#155EEF]/20 focus:border-[#155EEF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    URL Slug (Unique) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => handleFieldChange('slug', e.target.value)}
                    placeholder="e.g., fan-installation"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm font-mono focus:ring-2 focus:ring-[#155EEF]/20 focus:border-[#155EEF]"
                  />
                </div>
              </div>

              {/* Short Description & Full Description */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  3. Short Description
                </label>
                <input
                  type="text"
                  maxLength={255}
                  value={form.shortDescription}
                  onChange={(e) => handleFieldChange('shortDescription', e.target.value)}
                  placeholder="One-line highlight shown on service cards"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  2. Description
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => handleFieldChange('description', e.target.value)}
                  placeholder="Detailed scope of work, included checks, and warranty details..."
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm"
                />
              </div>

              {/* Service Image & Banner Image */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      4. Service Image <span className="text-red-500">*</span>
                    </label>
                    <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#155EEF] cursor-pointer hover:bg-blue-50">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImage ? 'Uploading...' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingImage}
                        className="hidden"
                        onChange={(e) => handleUploadImage(e.target.files?.[0], 'imageUrl')}
                      />
                    </label>
                  </div>
                  <input
                    type="url"
                    required
                    value={form.imageUrl}
                    onChange={(e) => handleFieldChange('imageUrl', e.target.value)}
                    placeholder="https://... or upload via storage"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                  {form.imageUrl && (
                    <img
                      src={form.imageUrl}
                      alt="Service preview"
                      className="w-full h-28 object-cover rounded-lg border border-slate-200 bg-white"
                    />
                  )}
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      5. Banner Image (Optional)
                    </label>
                    <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#155EEF] cursor-pointer hover:bg-blue-50">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingBanner ? 'Uploading...' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingBanner}
                        className="hidden"
                        onChange={(e) => handleUploadImage(e.target.files?.[0], 'bannerImageUrl')}
                      />
                    </label>
                  </div>
                  <input
                    type="url"
                    value={form.bannerImageUrl}
                    onChange={(e) => handleFieldChange('bannerImageUrl', e.target.value)}
                    placeholder="Optional wide banner image URL"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                  {form.bannerImageUrl && (
                    <img
                      src={form.bannerImageUrl}
                      alt="Banner preview"
                      className="w-full h-28 object-cover rounded-lg border border-slate-200 bg-white"
                    />
                  )}
                </div>
              </div>

              {/* Price, Pricing Type, Duration, Order */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    6. Base Price (₹) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.basePrice}
                    onChange={(e) => handleFieldChange('basePrice', e.target.value)}
                    placeholder="249"
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    7. Pricing Type
                  </label>
                  <select
                    value={form.pricingType}
                    onChange={(e) => handleFieldChange('pricingType', e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
                  >
                    {PRICING_TYPES.map((pt) => (
                      <option key={pt.value} value={pt.value}>{pt.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    8. Duration (mins) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={form.estimatedMinutes}
                    onChange={(e) => handleFieldChange('estimatedMinutes', e.target.value)}
                    placeholder="45"
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    12. Display Order
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.displayOrder}
                    onChange={(e) => handleFieldChange('displayOrder', e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
                  />
                </div>
              </div>

              {/* Booking Types & Toggles */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                <div className="p-3.5 rounded-xl border border-slate-200 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    9. Available Booking Types <span className="text-red-500">*</span>
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {ALL_BOOKING_TYPES.map((bt) => {
                      const checked = form.bookingTypes.includes(bt.value);
                      return (
                        <label key={bt.value} className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleBookingTypeToggle(bt.value)}
                            className="rounded border-slate-300 text-[#155EEF] focus:ring-[#155EEF]"
                          />
                          <span>{bt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-around gap-4">
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) => handleFieldChange('isActive', e.target.checked)}
                      className="rounded border-slate-300 text-[#155EEF] focus:ring-[#155EEF]"
                    />
                    <span>10. Active</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isFeatured}
                      onChange={(e) => handleFieldChange('isFeatured', e.target.checked)}
                      className="rounded border-slate-300 text-[#155EEF] focus:ring-[#155EEF]"
                    />
                    <span>11. Featured</span>
                  </label>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || uploadingImage || uploadingBanner}
                  className="px-5 py-2.5 rounded-xl bg-[#155EEF] hover:bg-[#114FCC] disabled:opacity-50 text-white text-sm font-semibold shadow-xs transition-colors"
                >
                  {isSaving
                    ? 'Saving...'
                    : form.serviceId
                      ? 'Save Service Changes'
                      : 'Create Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
