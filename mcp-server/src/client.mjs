import crypto from 'node:crypto';

const RESERVED_AUTH_PARAMS = new Set(['username', 'otime', 'checksum']);
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

function md5Hex(value) {
  return crypto.createHash('md5').update(value, 'utf8').digest('hex');
}

function pad(value, width = 2) {
  return String(value).padStart(width, '0');
}

export function makeOtime(nowMs = Date.now()) {
  const date = new Date(nowMs + BEIJING_OFFSET_MS);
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

export function createAuthParams(credentials, nowMs = Date.now()) {
  const otime = makeOtime(nowMs);
  const passwordHash = md5Hex(credentials.apiPassword);
  const checksum = md5Hex(
    `${credentials.username}${passwordHash}${otime}${credentials.email}`,
  );
  return { username: credentials.username, otime, checksum };
}

export class AuthStore {
  constructor(env = process.env) {
    this.credentials = null;
    const username = env.CNDNS_RESOURCE_USERNAME;
    const apiPassword = env.CNDNS_RESOURCE_API_PASSWORD;
    const email = env.CNDNS_RESOURCE_EMAIL;
    if (username && apiPassword && email) {
      this.configure({ username, apiPassword, email });
    }
  }

  configure({ username, apiPassword, email }) {
    const values = {
      username: typeof username === 'string' ? username.trim() : '',
      apiPassword: typeof apiPassword === 'string' ? apiPassword : '',
      email: typeof email === 'string' ? email.trim() : '',
    };
    const missing = this.missingFields(values);
    if (missing.length) {
      throw new Error(`Missing credential field(s): ${missing.join(', ')}`);
    }
    this.credentials = values;
    return this.status();
  }

  clear() {
    this.credentials = null;
  }

  missingFields(credentials = this.credentials) {
    if (!credentials) return ['username', 'apiPassword', 'email'];
    const missing = [];
    if (!credentials.username) missing.push('username');
    if (!credentials.apiPassword) missing.push('apiPassword');
    if (!credentials.email) missing.push('email');
    return missing;
  }

  isComplete() {
    return this.missingFields().length === 0;
  }

  get() {
    if (!this.isComplete()) return null;
    return { ...this.credentials };
  }

  status() {
    const missing = this.missingFields();
    return {
      configured: missing.length === 0,
      source: this.credentials ? 'memory_or_environment' : 'none',
      missing,
      credentialsPersistedByServer: false,
      persistenceNote:
        'The server never writes credentials to disk. Environment-sourced values are supplied by the MCP client outside the server.',
    };
  }
}

function normalizeBaseUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('CNDNS_RESOURCE_BASE_URL must use http or https');
  }
  return url.origin;
}

function targetUrl(api, baseUrl) {
  if (!api.endpoint) {
    throw new Error(`API document ${api.id} is informational and has no endpoint`);
  }
  const override = normalizeBaseUrl(baseUrl);
  if (/^https?:\/\//i.test(api.endpoint)) {
    const absolute = new URL(api.endpoint);
    if (absolute.origin === 'https://api.cndns.com' && override !== absolute.origin) {
      return new URL(`${absolute.pathname}${absolute.search}`, override);
    }
    return absolute;
  }
  return new URL(api.endpoint.replace(/^\/+/, '/'), override);
}

function parseResponseBody(text, contentType) {
  if (!text) return { kind: 'empty', value: null };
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

function serializeForMatch(value) {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export class CndnsApiClient {
  constructor({ catalog, authStore, env = process.env, fetchImpl = fetch }) {
    this.catalog = catalog;
    this.authStore = authStore;
    this.env = env;
    this.fetchImpl = fetchImpl;
    this.baseUrl =
      env.CNDNS_RESOURCE_BASE_URL || catalog.metadata.defaultApiBaseUrl;
    const maxChars = Number(env.CNDNS_RESOURCE_MAX_RESPONSE_CHARS);
    this.maxResponseChars =
      Number.isFinite(maxChars) && maxChars >= 1000 ? Math.min(maxChars, 2_000_000) : 200_000;
  }

  previewResult(api, result) {
    const matchedResultCodes = [];
    const responseText = serializeForMatch(result.response);
    for (const entry of api.resultCodes || []) {
      if (entry.code && responseText.includes(String(entry.code))) {
        matchedResultCodes.push(entry);
      }
    }
    return { ...result, matchedResultCodes };
  }

  async callApi(
    api,
    params = {},
    { method, timeoutMs = 30_000, maxResponseChars = this.maxResponseChars } = {},
  ) {
    if (!api || !api.endpoint) {
      throw new Error('The selected document is informational and cannot be called');
    }
    if (params === null || typeof params !== 'object' || Array.isArray(params)) {
      throw new Error('params must be a JSON object');
    }

    const values = {};
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) continue;
      values[key] =
        typeof value === 'string'
          ? value
          : typeof value === 'number' || typeof value === 'boolean'
            ? String(value)
            : JSON.stringify(value);
    }
    const suppliedReserved = Object.keys(values).filter((key) =>
      RESERVED_AUTH_PARAMS.has(key),
    );
    if (suppliedReserved.length) {
      throw new Error(
        `Do not pass authentication fields in params (${suppliedReserved.join(
          ', ',
        )}); the client adds them automatically.`,
      );
    }

    const warnings = [];
    const knownParams = new Set((api.parameters || []).map((parameter) => parameter.name));
    const unknownParams = Object.keys(values).filter((key) => !knownParams.has(key));
    if (unknownParams.length) {
      warnings.push(`Undocumented parameter(s): ${unknownParams.join(', ')}`);
    }
    const missingRequired = (api.parameters || [])
      .filter((parameter) => parameter.required && !(parameter.name in values))
      .map((parameter) => parameter.name);
    if (missingRequired.length) {
      warnings.push(`Document marks parameter(s) as required: ${missingRequired.join(', ')}`);
    }

    const url = targetUrl(api, this.baseUrl);
    let authApplied = false;
    if (api.authRequired) {
      const credentials = this.authStore.get();
      if (!credentials) {
        return {
          ok: false,
          status: 'AUTH_REQUIRED',
          api: this.catalog.compactApi(api),
          missingCredentials: this.authStore.missingFields(),
          message:
            'Ask the user for CNDNS API credentials, configure them in memory, and retry this call.',
        };
      }
      Object.assign(values, createAuthParams(credentials));
      authApplied = true;
    }

    const resolvedMethod = String(
      method || (api.authRequired ? 'POST' : 'GET'),
    ).toUpperCase();
    if (!['GET', 'POST'].includes(resolvedMethod)) {
      throw new Error('method must be GET or POST');
    }
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) search.append(key, value);

    const requestInit = {
      method: resolvedMethod,
      redirect: 'manual',
      headers: {
        accept: 'application/json, text/plain, */*',
        'user-agent': 'cndns-resource-mcp/1.0',
      },
    };
    if (resolvedMethod === 'GET') {
      url.search = search.toString();
    } else {
      requestInit.headers['content-type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
      requestInit.body = search.toString();
    }

    const safeRequest = {
      method: resolvedMethod,
      url: `${url.origin}${url.pathname}`,
      authApplied,
    };
    const safeTimeout = Math.max(1000, Math.min(Number(timeoutMs) || 30_000, 120_000));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), safeTimeout);
    requestInit.signal = controller.signal;

    try {
      let response;
      try {
        response = await this.fetchImpl(url, requestInit);
      } catch (error) {
        const timedOut = error?.name === 'AbortError';
        return this.previewResult(api, {
          ok: false,
          status: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
          api: this.catalog.compactApi(api),
          request: safeRequest,
          warnings,
          error: {
            type: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
            message: timedOut
              ? `No response within ${safeTimeout} ms`
              : error?.message || String(error),
          },
        });
      }

      const responseText = await response.text();
      if (response.status >= 300 && response.status < 400) {
        return this.previewResult(api, {
          ok: false,
          status: 'REDIRECT_BLOCKED',
          api: this.catalog.compactApi(api),
          request: safeRequest,
          httpStatus: response.status,
          warnings,
          error: {
            type: 'REDIRECT_BLOCKED',
            message: 'The endpoint returned a redirect. Redirects are not followed to protect credentials.',
            locationOrigin: (() => {
              try {
                return new URL(response.headers.get('location') || '', url).origin;
              } catch {
                return null;
              }
            })(),
          },
        });
      }

      const contentType = response.headers.get('content-type') || '';
      const parsed = parseResponseBody(responseText, contentType);
      const logicalFailure =
        parsed.kind === 'json' &&
        parsed.value &&
        typeof parsed.value === 'object' &&
        String(parsed.value.status || '').toLowerCase() === 'failed';
      const ok = response.ok && !logicalFailure;
      const limit = Math.max(
        1000,
        Math.min(Number(maxResponseChars) || this.maxResponseChars, 2_000_000),
      );
      let responseValue = parsed.value;
      let truncated = false;
      if (serializeForMatch(responseValue).length > limit) {
        responseValue = responseText.slice(0, limit);
        truncated = true;
      }

      return this.previewResult(api, {
        ok,
        status: ok ? 'success' : response.ok ? 'api_error' : 'http_error',
        api: this.catalog.compactApi(api),
        request: safeRequest,
        httpStatus: response.status,
        contentType,
        response: responseValue,
        responseKind: parsed.kind,
        truncated,
        warnings,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async verifyCredentials() {
    const api = this.catalog.resolveApi('/checkapi.aspx');
    const result = await this.callApi(api, {}, { method: 'POST' });
    if (result.status === 'AUTH_REQUIRED') return result;
    const responseText = serializeForMatch(result.response);
    const explicitlyValid =
      result.ok ||
      /(?:^|\D)10000(?:\D|$)/.test(responseText);
    return {
      ...result,
      authValid: Boolean(explicitlyValid),
      interpretation: explicitlyValid
        ? 'CNDNS accepted the credentials (10000 / success).'
        : 'CNDNS did not confirm the credentials. Review matchedResultCodes and the response.',
    };
  }
}
