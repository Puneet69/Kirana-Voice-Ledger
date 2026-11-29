const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r', '\n'];

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel DDE) by prefixing dangerous
 * leading characters with a single apostrophe, then applies RFC 4180 CSV escaping.
 */
export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  const trimmedStart = str.replace(/^\s+/, '');
  if (
    str.length > 0 &&
    (FORMULA_PREFIXES.includes(str[0]) ||
      (trimmedStart.length > 0 && FORMULA_PREFIXES.includes(trimmedStart[0])))
  ) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSafeCsv(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','));
  // Prepend UTF-8 BOM so Excel renders Devanagari correctly
  return '\uFEFF' + [headerLine, ...bodyLines].join('\r\n');
}
