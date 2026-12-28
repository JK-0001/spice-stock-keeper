import { format } from 'date-fns';
import type { BuiltyWithItems } from '@/lib/types';
import { esc, openBillPrint } from './printDocument';

// Build the HTML for one Builty / Dispatch bill.
function builtyHtml(builty: BuiltyWithItems): string {
  const total = builty.items.reduce((s, it) => s + Number(it.quantity || 0), 0);

  // A unit on the total only makes sense when every row shares one unit.
  const units = new Set(builty.items.map((it) => (it.unit ?? '').trim()).filter(Boolean));
  const totalText = units.size === 1 ? `${esc(total)} ${esc([...units][0])}` : esc(total);

  const rows = builty.items
    .map((it, i) => {
      const qty = it.unit ? `${esc(it.quantity)} ${esc(it.unit)}` : esc(it.quantity);
      return (
        '<tr>' +
        `<td>${i + 1}</td>` +
        `<td class="left">${esc(it.item_name)}</td>` +
        `<td>${it.marka ? esc(it.marka) : '—'}</td>` +
        `<td>${qty}</td>` +
        '</tr>'
      );
    })
    .join('');

  const notes =
    builty.notes && builty.notes.trim().length > 0
      ? `<div class="notes"><b>Notes:</b>${esc(builty.notes)}</div>`
      : '';

  return (
    '<h1>Builty / Dispatch Copy</h1>' +
    '<div class="meta">' +
    `Serial No: ${esc(builty.serial_no)}<br>` +
    `Date: ${esc(format(new Date(builty.builty_date), 'dd MMM yyyy'))}<br>` +
    `Party: ${esc(builty.party_name)}` +
    '</div>' +
    '<table><thead><tr>' +
    '<th>#</th><th class="left">Item Name</th><th>Marka</th><th>Quantity</th>' +
    // Total is the last body row (not a <tfoot>) so it prints only once, at the
    // very end. A <tfoot> would repeat at the bottom of every page.
    `</tr></thead><tbody>${rows}` +
    `<tr><td></td><td class="left">Total</td><td></td><td>${totalText}</td></tr>` +
    '</tbody></table>' +
    notes
  );
}

export function exportBuiltyToPDF(builty: BuiltyWithItems) {
  openBillPrint(`Builty ${builty.serial_no}`, builtyHtml(builty));
}
