// Shared helper for printing Sale Order / Builty bills.
//
// We print the bill as a plain HTML page, not a PDF. Printing a PDF through
// Chromium's embedded viewer comes out blank, so nothing reached the printer.
// HTML prints reliably. The 2 copies (customer + file, or office + driver) are
// baked in here as two page blocks, so the printer always makes both regardless
// of what the Windows dialog's copies box says.

// Escape a value for safe insertion into HTML.
export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BASE_CSS = `
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; font-size: 12px; }
  .copy { padding: 4mm; page-break-after: always; }
  .copy:last-child { page-break-after: auto; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  .meta { margin-bottom: 10px; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #000; padding: 5px 6px; text-align: center; }
  th { background: #ffb32d; font-weight: normal; }
  td.left, th.left { text-align: left; }
  tfoot td { font-weight: bold; }
  .notes { margin-top: 10px; white-space: pre-wrap; }
  .notes b { display: block; }
  td.amount, th.amount { width: 26%; }
  tr.calc td { height: 28px; }
  td.totalbox { text-align: right; font-weight: bold; }
`;

// Wrap one bill's inner HTML into a full document with two copies and print it.
export function printTwoCopies(billHtml: string) {
  const doc =
    `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>` +
    `<div class="copy">${billHtml}</div>` +
    `<div class="copy">${billHtml}</div>` +
    `</body></html>`;
  window.electronAPI.printHTML(doc);
}
