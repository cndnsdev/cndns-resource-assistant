import fs from 'node:fs';

export const DEFAULT_API_BASE_URL = 'https://api.cndns.com';

function compactApi(api) {
  return {
    id: api.id,
    key: `cndns-resource-${api.id}`,
    category: api.category,
    title: api.title,
    description: api.description,
    endpoint: api.endpoint,
    risk: api.risk,
    public: api.public,
    informational: api.informational,
  };
}

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function endpointPath(value) {
  if (!value) return '';
  try {
    if (/^https?:\/\//i.test(value)) {
      return new URL(value).pathname.toLowerCase();
    }
  } catch {
    return '';
  }
  return value.split('?')[0].replace(/\/+$/, '').toLowerCase();
}

function tokenize(query) {
  return normalize(query)
    .split(/[\s,，;；/]+/)
    .filter(Boolean);
}

function scoreApi(api, query) {
  const q = normalize(query);
  if (!q) return 1;
  const tokens = tokenize(query);
  const title = normalize(api.title);
  const category = normalize(api.category);
  const description = normalize(api.description);
  const endpoint = normalize(api.endpoint);
  const paramText = normalize(
    (api.parameters || [])
      .map((parameter) => `${parameter.name} ${parameter.title} ${parameter.description}`)
      .join(' '),
  );
  const haystack = `${api.id} ${title} ${category} ${description} ${endpoint} ${paramText}`;

  if (api.id === q || `cndns-resource-${api.id}` === q) return 1000;
  if (endpoint === q || endpointPath(endpoint) === endpointPath(q)) return 950;
  if (title === q) return 900;
  if (title.includes(q)) return 700;
  if (category === q) return 500;
  if (haystack.includes(q)) return 400;

  let total = 0;
  for (const token of tokens) {
    if (!haystack.includes(token)) return 0;
    if (title.includes(token)) total += 50;
    else if (category.includes(token)) total += 30;
    else if (endpoint.includes(token)) total += 20;
    else if (description.includes(token)) total += 15;
    else total += 5;
  }
  return total;
}

export function loadCatalog(catalogUrl = new URL('../data/api-catalog.json', import.meta.url)) {
  const catalog = JSON.parse(fs.readFileSync(catalogUrl, 'utf8'));
  const byId = new Map(catalog.apis.map((api) => [String(api.id), api]));
  const byEndpoint = new Map();
  for (const api of catalog.apis) {
    if (!api.endpoint) continue;
    const key = api.endpoint.toLowerCase();
    if (!byEndpoint.has(key)) byEndpoint.set(key, []);
    byEndpoint.get(key).push(api);
  }

  function listCategories() {
    return catalog.categories;
  }

  function search(query = '', { category = '', limit = 20 } = {}) {
    const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
    const categoryFilter = normalize(category);
    return catalog.apis
      .filter((api) => !categoryFilter || normalize(api.category).includes(categoryFilter))
      .map((api) => ({ api, score: scoreApi(api, query) }))
      .filter(({ score }) => score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          Number(a.api.informational) - Number(b.api.informational) ||
          Number(a.api.id) - Number(b.api.id),
      )
      .slice(0, safeLimit)
      .map(({ api, score }) => ({ ...compactApi(api), score }));
  }

  function resolveApi(identifier) {
    const raw = String(identifier ?? '').trim();
    if (!raw) throw new Error('api_id_or_endpoint is required');
    const idCandidate = raw.replace(/^cndns-resource-/i, '');
    if (/^\d+$/.test(idCandidate) && byId.has(idCandidate)) {
      return byId.get(idCandidate);
    }

    const lower = raw.toLowerCase();
    const exactEndpoint = byEndpoint.get(lower);
    if (exactEndpoint?.length === 1) return exactEndpoint[0];
    if (exactEndpoint?.length > 1) {
      const ids = exactEndpoint.map((api) => api.id).join(', ');
      throw new Error(
        `Endpoint "${raw}" matches multiple documents (${ids}). Use the numeric api id or cndns-resource-<id>.`,
      );
    }

    const targetPath = endpointPath(raw);
    if (targetPath) {
      const matches = catalog.apis.filter((api) => endpointPath(api.endpoint) === targetPath);
      if (matches.length === 1) return matches[0];
      if (matches.length > 1) {
        const ids = matches.map((api) => api.id).join(', ');
        throw new Error(
          `Endpoint "${raw}" matches multiple documents (${ids}). Use the numeric api id or cndns-resource-<id>.`,
        );
      }
    }

    const byTitle = catalog.apis.filter((api) => normalize(api.title) === lower);
    if (byTitle.length === 1) return byTitle[0];
    if (byTitle.length > 1) {
      const options = byTitle
        .slice(0, 8)
        .map((api) => `${api.id}:${api.category}/${api.title}`)
        .join('; ');
      throw new Error(`Title "${raw}" is ambiguous. Use an api id. Candidates: ${options}`);
    }

    const suggestions = search(raw, { limit: 5 }).map(
      (api) => `${api.id}:${api.category}/${api.title} (${api.endpoint})`,
    );
    throw new Error(
      `API "${raw}" was not found.${suggestions.length ? ` Close matches: ${suggestions.join('; ')}` : ''}`,
    );
  }

  function getApi(identifier) {
    return resolveApi(identifier);
  }

  return {
    metadata: {
      name: catalog.name,
      version: catalog.version,
      generatedAt: catalog.generatedAt,
      source: catalog.source,
      counts: catalog.counts,
      defaultApiBaseUrl: catalog.defaultApiBaseUrl || DEFAULT_API_BASE_URL,
      authentication: catalog.authentication,
    },
    apis: catalog.apis,
    byId,
    listCategories,
    search,
    resolveApi,
    getApi,
    compactApi,
  };
}
