// The canonical admin endpoint returns the entire catalog without query parameters.
// Also accept explicit Spring Page / HomeEase page envelopes; never treat malformed
// responses (including HTML from an incorrect proxy) as an empty catalog.
export function normalizeServiceCatalog(response) {
  const items = Array.isArray(response)
    ? response
    : Array.isArray(response?.items)
      ? response.items
      : Array.isArray(response?.content) ? response.content : null;
  if (!items || items.some((item) =>
    !item || typeof item.serviceId !== 'string' || !item.serviceId.trim() ||
    typeof item.name !== 'string')) {
    throw new Error('Unexpected service catalog response. Check the admin API connection.');
  }
  return items;
}

export async function fetchCompleteServiceCatalog(fetchServices) {
  const first = await fetchServices();
  const items = normalizeServiceCatalog(first);
  if (Array.isArray(first) || first.totalPages == null) return items;
  const { totalPages } = first;
  if (!Number.isInteger(totalPages) || totalPages < 0 || (first.page ?? first.number ?? 0) !== 0) {
    throw new Error('Invalid service catalog pagination.');
  }
  const all = [...items];
  if (totalPages > 1) {
    const size = first.size ?? items.length;
    if (!Number.isInteger(size) || size <= 0) throw new Error('Invalid service catalog page size.');
    for (let page = 1; page < totalPages; page += 1) {
      const next = await fetchServices({ page, size, paginated: true });
      if (Array.isArray(next) || (next?.page ?? next?.number) !== page ||
          next.totalPages !== totalPages) {
        throw new Error('Service catalog changed while loading. Please refresh.');
      }
      all.push(...normalizeServiceCatalog(next));
    }
  }
  const total = first.totalItems ?? first.totalElements;
  if ((total != null && total !== all.length) ||
      new Set(all.map((item) => item.serviceId)).size !== all.length) {
    throw new Error('Incomplete service catalog response. Please refresh.');
  }
  return all;
}

export const serviceCatalogStatus = (service) =>
  String(service.status || (service.isActive === false ? 'ARCHIVED' : 'PUBLISHED')).toUpperCase();

const isPublished = (service) =>
  serviceCatalogStatus(service) === 'PUBLISHED' && service.isActive !== false;

export function serviceCatalogStats(items) {
  return {
    total: items.length,
    published: items.filter(isPublished).length,
    draft: items.filter((service) => serviceCatalogStatus(service) === 'DRAFT').length,
    archived: items.filter((service) => serviceCatalogStatus(service) === 'ARCHIVED').length,
    featured: items.filter((service) => service.isFeatured === true).length,
  };
}

export function filterServiceCatalog(items, { search = '', status = 'ALL', featured = false } = {}) {
  const query = search.trim().toLowerCase();
  return items.filter((service) => {
    if (featured && service.isFeatured !== true) return false;
    if (status === 'PUBLISHED' && !isPublished(service)) return false;
    if (status !== 'ALL' && status !== 'PUBLISHED' && serviceCatalogStatus(service) !== status) return false;
    return !query || [service.name, service.serviceCode, service.slug, service.description]
      .some((value) => String(value ?? '').toLowerCase().includes(query));
  });
}
