import { getChunks } from '@codemirror/merge';
import { foldedRanges, unfoldEffect } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

export function changeNavigation(state: EditorState) {
  const diff = getChunks(state);
  const chunks = diff?.chunks ?? [];
  const sideA = diff?.side === 'a';
  const head = state.selection.main.head;
  const active = chunks.findIndex(chunk => head >= (sideA ? chunk.fromA : chunk.fromB)
    && ((sideA ? chunk.fromA === chunk.toA : chunk.fromB === chunk.toB) ? head === (sideA ? chunk.fromA : chunk.fromB) : head < (sideA ? chunk.toA : chunk.toB)));
  return { chunks, active };
}

export function changeTarget(state: EditorState, direction: -1 | 1): number | null {
  const { chunks, active } = changeNavigation(state);
  if (!chunks.length) return null;
  const head = state.selection.main.head;
  const start = (chunk: typeof chunks[number]) => getChunks(state)?.side === 'a' ? chunk.fromA : chunk.fromB;
  let index: number;
  if (active >= 0) index = (active + direction + chunks.length) % chunks.length;
  else if (direction === 1) {
    index = chunks.findIndex(chunk => start(chunk) > head);
    if (index < 0) index = 0;
  } else {
    index = chunks.length - 1;
    for (let i = chunks.length - 1; i >= 0; i--) {
      if (start(chunks[i]) < head) { index = i; break; }
    }
  }
  return Math.min(start(chunks[index]), state.doc.length);
}

export function navigateChange(view: EditorView, direction: -1 | 1): void {
  const position = changeTarget(view.state, direction);
  if (position === null) return;
  const effects = [EditorView.scrollIntoView(position, { y: 'center' })];
  foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
    if (from <= position && position <= to) effects.push(unfoldEffect.of({ from, to }));
  });
  view.dispatch({ selection: { anchor: position }, effects, userEvent: 'select.byChunk' });
  view.focus();
}
