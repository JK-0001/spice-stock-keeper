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
import { useAddBuilty, useUpdateBuilty } from '@/hooks/useBuilty';
import { usePartySuggestions, useItemNameSuggestions, useMarkaSuggestions } from '@/hooks/useSuggestions';
import { useItemsMaster } from '@/hooks/useMasters';
import { COMMON_UNITS } from '@/components/masters/ItemFormDialog';
import { useToast } from '@/hooks/use-toast';
import { handleGridNavKeyDown, handleFormNavKeyDown, addRowAndFocus, isNewRowTab } from '@/lib/gridNav';
import type { BuiltyWithItems, NewBuiltyItem } from '@/lib/types';

interface Props {
  builty?: BuiltyWithItems;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type Row = { item_name: string; marka: string; quantity: string; unit: string };
const emptyRow: Row = { item_name: '', marka: '', quantity: '', unit: '' };

export function BuiltyFormDialog({ builty, trigger, open: openProp, onOpenChange }: Props) {
  const isEdit = !!builty;
  const [openInternal, setOpenInternal] = useState(false);
  const open = openProp ?? openInternal;
  const setOpen = onOpenChange ?? setOpenInternal;

  const [builtyDate, setBuiltyDate] = useState(new Date().toISOString().split('T')[0]);
  const [partyName, setPartyName] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<Row[]>([{ ...emptyRow }]);
  const [submitError, setSubmitError] = useState('');

  const { data: partySuggestions = [] } = usePartySuggestions();
  const { data: itemSuggestions = [] } = useItemNameSuggestions();
  const { data: markaSuggestions = [] } = useMarkaSuggestions();
  const { data: itemsMaster = [] } = useItemsMaster();
  const addMut = useAddBuilty();
  const updateMut = useUpdateBuilty();
  const { toast } = useToast();

  // Lookup table: lowercase name → unit from items master.
  const unitByName = new Map(
    itemsMaster.filter((i) => i.unit).map((i) => [i.name.toLowerCase(), i.unit as string])
  );

  useEffect(() => {
    if (!open) return;
    if (builty) {
      setBuiltyDate(builty.builty_date);
      setPartyName(builty.party_name);
      setNotes(builty.notes ?? '');
      setRows(
        builty.items.length > 0
          ? builty.items.map((i) => ({
              item_name: i.item_name,
              marka: i.marka ?? '',
              quantity: String(i.quantity),
              unit: i.unit ?? '',
            }))
          : [{ ...emptyRow }]
      );
    } else {
      setBuiltyDate(new Date().toISOString().split('T')[0]);
      setPartyName('');
      setNotes('');
      setRows([{ ...emptyRow }]);
    }
    setSubmitError('');
  }, [open, builty]);

  const updateRow = (idx: number, patch: Partial<Row>) => {
    setRows((rs) =>
      rs.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, ...patch };
        // Auto-fill unit from items master when the item name changes and the
        // operator hasn't manually overridden the unit.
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

  const totalQty = rows.reduce((sum, r) => {
    const n = parseFloat(r.quantity);
    return sum + (Number.isFinite(n) ? n : 0);
  }, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!partyName.trim()) {
      setSubmitError('Party name is required.');
      return;
    }
    if (!builtyDate) {
      setSubmitError('Date is required.');
      return;
    }

    const items: NewBuiltyItem[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.item_name.trim() && !r.quantity && !r.marka) continue;
      if (!r.item_name.trim()) {
        setSubmitError(`Row ${i + 1}: item name required.`);
        return;
      }
      const qty = parseFloat(r.quantity);
      if (Number.isNaN(qty) || qty <= 0) {
        setSubmitError(`Row ${i + 1}: quantity must be greater than 0.`);
        return;
      }
      items.push({
        item_name: r.item_name.trim(),
        marka: r.marka.trim() || null,
        quantity: qty,
        unit: r.unit.trim() || null,
        sort_order: items.length,
      });
    }

    if (items.length === 0) {
      setSubmitError('Add at least one item.');
      return;
    }

    try {
      if (isEdit && builty) {
        await updateMut.mutateAsync({
          id: builty.id,
          data: { builty_date: builtyDate, party_name: partyName.trim(), notes: notes.trim() || null, items },
        });
        toast({ title: 'Builty updated' });
      } else {
        await addMut.mutateAsync({
          builty_date: builtyDate,
          party_name: partyName.trim(),
          notes: notes.trim() || null,
          items,
        });
        toast({ title: 'Builty created' });
      }
      setOpen(false);
    } catch (err) {
      toast({
        title: isEdit ? 'Failed to update builty' : 'Failed to create builty',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    }
  };

  const pending = addMut.isPending || updateMut.isPending;

  const dialogInner = (
    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{isEdit ? `Edit Builty ${builty?.serial_no}` : 'New Builty / Dispatch'}</DialogTitle>
      </DialogHeader>
      <form onSubmit={handleSubmit} onKeyDown={handleFormNavKeyDown} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>Date *</Label>
            <Input type="date" value={builtyDate} onChange={(e) => setBuiltyDate(e.target.value)} />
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
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody ref={gridRef} onKeyDown={(e) => handleGridNavKeyDown(e, { rows: rows.length, cols: 4 })}>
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
                      placeholder="katta"
                      data-nav-row={idx}
                      data-nav-col={3}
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
            <tfoot className="border-t-2 border-border bg-muted/30">
              <tr>
                <td className="px-2 py-2 text-right font-medium" colSpan={2}>Total</td>
                <td className="px-2 py-2 text-right font-bold tabular-nums">{totalQty}</td>
                <td colSpan={2}></td>
              </tr>
            </tfoot>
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
            {pending ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Builty'}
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
