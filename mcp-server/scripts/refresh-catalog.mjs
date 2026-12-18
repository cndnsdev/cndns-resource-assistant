#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = 'https://open.cndns.com/';
const DETAIL_ENDPOINT = 'https://open.cndns.com/index.php?s=/Index/news.html';
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUTPUT = path.resolve(SCRIPT_DIR, '../data/api-catalog.json');

function decodeEntities(input) {
  const named = {
    nbsp: ' ',
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
  };
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const hex = entity[1]?.toLowerCase() === 'x';
      const value = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function htmlToText(input, { preserveBreaks = true } = {}) {
  let value = input
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, preserveBreaks ? '\n' : ' ')
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, preserveBreaks ? '\n' : ' ')
    .replace(/<[^>]+>/g, ' ');
  value = decodeEntities(value).replace(/\r/g, '');
  if (!preserveBreaks) return value.replace(/\s+/g, ' ').trim();
  return value
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function cellsOf(rowHtml) {
  return [...rowHtml.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((match) =>
    htmlToText(match[1]),
  );
}

function normalizeEndpoint(value) {
  if (!value) return '';
  const match = value.match(
    /(?:https?:\/\/[A-Za-z0-9.-]+)?\/[A-Za-z0-9_./-]+\.(?:aspx|ashx|php)(?:\?[^\s]*)?/i,
  );
  const normalized = match
    ? match[0].replace(/[，。；;]+$/, '')
    : value.replace(/\s+/g, '').trim();
  return /^https?:\/\//i.test(normalized)
    ? normalized
    : normalized.replace(/^\/+/, '/');
}

function endpointFromRawHtml(html) {
  const marker = html.indexOf('接口地址');
  if (marker < 0) return '';
  const nearby = htmlToText(html.slice(marker, marker + 1800), {
    preserveBreaks: false,
  }).replace(/^接口地址\s*/i, '');
  const match = nearby.match(
    /(?:https?:\/\/[A-Za-z0-9.-]+)?\/[A-Za-z0-9_./ -]+?\.(?:aspx|ashx|php)/i,
  );
  return match ? match[0].replace(/\s+/g, '') : '';
}

function requiredFromHint(title, description) {
  const combined = `${title || ''} ${description || ''}`;
  if (/非必填/.test(combined)) return false;
  if (/必填|必须/.test(combined)) return true;
  if (/至少选填一项|至少填写一项/.test(combined)) return false;
  return false;
}

function classifyRisk(title, endpoint) {
  const safeTitle = title || '';
  const writePrefix =
    /^(?:修改|新增|添加|删除|创建|开通|续费|升级|购买|下单|提交|重装|重启|关机|开机|设置|配置|绑定|解绑|取消|发送|还原|备份|压缩|解压|上传|关闭|开启|重新|回收|分配|挂载|卸载|更改|切换|暂停|恢复|停止|导入|导出|转让|过户|转入|转出|重置|调整|开启|关闭)/;
  if (writePrefix.test(safeTitle)) return 'write';
  if (/切换|复制|设置|设定|分配点数|回收点数/.test(safeTitle)) return 'write';
  if (safeTitle === '工具服务') return 'write';
  const readTitle =
    /^(?:获取|查看|查询)|(?:列表|详情|明细|信息|状态|价格|地址|日志|版本|回复|点数)$|是否可以购买|是否隶属于赠品|连通性检测|流量查询|订单信息/;
  if (readTitle.test(safeTitle)) return 'read';
  const pathname = endpoint
    .replace(/^https?:\/\/[^/]+/i, '')
    .split('?')[0]
    .replace(/^\/+/, '');
  const leaf = pathname.split('/').pop()?.replace(/\.(?:aspx|ashx|php)$/i, '') || '';
  if (
    /^(?:Get|Check|Is|Query|View|List)/i.test(leaf) ||
    /(?:List|Info|Detail|Price|Status|Log|Version)$/i.test(leaf)
  ) {
    return 'read';
  }
  return 'write';
}

function parseDoc(id, category, html) {
  const title = htmlToText(html.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || '', {
    preserveBreaks: false,
  });
  const labels = new Set(['内容', '接口地址', '参数', '结果', '例子', '备注', '返回']);
  const sections = new Map();
  let current = 'preamble';
  sections.set(current, []);

  for (const rowMatch of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowHtml = rowMatch[1];
    const cells = cellsOf(rowHtml);
    if (!cells.length) continue;
    if (cells.length === 1 && labels.has(cells[0])) {
      current = cells[0];
      if (!sections.has(current)) sections.set(current, []);
      continue;
    }
    sections.get(current).push({ cells, rowHtml });
  }

  const textRows = (label) =>
    (sections.get(label) || [])
      .filter((row) => row.cells.length === 1)
      .map((row) => row.cells[0])
      .filter(Boolean);

  const tablesBySection = new Map();
  for (const label of ['参数', '结果']) {
    const tables = [];
    let table = null;
    for (const row of sections.get(label) || []) {
      const cells = row.cells;
      const isHeader =
        cells.length >= 2 &&
        (/^(参数|结果)$/i.test(cells[0]) ||
          cells.some((cell) => /^(说明|名称|分类名称)$/.test(cell)));
      if (isHeader) {
        table = { headers: cells, rows: [] };
        tables.push(table);
        continue;
      }
      if (cells.length >= 2) {
        if (!table) {
          table = { headers: [], rows: [] };
          tables.push(table);
        }
        table.rows.push(cells);
      } else if (cells.length === 1 && cells[0]) {
        if (table && table.rows.length === 0 && table.headers.length === 0) {
          table.title = cells[0];
        } else {
          table = { title: cells[0], headers: [], rows: [] };
          tables.push(table);
        }
      }
    }
    tablesBySection.set(label, tables);
  }

  const primaryTable = (label) =>
    tablesBySection.get(label)?.[0] || { headers: [], rows: [] };
  const parameters = primaryTable('参数')
    .rows.map((cells) => {
      const [name = '', paramTitle = '', description = ''] = cells;
      return {
        name: name.trim(),
        title: paramTitle.trim(),
        description: description.trim(),
        required: requiredFromHint(paramTitle, description),
      };
    })
    .filter((parameter) => parameter.name || parameter.title || parameter.description);
  const resultCodes = primaryTable('结果')
    .rows.map((cells) => ({
      code: (cells[0] || '').trim(),
      text: (cells[cells.length - 1] || '').trim(),
    }))
    .filter((entry) => entry.code || entry.text);

  const rawEndpointSource = textRows('接口地址')[0] || endpointFromRawHtml(html);
  const endpoint = normalizeEndpoint(rawEndpointSource);
  const endpointSource = rawEndpointSource.replace(/\s+/g, '');
  const description = [
    ...new Set(
      textRows('内容')
        .flatMap((text) => text.split('\n'))
        .map((line) => line.trim())
        .filter(
          (line) =>
            line &&
            line !== '接口地址' &&
            line !== endpoint &&
            line !== endpointSource,
        ),
    ),
  ].join('\n');
  const exampleRequest = textRows('例子').join('\n');
  const responseHtml = (sections.get('返回') || []).find((row) =>
    /<pre\b/i.test(row.rowHtml),
  )?.rowHtml;
  const responseExample = responseHtml
    ? htmlToText(responseHtml.match(/<pre\b[^>]*>([\s\S]*?)<\/pre>/i)?.[1] || '')
    : textRows('返回').join('\n');
  const notes = (sections.get('备注') || [])
    .map((row) => (row.cells.length ? row.cells.join(' | ') : htmlToText(row.rowHtml)))
    .filter(Boolean)
    .join('\n');

  const informational = !endpoint;
  const isPublic =
    /^https?:\/\/dmcheck\.cndns\.com\/check\.aspx/i.test(endpoint) ||
    (/域名查询/.test(title) &&
      parameters.some((parameter) => parameter.name === 'domain-name'));
  const authRequired = !informational && !isPublic;

  return {
    id: String(id),
    key: `cndns-resource-${id}`,
    category,
    title,
    description,
    endpoint,
    parameters,
    parameterTables: tablesBySection.get('参数') || [],
    resultCodes,
    resultTables: tablesBySection.get('结果') || [],
    exampleRequest,
    notes,
    responseExample,
    risk: informational ? 'none' : classifyRisk(title, endpoint),
    public: isPublic,
    authRequired,
    informational,
  };
}

async function fetchText(url, options = {}, attempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36',
          accept: 'text/html,application/xhtml+xml',
          referer: SOURCE,
          origin: 'https://open.cndns.com',
          ...options.headers,
        },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 350 * 2 ** (attempt - 1)));
      }
    }
  }
  throw lastError;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

function parseArgs(argv) {
  const args = { output: DEFAULT_OUTPUT, concurrency: 4 };
  for (let index = 2; index < argv.length; index += 1) {
    if (argv[index] === '--output') args.output = path.resolve(argv[++index]);
    else if (argv[index] === '--concurrency') args.concurrency = Number(argv[++index]);
    else if (argv[index] === '--help' || argv[index] === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${argv[index]}`);
  }
  return args;
}

const args = parseArgs(process.argv);
if (args.help) {
  console.log(
    'Usage: node scripts/refresh-catalog.mjs [--output <catalog.json>] [--concurrency 4]',
  );
  process.exit(0);
}

const home = await fetchText(SOURCE);
const entries = [];
for (const categoryMatch of home.matchAll(
  /<li>\s*<a\b[^>]*data-toggle="collapse"[^>]*>([\s\S]*?)<\/a>\s*<ul\b[^>]*>([\s\S]*?)<\/ul>\s*<\/li>/gi,
)) {
  const category = htmlToText(categoryMatch[1], { preserveBreaks: false });
  for (const itemMatch of categoryMatch[2].matchAll(
    /<a\b[^>]*data-id="(\d+)"[^>]*class="docItem"[^>]*>([\s\S]*?)<\/a>/gi,
  )) {
    entries.push({ id: itemMatch[1], category });
  }
}
const uniqueEntries = [...new Map(entries.map((entry) => [entry.id, entry])).values()];
const categoryOrder = [...new Set(uniqueEntries.map((entry) => entry.category))];

console.error(
  `Refreshing ${uniqueEntries.length} documents from ${SOURCE} (${categoryOrder.length} categories)...`,
);
const apis = await mapLimit(
  uniqueEntries,
  Math.max(1, Math.min(args.concurrency || 4, 10)),
  async (entry, index) => {
    let doc;
    let lastParseError;
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      try {
        const html = await fetchText(DETAIL_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: new URLSearchParams({ id: entry.id }),
        });
        const candidate = parseDoc(entry.id, entry.category, html);
        if (candidate.title) {
          doc = candidate;
          break;
        }
        lastParseError = new Error('response contained no <h3> title');
      } catch (error) {
        lastParseError = error;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
    if (!doc) {
      throw new Error(`Could not parse document ${entry.id}: ${lastParseError?.message}`);
    }
    if ((index + 1) % 50 === 0 || index + 1 === uniqueEntries.length) {
      console.error(`Fetched ${index + 1}/${uniqueEntries.length}`);
    }
    return doc;
  },
);

const catalog = {
  name: '美橙科技 (CNDNS) Open API',
  version: '1.0.0',
  generatedAt: new Date().toISOString(),
  source: SOURCE,
  defaultApiBaseUrl: 'https://api.cndns.com',
  counts: {
    documents: apis.length,
    callableEndpoints: apis.filter((api) => !api.informational).length,
    categories: categoryOrder.length,
    authenticated: apis.filter((api) => api.authRequired).length,
    public: apis.filter((api) => api.public).length,
    read: apis.filter((api) => api.risk === 'read').length,
    write: apis.filter((api) => api.risk === 'write').length,
  },
  authentication: {
    endpoint: '/checkapi.aspx',
    fields: ['username', 'otime', 'checksum'],
    otimeFormat: 'yyyyMMddHHmmssSSS in UTC+08:00 (17 digits)',
    checksumFormula: 'md5(username + md5(apiPassword) + otime + email)',
    md5Case: 'lowercase hexadecimal',
    defaultTransport: 'POST application/x-www-form-urlencoded',
    notes: [
      'apiPassword 是美橙 API 管理处设置的接口密码，不是网站登录密码。',
      '调用方 IP 需要加入 API 管理处的白名单。',
      '校验串会随每次请求重新生成。',
    ],
  },
  categories: categoryOrder.map((name) => ({
    name,
    count: apis.filter((api) => api.category === name).length,
  })),
  apis,
};

await fs.mkdir(path.dirname(args.output), { recursive: true });
await fs.writeFile(args.output, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
console.error(
  `Wrote ${args.output}: ${catalog.counts.documents} documents, ${catalog.counts.callableEndpoints} callable endpoints.`,
);
