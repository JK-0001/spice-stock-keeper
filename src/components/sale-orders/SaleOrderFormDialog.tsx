import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AutocompleteInput } from '@/components/ui/autocomplete-input';
import { useAddSaleOrder, useUpdateSaleOrder } from '@/hooks/useSaleOrders';
import { usePartySuggestions, useItemNameSuggestions, useMarkaSuggestions } from '@/hooks/useSuggestions';
import { useItemsMaster } from '@/hooks/useMasters';
import { COMMON_UNITS } from '@/components/masters/ItemFormDialog';
import { useToast } from '@/hooks/use-toast';
import { handleGridNavKeyDown, handleFormNavKeyDown, addRowAndFocus, isNewRowTab } from '@/lib/gridNav';
import type { SaleOrderWithItems, NewSaleOrderItem } from '@/lib/types';

interface Props {
  order?: SaleOrderWithItems;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type Row = {
  item_name: string;
  marka: string;
  quantity: string;
  unit: string;
  rate: string;
  discount_percent: string;
};

const emptyRow: Row = { item_name: '', marka: '', quantity: '', unit: '', rate: '', discount_percent: '' };

export function SaleOrderFormDialog({ order, trigger, open: openProp, onOpenChange }: Props) {
  const isEdit = !!order;
  const [openInternal, setOpenInternal] = useState(false);
  const open = openProp ?? openInternal;
  const setOpen = onOpenChange ?? setOpenInternal;

  const [orderDate, setOrderDate] = useState(new Date().toISOString().split('T')[0]);
  const [partyName, setPartyName] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<Row[]>([{ ...emptyRow }]);
  const [submitError, setSubmitError] = useState('');

  const { data: partySuggestions = [] } = usePartySuggestions();
  const { data: itemSuggestions = [] } = useItemNameSuggestions();
  const { data: markaSuggestions = [] } = useMarkaSuggestions();
  const { data: itemsMaster = [] } = useItemsMaster();
  const addMut = useAddSaleOrder();
  const updateMut = useUpdateSaleOrder();
  const { toast } = useToast();

  // Lookup table: lowercase name → unit, so unit auto-fills when the operator
  // picks a known item.
  const unitByName = new Map(
    itemsMaster.filter((i) => i.unit).map((i) => [i.name.toLowerCase(), i.unit as string])
  );

  // Reset form when dialog opens or when switching order
  useEffect(() => {
    if (!open) return;
    if (order) {
      setOrderDate(order.order_date);
      setPartyName(order.party_name);
      setNotes(order.notes ?? '');
      setRows(
        order.items.length > 0
          ? order.items.map((i) => ({
              item_name: i.item_name,
              marka: i.marka ?? '',
              quantity: String(i.quantity),
              unit: i.unit ?? '',
              rate: String(i.rate),
              discount_percent: i.discount_percent != null ? String(i.discount_percent) : '',
            }))
          : [{ ...emptyRow }]
      );
    } else {
      setOrderDate(new Date().toISOString().split('T')[0]);
      setPartyName('');
      setNotes('');
      setRows([{ ...emptyRow }]);
    }
    setSubmitError('');
  }, [open, order]);

  const updateRow = (idx: number, patch: Partial<Row>) => {
    setRows((rs) =>
      rs.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, ...patch };
        // When the item name changes and the user hasn't typed a custom unit
        // yet (or the unit was auto-filled previously), pull the unit from the
        // items master. If the item isn't in master, leave unit as-is.
        if (patch.item_name !== undefined) {
          const masterUnit = unitByName.get(patch.item_name.trim().toLowerCase());
          if (masterUnit && (!r.unit || unitByName.get(r.item_name.trim().toLowerCase()) === r.unit)) {
            next.unit = masterUnit;
          }
        }
        return next;
      })
    );
  };
  const gridRef = useRef<HTMLTableSectionElement>(null);
  const addRow = () =>
    addRowAndFocus(gridRef.current, rows.length, () => setRows((rs) => [...rs, { ...emptyRow }]));
  const removeRow = (idx: number) => setRows((rs) => (rs.length === 1 ? rs : rs.filter((_, i) => i !== idx)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!partyName.trim()) {
      setSubmitError('Party name is required.');
      return;
    }
    if (!orderDate) {
      setSubmitError('Date is required.');
      return;
    }

    const items: NewSaleOrderItem[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.item_name.trim() && !r.quantity && !r.rate && !r.marka) continue; // skip blank row
      if (!r.item_name.trim()) {
        setSubmitError(`Row ${i + 1}: item name required.`);
        return;
      }
      const qty = parseFloat(r.quantity);
      const rate = parseFloat(r.rate);
      if (Number.isNaN(qty) || qty <= 0) {
        setSubmitError(`Row ${i + 1}: quantity must be greater than 0.`);
        return;
      }
      if (Number.isNaN(rate) || rate < 0) {
        setSubmitError(`Row ${i + 1}: rate must be 0 or more.`);
        return;
      }
      let disc: number | null = null;
      if (r.discount_percent !== '') {
        disc = parseFloat(r.discount_percent);
        if (Number.isNaN(disc) || disc < 0 || disc > 100) {
          setSubmitError(`Row ${i + 1}: discount % must be between 0 and 100.`);
          return;
        }
      }
      items.push({
        item_name: r.item_name.trim(),
        marka: r.marka.trim() || null,
        quantity: qty,
        unit: r.unit.trim() || null,
        rate,
        discount_percent: disc,
        sort_order: items.length,
      });
    }

    if (items.length === 0) {
      setSubmitError('Add at least one item.');
      return;
    }

    try {
      if (isEdit && order) {
        await updateMut.mutateAsync({
          id: order.id,
          data: { order_date: orderDate, party_name: partyName.trim(), notes: notes.trim() || null, items },
        });
        toast({ title: 'Sale order updated' });
      } else {
        await addMut.mutateAsync({
          order_date: orderDate,
          party_name: partyName.trim(),
          notes: notes.trim() || null,
          items,
        });
        toast({ title: 'Sale order created' });
      }
      setOpen(false);
    } catch (err) {
      toast({
        title: isEdit ? 'Failed to update sale order' : 'Failed to create sale order',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    }
  };

  const pending = addMut.isPending || updateMut.isPending;

  const dialogInner = (
    <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{isEdit ? `Edit Sale Order ${order?.serial_no}` : 'New Sale Order'}</DialogTitle>
      </DialogHeader>
      <form onSubmit={handleSubmit} onKeyDown={handleFormNavKeyDown} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>Date *</Label>
            <Input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          </div>
          <div>
            <Label>Party Name *</Label>
            <AutocompleteInput
              value={partyName}
              onChange={(e) => setPartyName(e.target.value)}
              suggestions={partySuggestions}
              placeholder="Type or pick from list"
            />
          </div>
        </div>

        <div className="border border-border rounded-md overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left px-2 py-2 font-medium">Item Name *</th>
                <th className="text-left px-2 py-2 font-medium">Marka</th>
                <th className="text-right px-2 py-2 font-medium w-24">Quantity *</th>
                <th className="text-left px-2 py-2 font-medium w-20">Unit</th>
                <th className="text-right px-2 py-2 font-medium w-24">Rate *</th>
                <th className="text-right px-2 py-2 font-medium w-20">(-)%</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody ref={gridRef} onKeyDown={(e) => handleGridNavKeyDown(e, { rows: rows.length, cols: 6 })}>
              {rows.map((r, idx) => (
                <tr key={idx} className="border-t border-border">
                  <td className="px-2 py-1">
                    <AutocompleteInput
                      value={r.item_name}
                      onChange={(e) => updateRow(idx, { item_name: e.target.value })}
                      suggestions={itemSuggestions}
                      placeholder="Item"
                      data-nav-row={idx}
                      data-nav-col={0}
                    />
                  </td>
                  <td className="px-2 py-1">
                    <AutocompleteInput
                      value={r.marka}
                      onChange={(e) => updateRow(idx, { marka: e.target.value })}
                      suggestions={markaSuggestions}
                      placeholder="Brand"
                      data-nav-row={idx}
                      data-nav-col={1}
                    />
                  </td>
                  <td className="px-2 py-1">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      className="text-right"
                      value={r.quantity}
                      onChange={(e) => updateRow(idx, { quantity: e.target.value })}
                      data-nav-row={idx}
                      data-nav-col={2}
                    />
                  </td>
                  <td className="px-2 py-1">
                    <AutocompleteInput
                      value={r.unit}
                      onChange={(e) => updateRow(idx, { unit: e.target.value })}
                      suggestions={COMMON_UNITS}
                      placeholder="kg"
                      data-nav-row={idx}
                      data-nav-col={3}
                    />
                  </td>
                  <td className="px-2 py-1">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      className="text-right"
                      value={r.rate}
                      onChange={(e) => updateRow(idx, { rate: e.target.value })}
                      data-nav-row={idx}
                      data-nav-col={4}
                    />
                  </td>
                  <td className="px-2 py-1">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      className="text-right"
                      value={r.discount_percent}
                      onChange={(e) => updateRow(idx, { discount_percent: e.target.value })}
                      data-nav-row={idx}
                      data-nav-col={5}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeRow(idx)}
                      // aria-disabled, not disabled: it must stay in the Tab order so
                      // the first row behaves like every other row.
                      aria-disabled={rows.length === 1}
                      aria-label="Delete row"
                      className="aria-disabled:opacity-50 aria-disabled:cursor-default"
                      onKeyDown={(e) => {
                        if (!isNewRowTab(e, idx === rows.length - 1, r)) return;
                        e.preventDefault();
                        addRow();
                      }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          <Plus className="w-4 h-4 mr-1" /> Add Row
        </Button>

        <div>
          <Label>Notes</Label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional remarks…"
            rows={2}
          />
        </div>

        {submitError && <p className="text-sm text-destructive">{submitError}</p>}

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Order'}
          </Button>
        </div>
      </form>
    </DialogContent>
  );

  if (trigger) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        {dialogInner}
      </Dialog>
    );
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {dialogInner}
    </Dialog>
  );
}
