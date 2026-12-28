// Shared layout for the Sale Order / Builty bills.
//
// A bill is plain HTML, turned into a PDF page by page, so a long bill runs on
// to the next page with the table header repeated. The requested copies are
// baked in as extra pages, so they print even if a printer driver ignores the
// copies setting.

import { openPrint, type Paper } from './printStore';

// Escape a value for safe insertion into HTML.
export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const MARGIN = 8; // mm, clear of the printer's unprintable edge

// Sale Order and Builty on a half sheet (A5 landscape) are set large: the first
// page carries this many item rows, later pages use the same size.
const FIRST_PAGE_ROWS = 15;

const halfSheetCss = (paper: Paper) => {
  const heading = 30 + 65; // px: the title and the three lines under it, as set below
  const printable = ((paper.usedHeight - 2 * MARGIN) * 96) / 25.4; // px
  const row = Math.floor((printable - heading) / (FIRST_PAGE_ROWS + 1)); // +1: table header
  return `
  body { font-size: ${Math.round(row * 0.56)}px; }
  h1 { font-size: 20px; line-height: 24px; margin: 0 0 6px; }
  .meta { line-height: 19px; margin-bottom: 8px; }
  th, td, tr.calc td { height: ${row}px; padding: 2px 6px; line-height: 1.2; }
`;
};

const css = (paper: Paper) => `
  @page { size: ${paper.paperSize} ${paper.orientation}; margin: ${MARGIN}mm ${MARGIN}mm ${
    paper.height - paper.usedHeight + MARGIN
  }mm ${MARGIN}mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; font-size: 11px;
         -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .copy { page-break-after: always; }
  .copy:last-child { page-break-after: auto; }
  h1 { font-size: 16px; margin: 0 0 6px; }
  .meta { margin-bottom: 7px; line-height: 1.4; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th, td { border: 1px solid #000; padding: 3px 6px; text-align: center; overflow-wrap: anywhere; }
  th { background: #ffb32d; font-weight: normal; }
  td.left, th.left { text-align: left; }
  tfoot td { font-weight: bold; }
  .notes { margin-top: 8px; white-space: pre-wrap; }
  .notes b { display: block; }
  td.amount, th.amount { width: 26%; }
  tr.calc td { height: 18px; }
  td.totalbox { text-align: right; font-weight: bold; }
`;

// Open the print pop-up for one bill.
export function openBillPrint(title: string, billHtml: string) {
  openPrint({
    title,
    render: (paper, copies) =>
      window.electronAPI.renderPdf(
        `<!doctype html><html><head><meta charset="utf-8"><style>${css(paper)}${
          paper.usedHeight === 148 ? halfSheetCss(paper) : ''
        }</style></head><body>` +
          `<div class="copy">${billHtml}</div>`.repeat(copies) +
          `</body></html>`
      ),
  });
}
