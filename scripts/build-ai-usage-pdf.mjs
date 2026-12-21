// Renders AI-USAGE.md to a print-friendly PDF at web/public/AI-USAGE.pdf.
// Run: npm run docs:pdf   (needs a local Chrome, or the Playwright Chromium).
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(root, 'AI-USAGE.md');
const outPath = path.join(root, 'web', 'public', 'AI-USAGE.pdf');

const markdown = await readFile(sourcePath, 'utf8');
const body = marked.parse(markdown);

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>AI usage — Vintri Technologies Staff Software Engineer exercise</title>
<style>
  @page { size: A4; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    color: #1c1813;
    font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-size: 10.5pt;
    line-height: 1.5;
  }
  h1 { font-size: 22pt; line-height: 1.15; margin: 0 0 8pt; }
  h2 { font-size: 14pt; margin: 20pt 0 6pt; padding-bottom: 3pt; border-bottom: 1.5px solid #e6a532; }
  h3 { font-size: 11.5pt; margin: 14pt 0 4pt; }
  p { margin: 6pt 0; }
  ul, ol { margin: 6pt 0; padding-left: 18pt; }
  li { margin: 3pt 0; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 9pt; background: #f3efe8; padding: 1px 4px; border-radius: 3px; }
  pre { background: #f3efe8; padding: 8pt 10pt; border-radius: 5px; white-space: pre-wrap; font-size: 9pt; }
  pre code { background: none; padding: 0; }
  table { width: 100%; border-collapse: collapse; margin: 8pt 0 12pt; font-size: 9.2pt; }
  th, td { text-align: left; vertical-align: top; border: 1px solid #cfc7ba; padding: 4pt 6pt; }
  th { background: #f6efe3; }
  blockquote { margin: 8pt 0; padding: 5pt 10pt; border-left: 3px solid #e6a532; background: #fbf7ee; }
  blockquote p { margin: 0; }
  h1 + p { color: #5b5348; }
  a { color: #8a5a00; text-decoration: underline; }
  hr { border: none; border-top: 1px solid #d9d0c2; margin: 16pt 0; }
</style>
</head>
<body>
${body}
</body>
</html>`;

await mkdir(path.dirname(outPath), { recursive: true });

let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
} catch {
  browser = await chromium.launch();
}

const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({
  path: outPath,
  format: 'A4',
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate:
    '<div style="width:100%;text-align:center;font-size:8px;color:#777;">AI usage — Vintri Technologies Staff Software Engineer exercise · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
  margin: { top: '16mm', bottom: '18mm', left: '16mm', right: '16mm' },
});
await browser.close();

console.log(`wrote ${outPath}`);
