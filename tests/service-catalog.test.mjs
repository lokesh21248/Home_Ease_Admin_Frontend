import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeServiceCatalog,
  fetchCompleteServiceCatalog,
  filterServiceCatalog,
  serviceCatalogStats,
} from '../src/utils/serviceCatalog.js';
import { DEFAULT_GATEWAY_URL } from '../src/config/gateway.js';

const published = { serviceId: 'p1', name: 'Bathroom cleaning', status: 'PUBLISHED', isActive: true, isFeatured: true, serviceCode: 'CLEAN', slug: 'bathroom-cleaning' };
const draft = { serviceId: 'd1', name: 'Electrical repair', status: 'DRAFT', isActive: false };
const archived = { serviceId: 'a1', name: 'Old service', status: 'ARCHIVED', isActive: false };
const rows = [published, draft, archived];

test('only valid catalog responses may produce an empty list', () => {
  assert.deepEqual(normalizeServiceCatalog([]), []);
  assert.deepEqual(normalizeServiceCatalog({ items: rows }), rows);
  assert.deepEqual(normalizeServiceCatalog({ content: rows }), rows);
  for (const invalid of ['<!doctype html>', null, {}, { error: 'database unavailable' }, { items: [{}] }]) {
    assert.throws(() => normalizeServiceCatalog(invalid), /Unexpected service catalog response/);
  }
});

test('unfiltered endpoint loads every archived, published and draft row', async () => {
  const args = [];
  const all = await fetchCompleteServiceCatalog(async (...params) => {
    args.push(params);
    return rows;
  });
  assert.deepEqual(args, [[]]);
  assert.deepEqual(all, rows);
  assert.deepEqual(serviceCatalogStats(all), { total: 3, published: 1, draft: 1, archived: 1, featured: 1 });
  assert.deepEqual(filterServiceCatalog(all, { status: 'ARCHIVED' }), [archived]);
  assert.deepEqual(filterServiceCatalog(all, { search: 'clean' }), [published]);
  assert.deepEqual(filterServiceCatalog(all, { status: 'DRAFT', featured: true }), []);
  assert.deepEqual(serviceCatalogStats(all), { total: 3, published: 1, draft: 1, archived: 1, featured: 1 });
});

test('loads all pages instead of counting the first page as the entire catalog', async () => {
  const calls = [];
  const all = await fetchCompleteServiceCatalog(async (params) => {
    calls.push(params);
    const page = params?.page ?? 0;
    return { items: [rows[page]], page, size: 1, totalPages: 3, totalItems: 3 };
  });
  assert.deepEqual(all, rows);
  assert.deepEqual(calls, [undefined, { page: 1, size: 1, paginated: true }, { page: 2, size: 1, paginated: true }]);
});

test('failed and partial API responses reject instead of overwriting the catalog with zero', async () => {
  await assert.rejects(fetchCompleteServiceCatalog(async () => { throw new Error('HTTP 503'); }), /HTTP 503/);
  await assert.rejects(fetchCompleteServiceCatalog(async () => ({ items: [published], page: 0, size: 1, totalPages: 1, totalItems: 2 })), /Incomplete service catalog/);
  await assert.rejects(fetchCompleteServiceCatalog(async () => ({ items: [published], page: 0, totalPages: 2, size: 1 })), /changed while loading/);
});

test('gateway configuration, same-origin API fallback, and Vercel rewrites point to the current deployment', async () => {
  const { API_BASE_URL } = await import('../src/api/adminApi.js');
  assert.equal(DEFAULT_GATEWAY_URL, 'https://52-65-234-74.sslip.io');
  assert.equal(API_BASE_URL, DEFAULT_GATEWAY_URL + '/api/v1/admin');
  const { readFile } = await import('node:fs/promises');
  const cfg = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(cfg.rewrites.find((r) => r.source === '/api/:path*').destination, DEFAULT_GATEWAY_URL + '/api/:path*');
  assert.equal(cfg.rewrites.find((r) => r.source === '/upload/:path*').destination, DEFAULT_GATEWAY_URL + '/upload/:path*');
});
