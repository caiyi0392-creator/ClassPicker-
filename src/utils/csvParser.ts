export interface ParsedCsvPreview {
  fileName: string;
  encoding: 'utf-8' | 'big5';
  rows: string[][];
  hasHeader: boolean;
  suggestedNameColumn: number;
}

function decodeBuffer(buffer: ArrayBuffer): { text: string; encoding: 'utf-8' | 'big5' } {
  const bytes = new Uint8Array(buffer);
  // Strip UTF-8 BOM if present
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: new TextDecoder('utf-8').decode(bytes.subarray(3)),
      encoding: 'utf-8',
    };
  }

  try {
    const utf8Text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: utf8Text, encoding: 'utf-8' };
  } catch {
    try {
      const big5Text = new TextDecoder('big5').decode(bytes);
      return { text: big5Text, encoding: 'big5' };
    } catch {
      return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'utf-8' };
    }
  }
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result;
}

function detectDelimiter(text: string): string {
  const firstLines = text.split(/\r?\n/).slice(0, 5).join('\n');
  const commaCount = (firstLines.match(/,/g) || []).length;
  const tabCount = (firstLines.match(/\t/g) || []).length;
  const semiCount = (firstLines.match(/;/g) || []).length;

  if (tabCount > commaCount && tabCount >= semiCount) return '\t';
  if (semiCount > commaCount && semiCount > tabCount) return ';';
  return ',';
}

export async function parseCsvFile(file: File): Promise<ParsedCsvPreview> {
  const buffer = await file.arrayBuffer();
  const { text, encoding } = decodeBuffer(buffer);
  const cleanText = text.replace(/^\uFEFF/, '').trim();

  if (!cleanText) {
    return {
      fileName: file.name,
      encoding,
      rows: [],
      hasHeader: false,
      suggestedNameColumn: 0,
    };
  }

  const delimiter = detectDelimiter(cleanText);
  const rawLines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const rows = rawLines.map((line) => splitCsvLine(line, delimiter));

  const firstRow = rows[0] || [];
  const headerKeywords = /^(姓名|名字|學生姓名|學生|name|student|student\s*name|座號|學號|班級|性別|編號|no\.?|id)$/i;
  const nameHeaderKeywords = /(姓名|名字|學生姓名|name|student)/i;

  let hasHeader = firstRow.some((cell) => headerKeywords.test(cell.trim()));
  let suggestedNameColumn = 0;

  // Check if any header cell explicitly mentions name
  const explicitNameCol = firstRow.findIndex((cell) => nameHeaderKeywords.test(cell.trim()));
  if (explicitNameCol !== -1) {
    hasHeader = true;
    suggestedNameColumn = explicitNameCol;
  } else if (firstRow.length > 1) {
    // Pick the first column whose sample values look like text names rather than pure numbers
    const sampleRows = rows.slice(hasHeader ? 1 : 0, Math.min(rows.length, 6));
    let bestCol = 0;
    for (let col = 0; col < firstRow.length; col++) {
      const values = sampleRows.map((r) => (r[col] || '').trim()).filter(Boolean);
      const nonNumericRatio =
        values.length > 0
          ? values.filter((v) => !/^\d+$/.test(v) && !/^[MF男女性]$/.test(v)).length / values.length
          : 0;
      if (nonNumericRatio >= 0.7) {
        bestCol = col;
        break;
      }
    }
    suggestedNameColumn = bestCol;
  }

  return {
    fileName: file.name,
    encoding,
    rows,
    hasHeader,
    suggestedNameColumn,
  };
}

export function extractNamesFromCsv(
  rows: string[][],
  columnIndex: number,
  skipHeader: boolean
): string[] {
  const start = skipHeader ? 1 : 0;
  const names: string[] = [];

  for (let i = start; i < rows.length; i++) {
    const raw = (rows[i]?.[columnIndex] ?? '').trim();
    if (raw) {
      names.push(raw);
    }
  }

  return names;
}

export function parsePastedNames(input: string): string[] {
  if (!input.trim()) return [];

  // Split by newlines, commas, Chinese commas, semicolons, or tabs
  const tokens = input
    .split(/[\r\n,，、;\t]+/)
    .map((item) => item.trim())
    // Remove optional leading list numbers like "1. ", "01、", "1) "
    .map((item) => item.replace(/^\d{1,3}[\.、\)\]]\s*/, '').trim())
    .filter((item) => item.length > 0);

  return tokens;
}

export function downloadGroupsCsv(
  groups: { title: string; members: { seatNumber: number; name: string }[] }[],
  filename = '課堂分組名單.csv'
): void {
  const lines = ['組別,組內序號,座號,學生姓名'];
  for (const group of groups) {
    group.members.forEach((member, idx) => {
      const safeTitle = `"${group.title.replace(/"/g, '""')}"`;
      const safeName = `"${member.name.replace(/"/g, '""')}"`;
      lines.push(`${safeTitle},${idx + 1},${member.seatNumber},${safeName}`);
    });
  }

  // UTF-8 BOM so Microsoft Excel on Windows/Mac opens Traditional Chinese without mojibake
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface DuplicateAnalysis {
  counts: Map<string, number>;
  duplicateNames: Set<string>;
  extraDuplicateCount: number;
}

export function analyzeNameDuplicates(names: string[]): DuplicateAnalysis {
  const counts = new Map<string, number>();
  for (const name of names) {
    const key = name.trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const duplicateNames = new Set<string>();
  let extraDuplicateCount = 0;

  counts.forEach((count, key) => {
    if (count > 1) {
      duplicateNames.add(key);
      extraDuplicateCount += count - 1;
    }
  });

  return { counts, duplicateNames, extraDuplicateCount };
}

export function deduplicateNames(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const name of names) {
    const trimmed = name.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }

  return result;
}

export function downloadSampleRosterCsv(
  names: string[],
  filename = '模擬學生名單範例.csv'
): void {
  const lines = ['座號,學生姓名'];
  names.forEach((name, idx) => {
    lines.push(`${idx + 1},"${name.replace(/"/g, '""')}"`);
  });
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

