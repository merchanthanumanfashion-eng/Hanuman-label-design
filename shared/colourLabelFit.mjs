// Shared colour-value measurement & layout helper for 70x50 mm label preview and TSPL/PDF print.
// Glyph advance widths are extracted directly from Arial Bold / Arial Regular TrueType font tables
// (unitsPerEm = 2048), matching browser preview ("Arial", "Helvetica", sans-serif) and sharp SVG/PNG/PDF.

export const ARIAL_UNITS_PER_EM = 2048;

export const ARIAL_BOLD_WIDTHS = {
  '0': 1139, '1': 1139, '2': 1139, '3': 1139, '4': 1139, '5': 1139, '6': 1139, '7': 1139, '8': 1139, '9': 1139,
  ' ': 569, '!': 682, '"': 971, '#': 1139, '$': 1139, '%': 1821, '&': 1479, "'": 487, '(': 682, ')': 682,
  '*': 797, '+': 1196, ',': 569, '-': 682, '.': 569, '/': 569, ':': 682, ';': 682, '<': 1196, '=': 1196,
  '>': 1196, '?': 1251, '@': 1997,
  A: 1479, B: 1479, C: 1479, D: 1479, E: 1366, F: 1251, G: 1593, H: 1479, I: 569, J: 1139,
  K: 1479, L: 1251, M: 1706, N: 1479, O: 1593, P: 1366, Q: 1593, R: 1479, S: 1366, T: 1251,
  U: 1479, V: 1366, W: 1933, X: 1366, Y: 1366, Z: 1251,
  '[': 682, '\\': 569, ']': 682, '^': 1196, '_': 1139, '`': 682,
  a: 1139, b: 1251, c: 1139, d: 1251, e: 1139, f: 682, g: 1251, h: 1251, i: 569, j: 569,
  k: 1139, l: 569, m: 1821, n: 1251, o: 1251, p: 1251, q: 1251, r: 797, s: 1139, t: 682,
  u: 1251, v: 1139, w: 1593, x: 1139, y: 1139, z: 1024,
  '{': 797, '|': 573, '}': 797, '~': 1196, '₹': 1139, '°': 819, '–': 1139, '—': 2048, '•': 717, '\u00A0': 569
};

export const ARIAL_REG_WIDTHS = {
  '0': 1139, '1': 1139, '2': 1139, '3': 1139, '4': 1139, '5': 1139, '6': 1139, '7': 1139, '8': 1139, '9': 1139,
  ' ': 569, '!': 569, '"': 727, '#': 1139, '$': 1139, '%': 1821, '&': 1366, "'": 391, '(': 682, ')': 682,
  '*': 797, '+': 1196, ',': 569, '-': 682, '.': 569, '/': 569, ':': 569, ';': 569, '<': 1196, '=': 1196,
  '>': 1196, '?': 1139, '@': 2079,
  A: 1366, B: 1366, C: 1479, D: 1479, E: 1366, F: 1251, G: 1593, H: 1479, I: 569, J: 1024,
  K: 1366, L: 1139, M: 1706, N: 1479, O: 1593, P: 1366, Q: 1593, R: 1479, S: 1366, T: 1251,
  U: 1479, V: 1366, W: 1933, X: 1366, Y: 1366, Z: 1251,
  '[': 569, '\\': 569, ']': 569, '^': 961, '_': 1139, '`': 682,
  a: 1139, b: 1139, c: 1024, d: 1139, e: 1139, f: 569, g: 1139, h: 1139, i: 455, j: 455,
  k: 1024, l: 455, m: 1706, n: 1139, o: 1139, p: 1139, q: 1139, r: 682, s: 1024, t: 569,
  u: 1139, v: 1024, w: 1479, x: 1024, y: 1024, z: 1024,
  '{': 684, '|': 532, '}': 684, '~': 1196, '₹': 1139, '°': 819, '–': 1139, '—': 2048, '•': 717, '\u00A0': 569
};

export function measureTextWidthUnits(text, fontSizeUnits, isBold = true) {
  const table = isBold ? ARIAL_BOLD_WIDTHS : ARIAL_REG_WIDTHS;
  const str = String(text || '');
  let totalEm = 0;
  for (const ch of str) {
    totalEm += table[ch] !== undefined ? table[ch] : 1706;
  }
  return totalEm * (Number(fontSizeUnits) / ARIAL_UNITS_PER_EM);
}

export function getLabelMetrics({
  dpi = 203,
  widthMm = 70,
  heightMm = 50,
  baseCanvasW = 350,
  baseCanvasH = 250
} = {}) {
  const safeDpi = Number(dpi) || 203;
  const safeW = Number(widthMm) || 70;
  const safeH = Number(heightMm) || 50;
  const dotsPerMm = safeDpi === 203 ? 8 : safeDpi / 25.4;
  const dotsW = Math.round(safeW * dotsPerMm);
  const dotsH = Math.round(safeH * dotsPerMm);
  const scaleX = dotsW / baseCanvasW;
  const scaleY = dotsH / baseCanvasH;
  const ptToUnits = ((25.4 / 72) * dotsPerMm) / scaleY;
  return { dotsPerMm, dotsW, dotsH, scaleX, scaleY, ptToUnits };
}

export function splitColourText(rawText) {
  const s = String(rawText || '');
  const m = s.match(/^(\s*:\s*)(.*)$/s);
  if (m) {
    return { prefixText: ': ', colourValue: m[2].trim() };
  }
  return { prefixText: '', colourValue: s.trim() };
}

export function layoutColourValue({
  elements = [],
  colourText = '',
  dpi = 203,
  widthMm = 70,
  heightMm = 50,
  baseCanvasW = 350,
  baseCanvasH = 250
} = {}) {
  const list = Array.isArray(elements) ? elements : [];
  const colEl = list.find((e) => e && e.id === 'val-col');
  const dividerEl = list.find((e) => e && (e.id === 'el-divider' || e.type === 'line'));
  const barcodeEl = list.find((e) => e && (e.id === 'el-barcode' || e.type === 'barcode'));

  const colX = colEl?.x !== undefined ? Number(colEl.x) : 126;
  const colY = colEl?.y !== undefined ? Number(colEl.y) : 56;
  const baseFontSizeUnits = colEl?.fontSize !== undefined ? Number(colEl.fontSize) : 12.5;
  const isBold = colEl ? (colEl.fontWeight === 'bold' || colEl.id === 'val-col') : true;

  const rightBorderX = dividerEl
    ? (Number(dividerEl.x) || 8) + (Number(dividerEl.width) || 334)
    : 342;
  const dividerY = dividerEl?.y !== undefined ? Number(dividerEl.y) : 165;

  const metrics = getLabelMetrics({ dpi, widthMm, heightMm, baseCanvasW, baseCanvasH });
  const { ptToUnits } = metrics;

  const minPt = 6;
  const minFontSizeUnits = minPt * ptToUnits;
  const normalPt = baseFontSizeUnits / ptToUnits;

  const { prefixText, colourValue } = splitColourText(colourText);
  const prefixWidthUnits = prefixText ? measureTextWidthUnits(prefixText, baseFontSizeUnits, isBold) : 0;
  const valueStartX = colX + prefixWidthUnits;
  const availWidthUnits = Math.max(10, rightBorderX - valueStartX);
  // Keep 0.5 canvas units (~0.8 dot at 203 DPI) inside the right end of the divider line
  const fitLimit = availWidthUnits - 0.5;

  const baseResult = {
    prefixText,
    colourValue,
    colX,
    colY,
    dividerY,
    valueStartX,
    rightBorderX,
    availWidthUnits,
    baseFontSizeUnits,
    isBold,
    ptToUnits,
    metrics
  };

  // Rule 1: Short name — keep exact normal size, boldness, and position
  if (!colourValue || measureTextWidthUnits(colourValue, baseFontSizeUnits, isBold) <= fitLimit) {
    return {
      ...baseResult,
      mode: 'normal',
      lines: [colourValue],
      fontSizeUnits: baseFontSizeUnits,
      fontSizePt: Number(normalPt.toFixed(2)),
      lineStepUnits: 0,
      rowShiftUnits: 0,
      isShrunk: false,
      isTwoLine: false,
      overflow: false,
      error: ''
    };
  }

  // Rules 2 & 3: Long name — shrink font size in 0.1 pt steps down to minimum 6.0 pt
  const startStepPt = Math.floor((normalPt - 0.05) * 10) / 10;
  const candidatePts = [];
  for (let pt = startStepPt; pt > minPt + 1e-6; pt = Number((pt - 0.1).toFixed(2))) {
    candidatePts.push(pt);
  }
  candidatePts.push(minPt);

  for (const pt of candidatePts) {
    const testUnits = pt * ptToUnits;
    if (measureTextWidthUnits(colourValue, testUnits, isBold) <= fitLimit) {
      return {
        ...baseResult,
        mode: 'shrunk',
        lines: [colourValue],
        fontSizeUnits: testUnits,
        fontSizePt: Number(pt.toFixed(2)),
        lineStepUnits: 0,
        rowShiftUnits: 0,
        isShrunk: true,
        isTwoLine: false,
        overflow: false,
        error: ''
      };
    }
  }

  // Rule 4: Very long name — split into 2 lines at a hyphen "-" at 6 pt
  let bestSplit = null;
  for (let i = colourValue.length - 2; i >= 1; i--) {
    if (colourValue[i] !== '-') continue;
    const line1 = colourValue.slice(0, i + 1).trim();
    const line2 = colourValue.slice(i + 1).trim();
    if (!line1 || !line2) continue;
    if (
      measureTextWidthUnits(line1, minFontSizeUnits, isBold) <= fitLimit &&
      measureTextWidthUnits(line2, minFontSizeUnits, isBold) <= fitLimit
    ) {
      bestSplit = [line1, line2];
      break;
    }
  }

  if (bestSplit) {
    const lineStepUnits = Number((minFontSizeUnits * 1.15).toFixed(2));
    const rowShiftUnits = lineStepUnits;
    const barcodeH = barcodeEl ? (Number(barcodeEl.height) || 55) : 55;
    if (barcodeH - rowShiftUnits >= 22) {
      return {
        ...baseResult,
        mode: 'two_line',
        lines: bestSplit,
        fontSizeUnits: minFontSizeUnits,
        fontSizePt: minPt,
        lineStepUnits,
        rowShiftUnits,
        isShrunk: true,
        isTwoLine: true,
        overflow: false,
        error: ''
      };
    }
  }

  // Rule 5: Still does not fit in 2 lines at 6 pt — warn and stop printing this label
  return {
    ...baseResult,
    mode: 'overflow',
    lines: [colourValue],
    fontSizeUnits: minFontSizeUnits,
    fontSizePt: minPt,
    lineStepUnits: 0,
    rowShiftUnits: 0,
    isShrunk: true,
    isTwoLine: false,
    overflow: true,
    error: `Colour "${colourValue}" is too long to fit inside the right border in 2 lines at 6 pt. Please shorten it or add a hyphen split before printing.`
  };
}

export function applyColourLayoutShift(elements = [], colourFit = null) {
  if (!Array.isArray(elements)) return [];
  const shift = Number(colourFit?.rowShiftUnits) || 0;
  if (shift <= 0) return elements;

  const colY = colourFit?.colY !== undefined ? Number(colourFit.colY) : 56;
  const dividerY = colourFit?.dividerY !== undefined ? Number(colourFit.dividerY) : 165;

  return elements.map((el) => {
    if (!el || el.id === 'lbl-col' || el.id === 'val-col') return el;
    const y = Number(el.y) || 0;
    if (y > colY && y < dividerY) {
      if (el.type === 'barcode') {
        return {
          ...el,
          y: Number((y + shift).toFixed(2)),
          height: Number(Math.max(22, (Number(el.height) || 55) - shift).toFixed(2))
        };
      }
      return {
        ...el,
        y: Number((y + shift).toFixed(2))
      };
    }
    return el;
  });
}
