// The one route to the printer. A Print button calls openPrint() with a job;
// <PrintDialog /> (mounted once in App) shows the preview and printer settings.

export type PaperId = 'a5-landscape' | 'half-wide' | 'a4-portrait' | 'a4-landscape';

export type Paper = {
  id: PaperId;
  label: string;
  paperSize: 'A5' | 'A4'; // what the printer is told
  orientation: 'portrait' | 'landscape';
  width: number; // page width in mm
  height: number; // page height in mm
  usedHeight: number; // how far down the page we may print
};

export const PAPERS: Paper[] = [
  { id: 'a5-landscape', label: 'A5 landscape (half of A4)', paperSize: 'A5', orientation: 'landscape', width: 210, height: 148, usedHeight: 148 },
  // For printers that turn an A5 page sideways on a half sheet: print it as an
  // A4 page and keep everything in the top half.
  { id: 'half-wide', label: 'Half sheet, fed wide (top half of A4)', paperSize: 'A4', orientation: 'portrait', width: 210, height: 297, usedHeight: 148 },
  { id: 'a4-portrait', label: 'A4 portrait', paperSize: 'A4', orientation: 'portrait', width: 210, height: 297, usedHeight: 297 },
  { id: 'a4-landscape', label: 'A4 landscape', paperSize: 'A4', orientation: 'landscape', width: 297, height: 210, usedHeight: 210 },
];

export const DEFAULT_PAPER: PaperId = 'a5-landscape';
export const DEFAULT_COPIES = 2;

export type PrintJob = {
  title: string;
  render: (paper: Paper, copies: number) => Promise<{ data: string; pages: number }>;
};

let listener: ((job: PrintJob) => void) | null = null;

export function openPrint(job: PrintJob) {
  listener?.(job);
}

export function onPrintRequest(fn: (job: PrintJob) => void) {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}
