import readline from 'node:readline';

import { loadCatalog } from './catalog.mjs';
import { AuthStore, CndnsApiClient } from './client.mjs';

const VERSION = '1.0.0';
const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
];
const FALLBACK_PROTOCOL_VERSION = '2025-06-18';

const catalog = loadCatalog();
const authStore = new AuthStore(process.env);
const apiClient = new CndnsApiClient({ catalog, authStore });

let clientCapabilities = {};
let nextServerRequestId = 1;
const pendingServerRequests = new Map();

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function sendResult(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message, data) {
  send({
    jsonrpc: '2.0',
    id,
    error: {
      code,
      message,
      ...(data === undefined ? {} : { data }),
    },
  });
}

function requestKey(id) {
  return `${typeof id}:${String(id)}`;
}

function requestFromClient(method, params, timeoutMs = 60_000) {
  const id = `cndns-resource-server-${nextServerRequestId}`;
  nextServerRequestId += 1;
  const key = requestKey(id);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingServerRequests.delete(key);
      reject(new Error(`Client did not answer ${method} within ${timeoutMs} ms`));
    }, timeoutMs);
    pendingServerRequests.set(key, { resolve, reject, timer });
    send({ jsonrpc: '2.0', id, method, params });
  });
}

async function ensureCredentials(reason) {
  if (authStore.isComplete()) return true;
  if (!clientCapabilities || !clientCapabilities.elicitation) return false;
  try {
    const response = await requestFromClient('elicitation/create', {
      message:
        `${reason}\n请提供美橙 API 凭据。API 密码是 API 管理处设置的接口密码，不是网站登录密码。` +
        '凭据仅保存在当前 MCP 服务进程内存中，不会写入磁盘。',
      requestedSchema: {
        type: 'object',
        properties: {
          username: {
            type: 'string',
            title: 'API 用户名',
            description: '美橙站点注册的用户名 / API 管理处显示的账号',
          },
          apiPassword: {
            type: 'string',
            title: 'API 密码',
            description: 'API 管理处设置的接口密码，不是网站登录密码',
          },
          email: {
            type: 'string',
            title: '账号邮箱',
            description: '美橙账号中填写的邮箱，必须与校验串计算所用邮箱完全一致',
          },
        },
        required: ['username', 'apiPassword', 'email'],
      },
    });
    if (response?.action !== 'accept' || !response.content) return false;
    authStore.configure(response.content);
    return true;
  } catch {
    return false;
  }
}

function toolResult(payload, { isError = false } = {}) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2),
      },
    ],
    isError,
  };
}

function toolError(type, message, extra = {}) {
  return toolResult(
    {
      ok: false,
      status: 'TOOL_ERROR',
      error: { type, message },
      ...extra,
    },
    { isError: true },
  );
}

const API_ID_SCHEMA = {
  type: 'string',
  description:
    'API 数字 ID（如 "55"）、cndns-resource-<id>，或目录中的唯一 endpoint（如 "/domains/RecList.aspx"）。',
};

const TOOLS = [
  {
    name: 'cndns_resource_list_categories',
    description: '列出美橙 API 文档的全部产品分类及每个分类下的接口数量。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      title: '列出美橙 API 分类',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'cndns_resource_search_apis',
    description:
      '按中文或英文关键词、分类搜索 361 条美橙 API 文档。结果会标明接口 ID、endpoint、风险类型和是否需要鉴权；执行接口前应先用 cndns_resource_get_api 查看参数。',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: '关键词，例如“解析列表”“云主机 关机”“/domains/”“SSL”。',
          default: '',
        },
        category: {
          type: 'string',
          description: '可选的产品分类过滤，例如“域名”“橙云主机”。',
          default: '',
        },
        limit: {
          type: 'integer',
          description: '最多返回条数，1-100，默认 20。',
          minimum: 1,
          maximum: 100,
          default: 20,
        },
      },
      additionalProperties: false,
    },
    annotations: {
      title: '搜索美橙 API',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'cndns_resource_get_api',
    description:
      '获取一个美橙 API 的完整文档：请求参数、必填提示、返回码、请求/响应示例、备注、风险类型与鉴权要求。',
    inputSchema: {
      type: 'object',
      properties: {
        api: API_ID_SCHEMA,
      },
      required: ['api'],
      additionalProperties: false,
    },
    annotations: {
      title: '查看美橙 API 详情',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'cndns_resource_call_api',
    description:
      '调用一个目录中的美橙 API。读取型接口可直接调用；写入/变更/购买/删除型接口必须由使用者明确确认后传 confirmed=true。鉴权字段由服务自动生成。若未配置凭据且客户端支持 MCP elicitation，服务会向使用者询问；否则返回 AUTH_REQUIRED 供智能体询问使用者。',
    inputSchema: {
      type: 'object',
      properties: {
        api: API_ID_SCHEMA,
        params: {
          type: 'object',
          description:
            '接口业务参数键值对象，不要包含 username、otime、checksum，服务会自动添加。',
          additionalProperties: true,
          default: {},
        },
        method: {
          type: 'string',
          enum: ['GET', 'POST'],
          description:
            '可选。鉴权接口默认 POST，避免密码/校验串出现在 URL；公开接口默认 GET。',
        },
        confirmed: {
          type: 'boolean',
          description:
            '仅对写入/变更/购买/删除型接口生效。必须先向使用者说明目标、业务参数与影响，获得明确同意后才能传 true。',
          default: false,
        },
        timeout_ms: {
          type: 'integer',
          description: '网络超时毫秒数，1000-120000，默认 30000。',
          minimum: 1000,
          maximum: 120000,
          default: 30000,
        },
        max_response_chars: {
          type: 'integer',
          description: '响应文本最大返回字符数，1000-2000000，默认使用服务配置。',
          minimum: 1000,
          maximum: 2000000,
        },
      },
      required: ['api'],
      additionalProperties: false,
    },
    annotations: {
      title: '调用美橙 API',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  {
    name: 'cndns_resource_auth_status',
    description:
      '检查当前 MCP 服务进程是否已具备完整的美橙 API 凭据。不会返回账号、密码、邮箱或校验串。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      title: '检查美橙 API 鉴权状态',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'cndns_resource_configure_credentials',
    description:
      '在当前 MCP 服务进程内存中设置美橙 API 凭据。仅当使用者主动提供三项信息时使用；不会写入磁盘。API 密码指 API 管理处设置的接口密码，不是网站登录密码。',
    inputSchema: {
      type: 'object',
      properties: {
        username: {
          type: 'string',
          description: '美橙站点注册用户名 / API 管理处显示的账号。',
          minLength: 1,
        },
        api_password: {
          type: 'string',
          description: 'API 管理处设置的接口密码，不是网站登录密码。',
          minLength: 1,
          writeOnly: true,
        },
        email: {
          type: 'string',
          description: '美橙账号中填写且用于 API 校验串的邮箱。',
          minLength: 3,
        },
      },
      required: ['username', 'api_password', 'email'],
      additionalProperties: false,
    },
    annotations: {
      title: '设置美橙 API 内存凭据',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'cndns_resource_clear_credentials',
    description: '清除当前 MCP 服务进程内存中的美橙 API 凭据。不会修改环境变量或磁盘文件。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      title: '清除美橙 API 内存凭据',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'cndns_resource_verify_credentials',
    description:
      '使用已配置的内存/环境凭据调用 /checkapi.aspx 验证校验串、IP 白名单、有效期与 API 权限。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      title: '验证美橙 API 凭据',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
];

async function callTool(name, args = {}) {
  switch (name) {
    case 'cndns_resource_list_categories':
      return toolResult({
        ok: true,
        source: catalog.metadata.source,
        generatedAt: catalog.metadata.generatedAt,
        counts: catalog.metadata.counts,
        categories: catalog.listCategories(),
      });

    case 'cndns_resource_search_apis': {
      const results = catalog.search(args.query, {
        category: args.category,
        limit: args.limit,
      });
      return toolResult({
        ok: true,
        query: args.query || '',
        category: args.category || '',
        count: results.length,
        totalIndexedApis: catalog.apis.length,
        results,
      });
    }

    case 'cndns_resource_get_api': {
      const api = catalog.resolveApi(args.api);
      return toolResult({ ok: true, api });
    }

    case 'cndns_resource_call_api': {
      const api = catalog.resolveApi(args.api);
      if (api.informational) {
        return toolError(
          'INFORMATIONAL_DOCUMENT',
          'This document has no callable endpoint. Use its description or select another API.',
          { api: catalog.compactApi(api) },
        );
      }
      if (api.risk === 'write' && args.confirmed !== true) {
        const parameterNames = Object.keys(args.params || {});
        return toolResult(
          {
            ok: false,
            status: 'CONFIRMATION_REQUIRED',
            api: catalog.compactApi(api),
            parameterNames,
            message:
              'This API can change, create, delete, purchase, renew, restart, or otherwise affect a product. Summarize the target and impact for the user, obtain explicit confirmation, then retry with confirmed=true. No request was sent.',
          },
          { isError: true },
        );
      }

      if (api.authRequired) {
        const ready = await ensureCredentials(
          `调用“${api.category} / ${api.title}”（${api.endpoint}）需要美橙 API 身份验证。`,
        );
        if (!ready) {
          return toolResult(
            {
              ok: false,
              status: 'AUTH_REQUIRED',
              api: catalog.compactApi(api),
              missingCredentials: authStore.missingFields(),
              askUserFor: ['username', 'api_password', 'email'],
              message:
                'Ask the user for the three CNDNS API credential fields, then call cndns_resource_configure_credentials (memory only) or cndns_resource_call_api again. The API password is the API management password, not the website login password. No API request was sent.',
            },
            { isError: true },
          );
        }
      }

      const result = await apiClient.callApi(api, args.params || {}, {
        method: args.method,
        timeoutMs: args.timeout_ms,
        maxResponseChars: args.max_response_chars,
      });
      return toolResult(result, { isError: !result.ok });
    }

    case 'cndns_resource_auth_status':
      return toolResult({
        ok: true,
        ...authStore.status(),
        supportedEnvironmentVariables: [
          'CNDNS_RESOURCE_USERNAME',
          'CNDNS_RESOURCE_API_PASSWORD',
          'CNDNS_RESOURCE_EMAIL',
        ],
      });

    case 'cndns_resource_configure_credentials': {
      const status = authStore.configure({
        username: args.username,
        apiPassword: args.api_password,
        email: args.email,
      });
      return toolResult({
        ok: true,
        ...status,
        message: 'Credentials configured in this MCP server process memory only.',
      });
    }

    case 'cndns_resource_clear_credentials':
      authStore.clear();
      return toolResult({
        ok: true,
        ...authStore.status(),
        message:
          'In-memory credentials cleared. Environment variables were not modified; restarting with environment credentials may configure them again.',
      });

    case 'cndns_resource_verify_credentials': {
      const ready = await ensureCredentials(
        '验证美橙 API 凭据需要 API 用户名、API 密码和账号邮箱。',
      );
      if (!ready) {
        return toolResult(
          {
            ok: false,
            status: 'AUTH_REQUIRED',
            missingCredentials: authStore.missingFields(),
            askUserFor: ['username', 'api_password', 'email'],
            message:
              'Ask the user for CNDNS API credentials and configure them before verification. API password means the API management password, not the website login password.',
          },
          { isError: true },
        );
      }
      const result = await apiClient.verifyCredentials();
      return toolResult(result, { isError: result.authValid === false });
    }

    default:
      return toolError('UNKNOWN_TOOL', `Unknown tool: ${name}`);
  }
}

async function handleRequest(message) {
  const { id, method, params = {} } = message;
  if (method === 'initialize') {
    clientCapabilities = params.capabilities || {};
    const requested = params.protocolVersion;
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
      ? requested
      : FALLBACK_PROTOCOL_VERSION;
    sendResult(id, {
      protocolVersion,
      capabilities: {
        tools: { listChanged: false },
      },
      serverInfo: {
        name: 'cndns-resource-mcp',
        title: '美橙互联·AI管家（CNDNS Resource Assistant）',
        version: VERSION,
      },
      instructions:
        '美橙互联·AI管家开放 API 服务。先调用 cndns_resource_search_apis 和 cndns_resource_get_api 确认接口与参数，再调用 cndns_resource_call_api。' +
        '调用鉴权接口时，如当前进程尚无凭据，客户端支持 elicitation 时会直接询问使用者；否则工具返回 AUTH_REQUIRED，智能体应询问 username、api_password、email 后可调用 cndns_resource_configure_credentials（仅存进程内存）。' +
        'api_password 是 API 管理处设置的接口密码，不是网站登录密码。写入/删除/购买/续费/重启等接口必须先向使用者说明并取得明确确认，再传 confirmed=true。',
    });
    return;
  }
  if (method === 'ping') {
    sendResult(id, {});
    return;
  }
  if (method === 'tools/list') {
    sendResult(id, { tools: TOOLS });
    return;
  }
  if (method === 'tools/call') {
    try {
      const result = await callTool(params.name, params.arguments || {});
      sendResult(id, result);
    } catch (error) {
      const messageText = error?.message || String(error);
      const type =
        /not found|matches multiple|required|must be|document|informational/i.test(messageText)
          ? 'INVALID_ARGUMENT'
          : 'INTERNAL_ERROR';
      sendResult(id, toolError(type, messageText));
    }
    return;
  }
  if (method === 'shutdown') {
    sendResult(id, null);
    return;
  }
  if (method && method.startsWith('notifications/')) {
    return;
  }
  if (id !== undefined) {
    sendError(id, -32601, `Method not found: ${method}`);
  }
}

function handleMessage(message) {
  if (!message || message.jsonrpc !== '2.0') {
    if (message?.id !== undefined) sendError(message.id, -32600, 'Invalid Request');
    return;
  }

  if (!message.method && message.id !== undefined) {
    const key = requestKey(message.id);
    const pending = pendingServerRequests.get(key);
    if (!pending) return;
    pendingServerRequests.delete(key);
    clearTimeout(pending.timer);
    if (message.error) {
      pending.reject(
        new Error(message.error.message || `Server request failed: ${message.error.code}`),
      );
    } else {
      pending.resolve(message.result);
    }
    return;
  }

  void handleRequest(message).catch((error) => {
    if (message.id !== undefined) {
      sendError(message.id, -32603, error?.message || 'Internal error');
    }
  });
}

const input = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

input.on('line', (line) => {
  if (!line.trim()) return;
  try {
    handleMessage(JSON.parse(line));
  } catch (error) {
    sendError(null, -32700, 'Parse error', error?.message);
  }
});

input.on('close', () => {
  for (const pending of pendingServerRequests.values()) {
    clearTimeout(pending.timer);
  }
  pendingServerRequests.clear();
});
