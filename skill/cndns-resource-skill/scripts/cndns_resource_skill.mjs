#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = path.resolve(SCRIPT_DIR, '../references/api-catalog.json');
const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
const RESERVED_AUTH_FIELDS = new Set(['username', 'otime', 'checksum']);

function normalize(value) {
  return String(value ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function endpointPath(value) {
  if (!value) return '';
  try {
    if (/^https?:\/\//i.test(value)) return new URL(value).pathname.toLowerCase();
  } catch {
    return '';
  }
  return value.split('?')[0].replace(/\/+$/, '').toLowerCase();
}

function compact(api) {
  return {
    id: api.id,
    key: api.key,
    category: api.category,
    title: api.title,
    description: api.description,
    endpoint: api.endpoint,
    risk: api.risk,
    public: api.public,
    informational: api.informational,
  };
}

function scoreApi(api, query) {
  const q = normalize(query);
  if (!q) return 1;
  const tokens = q.split(/[\s,，;；/]+/).filter(Boolean);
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
  let score = 0;
  for (const token of tokens) {
    if (!haystack.includes(token)) return 0;
    if (title.includes(token)) score += 50;
    else if (category.includes(token)) score += 30;
    else if (endpoint.includes(token)) score += 20;
    else if (description.includes(token)) score += 15;
    else score += 5;
  }
  return score;
}

function search(query = '', category = '', limit = 20) {
  const categoryFilter = normalize(category);
  const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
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
    .map(({ api, score }) => ({ ...compact(api), score }));
}

function resolveApi(identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) throw new Error('API id or endpoint is required');
  const id = raw.replace(/^cndns-resource-/i, '');
  const byId = catalog.apis.find((api) => api.id === id);
  if (/^\d+$/.test(id) && byId) return byId;

  const exactEndpoint = catalog.apis.filter(
    (api) => api.endpoint && api.endpoint.toLowerCase() === raw.toLowerCase(),
  );
  if (exactEndpoint.length === 1) return exactEndpoint[0];
  if (exactEndpoint.length > 1) {
    throw new Error(
      `Ambiguous endpoint. Use an id: ${exactEndpoint.map((api) => api.id).join(', ')}`,
    );
  }

  const targetPath = endpointPath(raw);
  if (targetPath) {
    const matches = catalog.apis.filter(
      (api) => api.endpoint && endpointPath(api.endpoint) === targetPath,
    );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      throw new Error(`Ambiguous endpoint. Use an id: ${matches.map((api) => api.id).join(', ')}`);
    }
  }

  const byTitle = catalog.apis.filter((api) => normalize(api.title) === normalize(raw));
  if (byTitle.length === 1) return byTitle[0];
  if (byTitle.length > 1) {
    throw new Error(
      `Ambiguous title. Use an id: ${byTitle
        .slice(0, 8)
        .map((api) => `${api.id}:${api.category}/${api.title}`)
        .join('; ')}`,
    );
  }
  const suggestions = search(raw, '', 5).map(
    (api) => `${api.id}:${api.category}/${api.title} (${api.endpoint})`,
  );
  throw new Error(
    `API not found.${suggestions.length ? ` Close matches: ${suggestions.join('; ')}` : ''}`,
  );
}

function md5(value) {
  return crypto.createHash('md5').update(value, 'utf8').digest('hex');
}

function pad(value, width = 2) {
  return String(value).padStart(width, '0');
}

function otime(nowMs = Date.now()) {
  const date = new Date(nowMs + 8 * 60 * 60 * 1000);
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
    pad(date.getUTCMilliseconds(), 3),
  ].join('');
}

function credentialsFromEnv() {
  const username = process.env.CNDNS_RESOURCE_USERNAME?.trim() || '';
  const apiPassword = process.env.CNDNS_RESOURCE_API_PASSWORD || '';
  const email = process.env.CNDNS_RESOURCE_EMAIL?.trim() || '';
  const missing = [];
  if (!username) missing.push('CNDNS_RESOURCE_USERNAME');
  if (!apiPassword) missing.push('CNDNS_RESOURCE_API_PASSWORD');
  if (!email) missing.push('CNDNS_RESOURCE_EMAIL');
  return {
    configured: missing.length === 0,
    missing,
    credentials: missing.length ? null : { username, apiPassword, email },
  };
}

function authParams(credentials) {
  const timestamp = otime();
  return {
    username: credentials.username,
    otime: timestamp,
    checksum: md5(
      `${credentials.username}${md5(credentials.apiPassword)}${timestamp}${credentials.email}`,
    ),
  };
}

function targetUrl(api, baseValue) {
  const base = new URL(baseValue);
  if (!['http:', 'https:'].includes(base.protocol)) {
    throw new Error('CNDNS_RESOURCE_BASE_URL must use http or https');
  }
  if (/^https?:\/\//i.test(api.endpoint)) {
    const absolute = new URL(api.endpoint);
    if (absolute.origin === 'https://api.cndns.com' && base.origin !== absolute.origin) {
      return new URL(`${absolute.pathname}${absolute.search}`, base.origin);
    }
    return absolute;
  }
  return new URL(api.endpoint.replace(/^\/+/, '/'), base.origin);
}

function serialize(value) {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function parseBody(text, contentType) {
  const trimmed = text.trim();
  if (/json/i.test(contentType || '') || /^[\[{]/.test(trimmed)) {
    try {
      return { kind: 'json', value: JSON.parse(trimmed) };
    } catch {
      return { kind: 'text', value: text };
    }
  }
  return { kind: 'text', value: text };
}

async function callApi(api, params, options = {}) {
  if (!api.endpoint) throw new Error('This document is informational and has no endpoint');
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw new Error('params must be a JSON object');
  }
  const values = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    values[key] =
      typeof value !== 'boolean' && typeof value !== 'number' && typeof value !== 'string'
        ? JSON.stringify(value)
        : String(value);
  }
  const suppliedAuthFields = Object.keys(values).filter((key) =>
    RESERVED_AUTH_FIELDS.has(key),
  );
  if (suppliedAuthFields.length) {
    throw new Error(
      `Do not pass ${suppliedAuthFields.join(', ')} in params; auth fields are generated automatically.`,
    );
  }

  const warnings = [];
  const known = new Set((api.parameters || []).map((parameter) => parameter.name));
  const unknown = Object.keys(values).filter((key) => !known.has(key));
  if (unknown.length) warnings.push(`Undocumented parameter(s): ${unknown.join(', ')}`);
  const missing = (api.parameters || [])
    .filter((parameter) => parameter.required && !(parameter.name in values))
    .map((parameter) => parameter.name);
  if (missing.length) warnings.push(`Document marks parameter(s) as required: ${missing.join(', ')}`);

  let authApplied = false;
  if (api.authRequired) {
    const auth = credentialsFromEnv();
    if (!auth.configured) {
      return {
        ok: false,
        status: 'AUTH_REQUIRED',
        api: compact(api),
        missingEnvironmentVariables: auth.missing,
        message:
          'Ask the user for the missing CNDNS API credentials. API password is the API management password, not the website login password. No request was sent.',
      };
    }
    Object.assign(values, authParams(auth.credentials));
    authApplied = true;
  }

  const method = String(options.method || (api.authRequired ? 'POST' : 'GET')).toUpperCase();
  if (!['GET', 'POST'].includes(method)) throw new Error('method must be GET or POST');
  const baseUrl =
    process.env.CNDNS_RESOURCE_BASE_URL ||
    catalog.defaultApiBaseUrl ||
    'https://api.cndns.com';
  const url = targetUrl(api, baseUrl);
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) form.append(key, value);
  const init = {
    method,
    redirect: 'manual',
    headers: {
      accept: 'application/json, text/plain, */*',
      'user-agent': 'cndns-resource-skill/1.0',
    },
  };
  if (method === 'GET') url.search = form.toString();
  else {
    init.headers['content-type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
    init.body = form.toString();
  }

  const timeoutMs = Math.max(1000, Math.min(Number(options.timeoutMs) || 30_000, 120_000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  init.signal = controller.signal;
  const safeRequest = { method, url: `${url.origin}${url.pathname}`, authApplied };
  try {
    let response;
    try {
      response = await fetch(url, init);
    } catch (error) {
      const timedOut = error?.name === 'AbortError';
      return {
        ok: false,
        status: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
        api: compact(api),
        request: safeRequest,
        warnings,
        error: {
          type: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
          message: timedOut ? `No response within ${timeoutMs} ms` : error?.message || String(error),
        },
      };
    }
    const text = await response.text();
    if (response.status >= 300 && response.status < 400) {
      return {
        ok: false,
        status: 'REDIRECT_BLOCKED',
        api: compact(api),
        request: safeRequest,
        httpStatus: response.status,
        error: {
          type: 'REDIRECT_BLOCKED',
          message: 'The endpoint returned a redirect; credentials are not forwarded.',
        },
      };
    }
    const contentType = response.headers.get('content-type') || '';
    const parsed = parseBody(text, contentType);
    const logicalFailure =
      parsed.kind === 'json' &&
      parsed.value &&
      typeof parsed.value === 'object' &&
      String(parsed.value.status || '').toLowerCase() === 'failed';
    const ok = response.ok && !logicalFailure;
    const matchedResultCodes = (api.resultCodes || []).filter(
      (entry) => entry.code && serialize(parsed.value).includes(String(entry.code)),
    );
    const configuredLimit = Number(process.env.CNDNS_RESOURCE_MAX_RESPONSE_CHARS);
    const responseLimit =
      Number.isFinite(configuredLimit) && configuredLimit >= 1000
        ? Math.min(configuredLimit, 2_000_000)
        : 200_000;
    let responseValue = parsed.value;
    let truncated = false;
    if (serialize(responseValue).length > responseLimit) {
      responseValue = text.slice(0, responseLimit);
      truncated = true;
    }
    return {
      ok,
      status: ok ? 'success' : response.ok ? 'api_error' : 'http_error',
      api: compact(api),
      request: safeRequest,
      httpStatus: response.status,
      contentType,
      response: responseValue,
      responseKind: parsed.kind,
      truncated,
      warnings,
      matchedResultCodes,
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseFlags(args) {
  const positionals = [];
  const flags = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--confirmed') flags.confirmed = true;
    else if (arg === '--help' || arg === '-h') flags.help = true;
    else if (/^--(?:category|limit|params|data|method|timeout-ms|base-url)$/.test(arg)) {
      flags[arg.slice(2)] = args[++index];
    } else if (arg === '--param') {
      const pair = args[++index] || '';
      const separator = pair.indexOf('=');
      if (separator < 1) throw new Error('--param expects key=value');
      if (!flags.paramsObject) flags.paramsObject = {};
      flags.paramsObject[pair.slice(0, separator)] = pair.slice(separator + 1);
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

const HELP = `cndns_resource_skill.mjs - standalone CNDNS / Meicheng Open API helper

Commands:
  categories
  search <query> [--category <name>] [--limit <n>]
  show <api-id|endpoint>
  call <api-id|endpoint> [--params '<json>' | --param key=value ...]
       [--method GET|POST] [--confirmed] [--timeout-ms <n>]
  auth-status
  verify

Environment:
  CNDNS_RESOURCE_USERNAME       CNDNS registered/API username
  CNDNS_RESOURCE_API_PASSWORD   API management password (not website login password)
  CNDNS_RESOURCE_EMAIL          Exact email configured on the CNDNS account
  CNDNS_RESOURCE_BASE_URL       Optional override, default https://api.cndns.com
  CNDNS_RESOURCE_MAX_RESPONSE_CHARS  Maximum response characters returned (default 200000)

Exit codes:
  0 success, 1 error, 2 AUTH_REQUIRED, 3 CONFIRMATION_REQUIRED
`;

async function main() {
  const { positionals, flags } = parseFlags(process.argv.slice(2));
  const command = positionals.shift() || (flags.help ? 'help' : '');
  if (!command || command === 'help' || flags.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (flags['base-url']) {
    const parsedBase = new URL(flags['base-url']);
    if (!['http:', 'https:'].includes(parsedBase.protocol)) {
      throw new Error('--base-url must use http or https');
    }
    process.env.CNDNS_RESOURCE_BASE_URL = parsedBase.origin;
  }

  if (command === 'categories') {
    console.log(
      JSON.stringify(
        {
          ok: true,
          source: catalog.source,
          generatedAt: catalog.generatedAt,
          counts: catalog.counts,
          categories: catalog.categories,
        },
        null,
        2,
      ),
    );
    return 0;
  }
  if (command === 'search') {
    const query = positionals.join(' ');
    const results = search(query, flags.category || '', flags.limit || 20);
    console.log(
      JSON.stringify(
        {
          ok: true,
          query,
          category: flags.category || '',
          count: results.length,
          results,
        },
        null,
        2,
      ),
    );
    return 0;
  }
  if (command === 'show') {
    const api = resolveApi(positionals[0]);
    console.log(JSON.stringify({ ok: true, api }, null, 2));
    return 0;
  }
  if (command === 'auth-status') {
    const auth = credentialsFromEnv();
    console.log(
      JSON.stringify(
        {
          ok: true,
          configured: auth.configured,
          missingEnvironmentVariables: auth.missing,
          credentialsPersistedBySkill: false,
        },
        null,
        2,
      ),
    );
    return 0;
  }
  if (command === 'verify') {
    const api = resolveApi('/checkapi.aspx');
    const result = await callApi(api, {}, { method: 'POST' });
    if (result.status === 'AUTH_REQUIRED') {
      console.log(JSON.stringify(result, null, 2));
      return 2;
    }
    const responseText = serialize(result.response);
    const authValid = Boolean(result.ok || /(?:^|\D)10000(?:\D|$)/.test(responseText));
    console.log(
      JSON.stringify(
        {
          ...result,
          authValid,
          interpretation: authValid
            ? 'CNDNS accepted the credentials (10000 / success).'
            : 'CNDNS did not confirm the credentials.',
        },
        null,
        2,
      ),
    );
    return authValid ? 0 : 1;
  }
  if (command === 'call') {
    const api = resolveApi(positionals.shift());
    if (!api.endpoint) throw new Error('This document is informational and cannot be called');
    let params = flags.paramsObject || {};
    if (flags.params || flags.data) {
      const parsed = JSON.parse(flags.params || flags.data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('--params/--data must be a JSON object');
      }
      params = { ...parsed, ...params };
    }
    if (api.risk === 'write' && !flags.confirmed) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            status: 'CONFIRMATION_REQUIRED',
            api: compact(api),
            parameterNames: Object.keys(params),
            message:
              'Obtain explicit user confirmation after explaining the target, parameters, cost and impact, then repeat with --confirmed. No request was sent.',
          },
          null,
          2,
        ),
      );
      return 3;
    }
    const result = await callApi(api, params, {
      method: flags.method,
      timeoutMs: flags['timeout-ms'],
    });
    console.log(JSON.stringify(result, null, 2));
    if (result.status === 'AUTH_REQUIRED') return 2;
    return result.ok ? 0 : 1;
  }
  throw new Error(`Unknown command: ${command}`);
}

try {
  const exitCode = await main();
  process.exitCode = exitCode;
} catch (error) {
  console.log(
    JSON.stringify(
      {
        ok: false,
        status: 'TOOL_ERROR',
        error: { type: 'INVALID_ARGUMENT_OR_RUNTIME_ERROR', message: error?.message || String(error) },
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
}
