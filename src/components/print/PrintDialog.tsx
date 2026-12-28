import { useEffect, useRef, useState } from 'react';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import {
  DEFAULT_COPIES,
  DEFAULT_PAPER,
  PAPERS,
  onPrintRequest,
  type PaperId,
  type PrintJob,
} from '@/utils/printStore';

type Preview = { data: string; pages: number; url: string };

export function PrintDialog() {
  const [job, setJob] = useState<PrintJob | null>(null);
  const [paperId, setPaperId] = useState<PaperId>(DEFAULT_PAPER);
  const [copies, setCopies] = useState(String(DEFAULT_COPIES));
  const [printers, setPrinters] = useState<{ name: string; isDefault: boolean }[]>([]);
  const [printer, setPrinter] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const printButton = useRef<HTMLButtonElement>(null);
  const { toast } = useToast();

  const paper = PAPERS.find((p) => p.id === paperId) ?? PAPERS[0];
  const copyCount = Math.min(20, Math.max(1, parseInt(copies, 10) || 1));

  // A Print button was pressed: start from the defaults every time.
  useEffect(
    () =>
      onPrintRequest((next) => {
        setJob(next);
        setPaperId(DEFAULT_PAPER);
        setCopies(String(DEFAULT_COPIES));
        setError('');
        setPreview(null);
        window.electronAPI.getPrinters().then((list) => {
          setPrinters(list);
          setPrinter((list.find((p) => p.isDefault) ?? list[0])?.name ?? '');
        });
      }),
    []
  );

  // Rebuild the preview whenever the paper or the number of copies changes.
  useEffect(() => {
    if (!job) return;
    let cancelled = false;
    let url = '';
    setPreview(null);
    job
      .render(paper, copyCount)
      .then(({ data, pages }) => {
        if (cancelled) return;
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        setPreview({ data, pages, url });
      })
      .catch((err) => {
        if (!cancelled) setError(`Could not make the preview: ${err?.message ?? err}`);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [job, paper, copyCount]);

  // Put the cursor on Print as soon as it can be used, so Enter prints.
  const ready = !!preview && !!printer && !sending;
  useEffect(() => {
    if (ready) printButton.current?.focus();
  }, [ready]);

  const handlePrint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview || !printer) return;
    setSending(true);
    setError('');
    const result = await window.electronAPI.printFile(preview.data, {
      printer,
      paperSize: paper.paperSize,
    });
    setSending(false);
    if (result.success) {
      toast({ title: 'Sent to printer' });
      setJob(null);
    } else {
      setError(`Printing failed: ${result.message}`);
    }
  };

  return (
    <Dialog open={!!job} onOpenChange={(open) => !open && setJob(null)}>
      <DialogContent className="max-w-5xl h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Print {job?.title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handlePrint} className="flex-1 min-h-0 flex gap-4">
          <div className="w-64 shrink-0 flex flex-col gap-4 overflow-y-auto px-1">
            <div>
              <Label>Printer</Label>
              {/* Inside a form, Radix can report '' before the printer list has
                  mounted; ignore it or the chosen printer is wiped. */}
              <Select value={printer} onValueChange={(v) => v && setPrinter(v)}>
                <SelectTrigger>
                  <SelectValue placeholder="No printer found" />
                </SelectTrigger>
                <SelectContent>
                  {printers.map((p) => (
                    <SelectItem key={p.name} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="print-copies">Copies</Label>
              <Input
                id="print-copies"
                type="number"
                min="1"
                max="20"
                value={copies}
                onChange={(e) => setCopies(e.target.value)}
                onBlur={() => setCopies(String(copyCount))}
              />
            </div>
            <div>
              <Label>Paper</Label>
              <Select value={paperId} onValueChange={(v) => setPaperId(v as PaperId)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAPERS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <p className="text-sm text-muted-foreground" data-testid="sheet-count">
              {preview
                ? `${preview.pages} sheet${preview.pages === 1 ? '' : 's'} will print`
                : 'Preparing preview…'}
            </p>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="mt-auto flex gap-2 pt-2 pb-1">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setJob(null)}>
                Cancel
              </Button>
              <Button ref={printButton} type="submit" className="flex-1" disabled={!ready}>
                <Printer className="w-4 h-4 mr-1" />
                {sending ? 'Printing…' : 'Print'}
              </Button>
            </div>
          </div>
          <div className="flex-1 min-w-0 rounded-md border border-border bg-muted overflow-hidden">
            {preview && (
              <iframe
                title="Print preview"
                className="w-full h-full"
                src={`${preview.url}#toolbar=0&navpanes=0&view=FitH`}
              />
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
