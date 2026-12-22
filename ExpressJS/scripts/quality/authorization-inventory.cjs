// Read-only inventory of the router actually mounted by app.js.
const fs = require('node:fs');
const path = require('node:path');
const espree = require('espree');
const root = path.resolve(__dirname, '../..');
const output = path.resolve(root, '../docs/quality/authorization-audit');
const walk = (node, visit) => {
  if (!node || typeof node !== 'object') return;
  if (node.type) visit(node);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'range') continue;
    if (Array.isArray(value)) value.forEach(item => walk(item, visit));
    else if (value && typeof value === 'object') walk(value, visit);
  }
};
const files = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const name = path.join(directory, entry.name);
  return entry.isDirectory() ? files(name) : name.endsWith('.routes.js') ? [name] : [];
});
const declarations = [];
for (const file of files(path.join(root, 'src/routes'))) {
  const source = fs.readFileSync(file, 'utf8');
  const ast = espree.parse(source, { ecmaVersion: 'latest', sourceType: 'script', loc: true, range: true });
  walk(ast, node => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression' || node.callee.object.name !== 'router') return;
    const method = node.callee.property.name;
    if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) return;
    const [url, ...handlers] = node.arguments;
    // The shared auth limiter is an additional layer, not another endpoint.
    if (handlers.length === 1 && source.slice(...handlers[0].range) === 'authSecurity.limit') return;
    const paths = url.type === 'ArrayExpression' ? url.elements.map(item => item.value) : [url.value];
    for (const endpoint of paths) declarations.push({ method: method.toUpperCase(), path: endpoint,
      source: path.relative(root, file).replaceAll('\\', '/'), line: node.loc.start.line,
      middleware: handlers.slice(0, -1).map(item => source.slice(...item.range).replace(/\s+/g, ' ')).join(' | '),
      handler: source.slice(...handlers.at(-1).range).replace(/\s+/g, ' '),
    });
  });
}
const router = require('../../src/routes/common/shared/api.routes');
const actual = new Set(router.stack.filter(layer => layer.route).flatMap(layer =>
  Object.keys(layer.route.methods).flatMap(method => [layer.route.path].flat().map(url => `${method.toUpperCase()} ${url}`))));
const rows = declarations.filter(row => actual.has(`${row.method} ${row.path}`)).sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
if (new Set(rows.map(row => `${row.method} ${row.path}`)).size !== actual.size) throw new Error('Inventory does not match runtime router');
const csv = values => values.map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'routes.csv'), [csv(Object.keys(rows[0])), ...rows.map(row => csv(Object.values(row)))].join('\n') + '\n');
fs.writeFileSync(path.join(output, 'routes.json'), JSON.stringify(rows, null, 2) + '\n');
const reviewMap = JSON.parse(fs.readFileSync(path.join(output, 'family-review.json'), 'utf8'));
const families = [...new Set(rows.map(row => row.source))].sort().map(source => {
  const name = path.basename(source, '.routes.js');
  const review = reviewMap[name];
  if (!review) throw new Error(`Missing family review: ${source}`);
  const services = review.services.map(service => `src/services/${service}.service.js`);
  const tests = review.tests.map(test => `src/tests/${test}.test.js`);
  for (const reference of [...services, ...tests]) if (!fs.existsSync(path.join(root, reference))) throw new Error(`Missing evidence file: ${reference}`);
  return { source, endpoints: rows.filter(row => row.source === source).length, scope: review.scope,
    services: services.join(' | '), existingTestReferences: tests.join(' | '), notes: review.notes };
});
fs.writeFileSync(path.join(output, 'family-review.csv'), [csv(Object.keys(families[0])), ...families.map(row => csv(Object.values(row)))].join('\n') + '\n');
console.log(JSON.stringify({ endpoints: actual.size, routeFiles: new Set(rows.map(row => row.source)).size,
  withoutRouteRbac: rows.filter(row => !/authorize|permission\(/.test(row.middleware)).map(row => `${row.method} ${row.path}`) }, null, 2));
module.exports = { rows, output, csv };
