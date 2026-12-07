<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { get } from 'svelte/store';
  import { EditorState } from '@codemirror/state';
  import { EditorView, keymap } from '@codemirror/view';
  import { MergeView, getChunks } from '@codemirror/merge';
  import { searchKeymap, openSearchPanel, searchPanelOpen, getSearchQuery, setSearchQuery } from '@codemirror/search';
  import { editorPresentation, capturePosition, restorePosition, captureReadingState, restoreReadingState } from './editorPresentation';
  import { inlineDiff } from './inlineDiff';
  import { changeNavigation, navigateChange } from './diffNavigation';
  import { displayXml } from './partContent';
  import { isImagePath, imageMimeType } from './ooxml';
  import { readSourceDiff, type SourcePreviewChange } from './sourceChanges';
  import type { ComparisonSide, ComparisonView } from './packageComparison';
  import type { EditorSearchSession } from './editorSearch';
  import { openSearchStore } from './shortcuts';

  export let left: ComparisonSide;
  export let right: ComparisonSide;
  export let change: SourcePreviewChange;
  export let mode: ComparisonView;
  export let sessions: { left: EditorSearchSession; right: EditorSearchSession };
  export let showPath = true;
  export let context: 'packages' | 'source' = 'packages';
  let updated = false;
  let updateTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingReading: ReturnType<typeof captureCurrentReading> | null = null;
  let mounted = false;
  let destroyed = false;
  let request = 0;
  let busy = true;
  let error = '';
  let data: Awaited<ReturnType<typeof readSourceDiff>> | null = null;
  let formatted = true;
  let container: HTMLDivElement;
  let merge: MergeView | null = null;
  let single: EditorView | null = null;
  let active: EditorView | null = null;
  let count = 0;
  let current = -1;
  let imageUrls: [string | null, string | null] = [null, null];
  let imageFailed = [false, false];
  const searchAction = () => { if (active) openSearchPanel(active); };

  export function captureView() {
    const view = merge?.b ?? single;
    if (!view) return null;
    const position = { ...capturePosition(view), top: merge?.dom.scrollTop ?? view.scrollDOM.scrollTop };
    return formatted ? position : { ...position, anchor: 0, head: 0 };
  }
  let suspendedReading: ReturnType<typeof captureCurrentReading> | null = null;
  export function prepareToHide() { suspendedReading = captureCurrentReading(); }
  export function focusComparison() {
    if (!active) return;
    const view = active;
    const position = suspendedReading ?? captureCurrentReading();
    suspendedReading = null;
    merge?.a.requestMeasure(); merge?.b.requestMeasure();
    view.requestMeasure(); view.focus();
    if (position) {
      restorePosition(view, position.position, () => !destroyed && active === view);
      const merged = merge;
      if (merged) requestAnimationFrame(() => { if (merge === merged) merged.dom.scrollTop = position.position.top; });
    }
  }
  export let activeView = true;
  $: if (activeView && active) openSearchStore.set(searchAction);
  export function hasOpenSearch(): boolean {
    return !!active && searchPanelOpen(active.state);
  }
  function captureCurrentReading() {
    if (!active) return null;
    return {
      position: { ...captureReadingState(active), top: merge?.dom.scrollTop ?? active.scrollDOM.scrollTop },
      side: active === merge?.a ? 'left' as const : 'right' as const,
    };
  }

  function clearEditors() {
    merge?.destroy(); single?.destroy();
    merge = null; single = null; active = null;
  }
  function releaseImages() {
    imageUrls.forEach(url => { if (url) URL.revokeObjectURL(url); });
    imageUrls = [null, null];
  }
  function activate(view: EditorView) {
    active = view;
    const navigation = changeNavigation(view.state);
    count = navigation.chunks.length;
    current = navigation.active;
  }
  function extensions(side: 'left' | 'right') {
    const session = sessions[side];
    return [
      ...editorPresentation(session), keymap.of(searchKeymap),
      EditorState.readOnly.of(true), EditorView.editable.of(false),
      EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': `${side === 'left' ? 'Left' : 'Right'} comparison (read-only)` }),
      EditorView.domEventHandlers({ focusin: (_event, view) => { activate(view); } }),
      EditorView.updateListener.of(update => {
        session.open = !!update.view.dom.querySelector('.viewer-search');
        session.query = getSearchQuery(update.state);
        if (update.view === active) activate(update.view);
      }),
      EditorView.theme({
        '&': { fontSize: '12px' },
        '.cm-scroller': { fontFamily: 'ui-monospace, monospace' },
        '.cm-content': { padding: '10px' },
        '&.cm-merge-a .cm-changedLine': { backgroundColor: '#fbefed' },
        '&.cm-merge-b .cm-changedLine': { backgroundColor: '#edf5ed' },
        '&.cm-merge-a .cm-changedText': { backgroundColor: '#f3d3cd' },
        '&.cm-merge-b .cm-changedText': { backgroundColor: '#cce6cf' },
      }),
    ];
  }
  function render(viewMode: ComparisonView, useFormatting: boolean, value: NonNullable<typeof data>) {
    if (!container || value.binary || destroyed) return;
    const previous = captureCurrentReading() ?? pendingReading;
    pendingReading = null;
    const saved = { left: { ...sessions.left }, right: { ...sessions.right } };
    clearEditors();
    const a = useFormatting ? displayXml(value.before) : value.before;
    const b = useFormatting ? displayXml(value.after) : value.after;
    if (viewMode === 'split') {
      merge = new MergeView({
        a: { doc: a, extensions: extensions('left') },
        b: { doc: b, extensions: extensions('right') },
        parent: container, highlightChanges: true, gutter: true,
      });
      active = merge.b;
      for (const [view, session] of [[merge.a, saved.left], [merge.b, saved.right]] as const) {
        view.dispatch({ effects: setSearchQuery.of(session.query) });
        if (session.open) openSearchPanel(view);
      }
    } else {
      single = new EditorView({
        parent: container,
        state: EditorState.create({ doc: b, extensions: [
          ...extensions('right'), inlineDiff(a, false),
          EditorView.theme({ '&': { height: '100%' }, '.cm-scroller': { overflow: 'auto' } }),
        ] }),
      });
      active = single;
      single.dispatch({ effects: setSearchQuery.of(saved.right.query) });
      if (saved.right.open) openSearchPanel(single);
    }
    if (previous && active) {
      const view = merge && previous.side === 'left' ? merge.a : active;
      activate(view);
      restoreReadingState(view, previous.position, () => !destroyed && active === view);
      const merged = merge;
      if (merged) requestAnimationFrame(() => {
        if (!destroyed && merge === merged) merged.dom.scrollTop = previous.position.top;
      });
    }
    if (active) {
      // Merge chunks become available after both editors finish initializing.
      count = merge?.chunks.length ?? getChunks(active.state)?.chunks.length ?? 0;
      current = -1;
    }
    if (activeView) openSearchStore.set(searchAction);
  }

  $: if (mounted) void load(left, right, change);
  $: if (mounted && container && data && !busy && !error) render(mode, formatted, data);
  async function load(a: ComparisonSide, b: ComparisonSide, part: SourcePreviewChange) {
    const id = ++request;
    const refreshing = data !== null;
    error = '';
    if (!refreshing) busy = true;
    try {
      const result = await readSourceDiff(a.zip, b.zip, part);
      if (destroyed || id !== request) return;
      if (result.binary && isImagePath(part.path)) {
        const urls: [string | null, string | null] = [null, null];
        try {
          for (const [index, pkg] of [a, b].entries()) {
            const entry = pkg.zip.file(part.path);
            if (entry) {
              const bytes = await entry.async('arraybuffer');
              urls[index] = URL.createObjectURL(new Blob([bytes], { type: imageMimeType(part.path) }));
            }
          }
          if (destroyed || id !== request) { urls.forEach(url => { if (url) URL.revokeObjectURL(url); }); return; }
          releaseImages();
          imageUrls = urls;
          imageFailed = [false, false];
        } catch {
          urls.forEach(url => { if (url) URL.revokeObjectURL(url); });
          releaseImages();
        }
      }
      if (result.before !== result.after && displayXml(result.before) === displayXml(result.after)) formatted = false;
      pendingReading = captureCurrentReading() ?? pendingReading;
      clearEditors();
      if (!result.binary) releaseImages();
      data = result;
      busy = false;
      if (refreshing && context === 'source') {
        updated = true;
        clearTimeout(updateTimer);
        updateTimer = setTimeout(() => { updated = false; }, 3000);
      }
    } catch {
      if (!destroyed && id === request) { busy = false; error = 'Unable to read this comparison.'; }
    }
  }
  onMount(() => { mounted = true; });
  onDestroy(() => {
    destroyed = true; request++;
    clearTimeout(updateTimer);
    clearEditors(); releaseImages();
    if (get(openSearchStore) === searchAction) openSearchStore.set(null);
  });
</script>

<section class="part-comparison" aria-label="File comparison">
  {#if showPath}
  <div class="comparison-path" title={change.path}>
    <span>{change.path}</span><span class="part-kind">{change.kind === 'unchanged' ? 'Identical' : change.kind} · Read-only</span>
  </div>
  {/if}
  <div class="side-labels" class:single-label={mode === 'inline' && !data?.binary}>
    <span title={left.name}>{context === 'source' ? left.name : `Left · ${left.name}${left.note ? ` · ${left.note}` : ''}`}{!left.zip.file(change.path) ? ' · Not present' : ''}</span>
    <span title={right.name}>{context === 'source' ? right.name : `Right · ${right.name}${right.note ? ` · ${right.note}` : ''}`}{!right.zip.file(change.path) ? ' · Not present' : ''}</span>
  </div>
  {#if !busy && !error && context === 'source' && change.kind === 'unchanged'}
    <p class="comparison-info" role="status">{left.zip.file(change.path) ? 'Matches the loaded version. No pending changes for this file.' : 'This file is no longer present in either source version.'}</p>
  {/if}
  {#if busy}<p class="comparison-message" role="status">Loading comparison…</p>
  {:else if error}<p class="comparison-message" role="alert">{error}</p>
  {:else if data?.binary}
    <div class="binary-comparison">
      {#each [left, right] as pkg, i}
        <div class="binary-side">
          {#if !pkg.zip.file(change.path)}<p>Not present in this file</p>
          {:else if imageUrls[i] && !imageFailed[i]}
            <img src={imageUrls[i] ?? ''} alt={`${i === 0 ? 'Left' : 'Right'}: ${change.path}`} on:error={() => { imageFailed[i] = true; }} />
          {:else}<span class="i-tabler-file-unknown w-10 h-10" aria-hidden="true"></span><p>Text preview unavailable</p>{/if}
          <small>{(i === 0 ? data.beforeBytes : data.afterBytes).toLocaleString()} bytes</small>
        </div>
      {/each}
    </div>
    <footer>{change.kind === 'unchanged' ? 'Binary contents are identical' : 'Binary contents differ'}</footer>
  {:else}
    <div class="comparison-editor" class:split={mode === 'split'} bind:this={container}></div>
    <footer>
      <button class="toolbar-utility" type="button" aria-pressed={formatted} on:click={() => { formatted = !formatted; }}>Formatted XML</button>
      <slot name="controls" />
      <div class="change-controls">
        <span>{updated ? 'Comparison updated · ' : ''}{current >= 0 ? `Change ${current + 1} of ${count}` : `${count} changes`}</span>
        <button class="toolbar-utility" type="button" aria-label="Previous difference" title="Previous difference" disabled={!count} on:click={() => { if (active) navigateChange(active, -1); }}><span class="i-tabler-arrow-up w-3.5 h-3.5" aria-hidden="true"></span></button>
        <button class="toolbar-utility" type="button" aria-label="Next difference" title="Next difference" disabled={!count} on:click={() => { if (active) navigateChange(active, 1); }}><span class="i-tabler-arrow-down w-3.5 h-3.5" aria-hidden="true"></span></button>
      </div>
    </footer>
  {/if}
</section>

<style>
  .part-comparison { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; background: var(--color-bg-white); }
  .comparison-path { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 40px; padding: 0 12px; font: 12px ui-monospace, monospace; border-bottom: 1px solid var(--color-border-base); }
  .comparison-path > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .part-kind { flex-shrink: 0; font: 11px system-ui, sans-serif; color: var(--color-text-secondary); }
  .side-labels { display: grid; grid-template-columns: 1fr 1fr; flex-shrink: 0; background: var(--color-bg-secondary); border-bottom: 1px solid var(--color-border-base); }
  .side-labels span { min-width: 0; padding: 6px 10px; font-size: 11px; color: var(--color-text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .side-labels span + span { border-left: 1px solid var(--color-border-base); }
  .single-label { background: var(--color-bg-secondary); }
  .comparison-editor { flex: 1; min-height: 0; overflow: hidden; }
  .comparison-editor :global(.cm-mergeView) { height: 100%; overflow: auto; }
  .comparison-editor :global(.cm-mergeViewEditor) { min-width: 0; width: 50%; overflow: hidden; }
  .comparison-editor :global(.cm-mergeViewEditor + .cm-mergeViewEditor) { border-left: 1px solid var(--color-border-base); }
  .comparison-editor.split :global(.cm-editor) { min-height: 100%; }
  .binary-comparison { display: grid; grid-template-columns: 1fr 1fr; flex: 1; min-height: 0; overflow: auto; }
  .binary-side { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-width: 0; padding: 20px; color: var(--color-text-secondary); font-size: 12px; }
  .binary-side + .binary-side { border-left: 1px solid var(--color-border-base); }
  .binary-side img { max-width: 100%; max-height: 65vh; object-fit: contain; }
  .comparison-info { margin: 0; padding: 6px 12px; font-size: 11px; color: var(--color-text-secondary); background: var(--color-bg-secondary); }
  .comparison-message { margin: auto; padding: 24px; color: var(--color-text-secondary); }
  footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 10px; border-top: 1px solid var(--color-border-base); font-size: 11px; color: var(--color-text-secondary); background: var(--color-bg-secondary); }
  footer button { display: inline-flex; align-items: center; justify-content: center; height: 26px; padding: 0 5px; font-size: 11px; }
  footer button[aria-pressed='true'] { color: var(--color-primary); }
  .change-controls { display: flex; align-items: center; gap: 6px; }
</style>
