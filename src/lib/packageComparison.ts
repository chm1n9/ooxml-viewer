import JSZip from 'jszip';
import { isSupportedOfficeFile } from './constants.ts';
import { isTextPart, decodePart, encodePart, displayXml } from './partContent.ts';
import { snapshotSource, compareSourceSnapshots, type SourceSnapshot, type SourceChange } from './sourceChanges.ts';
import type { FileEntry } from './ooxml';
import { getFolderKeysForPath } from './fileTree.ts';

export interface ComparisonSide { name: string; zip: JSZip; note?: string }
export interface ComparisonPackage extends ComparisonSide { snapshot: SourceSnapshot }
export type ComparisonView = 'split' | 'inline';
export const COMPARISON_VIEW_KEY = 'ooxml-viewer-comparison-view';

export async function openComparisonPackage(file: File): Promise<ComparisonPackage> {
  if (!isSupportedOfficeFile(file.name)) throw new Error('Choose a supported Office XML package.');
  const zip = await JSZip.loadAsync(await file.arrayBuffer(), { checkCRC32: true });
  return { name: file.name, zip, snapshot: await snapshotSource(zip) };
}

export type ComparisonInput = File | ComparisonPackage;

export function resolveComparisonInput(input: ComparisonInput): Promise<ComparisonPackage> {
  return input instanceof File ? openComparisonPackage(input) : Promise.resolve(input);
}

/** Freeze the workspace without mutating its ZIP, text entries or export baseline. */
export async function snapshotEditedPackage(zip: JSZip, entries: FileEntry[], name: string): Promise<ComparisonPackage> {
  const copy = new JSZip();
  for (const entry of entries) {
    const original = zip.file(entry.path);
    const bytes = original ? await original.async('uint8array') : null;
    if (entry.isBinary) {
      if (!bytes) throw new Error('Unable to snapshot this package.');
      copy.file(entry.path, new Uint8Array(bytes));
    } else {
      // Automatic display formatting must not create false package changes.
      const originalText = bytes ? decodePart(bytes) : null;
      const unchanged = originalText !== null && (entry.content === originalText || entry.content === displayXml(originalText));
      copy.file(entry.path, unchanged && bytes ? new Uint8Array(bytes) : encodePart(entry.content));
    }
  }
  return { name, zip: copy, snapshot: await snapshotSource(copy), note: 'Current edits' };
}

/** Compare decompressed bytes, matching parts by package path; neither package is edited. */
export function comparePackages(left: ComparisonPackage, right: ComparisonPackage) {
  const changes = compareSourceSnapshots(left.snapshot, right.snapshot);
  const byPath = new Map(changes.map(change => [change.path, change]));
  const entries = [...new Set([...left.snapshot.keys(), ...right.snapshot.keys()])]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map(path => ({ path, content: '', isBinary: !isTextPart(path) }));
  return { changes, byPath, entries, folderCounts: comparisonFolderCounts(changes) };
}

export function comparisonFolderCounts(changes: SourceChange[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const change of changes) for (const key of getFolderKeysForPath(change.path)) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

export function loadComparisonView(width: number): ComparisonView {
  try {
    const saved = localStorage.getItem(COMPARISON_VIEW_KEY);
    if (saved === 'split' || saved === 'inline') return saved;
  } catch { /* Use the viewport default when storage is unavailable. */ }
  return width >= 1100 ? 'split' : 'inline';
}

export function saveComparisonView(view: ComparisonView) {
  try { localStorage.setItem(COMPARISON_VIEW_KEY, view); } catch { /* Keep the current choice in memory. */ }
}

/** Keep the selection when possible; start with text rather than an opaque resource. */
export function preferredComparisonPath(entries: { path: string; isBinary: boolean }[], selected: string | null): string | null {
  return selected && entries.some(entry => entry.path === selected) ? selected
    : entries.find(entry => !entry.isBinary)?.path ?? entries[0]?.path ?? null;
}
