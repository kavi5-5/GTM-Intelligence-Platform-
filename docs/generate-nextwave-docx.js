/**
 * Generates nextwavedoc.docx from nextwavedoc.md
 * Run: node docs/generate-nextwave-docx.js
 */
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  ShadingType,
  convertInchesToTwip,
} = require('docx');
const fs = require('fs');
const path = require('path');

const MD_PATH = path.join(__dirname, 'nextwavedoc.md');
const OUT_PATH = path.join(__dirname, 'nextwavedoc.docx');

const C = {
  navy: '1a237e',
  blue: '1565C0',
  white: 'ffffff',
  black: '212121',
  grey: '757575',
  code: '0d47a1',
  codeBg: 'E3F2FD',
  lightGrey: 'f5f5f5',
};

const sp = () => new Paragraph({ text: '', spacing: { before: 60, after: 60 } });

function stripMd(s) {
  return s
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

function parseInline(text) {
  const runs = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      runs.push(new TextRun({ text: text.slice(last, m.index), size: 20 }));
    }
    const tok = m[0];
    if (tok.startsWith('**')) {
      runs.push(new TextRun({ text: tok.slice(2, -2), bold: true, size: 20 }));
    } else if (tok.startsWith('`')) {
      runs.push(
        new TextRun({
          text: tok.slice(1, -1),
          font: 'Courier New',
          size: 18,
          color: C.code,
        })
      );
    } else {
      runs.push(new TextRun({ text: tok.slice(1, -1), italics: true, size: 20 }));
    }
    last = m.index + tok.length;
  }
  if (last < text.length) {
    runs.push(new TextRun({ text: text.slice(last), size: 20 }));
  }
  if (runs.length === 0) {
    runs.push(new TextRun({ text: stripMd(text), size: 20 }));
  }
  return runs;
}

function bodyPara(text) {
  return new Paragraph({
    children: parseInline(text),
    spacing: { before: 50, after: 50 },
  });
}

function bulletPara(text, level = 0) {
  return new Paragraph({
    children: parseInline(text),
    bullet: { level },
    spacing: { before: 36, after: 36 },
    indent: { left: convertInchesToTwip(level * 0.25 + 0.3) },
  });
}

function codePara(line) {
  return new Paragraph({
    children: [
      new TextRun({ text: line || ' ', font: 'Courier New', size: 15, color: C.code }),
    ],
    shading: { type: ShadingType.SOLID, color: C.codeBg, fill: C.codeBg },
    spacing: { before: 6, after: 6 },
    indent: { left: convertInchesToTwip(0.2) },
  });
}

function heading(level, text) {
  const t = stripMd(text);
  if (level === 1) {
    return new Paragraph({
      children: [new TextRun({ text: t, bold: true, size: 44, color: C.navy })],
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 400, after: 200 },
    });
  }
  if (level === 2) {
    return new Paragraph({
      children: [new TextRun({ text: t, bold: true, size: 28, color: C.navy })],
      heading: HeadingLevel.HEADING_2,
      border: { bottom: { color: C.blue, size: 6, style: BorderStyle.SINGLE } },
      spacing: { before: 320, after: 140 },
    });
  }
  if (level === 3) {
    return new Paragraph({
      children: [new TextRun({ text: t, bold: true, size: 24, color: C.blue })],
      heading: HeadingLevel.HEADING_3,
      spacing: { before: 240, after: 100 },
    });
  }
  return new Paragraph({
    children: [new TextRun({ text: t, bold: true, size: 22, color: C.grey })],
    heading: HeadingLevel.HEADING_4,
    spacing: { before: 180, after: 80 },
  });
}

function makeTable(headers, rows) {
  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map((h) =>
      new TableCell({
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: stripMd(h), bold: true, size: 17, color: C.white }),
            ],
          }),
        ],
        shading: { type: ShadingType.SOLID, color: C.navy, fill: C.navy },
        margins: { top: 70, bottom: 70, left: 100, right: 100 },
      })
    ),
  });
  const dataRows = rows.map((row, i) =>
    new TableRow({
      children: row.map((cell) =>
        new TableCell({
          children: [new Paragraph({ children: parseInline(String(cell ?? '')) })],
          shading: {
            type: ShadingType.SOLID,
            color: i % 2 === 0 ? C.white : C.lightGrey,
            fill: i % 2 === 0 ? C.white : C.lightGrey,
          },
          margins: { top: 50, bottom: 50, left: 100, right: 100 },
        })
      ),
    })
  );
  return new Table({
    rows: [headerRow, ...dataRows],
    width: { size: 100, type: WidthType.PERCENTAGE },
  });
}

function parseTableRow(line) {
  return line
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim());
}

function isTableSep(line) {
  return /^\|[\s\-:|]+\|$/.test(line.trim());
}

/** ASCII box diagrams and arrow flow blocks (no emoji). */
function isDiagramOrFlowLine(line) {
  const t = line.trim();
  if (!t) return false;
  if (/[┌└├│┐┘─]/.test(line)) return true;
  if (/[\u2500-\u257f]/.test(line)) return true;
  if (/^[→↓▼]/.test(t)) return true;
  if (/→/.test(line) && line.length < 200) return true;
  if (/^\s+[│▼↓→]/.test(line)) return true;
  if (/^Step [A-Z0-9]+ —/.test(t)) return true;
  if (/^Meet ends|^User |^Backend |^Google |^Transcript |^processIngest|^notifyHost|^insertRows|^GET |^POST /.test(t) && /→|▼|↓/.test(line)) return true;
  return false;
}

function isBlockStop(line) {
  const t = line.trim();
  if (!t) return true;
  if (t.startsWith('#')) return true;
  if (t.startsWith('|')) return true;
  if (t.startsWith('```')) return true;
  if (t.startsWith('- ') || t.startsWith('* ')) return true;
  if (/^\d+\. /.test(t)) return true;
  if (t === '---') return true;
  if (t.startsWith('**Q:')) return true;
  return false;
}

function markdownToElements(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const elements = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed === '---') {
      elements.push(sp());
      i++;
      continue;
    }

    if (trimmed.startsWith('```')) {
      i++;
      const codeLines = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      codeLines.forEach((cl) => elements.push(codePara(cl)));
      elements.push(sp());
      continue;
    }

    if (isDiagramOrFlowLine(line)) {
      const block = [];
      while (i < lines.length) {
        const cur = lines[i];
        if (!cur.trim()) {
          if (block.length && i + 1 < lines.length && isDiagramOrFlowLine(lines[i + 1])) {
            block.push('');
            i++;
            continue;
          }
          break;
        }
        if (block.length && isBlockStop(cur) && !isDiagramOrFlowLine(cur)) break;
        block.push(cur);
        i++;
      }
      block.forEach((bl) => elements.push(codePara(bl)));
      elements.push(sp());
      continue;
    }

    if (trimmed.startsWith('# ')) {
      elements.push(heading(1, trimmed.slice(2)));
      i++;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      elements.push(heading(2, trimmed.slice(3)));
      i++;
      continue;
    }
    if (trimmed.startsWith('### ')) {
      elements.push(heading(3, trimmed.slice(4)));
      i++;
      continue;
    }
    if (trimmed.startsWith('#### ')) {
      elements.push(heading(4, trimmed.slice(5)));
      i++;
      continue;
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseTableRow(lines[i].trim()));
        i++;
      }
      elements.push(makeTable(headers, rows));
      elements.push(sp());
      continue;
    }

    if (/^[-*] /.test(trimmed)) {
      elements.push(bulletPara(trimmed.slice(2)));
      i++;
      continue;
    }

    if (/^\d+\. /.test(trimmed)) {
      elements.push(bulletPara(trimmed.replace(/^\d+\.\s*/, ''), 0));
      i++;
      continue;
    }

    const para = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('|') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('- ') &&
      !lines[i].trim().startsWith('* ') &&
      lines[i].trim() !== '---' &&
      !/^\d+\. /.test(lines[i].trim()) &&
      !isDiagramOrFlowLine(lines[i])
    ) {
      para.push(lines[i].trim());
      i++;
    }
    elements.push(bodyPara(para.join(' ')));
  }

  return elements;
}

function buildDocumentChildren(md) {
  const coverEnd = md.indexOf('## Step 1');
  const cover = coverEnd > 0 ? md.slice(0, coverEnd) : '';
  const body = coverEnd > 0 ? md.slice(coverEnd) : md;

  const coverLines = cover.split('\n').filter((l) => l.trim());
  const title =
    coverLines.find((l) => l.startsWith('# '))?.slice(2) ||
    'Next Wave — Platform Setup and Operations Guide';

  const metaLines = coverLines
    .filter((l) => !l.startsWith('#') && l.trim() && l.trim() !== '---')
    .map((l) => stripMd(l.replace(/^\*\*|\*\*$/g, '')));

  return [
    sp(),
    sp(),
    new Paragraph({
      children: [new TextRun({ text: stripMd(title), bold: true, size: 48, color: C.navy })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 500, after: 160 },
    }),
    ...metaLines.slice(0, 4).map(
      (t) =>
        new Paragraph({
          children: [new TextRun({ text: t, size: 20, color: C.grey })],
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 80 },
        })
    ),
    new Paragraph({
      children: [new TextRun({ text: '', size: 20 })],
      border: { bottom: { color: C.blue, size: 12, style: BorderStyle.SINGLE } },
      spacing: { after: 400 },
    }),
    ...markdownToElements(body),
    sp(),
    new Paragraph({
      children: [
        new TextRun({
          text: 'Next Wave GTM Intelligence Platform — Steps 1-9 and Appendix A',
          size: 16,
          color: C.grey,
          italics: true,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { before: 400 },
    }),
  ];
}

async function main() {
  if (!fs.existsSync(MD_PATH)) {
    console.error(`Missing: ${MD_PATH}`);
    process.exit(1);
  }
  const md = fs.readFileSync(MD_PATH, 'utf8');
  const content = buildDocumentChildren(md);

  const doc = new Document({
    styles: {
      default: {
        document: { run: { font: 'Calibri', size: 20, color: C.black } },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: convertInchesToTwip(1),
              bottom: convertInchesToTwip(1),
              left: convertInchesToTwip(1),
              right: convertInchesToTwip(1),
            },
          },
        },
        children: content,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(OUT_PATH, buffer);
  console.log(`Created: ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
