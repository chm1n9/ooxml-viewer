<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import FileTree from './FileTree.svelte';
  import ComparisonViewToggle from './ComparisonViewToggle.svelte';
  import ComparisonPart from './ComparisonPart.svelte';
  import { ACCEPT_OFFICE } from './constants';
  import { createEditorSearchSession } from './editorSearch';
  import { openComparisonPackage, resolveComparisonInput, comparePackages, loadComparisonView, saveComparisonView, preferredComparisonPath, type ComparisonInput, type ComparisonPackage, type ComparisonView } from './packageComparison';
  import { sourcePreviewChange } from './sourceChanges';

  export let files: [ComparisonInput, ComparisonInput];
  export let returnToEditor = false;
  export let onClose: () => void;
  let left: ComparisonPackage | null = null;
  let right: ComparisonPackage | null = null;
  let selected: string | null = null;
  let loading = true;
  let error = '';
  let request = 0;
  let disposed = false;
  let mode: ComparisonView = 'inline';
  let treeVisible = true;
  let changedOnly = true;
  let replacementSide: 'left' | 'right' = 'left';
  let replacementInput: HTMLInputElement;
  let sessions = { left: createEditorSearchSession(), right: createEditorSearchSession() };

  $: comparison = left && right ? comparePackages(left, right) : null;
  $: visibleEntries = comparison ? (changedOnly ? comparison.entries.filter(entry => comparison!.byPath.has(entry.path)) : comparison.entries) : [];
  $: if (comparison && (!selected || !visibleEntries.some(entry => entry.path === selected))) selected = preferredComparisonPath(visibleEntries, selected);
  $: selectedChange = selected && comparison ? sourcePreviewChange(selected, comparison.changes) : null;
  $: summary = comparison ? {
    modified: comparison.changes.filter(change => change.kind === 'modified').length,
    added: comparison.changes.filter(change => change.kind === 'added').length,
    removed: comparison.changes.filter(change => change.kind === 'removed').length,
  } : null;

  async function loadInitial() {
    const id = ++request;
    loading = true; error = '';
    try {
      // Sequential loading avoids inflating both archives at the same time.
      const a = await resolveComparisonInput(files[0]);
      if (disposed || id !== request) return;
      const b = await resolveComparisonInput(files[1]);
      if (disposed || id !== request) return;
      left = a; right = b;
    } catch { if (!disposed && id === request) error = 'Unable to compare these files. Choose two valid Office XML packages.'; }
    finally { if (!disposed && id === request) loading = false; }
  }
  function chooseReplacement(side: 'left' | 'right') {
    replacementSide = side;
    replacementInput.click();
  }
  async function replaceFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0]; input.value = '';
    if (!file || loading) return;
    const side = replacementSide, id = ++request;
    loading = true; error = '';
    try {
      const pkg = await openComparisonPackage(file);
      if (disposed || id !== request) return;
      if (side === 'left') left = pkg; else right = pkg;
      sessions = { left: createEditorSearchSession(), right: createEditorSearchSession() };
    } catch { if (!disposed && id === request) error = 'Unable to read the replacement file. The previous comparison is preserved.'; }
    finally { if (!disposed && id === request) loading = false; }
  }
  function setMode(next: ComparisonView) { mode = next; saveComparisonView(next); }
  function swap() {
    if (!left || !right || loading) return;
    [left, right] = [right, left];
    sessions = { left: sessions.right, right: sessions.left };
  }
  onMount(() => {
    mode = loadComparisonView(window.innerWidth);
    treeVisible = window.innerWidth >= 700;
    void loadInitial();
  });
  onDestroy(() => { disposed = true; request++; });
</script>

<input class="hidden" type="file" accept={ACCEPT_OFFICE} bind:this={replacementInput} on:change={replaceFile} />
<section class="package-comparison" aria-label="Two-file comparison">
  <header class="package-header">
    <div class="package-heading"><strong>Compare files</strong><small>Left → Right · Read-only</small></div>
    <div class="package-files">
      <button class="toolbar-utility package-name" title={left?.note ? `Replace left file · ${left.note}` : 'Replace left file'} disabled={loading || !left} on:click={() => chooseReplacement('left')}>{left?.name ?? files[0].name}{#if left?.note}<small> · {left.note}</small>{/if}</button>
      <button class="toolbar-utility icon-button" title="Swap left and right" aria-label="Swap left and right" disabled={loading || !left || !right} on:click={swap}><span class="i-tabler-arrows-exchange w-4 h-4" aria-hidden="true"></span></button>
      <button class="toolbar-utility package-name" title={right?.note ? `Replace right file · ${right.note}` : 'Replace right file'} disabled={loading || !right} on:click={() => chooseReplacement('right')}>{right?.name ?? files[1].name}{#if right?.note}<small> · {right.note}</small>{/if}</button>
    </div>
    <button class="toolbar-utility icon-button" title={returnToEditor ? 'Back to editor' : 'Close comparison'} aria-label={returnToEditor ? 'Back to editor' : 'Close comparison'} on:click={onClose}><span class="{returnToEditor ? 'i-tabler-arrow-left' : 'i-tabler-x'} w-5 h-5" aria-hidden="true"></span></button>
  </header>
  <div class="comparison-toolbar">
    <button class="toolbar-utility icon-button" title={treeVisible ? 'Hide file tree' : 'Show file tree'} aria-label="Toggle file tree" aria-expanded={treeVisible} on:click={() => { treeVisible = !treeVisible; }}><span class="i-tabler-layout-sidebar w-4 h-4" aria-hidden="true"></span></button>
    <label class="changed-filter"><input type="checkbox" bind:checked={changedOnly} />Changes only</label>
    {#if summary}<span class="comparison-summary" role="status">{summary.modified} modified · {summary.added} added · {summary.removed} removed</span>{/if}
    <div class="view-switch"><ComparisonViewToggle {mode} onChange={setMode} /></div>
  </div>
  {#if error}<p class="comparison-error" role="alert">{error}</p>{/if}
  {#if loading}<div class="package-loading" role="status">Reading and comparing packages…</div>{/if}
  {#if comparison && left && right}
    <div class="comparison-body" aria-busy={loading}>
      <aside class:hidden-tree={!treeVisible}>
        <FileTree entries={visibleEntries} fileName={left.name} selectedPath={selected} sourceChanges={comparison.changes} changeContext="comparison" folderChangeCounts={comparison.folderCounts}
          on:select={event => { selected = event.detail.path; }} on:sourceSelect={event => { selected = event.detail.path; }} />
      </aside>
      {#if selectedChange}
        {#key selectedChange.path}
          <ComparisonPart {left} {right} change={selectedChange} {mode} {sessions} />
        {/key}
      {:else}
        <div class="comparison-empty"><span class="i-tabler-files w-10 h-10" aria-hidden="true"></span><p>{comparison.changes.length ? 'Select a file to compare' : 'The packages contain identical files'}</p>{#if !comparison.changes.length && changedOnly}<button class="app-button" on:click={() => { changedOnly = false; }}>Show all files</button>{/if}</div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .package-comparison { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; color: var(--color-text-primary); }
  .package-header { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-bottom: 1px solid var(--color-border-base); }
  .package-heading { display: flex; flex-direction: column; gap: 3px; flex-shrink: 0; font-size: 14px; }
  .package-heading strong { font-weight: 600; }
  .package-heading small { font-size: 11px; color: var(--color-text-secondary); }
  .package-files { display: flex; align-items: center; justify-content: center; gap: 6px; flex: 1; min-width: 0; }
  .package-name { min-width: 0; max-width: 40%; padding: 6px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; font-size: 12px; }
  .icon-button { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; height: 30px; width: 30px; padding: 0; }
  .comparison-toolbar { display: flex; align-items: center; flex-shrink: 0; flex-wrap: wrap; gap: 10px; padding: 5px 10px; border-bottom: 1px solid var(--color-border-base); font-size: 11px; }
  .changed-filter { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
  input[type='checkbox'] { accent-color: var(--color-primary); }
  .comparison-summary { color: var(--color-text-secondary); }
  .view-switch { display: flex; margin-left: auto; gap: 3px; }
  .comparison-body { display: flex; flex: 1; min-height: 0; overflow: hidden; }
  aside { width: 260px; flex-shrink: 0; border-right: 1px solid var(--color-border-base); }
  aside.hidden-tree { display: none; }
  .comparison-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: 13px; color: var(--color-text-secondary); }
  .comparison-empty button { padding: 6px 10px; }
  .comparison-error { margin: 0; padding: 8px 12px; font-size: 12px; color: #a33d32; }
  .package-loading { padding: 10px 12px; font-size: 12px; color: var(--color-text-secondary); }
  @media (max-width: 600px) { .package-header { flex-wrap: wrap; } .package-files { order: 3; flex-basis: 100%; } .package-header > .icon-button { margin-left: auto; } aside { width: 220px; } }
</style>
