import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test from 'node:test';

const SERVER_BIN = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/cndns-resource-mcp.mjs',
);
const TEST_RUN_ID = `${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
const CREDENTIALS = {
  username: `fixture-${TEST_RUN_ID}`,
  api_password: crypto.randomBytes(16).toString('hex'),
  email: `fixture-${TEST_RUN_ID}@example.invalid`,
};

function md5(value) {
  return crypto.createHash('md5').update(value, 'utf8').digest('hex');
}

function searchParamsFromRequest(request) {
  const url = new URL(request.url, 'http://localhost');
  return url.searchParams;
}

async function readBodyParams(request) {
  let body = '';
  for await (const chunk of request) body += chunk;
  return new URLSearchParams(body);
}

function verifyAuth(params, expectedCredentials = CREDENTIALS) {
  assert.equal(params.get('username'), expectedCredentials.username);
  assert.match(params.get('otime') || '', /^\d{17}$/);
  const expected = md5(
    `${expectedCredentials.username}${md5(expectedCredentials.api_password)}${params.get(
      'otime',
    )}${expectedCredentials.email}`,
  );
  assert.equal(params.get('checksum'), expected);
}

async function startMockApi() {
  const calls = [];
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const params =
      request.method === 'POST'
        ? await readBodyParams(request)
        : searchParamsFromRequest(request);
    calls.push({
      path: url.pathname,
      method: request.method,
      params: Object.fromEntries(params),
    });

    response.setHeader('content-type', 'application/json; charset=utf-8');
    if (url.pathname === '/checkapi.aspx') {
      verifyAuth(params);
      response.end(
        JSON.stringify({ action: 'checkapi', status: 'success', message: 10000 }),
      );
      return;
    }
    if (url.pathname === '/domains/RecList.aspx') {
      verifyAuth(params);
      assert.equal(params.get('domainname'), 'example.com');
      response.end(
        JSON.stringify({
          action: 'Rec list',
          status: 'success',
          message: [{ rec_id: '111', rec_type: 'A', rec_value: '127.0.0.1' }],
        }),
      );
      return;
    }
    if (url.pathname === '/domains/AddRec.aspx') {
      verifyAuth(params);
      response.end(JSON.stringify({ action: 'add rec', status: 'success', message: '111' }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ action: 'unknown', status: 'failed', message: '404' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    server,
    calls,
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections?.();
      }),
  };
}

class McpClient {
  constructor(child, { onServerRequest } = {}) {
    this.child = child;
    this.onServerRequest = onServerRequest;
    this.nextId = 1;
    this.pending = new Map();
    this.stderr = '';
    let buffer = '';
    child.stderr.on('data', (chunk) => {
      this.stderr += chunk.toString();
    });
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      while (buffer.includes('\n')) {
        const newline = buffer.indexOf('\n');
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) void this.handleLine(line);
      }
    });
  }

  sendRaw(message) {
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  async handleLine(line) {
    const message = JSON.parse(line);
    if (message.id !== undefined && !message.method) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
      return;
    }
    if (message.method && message.id !== undefined) {
      try {
        const result = this.onServerRequest
          ? await this.onServerRequest(message)
          : { action: 'decline' };
        this.sendRaw({ jsonrpc: '2.0', id: message.id, result });
      } catch (error) {
        this.sendRaw({
          jsonrpc: '2.0',
          id: message.id,
          error: { code: -32603, message: error.message },
        });
      }
    }
  }

  request(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.sendRaw({ jsonrpc: '2.0', id, method, params });
    });
  }

  notify(method, params = {}) {
    this.sendRaw({ jsonrpc: '2.0', method, params });
  }
}

function parseToolResult(result) {
  assert.equal(result.content?.[0]?.type, 'text');
  return JSON.parse(result.content[0].text);
}

test('MCP server handles discovery, confirmation, checksum auth, and elicitation', async () => {
  const mock = await startMockApi();
  let elicitResponse = { action: 'decline' };
  const child = spawn(process.execPath, [SERVER_BIN], {
    env: {
      ...process.env,
      CNDNS_RESOURCE_USERNAME: '',
      CNDNS_RESOURCE_API_PASSWORD: '',
      CNDNS_RESOURCE_EMAIL: '',
      CNDNS_RESOURCE_BASE_URL: mock.baseUrl,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const mcp = new McpClient(child, {
    onServerRequest: async (message) => {
      assert.equal(message.method, 'elicitation/create');
      assert.deepEqual(message.params.requestedSchema.required, [
        'username',
        'apiPassword',
        'email',
      ]);
      return elicitResponse;
    },
  });

  try {
    const initialized = await mcp.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: { elicitation: {} },
      clientInfo: { name: 'cndns-resource-test', version: '1.0.0' },
    });
    assert.equal(initialized.protocolVersion, '2025-06-18');
    assert.equal(initialized.serverInfo.name, 'cndns-resource-mcp');
    assert.equal(
      initialized.serverInfo.title,
      '美橙互联·AI管家（CNDNS Resource Assistant）',
    );
    assert.match(initialized.instructions, /cndns_resource_search_apis/);
    mcp.notify('notifications/initialized');

    const listed = await mcp.request('tools/list');
    assert.equal(listed.tools.length, 8);
    assert.ok(
      listed.tools.some((tool) => tool.name === 'cndns_resource_call_api'),
    );
    assert.ok(
      listed.tools
        .find((tool) => tool.name === 'cndns_resource_call_api')
        .inputSchema.properties.params,
    );

    const search = parseToolResult(
      await mcp.request('tools/call', {
        name: 'cndns_resource_search_apis',
        arguments: { query: '解析列表', limit: 5 },
      }),
    );
    assert.equal(search.ok, true);
    assert.equal(search.results[0].id, '55');
    assert.equal(search.results[0].key, 'cndns-resource-55');
    assert.equal(search.results[0].endpoint, '/domains/RecList.aspx');

    const details = parseToolResult(
      await mcp.request('tools/call', {
        name: 'cndns_resource_get_api',
        arguments: { api: '55' },
      }),
    );
    assert.equal(details.api.parameters[0].name, 'domainname');
    assert.equal(details.api.parameters[0].required, true);

    elicitResponse = { action: 'decline' };
    const declined = await mcp.request('tools/call', {
      name: 'cndns_resource_call_api',
      arguments: { api: '55', params: { domainname: 'example.com' } },
    });
    const declinedBody = parseToolResult(declined);
    assert.equal(declined.isError, true);
    assert.equal(declinedBody.status, 'AUTH_REQUIRED');
    assert.equal(mock.calls.length, 0);

    const configured = parseToolResult(
      await mcp.request('tools/call', {
        name: 'cndns_resource_configure_credentials',
        arguments: CREDENTIALS,
      }),
    );
    assert.equal(configured.configured, true);
    assert.equal(configured.credentialsPersistedByServer, false);

    const status = parseToolResult(
      await mcp.request('tools/call', {
        name: 'cndns_resource_auth_status',
        arguments: {},
      }),
    );
    assert.equal(status.configured, true);
    assert.equal(JSON.stringify(status).includes(CREDENTIALS.api_password), false);
    assert.equal(JSON.stringify(status).includes(CREDENTIALS.email), false);

    const readResult = await mcp.request('tools/call', {
      name: 'cndns_resource_call_api',
      arguments: { api: '55', params: { domainname: 'example.com' } },
    });
    const readBody = parseToolResult(readResult);
    assert.equal(readResult.isError, false);
    assert.equal(readBody.ok, true);
    assert.equal(readBody.response.message[0].rec_id, '111');
    assert.equal(mock.calls.at(-1).path, '/domains/RecList.aspx');
    assert.equal(mock.calls.at(-1).method, 'POST');

    const writeCallsBefore = mock.calls.length;
    const blocked = await mcp.request('tools/call', {
      name: 'cndns_resource_call_api',
      arguments: {
        api: '56',
        params: {
          domainname: 'example.com',
          rec_item: 'www',
          rec_type: 'A',
          rec_level: '10',
          rec_value: '127.0.0.1',
          rec_ttl: '28800',
        },
      },
    });
    const blockedBody = parseToolResult(blocked);
    assert.equal(blocked.isError, true);
    assert.equal(blockedBody.status, 'CONFIRMATION_REQUIRED');
    assert.equal(mock.calls.length, writeCallsBefore);

    const writeResult = await mcp.request('tools/call', {
      name: 'cndns_resource_call_api',
      arguments: {
        api: '/domains/AddRec.aspx',
        confirmed: true,
        params: {
          domainname: 'example.com',
          rec_item: 'www',
          rec_type: 'A',
          rec_level: '10',
          rec_value: '127.0.0.1',
          rec_ttl: '28800',
        },
      },
    });
    assert.equal(parseToolResult(writeResult).ok, true);
    assert.equal(mock.calls.at(-1).path, '/domains/AddRec.aspx');

    await mcp.request('tools/call', {
      name: 'cndns_resource_clear_credentials',
      arguments: {},
    });
    elicitResponse = {
      action: 'accept',
      content: {
        username: CREDENTIALS.username,
        apiPassword: CREDENTIALS.api_password,
        email: CREDENTIALS.email,
      },
    };
    const elicited = await mcp.request('tools/call', {
      name: 'cndns_resource_call_api',
      arguments: { api: '55', params: { domainname: 'example.com' } },
    });
    assert.equal(parseToolResult(elicited).ok, true);

    const verified = await mcp.request('tools/call', {
      name: 'cndns_resource_verify_credentials',
      arguments: {},
    });
    const verifiedBody = parseToolResult(verified);
    assert.equal(verified.isError, false);
    assert.equal(verifiedBody.authValid, true);
    assert.equal(verifiedBody.matchedResultCodes[0].code, '10000');
  } finally {
    child.kill();
    mock.server.closeAllConnections?.();
    await mock.close();
  }
});
