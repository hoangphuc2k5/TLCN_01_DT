import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '../..');
const require = createRequire(import.meta.url);
const catalog = JSON.parse(await fs.readFile(path.join(root, 'catalog.json'), 'utf8'));
const models = new Map();
async function collectModels(directory) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await collectModels(file);
    else if (file.endsWith('.model.js')) {
      const model = require(file);
      if (model.modelName) models.set(model.modelName, model);
    }
  }
}
await collectModels(path.join(repo, 'ExpressJS/src/models'));
let fields = 0;
const issues = [];
for (const item of catalog) {
  const extension = item.sourceFormat || (item.id === '13-use-case-overview' ? 'dot' : 'mmd');
  const source = await fs.readFile(path.join(root, `source/${item.id}.${extension}`), 'utf8');
  for (const ref of item.sources) await fs.access(path.join(repo, ref));
  for (const format of ['png', 'svg']) {
    const file = path.join(root, `export/${item.id}.${format}`);
    if ((await fs.stat(file)).size < 100) issues.push(`Empty output: ${file}`);
  }
  if (source.trim().startsWith('erDiagram')) {
    for (const entity of source.matchAll(/^\s*(?:"([^"]+)"|(\w+))\s*\{([^}]+)\}/gm)) {
      const name = entity[1] || entity[2];
      const model = models.get(name);
      if (!model) { issues.push(`Missing Mongoose model ${name}`); continue; }
      for (const line of entity[3].trim().split('\n')) {
        const field = line.trim().split(/\s+/)[1];
        if (!field) continue;
        fields++;
        if (!model.schema.path(field)) issues.push(`${item.id}: ${name}.${field} does not exist`);
      }
    }
  }
}
const types = new Set(catalog.map(item => item.type));
if (catalog.some(item => item.id === '16-erd-full')) {
  const full = JSON.parse(await fs.readFile(path.join(root, 'source/16-erd-full.schema.json'), 'utf8'));
  if (full.models.length !== models.size) issues.push('Full ERD is missing a Mongoose model');
  const fieldAt = (schema, name) => {
    const clean = name.replaceAll('[]', '');
    const direct = schema.path(clean);
    if (direct) return direct;
    for (const [key, type] of Object.entries(schema.paths)) {
      if (type.schema && clean.startsWith(key + '.')) return fieldAt(type.schema, clean.slice(key.length + 1));
    }
  };
  for (const model of full.models) {
    const current = models.get(model.name);
    if (!current || current.collection.name !== model.collection) issues.push(`Wrong collection ${model.name}`);
    else for (const field of model.fields) {
      fields++;
      if (!fieldAt(current.schema, field.path)) issues.push(`Unknown full ERD field ${model.name}.${field.path}`);
    }
  }
  for (const relation of full.relations) {
    const actual = fieldAt(models.get(relation.from).schema, relation.field);
    const target = fieldAt(models.get(relation.to).schema, relation.target);
    const ref = actual?.options.ref || actual?.$embeddedSchemaType?.options.ref || actual?.caster?.options.ref;
    if (!target || (relation.declared && ref !== relation.to)) issues.push(`Wrong relation ${relation.id}`);
  }
  console.log(`Full ERD: ${full.collectionCount} collections, ${full.fieldCount} fields, ${full.relations.length} relations.`);
}
if (issues.length) throw new Error(issues.join('\n'));
console.log(`${catalog.length} diagrams, ${types.size} types; all source links and ${catalog.length*2} main image files exist.`);
console.log(`${fields} displayed ERD fields match actual Mongoose schemas.`);
console.log('Semantic / layout review is recorded in README.md, not inferred from this check.');
