const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = __dirname;
const checks = [];
function check(name, fn) {
  try {
    const result = fn();
    if (result === false) throw new Error('retornou falso');
    checks.push({ name, ok: true });
  } catch (err) {
    checks.push({ name, ok: false, error: err.message });
  }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

check('server.js existe', () => fs.existsSync(path.join(root, 'server.js')));
check('public/index.html existe', () => fs.existsSync(path.join(root, 'public', 'index.html')));
check('public/app.js existe', () => fs.existsSync(path.join(root, 'public', 'app.js')));
check('public/style.css existe', () => fs.existsSync(path.join(root, 'public', 'style.css')));
check('supabase/setup.sql existe', () => fs.existsSync(path.join(root, 'supabase', 'setup.sql')));
check('.env.example existe', () => fs.existsSync(path.join(root, '.env.example')));
check('server.js sem erro de sintaxe', () => {
  const res = spawnSync(process.execPath, ['--check', path.join(root, 'server.js')], { encoding: 'utf8' });
  if (res.status !== 0) throw new Error(res.stderr || res.stdout);
});
check('public/app.js sem erro de sintaxe', () => {
  const res = spawnSync(process.execPath, ['--check', path.join(root, 'public', 'app.js')], { encoding: 'utf8' });
  if (res.status !== 0) throw new Error(res.stderr || res.stdout);
});
check('SQL contém tabelas principais', () => {
  const sql = read('supabase/setup.sql');
  for (const table of ['af_users','af_projects','af_project_members','af_apis','af_collection_items','af_audit_logs']) {
    if (!sql.includes(table)) throw new Error(`faltando ${table}`);
  }
});
check('SQL contém colunas novas de API', () => {
  const sql = read('supabase/setup.sql');
  for (const col of ['description text', 'schema_json jsonb']) {
    if (!sql.includes(col)) throw new Error(`faltando ${col}`);
  }
});
check('healthcheck público existe', () => read('server.js').includes("/_system/health"));
check('OpenAPI automático existe', () => read('server.js').includes("_openapi.json") && read('server.js').includes('openApiDoc'));
check('edição de API existe', () => read('server.js').includes("req.method === 'PATCH'") && read('public/app.js').includes('openEditApi'));
check('import/export existe', () => read('server.js').includes("action === 'import'") && read('public/app.js').includes('importProject'));
check('bulk CRUD existe', () => read('server.js').includes("itemId === '_bulk'"));
check('CORS configurável existe', () => read('server.js').includes('CORS_ORIGIN') && read('.env.example').includes('ENABLE_CORS'));
check('não depende de pacote pago/externo', () => {
  const pkg = JSON.parse(read('package.json'));
  if (pkg.dependencies && Object.keys(pkg.dependencies).length) throw new Error('há dependências externas');
});

const passed = checks.filter(c => c.ok).length;
for (const c of checks) console.log(`${c.ok ? '✅' : '❌'} ${c.name}${c.ok ? '' : ' — ' + c.error}`);
console.log(`\n${passed}/${checks.length} testes passaram.`);
if (passed !== checks.length) process.exit(1);
