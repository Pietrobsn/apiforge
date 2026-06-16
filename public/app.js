const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

let state = {
  user: null,
  projects: [],
  currentProjectId: localStorage.getItem('apiFactoryProjectId') || '',
  apis: [],
  summary: null,
  docs: '',
  health: null
};

function toast(message, type = 'good') {
  const el = $('#toast');
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.add('hidden'), 3600);
}

async function apiFetch(url, options = {}) {
  const headers = options.headers || {};
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = typeof data === 'string' ? data : (data.error || 'Erro na requisição');
    throw new Error(msg);
  }
  return data;
}

function setView(authenticated) {
  $('#authView').classList.toggle('hidden', authenticated);
  $('#appView').classList.toggle('hidden', !authenticated);
}

function currentProject() {
  return state.projects.find((p) => p.id === state.currentProjectId) || state.projects[0] || null;
}

function endpointFor(api) {
  const project = currentProject();
  if (!project) return '';
  return `/api/${project.slug}${api.path}`;
}

function parseJsonOrThrow(text, fallback) {
  const value = String(text || '').trim();
  if (!value) return fallback;
  try { return JSON.parse(value); }
  catch (err) { throw new Error('JSON inválido em um dos campos.'); }
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => toast('Copiado.')).catch(() => toast('Não consegui copiar automaticamente.', 'error'));
}

async function init() {
  bindEvents();
  loadHealth();
  try {
    const me = await apiFetch('/_auth/me');
    state.user = me.user;
    setView(Boolean(state.user));
    $('#registerTab').classList.toggle('hidden', me.allowRegistration === false);
    if (state.user) await loadAll();
  } catch (err) {
    setView(false);
  }
}

function bindEvents() {
  $('#loginTab').addEventListener('click', () => switchAuth('login'));
  $('#registerTab').addEventListener('click', () => switchAuth('register'));
  $('#loginForm').addEventListener('submit', onLogin);
  $('#registerForm').addEventListener('submit', onRegister);
  $('#logoutBtn').addEventListener('click', onLogout);
  $('#projectSelect').addEventListener('change', async (e) => {
    state.currentProjectId = e.target.value;
    localStorage.setItem('apiFactoryProjectId', state.currentProjectId);
    await loadProjectData();
  });
  $('#newProjectBtn').addEventListener('click', () => $('#projectDialog').showModal());
  $('#projectForm').addEventListener('submit', onCreateProject);
  $('#apiForm').addEventListener('submit', onCreateApi);
  $('#apiSearch').addEventListener('input', renderApis);
  $('#copyBaseBtn').addEventListener('click', () => copyText(location.origin + ($('#projectBaseUrl').textContent || '')));
  $('#regenKeyBtn').addEventListener('click', onRegenerateKey);
  $('#copyNewKeyBtn').addEventListener('click', () => copyText($('#newKeyText').textContent));
  $('#testerForm').addEventListener('submit', onTestEndpoint);
  $('#memberForm').addEventListener('submit', onAddMember);
  $('#loadDocsBtn').addEventListener('click', loadDocs);
  $('#copyDocsBtn').addEventListener('click', () => copyText(state.docs || $('#docsBox').textContent));
  $('#exportCsvBtn').addEventListener('click', () => exportProject('csv'));
  $('#exportJsonBtn').addEventListener('click', () => exportProject('json'));
  $('#exportTxtBtn').addEventListener('click', () => exportProject('txt'));
  $('#importBtn').addEventListener('click', importProject);
  $('#copyOpenApiBtn').addEventListener('click', () => { const p = currentProject(); if (p) copyText(`${location.origin}/api/${p.slug}/_openapi.json`); });
  $('#refreshHealthBtn').addEventListener('click', loadHealth);
  $('#apiEditForm').addEventListener('submit', onEditApi);

  $$('.nav button').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  $$('[data-template]').forEach((btn) => btn.addEventListener('click', () => createTemplate(btn.dataset.template)));
}

function switchAuth(mode) {
  $('#loginTab').classList.toggle('active', mode === 'login');
  $('#registerTab').classList.toggle('active', mode === 'register');
  $('#loginForm').classList.toggle('hidden', mode !== 'login');
  $('#registerForm').classList.toggle('hidden', mode !== 'register');
}

async function onLogin(e) {
  e.preventDefault();
  const form = new FormData(e.currentTarget);
  try {
    await apiFetch('/_auth/login', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(form))
    });
    toast('Login feito.');
    await init();
  } catch (err) { toast(err.message, 'error'); }
}

async function onRegister(e) {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.currentTarget));
  try {
    await apiFetch('/_auth/register', { method: 'POST', body: JSON.stringify(body) });
    toast('Conta criada. Agora entre com seu e-mail.');
    switchAuth('login');
    $('#loginForm [name=email]').value = body.email;
    $('#loginForm [name=password]').value = body.password;
  } catch (err) { toast(err.message, 'error'); }
}

async function onLogout() {
  try {
    await apiFetch('/_auth/logout', { method: 'POST' });
    state.user = null;
    setView(false);
  } catch (err) { toast(err.message, 'error'); }
}

async function loadAll() {
  await Promise.all([loadProjects(), loadSummary(), loadHealth()]);
  await loadProjectData();
}

async function loadSummary() {
  try {
    const res = await apiFetch('/_app/summary');
    state.summary = res.counts;
    $('#statProjects').textContent = res.counts.projects ?? 0;
    $('#statApis').textContent = res.counts.apis ?? 0;
    $('#statCrud').textContent = res.counts.crudApis ?? 0;
    $('#statFixed').textContent = res.counts.fixedApis ?? 0;
  } catch (err) { toast(err.message, 'error'); }
}

async function loadHealth() {
  try {
    const res = await apiFetch('/_system/health');
    state.health = res;
    renderHealth();
  } catch (err) {
    $('#healthBox').innerHTML = `<span class="health-bad">Erro ao verificar: ${escapeHtml(err.message)}</span>`;
  }
}

function renderHealth() {
  const h = state.health;
  if (!h) return;
  const tableLines = Object.entries(h.tables || {}).map(([name, status]) => {
    const ok = status === 'ok';
    return `<span class="pill ${ok ? 'ok' : 'bad'}">${escapeHtml(name)}: ${ok ? 'ok' : 'erro'}</span>`;
  }).join('');
  $('#healthBox').innerHTML = `
    <div class="health-row"><strong class="${h.ok ? 'health-good' : 'health-bad'}">${h.ok ? 'Instalação OK' : 'Precisa configurar'}</strong><span>${escapeHtml(h.timestamp || '')}</span></div>
    <div class="health-grid">
      <span>Supabase: <b>${h.configured ? 'configurado' : 'pendente'}</b></span>
      <span>CORS: <b>${escapeHtml(h.env?.corsOrigin || '-')}</b></span>
      <span>Bulk: <b>${escapeHtml(h.env?.maxBulkItems || '-')} itens</b></span>
      <span>Node: <b>${escapeHtml(h.node || '-')}</b></span>
    </div>
    ${h.error ? `<p class="muted">${escapeHtml(h.error)}</p>` : ''}
    <div class="pill-row">${tableLines || '<span class="muted">Tabelas ainda não verificadas.</span>'}</div>
  `;
}

async function loadProjects() {
  const res = await apiFetch('/_app/projects');
  state.projects = res.projects;
  if (!state.projects.length) {
    state.currentProjectId = '';
    renderProjects();
    return;
  }
  if (!state.currentProjectId || !state.projects.some((p) => p.id === state.currentProjectId)) {
    state.currentProjectId = state.projects[0].id;
    localStorage.setItem('apiFactoryProjectId', state.currentProjectId);
  }
  renderProjects();
}

function renderProjects() {
  const select = $('#projectSelect');
  select.innerHTML = state.projects.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} / ${escapeHtml(p.slug)}</option>`).join('');
  select.value = state.currentProjectId;
  renderProjectBox();
}

function renderProjectBox() {
  const project = currentProject();
  if (!project) return;
  $('#projectDescription').textContent = project.description || 'Sem descrição.';
  $('#projectRole').textContent = project.currentUserRole || '-';
  $('#projectSlug').textContent = project.slug;
  $('#projectKeyPreview').textContent = project.apiKeyPreview || 'sem chave';
  $('#projectBaseUrl').textContent = `/api/${project.slug}`;
  $('#newKeyBox').classList.add('hidden');
}

async function loadProjectData() {
  renderProjectBox();
  const project = currentProject();
  if (!project) return;
  await Promise.all([loadApis(), loadAudit()]);
  renderMembers();
  const firstApi = state.apis[0];
  $('#testerForm [name=url]').value = firstApi ? endpointFor(firstApi) : `/api/${project.slug}/ping`;
}

async function loadApis() {
  const project = currentProject();
  if (!project) return;
  const res = await apiFetch(`/_app/projects/${project.id}/apis`);
  state.apis = res.apis;
  renderApis();
}

function renderApis() {
  const q = ($('#apiSearch').value || '').toLowerCase().trim();
  const apis = state.apis.filter((api) => JSON.stringify(api).toLowerCase().includes(q));
  const box = $('#apiList');
  if (!apis.length) {
    box.innerHTML = `<div class="muted">Nenhuma API encontrada nesse projeto.</div>`;
    return;
  }
  box.innerHTML = apis.map((api) => {
    const endpoint = endpointFor(api);
    return `
      <article class="api-item">
        <div class="api-item-top">
          <div>
            <h4>${escapeHtml(api.name)}</h4>
            <code>${escapeHtml(endpoint)}</code>
            ${api.description ? `<p class="muted small">${escapeHtml(api.description)}</p>` : ''}
          </div>
          <div class="api-tags">
            <span class="tag">${api.type === 'crud' ? 'CRUD' : 'FIXA'}</span>
            <span class="tag">${api.access === 'apiKey' ? 'com chave' : 'pública'}</span>
            <span class="tag">${api.method}</span>
          </div>
        </div>
        <div class="api-actions">
          <button onclick="copyText(location.origin + '${endpoint}')">Copiar URL</button>
          <button onclick="fillTester('${endpoint}', '${api.type === 'crud' ? 'GET' : (api.method === 'ANY' ? 'GET' : api.method)}', '${api.access}')">Testar</button>
          <button onclick="openEditApi('${api.id}')">Editar</button>
          <button onclick="duplicateApi('${api.id}')">Duplicar</button>
          ${api.type === 'crud' ? `<button onclick="clearApi('${api.id}')">Limpar dados</button>` : ''}
          <button class="danger" onclick="deleteApi('${api.id}')">Excluir</button>
        </div>
      </article>
    `;
  }).join('');
}

window.fillTester = function(url, method, access) {
  switchTab('tester');
  $('#testerForm [name=url]').value = url;
  $('#testerForm [name=method]').value = method;
  if (access === 'apiKey') toast('Essa API usa chave. Cole a chave do projeto no campo API Key.');
};

window.openEditApi = function(apiId) {
  const api = state.apis.find((item) => item.id === apiId);
  if (!api) return toast('API não encontrada.', 'error');
  const form = $('#apiEditForm');
  form.elements.id.value = api.id;
  form.elements.name.value = api.name || '';
  form.elements.path.value = api.path || '';
  form.elements.description.value = api.description || '';
  form.elements.type.value = api.type || 'crud';
  form.elements.access.value = api.access || 'apiKey';
  form.elements.method.value = api.method || 'GET';
  form.elements.statusCode.value = api.statusCode || 200;
  form.elements.fixedResponse.value = JSON.stringify(api.fixedResponse || { ok: true }, null, 2);
  form.elements.schemaJson.value = JSON.stringify(api.schemaJson || {}, null, 2);
  $('#apiEditDialog').showModal();
};

async function onEditApi(e) {
  e.preventDefault();
  const form = Object.fromEntries(new FormData(e.currentTarget));
  let body;
  try {
    body = {
      ...form,
      statusCode: Number(form.statusCode || 200),
      fixedResponse: parseJsonOrThrow(form.fixedResponse, { ok: true }),
      schemaJson: parseJsonOrThrow(form.schemaJson, {})
    };
  } catch (err) { return toast(err.message, 'error'); }
  const apiId = body.id;
  delete body.id;
  try {
    await apiFetch(`/_app/apis/${apiId}`, { method: 'PATCH', body: JSON.stringify(body) });
    $('#apiEditDialog').close();
    toast('API atualizada.');
    await loadApis();
    await loadSummary();
  } catch (err) { toast(err.message, 'error'); }
}

window.duplicateApi = async function(apiId) {
  try {
    await apiFetch(`/_app/apis/${apiId}/duplicate`, { method: 'POST' });
    toast('API duplicada.');
    await loadApis();
    await loadSummary();
  } catch (err) { toast(err.message, 'error'); }
};

window.clearApi = async function(apiId) {
  if (!confirm('Limpar todos os dados dessa API CRUD?')) return;
  try {
    await apiFetch(`/_app/apis/${apiId}/clear`, { method: 'POST' });
    toast('Dados limpos.');
  } catch (err) { toast(err.message, 'error'); }
};

window.deleteApi = async function(apiId) {
  if (!confirm('Excluir essa API? Um backup será criado antes.')) return;
  try {
    await apiFetch(`/_app/apis/${apiId}`, { method: 'DELETE' });
    toast('API excluída.');
    await loadApis();
    await loadSummary();
  } catch (err) { toast(err.message, 'error'); }
};

async function onCreateProject(e) {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.currentTarget));
  try {
    const res = await apiFetch('/_app/projects', { method: 'POST', body: JSON.stringify(body) });
    $('#projectDialog').close();
    e.currentTarget.reset();
    state.currentProjectId = res.project.id;
    localStorage.setItem('apiFactoryProjectId', state.currentProjectId);
    await loadAll();
    $('#newKeyText').textContent = res.apiKey;
    $('#newKeyBox').classList.remove('hidden');
    toast('Projeto criado. Copie a chave se for usar APIs protegidas.');
  } catch (err) { toast(err.message, 'error'); }
}

async function onRegenerateKey() {
  const project = currentProject();
  if (!project) return;
  if (!confirm('Gerar nova chave? A antiga para de funcionar.')) return;
  try {
    const res = await apiFetch(`/_app/projects/${project.id}/regenerate-key`, { method: 'POST' });
    $('#newKeyText').textContent = res.apiKey;
    $('#newKeyBox').classList.remove('hidden');
    await loadProjects();
    toast('Nova chave gerada. Copie agora.');
  } catch (err) { toast(err.message, 'error'); }
}

async function onCreateApi(e) {
  e.preventDefault();
  const project = currentProject();
  if (!project) return;
  const form = Object.fromEntries(new FormData(e.currentTarget));
  let body;
  try {
    body = {
      ...form,
      statusCode: Number(form.statusCode || 200),
      fixedResponse: parseJsonOrThrow(form.fixedResponse, { ok: true }),
      initialItems: parseJsonOrThrow(form.initialItems, [])
    };
  } catch (err) { return toast(err.message, 'error'); }

  try {
    const res = await apiFetch(`/_app/projects/${project.id}/apis`, { method: 'POST', body: JSON.stringify(body) });
    toast(`API criada: ${res.endpoint}`);
    e.currentTarget.reset();
    $('#apiForm [name=statusCode]').value = 200;
    $('#apiForm [name=fixedResponse]').value = '{"ok":true,"mensagem":"Funcionando"}';
    $('#apiForm [name=initialItems]').value = '[]';
    await loadApis();
    await loadSummary();
  } catch (err) { toast(err.message, 'error'); }
}

async function createTemplate(kind) {
  const templates = {
    clientes: {
      name: 'Clientes', path: '/clientes', description: 'CRUD de clientes com nome, telefone e status.', type: 'crud', access: 'apiKey',
      initialItems: [{ nome: 'Cliente Exemplo', telefone: '81999990000', status: 'ativo' }]
    },
    produtos: {
      name: 'Produtos', path: '/produtos', description: 'CRUD de produtos com preço e disponibilidade.', type: 'crud', access: 'apiKey',
      initialItems: [{ nome: 'Produto Exemplo', preco: 49.9, ativo: true }]
    },
    agendamentos: {
      name: 'Agendamentos', path: '/agendamentos', description: 'CRUD de agendamentos para teste de agenda.', type: 'crud', access: 'apiKey',
      initialItems: [{ cliente: 'Maria', servico: 'Corte', data: new Date().toISOString().slice(0,10), status: 'marcado' }]
    },
    ping: {
      name: 'Ping público', path: '/ping-publico', description: 'Resposta fixa pública para testar status.', type: 'fixed', access: 'public', method: 'GET', statusCode: 200,
      fixedResponse: { ok: true, mensagem: 'pong' }, initialItems: []
    }
  };
  const project = currentProject();
  if (!project) return;
  const template = templates[kind];
  try {
    const res = await apiFetch(`/_app/projects/${project.id}/apis`, { method: 'POST', body: JSON.stringify(template) });
    toast(`Criado: ${res.endpoint}`);
    await loadApis();
    await loadSummary();
  } catch (err) { toast(err.message, 'error'); }
}

async function onTestEndpoint(e) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.currentTarget));
  let body = undefined;
  const headers = {};
  if (data.apiKey) headers.Authorization = `Bearer ${data.apiKey}`;
  if (!['GET', 'DELETE'].includes(data.method)) {
    body = data.body || '{}';
    headers['Content-Type'] = 'application/json';
  }
  const started = performance.now();
  $('#testerResult').textContent = 'Enviando...';
  try {
    const res = await fetch(data.url, { method: data.method, headers, body });
    const text = await res.text();
    let display = text;
    try { display = JSON.stringify(JSON.parse(text), null, 2); } catch (_) {}
    const elapsed = Math.round(performance.now() - started);
    $('#testerResult').textContent = `${res.status} ${res.statusText} • ${elapsed}ms\n\n${display}`;
  } catch (err) {
    $('#testerResult').textContent = err.message;
  }
}

function renderMembers() {
  const project = currentProject();
  const box = $('#membersList');
  if (!project) return;
  box.innerHTML = (project.members || []).map((m) => `
    <div class="member-item">
      <div>
        <strong>${escapeHtml(m.name)}</strong>
        <span>${escapeHtml(m.email)} • ${escapeHtml(m.role)}</span>
      </div>
      ${m.role !== 'owner' ? `<button class="danger" onclick="removeMember('${m.userId}')">Remover</button>` : '<span class="badge">owner</span>'}
    </div>
  `).join('') || '<p class="muted">Sem membros.</p>';
}

async function onAddMember(e) {
  e.preventDefault();
  const project = currentProject();
  if (!project) return;
  const body = Object.fromEntries(new FormData(e.currentTarget));
  try {
    await apiFetch(`/_app/projects/${project.id}/members`, { method: 'POST', body: JSON.stringify(body) });
    e.currentTarget.reset();
    await loadProjects();
    renderMembers();
    toast('Membro adicionado/atualizado.');
  } catch (err) { toast(err.message, 'error'); }
}

window.removeMember = async function(userId) {
  const project = currentProject();
  if (!project || !confirm('Remover essa pessoa do projeto?')) return;
  try {
    await apiFetch(`/_app/projects/${project.id}/members/${userId}`, { method: 'DELETE' });
    await loadProjects();
    renderMembers();
    toast('Membro removido.');
  } catch (err) { toast(err.message, 'error'); }
};

async function loadDocs() {
  const project = currentProject();
  if (!project) return;
  try {
    const res = await fetch(`/_app/projects/${project.id}/docs`);
    if (!res.ok) throw new Error(await res.text());
    state.docs = await res.text();
    $('#docsBox').textContent = state.docs;
  } catch (err) { toast(err.message, 'error'); }
}

async function exportProject(format = 'json') {
  const project = currentProject();
  if (!project) return;
  try {
    const res = await fetch(`/_app/projects/${project.id}/export?format=${encodeURIComponent(format)}`);
    if (!res.ok) throw new Error(await res.text());
    const text = await res.text();
    const ext = format === 'csv' ? 'csv' : format;
    const type = format === 'csv' ? 'text/csv;charset=utf-8' : (format === 'txt' ? 'text/plain;charset=utf-8' : 'application/json;charset=utf-8');
    downloadText(`${project.slug}-dados.${ext}`, text, type);
    toast(`Export ${ext.toUpperCase()} baixado.`);
  } catch (err) { toast(err.message, 'error'); }
}

async function importProject() {
  const project = currentProject();
  if (!project) return;
  const raw = $('#importJson').value.trim();
  if (!raw) return toast('Cole o JSON exportado antes de importar.', 'error');
  if ($('#importMode').value === 'replace' && !confirm('Isso apaga APIs e dados atuais desse projeto antes de importar. Continuar?')) return;
  let payload;
  try { payload = JSON.parse(raw); }
  catch (_) { return toast('JSON inválido.', 'error'); }
  payload.mode = $('#importMode').value;
  try {
    const res = await apiFetch(`/_app/projects/${project.id}/import`, { method: 'POST', body: JSON.stringify(payload) });
    toast(`Importado: ${res.imported.apis} APIs e ${res.imported.rows} itens.`);
    $('#importJson').value = '';
    await loadApis();
    await loadSummary();
    await loadAudit();
  } catch (err) { toast(err.message, 'error'); }
}

async function loadAudit() {
  const project = currentProject();
  if (!project) return;
  try {
    const res = await apiFetch(`/_app/projects/${project.id}/audit`);
    const box = $('#auditList');
    box.innerHTML = res.logs.map((log) => `
      <div class="audit-item">
        <strong>${escapeHtml(log.action)}</strong>
        <span>${new Date(log.createdAt).toLocaleString()} • ${escapeHtml(log.user?.email || 'sistema')}</span>
        <p>${escapeHtml(log.details || '')}</p>
      </div>
    `).join('') || '<p class="muted">Sem histórico.</p>';
  } catch (err) { /* não trava o painel */ }
}

function switchTab(tab) {
  const titles = { dashboard: 'Resumo', apis: 'APIs', tester: 'Testador', members: 'Equipe', docs: 'Docs / Exportar', audit: 'Histórico' };
  $$('.nav button').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
  $$('.tab').forEach((el) => el.classList.remove('active'));
  $(`#${tab}Tab`).classList.add('active');
  $('#pageTitle').textContent = titles[tab] || tab;
  if (tab === 'audit') loadAudit();
}

function downloadText(filename, text, type = 'application/json;charset=utf-8') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
}

init();
