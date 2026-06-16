const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

loadDotenv();

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const APP_NAME = 'API Factory Supabase';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const SESSION_DAYS = Number(process.env.SESSION_DAYS || 7);
const ALLOW_REGISTRATION = process.env.ALLOW_REGISTRATION !== 'false';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@local.dev').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '123456';
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || '';
const REQUEST_TIMEOUT_MS = Number(process.env.SUPABASE_TIMEOUT_MS || 12000);
const APP_BASE_URL = (process.env.APP_BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const ENABLE_CORS = process.env.ENABLE_CORS !== 'false';
const DEFAULT_LIST_LIMIT = Number(process.env.DEFAULT_LIST_LIMIT || 100);
const MAX_LIST_LIMIT = Number(process.env.MAX_LIST_LIMIT || 500);
const MAX_BULK_ITEMS = Number(process.env.MAX_BULK_ITEMS || 500);

function loadDotenv() {
  const file = path.join(__dirname, '.env');
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function nowIso() { return new Date().toISOString(); }
function id(prefix = 'id') { return `${prefix}_${crypto.randomBytes(8).toString('hex')}`; }
function sha256(text) { return crypto.createHash('sha256').update(String(text)).digest('hex'); }
function createPlainApiKey() { return `af_${crypto.randomBytes(24).toString('hex')}`; }
function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

function passwordHash(password, salt) {
  return crypto.scryptSync(String(password || ''), salt, 64).toString('hex');
}
function verifyPassword(user, password) {
  if (!user || !user.salt || !user.password_hash) return false;
  const hash = passwordHash(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.password_hash, 'hex'));
}
function makeUser(name, email, password, globalRole = 'user') {
  const salt = crypto.randomBytes(16).toString('hex');
  const createdAt = nowIso();
  return {
    id: id('user'),
    name: String(name || 'Usuário').trim().slice(0, 80),
    email: String(email || '').trim().toLowerCase(),
    password_hash: passwordHash(password, salt),
    salt,
    global_role: globalRole,
    created_at: createdAt,
    updated_at: createdAt
  };
}
function safeSlug(input) {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || `projeto-${crypto.randomBytes(3).toString('hex')}`;
}
function normalizeApiPath(input) {
  let p = String(input || '').trim();
  p = p.replace(/^\/api\//, '/');
  if (!p.startsWith('/')) p = `/${p}`;
  p = p.replace(/\/+/g, '/').replace(/\/$/, '');
  if (p === '') p = '/';
  if (!/^\/[a-zA-Z0-9_\-\/]+$/.test(p)) throw new Error('Use uma rota simples, exemplo: /clientes, /produtos ou /agenda/servicos.');
  if (p.startsWith('/_')) throw new Error('Rotas começando com /_ são reservadas.');
  if (p === '/status') throw new Error('/status é reservado para o sistema.');
  return p.toLowerCase();
}
function roleWeight(role) { return { owner: 4, admin: 3, editor: 2, viewer: 1 }[role] || 0; }

function assertSupabaseConfigured() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    const err = new Error('Supabase não configurado. Copie .env.example para .env e preencha SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.');
    err.statusCode = 503;
    throw err;
  }
}

function tableUrl(table, query = {}) {
  const url = new URL(`${SUPABASE_URL}/rest/v1/${table}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  return url;
}

async function sb(table, { method = 'GET', query = {}, body, headers = {}, prefer } = {}) {
  assertSupabaseConfigured();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const reqHeaders = {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    Accept: 'application/json',
    ...headers
  };
  if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';
  if (prefer) reqHeaders.Prefer = prefer;

  let response;
  let text = '';
  try {
    response = await fetch(tableUrl(table, query), {
      method,
      headers: reqHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    });
    text = await response.text();
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Tempo esgotado ao chamar o Supabase.');
    throw err;
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  if (text) {
    try { data = JSON.parse(text); }
    catch (_) { data = text; }
  }
  if (!response.ok) {
    const msg = data?.message || data?.error || text || `Erro Supabase ${response.status}`;
    const error = new Error(msg);
    error.statusCode = response.status;
    error.details = data;
    throw error;
  }
  return data;
}

async function selectOne(table, query = {}) {
  const rows = await sb(table, { query: { ...query, limit: 1 } });
  return rows?.[0] || null;
}
async function insertRows(table, rows) {
  const data = await sb(table, { method: 'POST', body: rows, prefer: 'return=representation' });
  return Array.isArray(data) ? data : [];
}
async function updateRows(table, query, patch) {
  const data = await sb(table, { method: 'PATCH', query, body: patch, prefer: 'return=representation' });
  return Array.isArray(data) ? data : [];
}
async function deleteRows(table, query) {
  const data = await sb(table, { method: 'DELETE', query, prefer: 'return=representation' });
  return Array.isArray(data) ? data : [];
}

function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    globalRole: user.global_role || 'user',
    createdAt: user.created_at
  };
}
function apiForClient(api) {
  return {
    id: api.id,
    projectId: api.project_id,
    name: api.name,
    path: api.path,
    type: api.type,
    method: api.method,
    access: api.access,
    statusCode: api.status_code,
    description: api.description || '',
    schemaJson: api.schema_json || {},
    fixedResponse: api.fixed_response || {},
    createdAt: api.created_at,
    updatedAt: api.updated_at
  };
}
async function getProjectMember(projectId, userId) {
  return selectOne('af_project_members', { project_id: `eq.${projectId}`, user_id: `eq.${userId}` });
}
async function canViewProject(user, project) {
  if (!user || !project) return false;
  if (user.global_role === 'admin') return true;
  return Boolean(await getProjectMember(project.id, user.id));
}
async function canEditProject(user, project) {
  if (!user || !project) return false;
  if (user.global_role === 'admin') return true;
  const member = await getProjectMember(project.id, user.id);
  return roleWeight(member?.role) >= roleWeight('editor');
}
async function canAdminProject(user, project) {
  if (!user || !project) return false;
  if (user.global_role === 'admin') return true;
  const member = await getProjectMember(project.id, user.id);
  return roleWeight(member?.role) >= roleWeight('admin');
}
async function canOwnProject(user, project) {
  if (!user || !project) return false;
  if (user.global_role === 'admin') return true;
  const member = await getProjectMember(project.id, user.id);
  return member?.role === 'owner';
}
async function projectForClient(project, user) {
  const members = await sb('af_project_members', { query: { project_id: `eq.${project.id}`, select: '*' } });
  const userIds = [...new Set(members.map((m) => m.user_id))];
  let users = [];
  if (userIds.length) users = await sb('af_users', { query: { id: `in.(${userIds.join(',')})`, select: 'id,name,email' } });
  const userById = Object.fromEntries(users.map((u) => [u.id, u]));
  const currentMember = members.find((m) => m.user_id === user.id);
  return {
    id: project.id,
    name: project.name,
    slug: project.slug,
    description: project.description || '',
    ownerId: project.owner_id,
    apiKeyPreview: project.api_key_preview,
    createdAt: project.created_at,
    updatedAt: project.updated_at,
    currentUserRole: user.global_role === 'admin' ? 'admin_global' : currentMember?.role,
    canEdit: await canEditProject(user, project),
    canAdmin: await canAdminProject(user, project),
    canOwn: await canOwnProject(user, project),
    members: members.map((m) => ({
      userId: m.user_id,
      name: userById[m.user_id]?.name || 'Usuário removido',
      email: userById[m.user_id]?.email || '',
      role: m.role,
      joinedAt: m.joined_at
    }))
  };
}
async function ensureUniqueProjectSlug(baseSlug, exceptId = null) {
  const base = safeSlug(baseSlug);
  let candidate = base;
  let counter = 2;
  while (true) {
    const existing = await selectOne('af_projects', { slug: `eq.${candidate}` });
    if (!existing || existing.id === exceptId) return candidate;
    candidate = `${base}-${counter++}`;
  }
}
async function logAudit(projectId, userId, action, details = '') {
  try {
    await insertRows('af_audit_logs', [{
      id: id('log'), project_id: projectId || null, user_id: userId || null,
      action, details: String(details || '').slice(0, 600), created_at: nowIso()
    }]);
  } catch (err) {
    console.warn('Falha ao salvar auditoria:', err.message);
  }
}
function endpointUrl(project, api) { return `/api/${project.slug}${api.path}`; }

function exportPayload(project, projectClient, apis, rows) {
  const apiById = Object.fromEntries(apis.map((api) => [api.id, api]));
  return {
    ok: true,
    version: 2,
    exportedAt: nowIso(),
    project: projectClient,
    apis: apis.map(apiForClient),
    data: rows.map((row) => ({
      id: row.id,
      apiId: row.api_id,
      apiPath: apiById[row.api_id]?.path || null,
      itemId: row.item_id,
      data: row.data,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }))
  };
}

function flattenObject(value, prefix = '', out = {}) {
  if (Array.isArray(value)) {
    out[prefix || 'value'] = JSON.stringify(value);
    return out;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const next = prefix ? `${prefix}.${key}` : key;
      flattenObject(child, next, out);
    }
    return out;
  }
  out[prefix || 'value'] = value ?? '';
  return out;
}

function csvCell(value) {
  const text = value && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

function exportCsv(project, apis, rows) {
  const apiById = Object.fromEntries(apis.map((api) => [api.id, api]));
  const records = rows.map((row) => {
    const api = apiById[row.api_id] || {};
    return {
      apiPath: api.path || '',
      apiName: api.name || '',
      itemId: row.item_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      values: flattenObject(row.data || {})
    };
  });
  const dataKeys = [...new Set(records.flatMap((record) => Object.keys(record.values)))].sort();
  const dataColumns = dataKeys.map((key) => `data.${key}`);
  const columns = ['projectSlug', 'projectName', 'apiPath', 'apiName', 'itemId', 'createdAt', 'updatedAt', ...dataColumns];
  const lines = [
    columns.map(csvCell).join(';'),
    ...records.map((record) => columns.map((column) => {
      const base = {
        projectSlug: project.slug,
        projectName: project.name,
        apiPath: record.apiPath,
        apiName: record.apiName,
        itemId: record.itemId,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt
      };
      const value = column.startsWith('data.') ? record.values[column.slice(5)] : base[column];
      return csvCell(value ?? '');
    }).join(';'))
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

function exportTxt(project, apis, rows) {
  const apiById = Object.fromEntries(apis.map((api) => [api.id, api]));
  const rowsByApi = rows.reduce((acc, row) => {
    (acc[row.api_id] ||= []).push(row);
    return acc;
  }, {});
  const lines = [];
  lines.push('API Factory - Extracao de dados');
  lines.push(`Projeto: ${project.name} (${project.slug})`);
  lines.push(`Exportado em: ${nowIso()}`);
  lines.push('');
  for (const api of apis) {
    const apiRows = rowsByApi[api.id] || [];
    lines.push(`API: ${api.name}`);
    lines.push(`Rota: /api/${project.slug}${api.path}`);
    lines.push(`Tipo: ${api.type}`);
    lines.push(`Registros: ${apiRows.length}`);
    if (api.type === 'fixed') {
      lines.push('Resposta fixa:');
      lines.push(JSON.stringify(api.fixed_response || {}, null, 2));
    }
    for (const row of apiRows) {
      lines.push('');
      lines.push(`- Item: ${row.item_id}`);
      lines.push(`  Criado: ${row.created_at}`);
      lines.push(`  Atualizado: ${row.updated_at}`);
      lines.push(JSON.stringify(row.data || {}, null, 2));
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }
  const orphanRows = rows.filter((row) => !apiById[row.api_id]);
  if (orphanRows.length) {
    lines.push('Registros sem API encontrada:');
    for (const row of orphanRows) lines.push(JSON.stringify(row, null, 2));
  }
  return lines.join('\n');
}

function markdownDocs(project, apis) {
  const lines = [];
  lines.push(`# ${project.name}`);
  lines.push('');
  lines.push(`Base: \`${APP_BASE_URL}/api/${project.slug}\``);
  lines.push('');
  lines.push('## Autenticação');
  lines.push('');
  lines.push('- APIs públicas não precisam de chave.');
  lines.push('- APIs protegidas usam `Authorization: Bearer SUA_CHAVE` ou `x-api-key: SUA_CHAVE`.');
  lines.push('- Gere/copiar a chave do projeto dentro do painel.');
  lines.push('');
  lines.push('## Rotas');
  lines.push('');
  if (!apis.length) lines.push('Nenhuma API criada ainda.');
  for (const api of apis) {
    const url = `/api/${project.slug}${api.path}`;
    lines.push(`### ${api.name}`);
    lines.push('');
    lines.push(`- Tipo: **${api.type === 'crud' ? 'CRUD completo' : 'Resposta fixa'}**`);
    lines.push(`- Acesso: **${api.access === 'apiKey' ? 'Protegida por chave' : 'Pública'}**`);
    lines.push(`- Endpoint: \`${url}\``);
    lines.push('');
    if (api.type === 'crud') {
      lines.push('| Método | Rota | Ação |');
      lines.push('|---|---|---|');
      lines.push(`| GET | \`${url}\` | Listar itens |`);
      lines.push(`| POST | \`${url}\` | Criar item |`);
      lines.push(`| GET | \`${url}/:id\` | Buscar item |`);
      lines.push(`| PUT | \`${url}/:id\` | Substituir item |`);
      lines.push(`| PATCH | \`${url}/:id\` | Editar item |`);
      lines.push(`| DELETE | \`${url}/:id\` | Deletar item |`);
      lines.push('');
      lines.push('```bash');
      const auth = api.access === 'apiKey' ? ` \\\n  -H "Authorization: Bearer SUA_CHAVE"` : '';
      lines.push(`curl -X POST ${APP_BASE_URL}${url}${auth} \\\n  -H "Content-Type: application/json" \\\n  -d '{"nome":"Exemplo","ativo":true}'`);
      lines.push('```');
    } else {
      lines.push('```bash');
      const method = api.method === 'ANY' ? 'GET' : api.method;
      const auth = api.access === 'apiKey' ? ` \\\n  -H "Authorization: Bearer SUA_CHAVE"` : '';
      lines.push(`curl -X ${method} ${APP_BASE_URL}${url}${auth}`);
      lines.push('```');
    }
    lines.push('');
  }
  return lines.join('\n');
}

function openApiDoc(project, apis) {
  const paths = {};
  for (const api of apis) {
    const base = `/api/${project.slug}${api.path}`;
    const security = api.access === 'apiKey' ? [{ ApiKeyAuth: [] }] : [];
    if (api.type === 'crud') {
      paths[base] = {
        get: { summary: `Listar ${api.name}`, security, parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }, { name: 'limit', in: 'query', schema: { type: 'integer' } }, { name: 'offset', in: 'query', schema: { type: 'integer' } }], responses: { 200: { description: 'Lista de itens' } } },
        post: { summary: `Criar ${api.name}`, security, responses: { 201: { description: 'Item criado' }, 409: { description: 'ID duplicado' } } }
      };
      paths[`${base}/{id}`] = {
        get: { summary: 'Buscar por ID', security, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Item encontrado' }, 404: { description: 'Item não encontrado' } } },
        patch: { summary: 'Editar parcialmente', security, responses: { 200: { description: 'Item editado' } } },
        put: { summary: 'Substituir', security, responses: { 200: { description: 'Item substituído' } } },
        delete: { summary: 'Excluir', security, responses: { 200: { description: 'Item excluído' } } }
      };
      paths[`${base}/_bulk`] = {
        post: { summary: 'Criar vários itens', security, responses: { 201: { description: 'Itens criados/importados' } } },
        delete: { summary: 'Limpar coleção', security, responses: { 200: { description: 'Coleção limpa' } } }
      };
    } else {
      const method = (api.method === 'ANY' ? 'get' : String(api.method || 'GET').toLowerCase());
      paths[base] = { [method]: { summary: api.name, description: api.description || '', security, responses: { [String(api.status_code || 200)]: { description: 'Resposta fixa' } } } };
    }
  }
  return {
    openapi: '3.0.3',
    info: { title: `${project.name} API`, version: '1.0.0', description: project.description || 'Documentação gerada automaticamente pelo API Factory.' },
    servers: [{ url: APP_BASE_URL }],
    components: { securitySchemes: { ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'x-api-key' } } },
    paths
  };
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  return Object.fromEntries(header.split(';').filter(Boolean).map((part) => {
    const [key, ...rest] = part.trim().split('=');
    return [decodeURIComponent(key), decodeURIComponent(rest.join('='))];
  }));
}
function setSessionCookie(res, token) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  res.setHeader('Set-Cookie', `api_factory_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}`);
}
function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'api_factory_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}
async function getSessionUser(req) {
  const token = parseCookies(req).api_factory_session;
  if (!token) return null;
  const tokenHash = sha256(token);
  const session = await selectOne('af_sessions', { token_hash: `eq.${tokenHash}`, select: '*' });
  if (!session || new Date(session.expires_at) <= new Date()) return null;
  return selectOne('af_users', { id: `eq.${session.user_id}`, select: '*' });
}
function send(res, statusCode, body, headers = {}) {
  const cors = ENABLE_CORS ? {
    'Access-Control-Allow-Origin': CORS_ORIGIN,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
    'Access-Control-Max-Age': '86400'
  } : {};
  res.writeHead(statusCode, {
    'X-Content-Type-Options': 'nosniff',
    ...cors,
    ...headers
  });
  res.end(body);
}
function json(res, statusCode, data, headers = {}) {
  send(res, statusCode, JSON.stringify(data, null, 2), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  });
}
function errorJson(res, statusCode, message, details) {
  json(res, statusCode, { ok: false, error: message, details });
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let raw = '';
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Payload muito grande. Limite: 2MB.'));
        req.destroy();
        return;
      }
      raw += chunk.toString();
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch (_) { reject(new Error('JSON inválido no corpo da requisição.')); }
    });
    req.on('error', reject);
  });
}
function serveStatic(req, res, pathname) {
  let filePath = pathname === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, pathname.replace(/^\//, ''));
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden');
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) return send(res, 404, 'Not found');
  const ext = path.extname(resolved).toLowerCase();
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml; charset=utf-8' };
  send(res, 200, fs.readFileSync(resolved), { 'Content-Type': types[ext] || 'application/octet-stream' });
}
function getBearerOrApiKey(req) {
  const auth = req.headers.authorization || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return req.headers['x-api-key'] || '';
}
const ipHits = new Map();
function basicRateLimit(req, res) {
  const ip = req.socket.remoteAddress || 'local';
  const bucket = ipHits.get(ip) || { count: 0, reset: Date.now() + 60_000 };
  if (Date.now() > bucket.reset) { bucket.count = 0; bucket.reset = Date.now() + 60_000; }
  bucket.count += 1; ipHits.set(ip, bucket);
  if (bucket.count > 800) { errorJson(res, 429, 'Muitas requisições. Aguarde um pouco.'); return false; }
  return true;
}

async function systemHealth() {
  const requiredTables = ['af_users','af_sessions','af_projects','af_project_members','af_apis','af_collection_items','af_audit_logs'];
  const health = {
    ok: false,
    app: APP_NAME,
    timestamp: nowIso(),
    node: process.version,
    storage: 'supabase',
    configured: Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY),
    supabaseUrl: SUPABASE_URL ? SUPABASE_URL.replace(/https:\/\/([^.]+).*/, 'https://$1.supabase.co') : null,
    tables: {},
    missingTables: [],
    env: {
      allowRegistration: ALLOW_REGISTRATION,
      corsOrigin: ENABLE_CORS ? CORS_ORIGIN : 'disabled',
      maxBodyMb: Math.round(MAX_BODY_BYTES / 1024 / 1024),
      maxBulkItems: MAX_BULK_ITEMS
    }
  };
  if (!health.configured) {
    health.error = 'SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausente no .env.';
    return health;
  }
  for (const table of requiredTables) {
    try {
      await sb(table, { query: { select: '*', limit: 1 } });
      health.tables[table] = 'ok';
    } catch (err) {
      health.tables[table] = err.message;
      health.missingTables.push(table);
    }
  }
  health.ok = health.missingTables.length === 0;
  return health;
}

async function authRoutes(req, res, pathname) {
  if (pathname === '/_auth/me' && req.method === 'GET') {
    const user = await getSessionUser(req).catch(() => null);
    return json(res, 200, { ok: true, user: toPublicUser(user), allowRegistration: ALLOW_REGISTRATION, appName: APP_NAME, storage: 'supabase', configured: Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) });
  }
  if (pathname === '/_auth/register' && req.method === 'POST') {
    if (!ALLOW_REGISTRATION) return errorJson(res, 403, 'Cadastro desativado pelo servidor.');
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (name.length < 2) return errorJson(res, 400, 'Informe um nome válido.');
    if (!/^\S+@\S+\.\S+$/.test(email)) return errorJson(res, 400, 'Informe um e-mail válido.');
    if (password.length < 6) return errorJson(res, 400, 'A senha precisa ter pelo menos 6 caracteres.');
    if (await selectOne('af_users', { email: `eq.${email}` })) return errorJson(res, 409, 'Esse e-mail já está cadastrado.');
    const user = makeUser(name, email, password, 'user');
    await insertRows('af_users', [user]);
    await logAudit(null, user.id, 'user.registered', `Usuário ${email} criou conta.`);
    return json(res, 201, { ok: true, user: toPublicUser(user) });
  }
  if (pathname === '/_auth/login' && req.method === 'POST') {
    const body = await readBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = await selectOne('af_users', { email: `eq.${email}`, select: '*' });
    if (!verifyPassword(user, password)) return errorJson(res, 401, 'E-mail ou senha inválidos.');
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
    await insertRows('af_sessions', [{ id: id('sess'), token_hash: sha256(token), user_id: user.id, created_at: nowIso(), expires_at: expiresAt }]);
    setSessionCookie(res, token);
    await logAudit(null, user.id, 'auth.login', `Login de ${email}.`);
    return json(res, 200, { ok: true, user: toPublicUser(user) });
  }
  if (pathname === '/_auth/logout' && req.method === 'POST') {
    const token = parseCookies(req).api_factory_session;
    if (token) await deleteRows('af_sessions', { token_hash: `eq.${sha256(token)}` }).catch(() => {});
    clearSessionCookie(res);
    return json(res, 200, { ok: true });
  }
  return false;
}

async function appRoutes(req, res, pathname, url) {
  const user = await getSessionUser(req);
  if (!user) return errorJson(res, 401, 'Faça login para continuar.');

  if (pathname === '/_app/summary' && req.method === 'GET') {
    const projects = await visibleProjects(user);
    const projectIds = projects.map((p) => p.id);
    const apis = projectIds.length ? await sb('af_apis', { query: { project_id: `in.(${projectIds.join(',')})`, select: 'id,type' } }) : [];
    return json(res, 200, { ok: true, counts: { projects: projects.length, apis: apis.length, crudApis: apis.filter((a) => a.type === 'crud').length, fixedApis: apis.filter((a) => a.type === 'fixed').length } });
  }

  if (pathname === '/_app/projects' && req.method === 'GET') {
    const projects = await visibleProjects(user);
    const enriched = [];
    for (const p of projects) enriched.push(await projectForClient(p, user));
    return json(res, 200, { ok: true, projects: enriched });
  }

  if (pathname === '/_app/projects' && req.method === 'POST') {
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    if (name.length < 2) return errorJson(res, 400, 'Informe o nome do projeto.');
    const slug = await ensureUniqueProjectSlug(body.slug || name);
    const apiKey = createPlainApiKey();
    const createdAt = nowIso();
    const project = { id: id('proj'), name: name.slice(0, 100), slug, description: String(body.description || '').trim().slice(0, 400), owner_id: user.id, api_key_hash: sha256(apiKey), api_key_preview: `${apiKey.slice(0, 12)}...`, created_at: createdAt, updated_at: createdAt };
    await insertRows('af_projects', [project]);
    await insertRows('af_project_members', [{ project_id: project.id, user_id: user.id, role: 'owner', joined_at: createdAt }]);
    await logAudit(project.id, user.id, 'project.created', `Projeto ${slug} criado.`);
    return json(res, 201, { ok: true, project: await projectForClient(project, user), apiKey });
  }

  const projectMatch = pathname.match(/^\/_app\/projects\/([^/]+)(?:\/(.*))?$/);
  if (projectMatch) {
    const projectId = projectMatch[1];
    const action = projectMatch[2] || '';
    const project = await selectOne('af_projects', { id: `eq.${projectId}`, select: '*' });
    if (!project || !(await canViewProject(user, project))) return errorJson(res, 404, 'Projeto não encontrado.');


    if (!action && req.method === 'PATCH') {
      if (!(await canAdminProject(user, project))) return errorJson(res, 403, 'Você não pode editar esse projeto.');
      const body = await readBody(req);
      const patch = { updated_at: nowIso() };
      if (body.name !== undefined) {
        const name = String(body.name || '').trim();
        if (name.length < 2) return errorJson(res, 400, 'Informe um nome válido.');
        patch.name = name.slice(0, 100);
      }
      if (body.description !== undefined) patch.description = String(body.description || '').trim().slice(0, 400);
      if (body.slug !== undefined && String(body.slug).trim()) patch.slug = await ensureUniqueProjectSlug(body.slug, project.id);
      const updated = (await updateRows('af_projects', { id: `eq.${project.id}` }, patch))[0];
      await logAudit(project.id, user.id, 'project.updated', `Projeto ${project.slug} editado.`);
      return json(res, 200, { ok: true, project: await projectForClient(updated || { ...project, ...patch }, user) });
    }

    if (!action && req.method === 'DELETE') {
      if (!(await canOwnProject(user, project))) return errorJson(res, 403, 'Apenas owner/admin global pode excluir o projeto.');
      await logAudit(project.id, user.id, 'project.deleted', `Projeto ${project.slug} excluído.`);
      await deleteRows('af_projects', { id: `eq.${project.id}` });
      return json(res, 200, { ok: true });
    }

    if (action === 'metrics' && req.method === 'GET') {
      const apis = await sb('af_apis', { query: { project_id: `eq.${project.id}`, order: 'created_at.asc', select: '*' } });
      const rows = await sb('af_collection_items', { query: { project_id: `eq.${project.id}`, select: 'api_id,id' } });
      const countByApi = rows.reduce((acc, row) => { acc[row.api_id] = (acc[row.api_id] || 0) + 1; return acc; }, {});
      return json(res, 200, { ok: true, apis: apis.map((api) => ({ ...apiForClient(api), itemCount: countByApi[api.id] || 0 })) });
    }

    if (action === 'apis' && req.method === 'GET') {
      const apis = await sb('af_apis', { query: { project_id: `eq.${project.id}`, order: 'created_at.desc', select: '*' } });
      return json(res, 200, { ok: true, apis: apis.map(apiForClient) });
    }

    if (action === 'apis' && req.method === 'POST') {
      if (!(await canEditProject(user, project))) return errorJson(res, 403, 'Você não pode criar APIs nesse projeto.');
      const body = await readBody(req);
      const apiPath = normalizeApiPath(body.path || body.route);
      const existing = await selectOne('af_apis', { project_id: `eq.${project.id}`, path: `eq.${apiPath}` });
      if (existing) return errorJson(res, 409, 'Já existe uma API com essa rota nesse projeto.');
      const type = body.type === 'crud' ? 'crud' : 'fixed';
      const method = type === 'crud' ? 'ANY' : String(body.method || 'GET').toUpperCase();
      const access = body.access === 'apiKey' ? 'apiKey' : 'public';
      const statusCode = Math.max(100, Math.min(599, Number(body.statusCode || 200)));
      const createdAt = nowIso();
      const api = { id: id('api'), project_id: project.id, name: String(body.name || apiPath).trim().slice(0, 100), description: String(body.description || '').trim().slice(0, 600), path: apiPath, type, method, access, status_code: statusCode, fixed_response: body.fixedResponse || { ok: true }, schema_json: body.schemaJson || body.schema || {}, created_at: createdAt, updated_at: createdAt };
      await insertRows('af_apis', [api]);
      if (type === 'crud' && Array.isArray(body.initialItems)) {
        const rows = body.initialItems.slice(0, 100).map((item) => {
          const rowId = String(item.id || id('row'));
          const now = nowIso();
          return { id: id('item'), project_id: project.id, api_id: api.id, item_id: rowId, data: { ...item, id: rowId, createdAt: item.createdAt || now, updatedAt: item.updatedAt || now }, created_at: now, updated_at: now };
        });
        if (rows.length) await insertRows('af_collection_items', rows);
      }
      await logAudit(project.id, user.id, 'api.created', `API ${apiPath} criada.`);
      return json(res, 201, { ok: true, api: apiForClient(api), endpoint: endpointUrl(project, api) });
    }

    if (action === 'regenerate-key' && req.method === 'POST') {
      if (!(await canAdminProject(user, project))) return errorJson(res, 403, 'Você não pode gerar chave nesse projeto.');
      const apiKey = createPlainApiKey();
      await updateRows('af_projects', { id: `eq.${project.id}` }, { api_key_hash: sha256(apiKey), api_key_preview: `${apiKey.slice(0, 12)}...`, updated_at: nowIso() });
      await logAudit(project.id, user.id, 'project.key.regenerated', 'Chave do projeto regenerada.');
      return json(res, 200, { ok: true, apiKey, preview: `${apiKey.slice(0, 12)}...` });
    }

    if (action === 'members' && req.method === 'POST') {
      if (!(await canAdminProject(user, project))) return errorJson(res, 403, 'Você não pode gerenciar equipe nesse projeto.');
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const role = ['admin', 'editor', 'viewer'].includes(body.role) ? body.role : 'viewer';
      const memberUser = await selectOne('af_users', { email: `eq.${email}`, select: '*' });
      if (!memberUser) return errorJson(res, 404, 'Essa pessoa precisa criar conta primeiro.');
      if (memberUser.id === project.owner_id) return errorJson(res, 400, 'O dono já faz parte do projeto.');
      const existing = await getProjectMember(project.id, memberUser.id);
      if (existing) await updateRows('af_project_members', { project_id: `eq.${project.id}`, user_id: `eq.${memberUser.id}` }, { role });
      else await insertRows('af_project_members', [{ project_id: project.id, user_id: memberUser.id, role, joined_at: nowIso() }]);
      await logAudit(project.id, user.id, 'member.upserted', `${email} como ${role}.`);
      return json(res, 200, { ok: true });
    }

    const removeMember = action.match(/^members\/([^/]+)$/);
    if (removeMember && req.method === 'DELETE') {
      if (!(await canAdminProject(user, project))) return errorJson(res, 403, 'Você não pode remover membros.');
      const userId = removeMember[1];
      if (userId === project.owner_id) return errorJson(res, 400, 'Não é possível remover o dono do projeto.');
      await deleteRows('af_project_members', { project_id: `eq.${project.id}`, user_id: `eq.${userId}` });
      await logAudit(project.id, user.id, 'member.removed', `Membro ${userId} removido.`);
      return json(res, 200, { ok: true });
    }

    if (action === 'docs' && req.method === 'GET') {
      const apis = await sb('af_apis', { query: { project_id: `eq.${project.id}`, order: 'created_at.asc', select: '*' } });
      return send(res, 200, markdownDocs(project, apis), { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' });
    }

    if (action === 'export' && req.method === 'GET') {
      const format = String(url.searchParams.get('format') || 'json').toLowerCase();
      const apis = await sb('af_apis', { query: { project_id: `eq.${project.id}`, order: 'created_at.asc', select: '*' } });
      const rows = await sb('af_collection_items', { query: { project_id: `eq.${project.id}`, order: 'created_at.asc', select: '*' } });
      const filenameBase = `${project.slug}-dados`;
      if (format === 'txt') {
        return send(res, 200, exportTxt(project, apis, rows), {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename="${filenameBase}.txt"`
        });
      }
      if (format === 'csv' || format === 'excel') {
        return send(res, 200, exportCsv(project, apis, rows), {
          'Content-Type': 'text/csv; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename="${filenameBase}.csv"`
        });
      }
      return json(res, 200, exportPayload(project, await projectForClient(project, user), apis, rows), {
        'Content-Disposition': `attachment; filename="${filenameBase}.json"`
      });
    }


    if (action === 'import' && req.method === 'POST') {
      if (!(await canEditProject(user, project))) return errorJson(res, 403, 'Você não pode importar nesse projeto.');
      const body = await readBody(req);
      const mode = body.mode === 'replace' ? 'replace' : 'append';
      const sourceApis = Array.isArray(body.apis) ? body.apis : [];
      const sourceRows = Array.isArray(body.data) ? body.data : [];
      if (mode === 'replace') {
        await deleteRows('af_collection_items', { project_id: `eq.${project.id}` });
        await deleteRows('af_apis', { project_id: `eq.${project.id}` });
      }
      const importedApiByOldId = {};
      const importedApiByPath = {};
      let apiCount = 0;
      for (const source of sourceApis.slice(0, 200)) {
        let apiPath;
        try { apiPath = normalizeApiPath(source.path); } catch (_) { continue; }
        let finalPath = apiPath;
        let counter = 2;
        while (await selectOne('af_apis', { project_id: `eq.${project.id}`, path: `eq.${finalPath}` })) finalPath = `${apiPath}-${counter++}`;
        const now = nowIso();
        const api = {
          id: id('api'), project_id: project.id,
          name: String(source.name || finalPath).trim().slice(0, 100),
          description: String(source.description || '').trim().slice(0, 600),
          path: finalPath,
          type: source.type === 'crud' ? 'crud' : 'fixed',
          method: source.type === 'crud' ? 'ANY' : String(source.method || 'GET').toUpperCase(),
          access: source.access === 'apiKey' ? 'apiKey' : 'public',
          status_code: Math.max(100, Math.min(599, Number(source.statusCode || source.status_code || 200))),
          fixed_response: source.fixedResponse || source.fixed_response || { ok: true },
          schema_json: source.schemaJson || source.schema_json || {},
          created_at: now, updated_at: now
        };
        await insertRows('af_apis', [api]);
        importedApiByOldId[source.id || source.apiId] = api;
        importedApiByPath[source.path] = api;
        importedApiByPath[finalPath] = api;
        apiCount += 1;
      }
      let rowCount = 0;
      const rowsToInsert = [];
      for (const source of sourceRows.slice(0, MAX_BULK_ITEMS)) {
        const targetApi = importedApiByOldId[source.apiId || source.api_id] || importedApiByPath[source.apiPath || source.path];
        if (!targetApi || targetApi.type !== 'crud') continue;
        const data = source.data && typeof source.data === 'object' ? source.data : source;
        const rowId = String(source.itemId || source.item_id || data.id || id('row'));
        const now = nowIso();
        rowsToInsert.push({ id: id('item'), project_id: project.id, api_id: targetApi.id, item_id: rowId, data: { ...data, id: rowId, updatedAt: now }, created_at: now, updated_at: now });
      }
      if (rowsToInsert.length) {
        await insertRows('af_collection_items', rowsToInsert);
        rowCount = rowsToInsert.length;
      }
      await logAudit(project.id, user.id, 'project.imported', `Importou ${apiCount} APIs e ${rowCount} itens. Modo: ${mode}.`);
      return json(res, 200, { ok: true, imported: { apis: apiCount, rows: rowCount }, mode });
    }

    if (action === 'audit' && req.method === 'GET') {
      const logs = await sb('af_audit_logs', { query: { project_id: `eq.${project.id}`, order: 'created_at.desc', limit: 100, select: '*' } });
      const userIds = [...new Set(logs.map((l) => l.user_id).filter(Boolean))];
      let users = [];
      if (userIds.length) users = await sb('af_users', { query: { id: `in.(${userIds.join(',')})`, select: 'id,name,email' } });
      const byId = Object.fromEntries(users.map((u) => [u.id, u]));
      return json(res, 200, { ok: true, logs: logs.map((l) => ({ id: l.id, action: l.action, details: l.details, createdAt: l.created_at, user: byId[l.user_id] || null })) });
    }
  }

  const apiMatch = pathname.match(/^\/_app\/apis\/([^/]+)(?:\/(.*))?$/);
  if (apiMatch) {
    const apiId = apiMatch[1];
    const action = apiMatch[2] || '';
    const api = await selectOne('af_apis', { id: `eq.${apiId}`, select: '*' });
    if (!api) return errorJson(res, 404, 'API não encontrada.');
    const project = await selectOne('af_projects', { id: `eq.${api.project_id}`, select: '*' });
    if (!project || !(await canEditProject(user, project))) return errorJson(res, 403, 'Sem permissão para editar essa API.');


    if (!action && req.method === 'PATCH') {
      const body = await readBody(req);
      const patch = { updated_at: nowIso() };
      if (body.name !== undefined) {
        const name = String(body.name || '').trim();
        if (name.length < 2) return errorJson(res, 400, 'Informe o nome da API.');
        patch.name = name.slice(0, 100);
      }
      if (body.description !== undefined) patch.description = String(body.description || '').trim().slice(0, 600);
      if (body.path !== undefined || body.route !== undefined) {
        const nextPath = normalizeApiPath(body.path || body.route);
        const existing = await selectOne('af_apis', { project_id: `eq.${project.id}`, path: `eq.${nextPath}` });
        if (existing && existing.id !== api.id) return errorJson(res, 409, 'Já existe outra API com essa rota nesse projeto.');
        patch.path = nextPath;
      }
      if (body.type !== undefined) patch.type = body.type === 'crud' ? 'crud' : 'fixed';
      if (body.method !== undefined) patch.method = patch.type === 'crud' || api.type === 'crud' ? 'ANY' : String(body.method || 'GET').toUpperCase();
      if (body.access !== undefined) patch.access = body.access === 'apiKey' ? 'apiKey' : 'public';
      if (body.statusCode !== undefined || body.status_code !== undefined) patch.status_code = Math.max(100, Math.min(599, Number(body.statusCode || body.status_code || 200)));
      if (body.fixedResponse !== undefined) patch.fixed_response = body.fixedResponse;
      if (body.schemaJson !== undefined || body.schema !== undefined) patch.schema_json = body.schemaJson || body.schema || {};
      if (patch.type === 'crud') patch.method = 'ANY';
      const updated = (await updateRows('af_apis', { id: `eq.${api.id}` }, patch))[0];
      await logAudit(project.id, user.id, 'api.updated', `API ${api.path} editada.`);
      return json(res, 200, { ok: true, api: apiForClient(updated || { ...api, ...patch }), endpoint: endpointUrl(project, updated || { ...api, ...patch }) });
    }

    if (action === 'duplicate' && req.method === 'POST') {
      let basePath = `${api.path}-copia`;
      let candidate = basePath;
      let counter = 2;
      while (await selectOne('af_apis', { project_id: `eq.${project.id}`, path: `eq.${candidate}` })) candidate = `${basePath}-${counter++}`;
      const newApi = { ...api, id: id('api'), path: candidate, name: `${api.name} cópia`.slice(0, 100), created_at: nowIso(), updated_at: nowIso() };
      delete newApi.project;
      await insertRows('af_apis', [newApi]);
      await logAudit(project.id, user.id, 'api.duplicated', `${api.path} duplicada para ${candidate}.`);
      return json(res, 201, { ok: true, api: apiForClient(newApi), endpoint: endpointUrl(project, newApi) });
    }

    if (action === 'clear' && req.method === 'POST') {
      if (api.type !== 'crud') return errorJson(res, 400, 'Apenas APIs CRUD têm dados para limpar.');
      await deleteRows('af_collection_items', { api_id: `eq.${api.id}` });
      await logAudit(project.id, user.id, 'api.data.cleared', `Dados de ${api.path} limpos.`);
      return json(res, 200, { ok: true });
    }

    if (!action && req.method === 'DELETE') {
      await deleteRows('af_collection_items', { api_id: `eq.${api.id}` });
      await deleteRows('af_apis', { id: `eq.${api.id}` });
      await logAudit(project.id, user.id, 'api.deleted', `API ${api.path} excluída.`);
      return json(res, 200, { ok: true });
    }
  }

  return false;
}

async function visibleProjects(user) {
  if (user.global_role === 'admin') return sb('af_projects', { query: { order: 'created_at.desc', select: '*' } });
  const memberships = await sb('af_project_members', { query: { user_id: `eq.${user.id}`, select: 'project_id' } });
  const ids = memberships.map((m) => m.project_id);
  if (!ids.length) return [];
  return sb('af_projects', { query: { id: `in.(${ids.join(',')})`, order: 'created_at.desc', select: '*' } });
}

async function dynamicApiRoute(req, res, pathname, url) {
  if (!pathname.startsWith('/api/')) return false;
  if (pathname === '/api/status' && req.method === 'GET') {
    return json(res, 200, { ok: true, app: APP_NAME, storage: 'supabase', timestamp: nowIso() });
  }
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 2) return false;
  const slug = parts[1];
  const project = await selectOne('af_projects', { slug: `eq.${slug}`, select: '*' });
  if (!project) return errorJson(res, 404, 'Projeto não encontrado.');
  const remaining = '/' + parts.slice(2).join('/');
  const apis = await sb('af_apis', { query: { project_id: `eq.${project.id}`, order: 'created_at.asc', select: '*' } });
  if (remaining === '/_docs' && req.method === 'GET') return send(res, 200, markdownDocs(project, apis), { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' });
  if (remaining === '/_openapi.json' && req.method === 'GET') return json(res, 200, openApiDoc(project, apis));
  let api = null;
  let itemId = null;
  for (const candidate of apis) {
    if (remaining === candidate.path) { api = candidate; break; }
    if (candidate.type === 'crud' && remaining.startsWith(candidate.path + '/')) {
      api = candidate;
      itemId = decodeURIComponent(remaining.slice(candidate.path.length + 1));
      break;
    }
  }
  if (!api) return errorJson(res, 404, 'API não encontrada nesse projeto.');

  if (api.access === 'apiKey') {
    const provided = getBearerOrApiKey(req);
    if (!provided || sha256(provided) !== project.api_key_hash) return errorJson(res, 401, 'API protegida. Envie Authorization: Bearer SUA_CHAVE ou x-api-key.');
  }
  if (api.type === 'fixed') {
    if (api.method !== 'ANY' && api.method !== req.method) return errorJson(res, 405, `Use ${api.method} nessa API.`);
    return json(res, Number(api.status_code || 200), { ok: true, data: api.fixed_response, meta: { project: project.slug, endpoint: `/api/${project.slug}${api.path}` } });
  }
  return handleCrudApi(req, res, api, project, itemId, url);
}

async function handleCrudApi(req, res, api, project, itemId, url) {
  if (itemId === '_bulk') {
    if (req.method === 'POST') {
      const body = await readBody(req);
      const items = Array.isArray(body) ? body : (Array.isArray(body.items) ? body.items : []);
      if (!items.length) return errorJson(res, 400, 'Envie um array ou { "items": [...] }.');
      if (items.length > MAX_BULK_ITEMS) return errorJson(res, 400, `Limite de ${MAX_BULK_ITEMS} itens por importação.`);
      const upsert = url.searchParams.get('upsert') === 'true' || body.upsert === true;
      let created = 0;
      let updated = 0;
      for (const item of items) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return errorJson(res, 400, 'Cada item precisa ser um objeto JSON.');
        const rowId = String(item.id || id('row'));
        const now = nowIso();
        const existing = await selectOne('af_collection_items', { api_id: `eq.${api.id}`, item_id: `eq.${rowId}`, select: '*' });
        const data = { ...item, id: rowId, createdAt: item.createdAt || existing?.data?.createdAt || now, updatedAt: now };
        if (existing) {
          if (!upsert) return errorJson(res, 409, `ID duplicado: ${rowId}. Use ?upsert=true para substituir.`);
          await updateRows('af_collection_items', { id: `eq.${existing.id}` }, { data, updated_at: now });
          updated += 1;
        } else {
          await insertRows('af_collection_items', [{ id: id('item'), project_id: project.id, api_id: api.id, item_id: rowId, data, created_at: now, updated_at: now }]);
          created += 1;
        }
      }
      return json(res, 201, { ok: true, created, updated, total: created + updated });
    }
    if (req.method === 'DELETE') {
      await deleteRows('af_collection_items', { api_id: `eq.${api.id}` });
      return json(res, 200, { ok: true, cleared: true });
    }
    return errorJson(res, 405, 'Use POST ou DELETE em /_bulk.');
  }

  if (req.method === 'GET' && !itemId) {
    const limit = Math.min(MAX_LIST_LIMIT, Math.max(1, Number(url.searchParams.get('limit') || DEFAULT_LIST_LIMIT)));
    const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
    const q = String(url.searchParams.get('q') || '').toLowerCase().trim();
    let rows = await sb('af_collection_items', { query: { api_id: `eq.${api.id}`, order: 'created_at.desc', limit, offset, select: '*' } });
    let items = rows.map((r) => r.data || { id: r.item_id });
    if (q) items = items.filter((item) => JSON.stringify(item).toLowerCase().includes(q));
    const sort = String(url.searchParams.get('sort') || '').trim();
    const order = String(url.searchParams.get('order') || 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc';
    if (sort) {
      items.sort((a, b) => {
        const av = a?.[sort]; const bv = b?.[sort];
        if (av === bv) return 0;
        return (av > bv ? 1 : -1) * (order === 'desc' ? -1 : 1);
      });
    }
    return json(res, 200, { ok: true, count: items.length, limit, offset, data: items });
  }
  if (req.method === 'POST' && !itemId) {
    const body = await readBody(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return errorJson(res, 400, 'Envie um objeto JSON. Para vários itens, use /_bulk.');
    const rowId = String(body.id || id('row'));
    const upsert = url.searchParams.get('upsert') === 'true';
    const existing = await selectOne('af_collection_items', { api_id: `eq.${api.id}`, item_id: `eq.${rowId}`, select: '*' });
    if (existing && !upsert) return errorJson(res, 409, `Já existe um item com id ${rowId}. Use ?upsert=true para substituir.`);
    const now = nowIso();
    const data = { ...body, id: rowId, createdAt: body.createdAt || existing?.data?.createdAt || now, updatedAt: now };
    if (existing) {
      await updateRows('af_collection_items', { id: `eq.${existing.id}` }, { data, updated_at: now });
      return json(res, 200, { ok: true, upserted: true, data });
    }
    await insertRows('af_collection_items', [{ id: id('item'), project_id: project.id, api_id: api.id, item_id: rowId, data, created_at: now, updated_at: now }]);
    return json(res, 201, { ok: true, data });
  }
  if (!itemId) return errorJson(res, 405, 'Operação inválida para essa rota.');
  const row = await selectOne('af_collection_items', { api_id: `eq.${api.id}`, item_id: `eq.${itemId}`, select: '*' });
  if (req.method === 'GET') {
    if (!row) return errorJson(res, 404, 'Item não encontrado.');
    return json(res, 200, { ok: true, data: row.data });
  }
  if (req.method === 'PATCH' || req.method === 'PUT') {
    if (!row) return errorJson(res, 404, 'Item não encontrado.');
    const body = await readBody(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return errorJson(res, 400, 'Envie um objeto JSON.');
    const now = nowIso();
    const nextData = req.method === 'PUT'
      ? { ...body, id: itemId, createdAt: row.data?.createdAt || row.created_at, updatedAt: now }
      : { ...(row.data || {}), ...body, id: itemId, updatedAt: now };
    await updateRows('af_collection_items', { id: `eq.${row.id}` }, { data: nextData, updated_at: now });
    return json(res, 200, { ok: true, data: nextData });
  }
  if (req.method === 'DELETE') {
    if (!row) return errorJson(res, 404, 'Item não encontrado.');
    await deleteRows('af_collection_items', { id: `eq.${row.id}` });
    return json(res, 200, { ok: true, deleted: itemId });
  }
  return errorJson(res, 405, 'Método não permitido nessa API CRUD.');
}

async function ensureSeed() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.warn('\n[CONFIG] Supabase ainda não configurado. Copie .env.example para .env.\n');
    return;
  }
  try {
    const admin = await selectOne('af_users', { email: `eq.${ADMIN_EMAIL}`, select: '*' });
    if (admin) return;
    const createdAt = nowIso();
    const user = makeUser('Administrador', ADMIN_EMAIL, ADMIN_PASSWORD, 'admin');
    const apiKey = createPlainApiKey();
    const project = { id: id('proj'), name: 'Projeto Demo', slug: 'demo', description: 'Projeto de exemplo usando Supabase como banco real.', owner_id: user.id, api_key_hash: sha256(apiKey), api_key_preview: `${apiKey.slice(0, 12)}...`, created_at: createdAt, updated_at: createdAt };
    const ping = { id: id('api'), project_id: project.id, name: 'Ping público', description: 'Endpoint simples para testar se o projeto está online.', path: '/ping', type: 'fixed', method: 'GET', access: 'public', status_code: 200, fixed_response: { ok: true, message: 'pong', storage: 'supabase' }, schema_json: {}, created_at: createdAt, updated_at: createdAt };
    const clientes = { id: id('api'), project_id: project.id, name: 'Clientes', description: 'CRUD de exemplo protegido por chave.', path: '/clientes', type: 'crud', method: 'ANY', access: 'apiKey', status_code: 200, fixed_response: {}, schema_json: { nome: 'string', telefone: 'string', plano: 'string' }, created_at: createdAt, updated_at: createdAt };
    await insertRows('af_users', [user]);
    await insertRows('af_projects', [project]);
    await insertRows('af_project_members', [{ project_id: project.id, user_id: user.id, role: 'owner', joined_at: createdAt }]);
    await insertRows('af_apis', [ping, clientes]);
    await insertRows('af_collection_items', [
      { id: id('item'), project_id: project.id, api_id: clientes.id, item_id: 'cli_1', data: { id: 'cli_1', nome: 'Maria Silva', telefone: '81999990000', plano: 'Mensal', createdAt }, created_at: createdAt, updated_at: createdAt },
      { id: id('item'), project_id: project.id, api_id: clientes.id, item_id: 'cli_2', data: { id: 'cli_2', nome: 'João Santos', telefone: '81988880000', plano: 'Avulso', createdAt }, created_at: createdAt, updated_at: createdAt }
    ]);
    await logAudit(project.id, user.id, 'seed.created', 'Seed inicial criado no Supabase.');
    console.log('\n==============================================');
    console.log(`${APP_NAME} configurado com Supabase.`);
    console.log(`Login admin: ${ADMIN_EMAIL}`);
    console.log(`Senha admin: ${ADMIN_PASSWORD}`);
    console.log(`Chave API demo: ${apiKey}`);
    console.log('Copie essa chave agora se quiser testar /api/demo/clientes.');
    console.log('==============================================\n');
  } catch (err) {
    console.warn('\n[SUPABASE] Não consegui inicializar o seed.');
    console.warn('Confira se você colou o SQL em supabase/setup.sql no SQL Editor.');
    console.warn(`Erro: ${err.message}\n`);
  }
}

const server = http.createServer(async (req, res) => {
  if (!basicRateLimit(req, res)) return;
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);
  if (req.method === 'OPTIONS') return send(res, 204, '');
  try {
    if (pathname === '/_system/health' && req.method === 'GET') return json(res, 200, await systemHealth());
    const authHandled = await authRoutes(req, res, pathname);
    if (authHandled !== false) return;
    if (pathname.startsWith('/_app/')) {
      const handled = await appRoutes(req, res, pathname, url);
      if (handled !== false) return;
    }
    const apiHandled = await dynamicApiRoute(req, res, pathname, url);
    if (apiHandled !== false) return;
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, pathname);
    return errorJson(res, 404, 'Rota não encontrada.');
  } catch (err) {
    console.error(err);
    return errorJson(res, err.statusCode || 500, err.message || 'Erro interno.', err.details || undefined);
  }
});

ensureSeed().finally(() => {
  server.listen(PORT, HOST, () => {
    console.log(`${APP_NAME} rodando em http://localhost:${PORT}`);
    console.log(`Banco: ${SUPABASE_URL ? 'Supabase configurado' : 'Supabase pendente'}`);
  });
});
