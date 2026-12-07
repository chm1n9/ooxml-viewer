import {test} from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {snapshotEditedPackage,resolveComparisonInput,openComparisonPackage,comparePackages,loadComparisonView,saveComparisonView,preferredComparisonPath,COMPARISON_VIEW_KEY} from '../src/lib/packageComparison.ts';

async function file(entries,name='sample.pptx') {
  const zip=new JSZip();
  for(const [path,content] of entries)zip.file(path,content);
  return new File([await zip.generateAsync({type:'uint8array'})],name);
}

test('two-package comparison merges paths, classifies changes, counts folders and swaps direction',async()=>{
  const left=await openComparisonPackage(await file([
    ['ppt/same.xml','<same/>'],['ppt/slides/slide2.xml','<old/>'],['ppt/removed.xml','<removed/>'],['font.bin',new Uint8Array([1,2])],
  ],'before.pptx'));
  const right=await openComparisonPackage(await file([
    ['ppt/same.xml','<same/>'],['ppt/slides/slide2.xml','<new/>'],['ppt/added.xml','<added/>'],['font.bin',new Uint8Array([1,3])],
  ],'after.pptx'));
  const compared=comparePackages(left,right);
  assert.equal(compared.entries.length,5);
  assert.equal(compared.changes.length,4);
  assert.equal(compared.byPath.get('ppt/added.xml').kind,'added');
  assert.equal(compared.byPath.get('ppt/removed.xml').kind,'removed');
  assert.equal(compared.byPath.has('ppt/same.xml'),false);
  assert.equal(compared.folderCounts.get('ppt'),3);
  assert.equal(compared.folderCounts.get('ppt/slides'),1);
  assert.equal(compared.byPath.get('font.bin').kind,'modified');
  assert.equal(compared.entries.find(e=>e.path==='font.bin').isBinary,true);
  const swapped=comparePackages(right,left);
  assert.equal(swapped.byPath.get('ppt/added.xml').kind,'removed');
  assert.equal(swapped.byPath.get('ppt/removed.xml').kind,'added');
  assert.equal(await left.zip.file('ppt/slides/slide2.xml').async('string'),'<old/>');
});

test('identical packages ignore ZIP metadata and unchanged VML remains text',async()=>{
  const input=await file([['draw.vml','<drawing/>']]);
  const left=await openComparisonPackage(input),right=await openComparisonPackage(input);
  const compared=comparePackages(left,right);
  assert.deepEqual(compared.changes,[]);
  assert.equal(compared.entries[0].isBinary,false);
  assert.equal(compared.folderCounts.size,0);
});

test('unsupported formats and damaged archives fail without a comparison',async()=>{
  await assert.rejects(openComparisonPackage(new File(['bad'],'legacy.ppt')));
  await assert.rejects(openComparisonPackage(new File(['not a zip'],'bad.pptx')));
});

test('comparison layout chooses a viewport default and remembers an explicit choice',()=>{
  let value=null;
  globalThis.localStorage={getItem(key){assert.equal(key,COMPARISON_VIEW_KEY);return value},setItem(key,next){assert.equal(key,COMPARISON_VIEW_KEY);value=next}};
  assert.equal(loadComparisonView(818),'inline');
  assert.equal(loadComparisonView(1440),'split');
  saveComparisonView('split');
  assert.equal(loadComparisonView(818),'split');
  value='invalid';assert.equal(loadComparisonView(818),'inline');
  globalThis.localStorage={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
  assert.equal(loadComparisonView(1440),'split');
  assert.doesNotThrow(()=>saveComparisonView('inline'));
});

test('selection prefers a text difference and falls back safely when filtering or replacing files',()=>{
  const entries=[{path:'font.bin',isBinary:true},{path:'new.xml',isBinary:false}];
  assert.equal(preferredComparisonPath(entries,null),'new.xml');
  assert.equal(preferredComparisonPath(entries,'font.bin'),'font.bin');
  assert.equal(preferredComparisonPath(entries,'missing.xml'),'new.xml');
  assert.equal(preferredComparisonPath([entries[0]],null),'font.bin');
  assert.equal(preferredComparisonPath([],null),null);
});


test('workspace snapshot freezes edits and binary bytes without altering the original archive',async()=>{
  const original=await openComparisonPackage(await file([['ppt/a.xml','<old/>'],['font.bin',new Uint8Array([1,2,3])]]));
  const entries=[{path:'ppt/a.xml',content:'<edited/>',isBinary:false},{path:'font.bin',content:'',isBinary:true}];
  const snapshot=await snapshotEditedPackage(original.zip,entries,'current.pptx');
  assert.equal(await snapshot.zip.file('ppt/a.xml').async('string'),'<edited/>');
  assert.equal(await original.zip.file('ppt/a.xml').async('string'),'<old/>');
  assert.deepEqual(await snapshot.zip.file('font.bin').async('uint8array'),new Uint8Array([1,2,3]));
  entries[0].content='<later/>'; original.zip.file('font.bin',new Uint8Array([9]));
  assert.equal(await snapshot.zip.file('ppt/a.xml').async('string'),'<edited/>');
  assert.deepEqual(await snapshot.zip.file('font.bin').async('uint8array'),new Uint8Array([1,2,3]));
  assert.equal(await resolveComparisonInput(snapshot),snapshot);
  assert.equal(snapshot.note,'Current edits');
});

test('workspace snapshot ignores automatic XML display formatting and preserves original encodings',async()=>{
  const {displayXml,encodePart}=await import('../src/lib/partContent.ts');
  const raw='<?xml version="1.0" encoding="UTF-16"?><root><item>value</item></root>';
  const original=await openComparisonPackage(await file([['a.xml',encodePart(raw)]]));
  const entries=[{path:'a.xml',content:displayXml(raw),isBinary:false}];
  const clean=await snapshotEditedPackage(original.zip,entries,'current.pptx');
  assert.deepEqual(comparePackages(original,clean).changes,[]);
  entries[0].content=displayXml(raw.replace('value','edited'));
  const changed=await snapshotEditedPackage(original.zip,entries,'current.pptx');
  assert.equal(comparePackages(original,changed).changes.length,1);
  assert.deepEqual((await changed.zip.file('a.xml').async('uint8array')).slice(0,2),new Uint8Array([255,254]));
});
