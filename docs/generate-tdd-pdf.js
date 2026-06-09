/**
 * Generates TECHNICAL-DESIGN-DOCUMENT.pdf from markdown via HTML + Chrome/Edge
 * Run: node docs/generate-tdd-pdf.js
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const DOCS = __dirname;
const MD = path.join(DOCS, 'TECHNICAL-DESIGN-DOCUMENT.md');
const HTML = path.join(DOCS, 'TECHNICAL-DESIGN-DOCUMENT.html');
const PDF = path.join(DOCS, 'TECHNICAL-DESIGN-DOCUMENT.pdf');

const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

const CSS = `
  @page { margin: 2cm; }
  body {
    font-family: Calibri, 'Segoe UI', Arial, sans-serif;
    font-size: 11pt;
    line-height: 1.45;
    color: #212121;
    max-width: 900px;
    margin: 0 auto;
    padding: 24px;
  }
  h1 { color: #1a237e; font-size: 28pt; border-bottom: 3px solid #1565C0; padding-bottom: 8px; }
  h2 { color: #1a237e; font-size: 18pt; border-bottom: 2px solid #1565C0; margin-top: 28px; }
  h3 { color: #1565C0; font-size: 14pt; margin-top: 20px; }
  h4 { color: #424242; font-size: 12pt; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 10pt; }
  th { background: #1a237e; color: #fff; text-align: left; padding: 8px 10px; }
  td, th { border: 1px solid #ccc; padding: 6px 10px; }
  tr:nth-child(even) { background: #f5f5f5; }
  code { font-family: Consolas, monospace; background: #E3F2FD; padding: 1px 4px; font-size: 9pt; }
  pre {
    background: #E3F2FD;
    padding: 12px;
    overflow-x: auto;
    font-size: 9pt;
    border-left: 4px solid #1565C0;
  }
  pre code { background: none; padding: 0; }
  blockquote { border-left: 4px solid #1565C0; margin: 0; padding-left: 16px; color: #424242; }
  hr { border: none; border-top: 1px solid #ccc; margin: 24px 0; }
  .cover { text-align: center; padding: 80px 0 40px; }
  .cover h1 { border: none; font-size: 32pt; }
  .cover p { color: #757575; font-size: 14pt; }
  .mermaid-note { font-style: italic; color: #757575; background: #f5f5f5; padding: 12px; }
`;

function mdToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inCode = false;
  let codeLang = '';
  let inTable = false;
  let tableRows = [];

  const flushTable = () => {
    if (!tableRows.length) return;
    out.push('<table>');
    tableRows.forEach((row, idx) => {
      const tag = idx === 0 ? 'th' : 'td';
      const cellTag = idx === 0 ? 'th' : 'td';
      if (idx === 1 && row.every((c) => /^[\s\-:]+$/.test(c))) return;
      const isHeader = idx === 0;
      const isSep =
        idx === 1 && row.every((c) => /^[\s\-:]+$/.test(c.replace(/\|/g, '')));
      if (isSep) return;
      out.push('<tr>');
      row.forEach((cell) => {
        const t = isHeader ? 'th' : 'td';
        out.push(`<${t}>${inlineHtml(cell)}</${t}>`);
      });
      out.push('</tr>');
    });
    out.push('</table>');
    tableRows = [];
    inTable = false;
  };

  const inlineHtml = (text) =>
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();

    if (t.startsWith('```')) {
      if (!inCode) {
        flushTable();
        inCode = true;
        codeLang = t.slice(3).trim();
        if (codeLang === 'mermaid') {
          out.push('<p class="mermaid-note">[Architecture diagram — see draw.io files in docs/]</p>');
          inCode = 'mermaid';
        } else {
          out.push('<pre><code>');
        }
      } else {
        if (inCode === 'mermaid') {
          /* skip until close */
        } else {
          out.push('</code></pre>');
        }
        inCode = false;
        codeLang = '';
      }
      continue;
    }

    if (inCode === 'mermaid') continue;
    if (inCode) {
      out.push(line.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '\n');
      continue;
    }

    if (t.startsWith('|')) {
      const cells = t
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      tableRows.push(cells);
      inTable = true;
      continue;
    } else if (inTable) {
      flushTable();
    }

    if (!t) continue;
    if (t === '---') {
      out.push('<hr/>');
      continue;
    }
    if (t.startsWith('# ')) {
      out.push(`<h1>${inlineHtml(t.slice(2))}</h1>`);
      continue;
    }
    if (t.startsWith('## ')) {
      out.push(`<h2>${inlineHtml(t.slice(3))}</h2>`);
      continue;
    }
    if (t.startsWith('### ')) {
      out.push(`<h3>${inlineHtml(t.slice(4))}</h3>`);
      continue;
    }
    if (t.startsWith('#### ')) {
      out.push(`<h4>${inlineHtml(t.slice(5))}</h4>`);
      continue;
    }
    if (/^[-*] /.test(t)) {
      out.push(`<li>${inlineHtml(t.slice(2))}</li>`);
      continue;
    }
    if (/^\d+\. /.test(t)) {
      out.push(`<li>${inlineHtml(t.replace(/^\d+\.\s*/, ''))}</li>`);
      continue;
    }
    out.push(`<p>${inlineHtml(t)}</p>`);
  }

  flushTable();

  let html = out.join('\n');
  html = html.replace(/(<li>[\s\S]*?<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`);
  return html;
}

function findBrowser() {
  for (const p of CHROME_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function printPdf(browser, htmlPath, pdfPath) {
  const fileUrl = 'file:///' + htmlPath.replace(/\\/g, '/');
  const r = spawnSync(
    browser,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--print-to-pdf=${pdfPath}`,
      '--no-pdf-header-footer',
      fileUrl,
    ],
    { timeout: 120000, encoding: 'utf8' }
  );
  return r.status === 0 && fs.existsSync(pdfPath);
}

function main() {
  const md = fs.readFileSync(MD, 'utf8');
  const coverEnd = md.indexOf('## 1. Document Control');
  const cover = coverEnd > 0 ? md.slice(0, coverEnd) : '';
  const body = coverEnd > 0 ? md.slice(coverEnd) : md;

  const title = (cover.match(/^# (.+)/m) || [])[1] || 'Technical Design Document';
  const subtitle = (cover.match(/^## (.+)/m) || [])[1] || '';

  const page = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  <style>${CSS}</style>
</head>
<body>
  <div class="cover">
    <h1>${title}</h1>
    <p>${subtitle}</p>
    <p>GCP-Only Architecture | transporthub-e8f99 | May 2026</p>
  </div>
  <hr/>
  ${mdToHtml(body)}
  <hr/>
  <p style="text-align:center;color:#757575;font-size:9pt;">
    GTM Intelligence Platform — Technical Design Document v1.0 | May 2026
  </p>
</body>
</html>`;

  fs.writeFileSync(HTML, page, 'utf8');
  console.log(`Created: ${HTML}`);

  const browser = findBrowser();
  if (!browser) {
    console.error(
      'Chrome or Edge not found. Open TECHNICAL-DESIGN-DOCUMENT.html in a browser and Print → Save as PDF.'
    );
    process.exit(1);
  }

  if (printPdf(browser, HTML, PDF)) {
    console.log(`Created: ${PDF}`);
    return;
  }

  console.error('PDF print failed. Open the HTML file and use Print → Save as PDF.');
  process.exit(1);
}

main();
