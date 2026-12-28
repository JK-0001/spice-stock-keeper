import { format } from 'date-fns';
import type { SaleOrderWithItems } from '@/lib/types';
import { esc, openBillPrint } from './printDocument';

// Build the HTML for one Sale Order bill.
function saleOrderHtml(order: SaleOrderWithItems): string {
  const rows = order.items
    .map((it, i) => {
      const qty = it.unit ? `${esc(it.quantity)} ${esc(it.unit)}` : esc(it.quantity);
      const disc = it.discount_percent != null ? `${esc(it.discount_percent)}%` : '—';
      return (
        '<tr>' +
        `<td>${i + 1}</td>` +
        `<td class="left">${esc(it.item_name)}</td>` +
        `<td>${it.marka ? esc(it.marka) : '—'}</td>` +
        `<td>${qty}</td>` +
        `<td>${esc(it.rate)}</td>` +
        `<td>${disc}</td>` +
        '<td class="amount"></td>' +
        '</tr>'
      );
    })
    .join('');

  // Two blank rows so the operator can add lines and work out amounts by hand.
  const blankRow =
    '<tr class="calc"><td></td><td class="left"></td><td></td><td></td><td></td><td></td><td class="amount"></td></tr>';
  const blankRows = blankRow + blankRow;

  const notes =
    order.notes && order.notes.trim().length > 0
      ? `<div class="notes"><b>Notes:</b>${esc(order.notes)}</div>`
      : '';

  return (
    '<h1>Sale Order</h1>' +
    '<div class="meta">' +
    `Serial No: ${esc(order.serial_no)}<br>` +
    `Date: ${esc(format(new Date(order.order_date), 'dd MMM yyyy'))}<br>` +
    `Party: ${esc(order.party_name)}` +
    '</div>' +
    '<table><thead><tr>' +
    '<th>#</th><th class="left">Item Name</th><th>Marka</th>' +
    '<th>Quantity</th><th>Rate</th><th>(-)%</th><th class="amount">Amount</th>' +
    // Total is the last body row (not a <tfoot>) so it prints only once, at the
    // very end. A <tfoot> would repeat at the bottom of every page.
    `</tr></thead><tbody>${rows}${blankRows}` +
    '<tr><td colspan="6" class="totalbox">Total</td><td class="amount"></td></tr>' +
    '</tbody></table>' +
    notes
  );
}

export function exportSaleOrderToPDF(order: SaleOrderWithItems) {
  openBillPrint(`Sale Order ${order.serial_no}`, saleOrderHtml(order));
}
