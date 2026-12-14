import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Render offline from existing local sources. Runtime packages stay outside the application.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '../..');
const cliRoot = process.env.DIAGRAM_CLI_ROOT;
const runtimeRoot = process.env.DIAGRAM_RUNTIME_PACKAGES;
const chrome = process.env.DIAGRAM_CHROMIUM;
if (!cliRoot || !runtimeRoot || !chrome) throw new Error('Set DIAGRAM_CLI_ROOT, DIAGRAM_RUNTIME_PACKAGES and DIAGRAM_CHROMIUM.');
const require = createRequire(import.meta.url);
const resolveFrom = (name, dir) => require.resolve(name, { paths: [dir] });
const { renderMermaid } = await import(pathToFileURL(resolveFrom('@mermaid-js/mermaid-cli', cliRoot)));
const puppeteer = (await import(pathToFileURL(resolveFrom('puppeteer', cliRoot)))).default;
const sharp = require(resolveFrom('sharp', runtimeRoot));
const { instance } = await import(pathToFileURL(resolveFrom('@viz-js/viz', runtimeRoot)));
const viz = await instance();
const catalog = JSON.parse(await fs.readFile(path.join(root, 'catalog.json'), 'utf8'));
const output = path.join(root, 'export');
await fs.mkdir(output, { recursive: true });
const config = {
  theme: 'base', look: 'classic', htmlLabels: false,
  themeVariables: {
    fontFamily: 'Arial', fontSize: '16px', primaryColor: '#f1f5f9',
    primaryTextColor: '#111827', primaryBorderColor: '#475569',
    lineColor: '#475569', secondaryColor: '#eaf2f8', tertiaryColor: '#fff7df',
    edgeLabelBackground: '#ffffff', clusterBkg: '#f8fafc', clusterBorder: '#94a3b8',
  },
  flowchart: { htmlLabels: false, curve: 'linear', nodeSpacing: 28, rankSpacing: 48 },
  sequence: { useMaxWidth: false, wrap: true, actorMargin: 32, width: 155, messageMargin: 35 },
  er: { useMaxWidth: false, entityPadding: 12, fontSize: 16 },
};
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const catalogOnly = process.argv.includes('--catalog-only');
const browser = catalogOnly ? null : await puppeteer.launch({ executablePath: chrome, headless: true });
const metrics = [];
try {
  for (const item of catalog) {
    for (const ref of item.sources) await fs.access(path.join(repo, ref));
    if (item.generated || catalogOnly) {
      for (const ext of ['svg', 'png']) await fs.access(path.join(output, `${item.id}.${ext}`));
      const size = await sharp(path.join(output, `${item.id}.png`)).metadata();
      metrics.push({ id: item.id, pngWidth: size.width, pngHeight: size.height });
      continue;
    }
    const extension = item.id === '13-use-case-overview' ? 'dot' : 'mmd';
    const definition = await fs.readFile(path.join(root, 'source', `${item.id}.${extension}`), 'utf8');
    let svg;
    if (extension === 'dot') svg = viz.renderString(definition, { format: 'svg', engine: 'dot' });
    else svg = Buffer.from((await renderMermaid(browser, definition, 'svg', {
      mermaidConfig: config, backgroundColor: 'white', viewport: { width: 2200, height: 1400 }, svgId: `diagram-${item.id}`,
    })).data).toString('utf8');
    if (svg.includes('<foreignObject')) throw new Error(`Non-portable HTML labels in ${item.id}`);
    // Preserve leading spaces in Mermaid's per-word tspans in Word / librsvg too.
    svg = svg.replace('<svg ', '<svg xml:space="preserve" ');
    svg = svg.replace('</style>', '.edgeLabel rect.background{fill:#fff!important;opacity:1!important;}</style>');
    await fs.writeFile(path.join(output, `${item.id}.svg`), svg);
    const input = sharp(Buffer.from(svg), { density: 180 });
    const metadata = await input.metadata();
    const width = Math.max(1600, Math.min(3200, metadata.width));
    await input.resize({ width }).flatten({ background: 'white' }).png().toFile(path.join(output, `${item.id}.png`));
    metrics.push({ id: item.id, svgWidth: metadata.width, svgHeight: metadata.height, pngWidth: width });
    console.log(`Rendered ${item.id}`);
  }
} finally { if (browser) await browser.close(); }

const cards = catalog.map(d => `<article id="${d.id}"><h2>${escape(d.title)}</h2><p class="meta">${escape(d.type)} — Mục ${escape(d.section)}</p><a href="${d.generated?'full-erd.html':`export/${d.id}.svg`}"><img src="export/${d.generated?'16-erd-overview':d.id}.svg" alt="${escape(d.title)}" loading="lazy"></a><p>${escape(d.note)}</p><p><a href="export/${d.id}.svg">SVG</a> · <a href="export/${d.id}.png">PNG</a> · <a href="source/${d.id}.${d.sourceFormat || (d.id === '13-use-case-overview' ? 'dot' : 'mmd')}">Nguồn chỉnh sửa</a>${d.generated?' · <a href="full-erd.html">Tìm kiếm / phóng to ERD đầy đủ</a>':''}</p><details><summary>Đối chiếu mã nguồn</summary><ul>${d.sources.map(s => `<li><a href="../../${s}">${escape(s)}</a></li>`).join('')}</ul></details></article>`).join('\n');
await fs.writeFile(path.join(root, 'index.html'), `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sơ đồ EduMoet</title><style>body{margin:0;background:#f3f5f7;color:#17212d;font:16px/1.55 Arial,sans-serif}main{max-width:1200px;margin:auto;padding:32px}h1{margin-top:0}article{background:white;border:1px solid #cbd5e1;border-radius:8px;padding:24px;margin:28px 0}img{display:block;max-width:100%;height:auto;max-height:1100px;margin:24px auto}.meta{color:#475569}a{color:#07598e}details{font-size:14px}@media print{main{padding:0}article{break-before:page;border:0;padding:0}img{max-height:85vh}details{display:none}}</style><main><h1>Bộ sơ đồ hệ thống EduMoet</h1><p>${catalog.length} hình, gồm ngữ cảnh, thành phần, ERD, lớp, tuần tự, hoạt động, trạng thái, triển khai và use case.</p><p>Mốc code: origin/Develop <strong>388194a</strong>, ngày 14/12/2026. Riêng triển khai local đối chiếu Compose ở commit <strong>33665e7</strong> chưa merge. Bản nguồn và ghi chú phạm vi đi kèm từng hình.</p><p><a href="full-erd.html">Mở ERD tổng thể 58 collection — tìm kiếm và phóng to</a></p>${cards}</main></html>`);
await fs.writeFile(path.join(root, 'all-diagrams.md'), '# Sơ đồ EduMoet\n\n' + catalog.map(d => `## ${d.title}\n\nMục báo cáo: ${d.section}.\n\n![${d.title}](export/${d.generated?'16-erd-overview':d.id}.png)\n\n${d.note}\n`).join('\n'));
await fs.writeFile(path.join(root, 'render-metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
console.log(`Done: ${catalog.length} SVG + PNG, index.html, all-diagrams.md`);
