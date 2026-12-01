import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sample, spec, tightSpec } from '../../../test/plot-fixtures.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const load = () => import('../plot.mjs');
const id = 'p004';
const check = async (input, options = {}) => {
  const { checkPlot } = await load();
  const text = typeof input === 'string' ? input : JSON.stringify(input);
  return checkPlot(text, { expectedId: id, spec, ...options });
};

test('rejects malformed JSON and ambiguous keys before inspecting the plot', async () => {
  const text = JSON.stringify(sample());
  for (const [input, expected] of [
    ['{', /JSON/], [text + 'true', /trailing/], ['[]', /object/], ['null', /object/],
    [text.replace('"id"', '"id":"p004","i\\u0064"'), /duplicate/],
    [text.replace('"id"', '"__proto__":{},"id"'), /forbidden/],
    [text.replace('"id"', '"constructor":{},"id"'), /forbidden/],
    [text.replace('"id"', '"prototype":{},"id"'), /forbidden/],
    [text.replace('"id"', '"extra":[[[[0]]]],"id"'), /nesting/],
    [text.replace('"id"', '"extra":1e999,"id"'), /out of range/],
    [text.replace('"id"', '"extra":0,"id"'), /fields/],
    [text.replace('"id"', '"author":"other","id"'), /fields/],
    [text.replace('"format":1,', ''), /fields/],
    [text.replace('"format":1,', '"spec":{"max_height":8},'), /fields/],
    ['\uFEFF' + text, /byte order/], [text + '\u0000', /NUL/],
    [text + ' '.repeat(4096 - Buffer.byteLength(text) + 1), /too large to verify/],
  ]) {
    const result = await check(input);
    assert.equal(result.ok, false, input.slice(0, 100));
    assert.match(result.reason, expected);
    assert.doesNotMatch(result.reason, /[\n\r\u2028\u2029]/);
  }
  assert.equal((await check(text + ' '.repeat(4096 - Buffer.byteLength(text)))).ok, true);
  const unicode = JSON.stringify({ ...sample(), title: 'é'.repeat(60) });
  assert.match((await check(unicode.padEnd(4096))).reason, /too large to verify/);
});

function scratch(t) {
  const dir = mkdtempSync(join(root, 'scratch-plot-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const existing = join(dir, 'existing');
  const specs = join(dir, 'specs');
  mkdirSync(existing);
  mkdirSync(specs);
  writeFileSync(join(specs, 'p004.json'), JSON.stringify({ item_id: id, slot_path: 'plots/p004.json', spec }));
  return { dir, existing, specs };
}

const cli = (args) => spawnSync(process.execPath, ['tools/desk-check/plot.mjs', ...args], { cwd: root, encoding: 'utf8' });

test('base data failures are closed and cannot silently exclude a merged plot', async (t) => {
  const { loadSpec, loadExisting } = await load();
  const { existing, specs } = scratch(t);
  assert.deepEqual(loadSpec(specs, id), spec);
  assert.throws(() => loadSpec(specs, '../x'), /invalid item id/);
  assert.throws(() => loadSpec(specs, 'p005'), /no item spec/);
  const item = join(specs, 'p004.json');
  for (const settings of [null, {}, { ...spec, x: 12 }, { ...spec, x:5,y:6 }, { ...spec, kind:'bogus' },
    { ...spec, max_height: 8 }, { ...spec, kind:'waterside',edge:'up' }, { ...spec, extra: 0 }]) {
    writeFileSync(item, JSON.stringify({ item_id: id, slot_path: 'plots/p004.json', spec: settings }));
    assert.throws(() => loadSpec(specs, id), /spec/);
  }
  for (const input of ['{', '{"item_id":"p005","slot_path":"plots/p005.json","spec":{}}',
    '{"item_id":"p004","slot_path":"elsewhere/p004.json","spec":{}}']) {
    writeFileSync(item, input);
    assert.throws(() => loadSpec(specs, id), /desk\/items\/p004\.json/);
  }
  writeFileSync(join(existing, 'index.json'), '{ignored');
  assert.equal(loadExisting(existing).length, 0);
  writeFileSync(join(existing, 'p001.json'), '{malformed');
  assert.throws(() => loadExisting(existing), /plots\/p001\.json/);
  writeFileSync(join(existing, 'p001.json'), JSON.stringify(sample(id)));
  assert.throws(() => loadExisting(existing), /id must be p001/);
  rmSync(join(existing, 'p001.json'));
  symlinkSync('index.json', join(existing, 'p001.json'));
  assert.throws(() => loadExisting(existing), /regular file/);
  assert.throws(() => loadExisting(join(existing, 'missing')), /merged plots/);
});

test('CI reads only the fixed extracted file and base spec, with a fail-closed final verdict', (t) => {
  const { dir, existing, specs } = scratch(t);
  const gate = join(dir, 'gate.json');
  const submission = join(dir, 'submission.json');
  const args = ['--gate', gate, '--out', dir, '--existing', existing, '--specs', specs];
  const body = JSON.stringify(sample());
  const metadata = { kind: 'add', file: 'submission.json', item_id: id, path: 'plots/p004.json',
    bytes: Buffer.byteLength(body), sha256: createHash('sha256').update(body).digest('hex') };
  const verdict = () => JSON.parse(readFileSync(join(dir, 'verdict.json'), 'utf8'));
  const final = () => spawnSync(process.execPath, ['tools/desk-check/final.mjs', '--out', dir, '--stage', 'plot'], { cwd: root, encoding: 'utf8' });
  writeFileSync(submission, body);
  writeFileSync(gate, JSON.stringify(metadata));
  const accepted = cli(args);
  assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
  assert.match(accepted.stdout, /ACCEPTED: p004 \(256 cells, 5 colours,/);
  assert.equal(final().status, 0);
  for (const change of [{ file: '../p004.json' }, { item_id: 'p005' }, { path: 'plots/p005.json' },
    { kind: 'bogus' }, { bytes: 0 }, { sha256: '0'.repeat(64) }]) {
    writeFileSync(gate, JSON.stringify({ ...metadata, ...change }));
    assert.equal(cli(args).status, 1);
    assert.equal(verdict().accepted, false);
    assert.equal(final().status, 1);
  }
  writeFileSync(gate, JSON.stringify(metadata));
  writeFileSync(join(specs, 'p004.json'), JSON.stringify({ item_id: id, slot_path: 'plots/p004.json', spec: tightSpec }));
  assert.match(cli(args).stdout, /light/);
  writeFileSync(gate, JSON.stringify({ kind: 'remove', item_id: id, path: 'plots/p004.json' }));
  rmSync(submission);
  assert.match(cli(args).stdout, /ACCEPTED: removal of plots\/p004.json by the desk/);
  assert.equal(final().status, 0);
  writeFileSync(gate, '{}');
  assert.equal(cli(args).status, 1);
  assert.equal(final().status, 1);
});

test('the direct CLI rejects oversized, invalid UTF-8, symlink and malformed files', (t) => {
  const { dir, existing, specs } = scratch(t);
  const file = join(dir, 'p004.json');
  const args = [file, '--existing', existing, '--specs', specs];
  for (const [bytes, message] of [
    [Buffer.alloc(4097, 32), /too large to verify/], [Buffer.from([255]), /UTF-8/],
    [Buffer.alloc(0), /empty|invalid JSON/], [Buffer.from('{'), /JSON/],
  ]) {
    writeFileSync(file, bytes);
    const result = cli(args);
    assert.equal(result.status, 1);
    assert.match(result.stdout, message);
  }
  rmSync(file);
  symlinkSync('specs/p004.json', file);
  assert.match(cli(args).stdout, /regular file/);
});

test('the contributor wrapper accepts a real slot without mistaking it for a copy of itself', () => {
  const result = spawnSync(process.execPath, ['tools/desk-check/local.mjs', 'plots/p001.json'], {
    cwd: root, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^ACCEPTED: p001 \(\d+ cells, \d+ colours,/m);
});

test('existing near-copy conflicts fail closed even for an unrelated new piece',async t=>{
 const {loadExisting}=await load(),{existing,specs}=scratch(t);
 for(const id of ['p001','p002']){
  writeFileSync(join(existing,id+'.json'),JSON.stringify(sample(id)));
  writeFileSync(join(specs,id+'.json'),JSON.stringify({item_id:id,slot_path:'plots/'+id+'.json',spec}));
 }
 assert.throws(()=>loadExisting(existing,{specs}),/copy.*p001/);
});
test('coordinates and format reject decimals that round to valid integers',async()=>{
 const text=JSON.stringify({...sample(),lights:[[2,3]]});
 for(const body of [text.replace('[2,3]','[2.0000000000000001,3]'),text.replace('"format":1','"format":1.0000000000000001')]){
  assert.equal((await check(body)).ok,false);
 }
});

test('lowering a trusted peak budget admits a compliant plot and rejects an extra storey',async t=>{
 const {checkAgainstBase}=await load(),{existing,specs}=scratch(t);
 const custom={...spec,max_height:2};
 writeFileSync(join(specs,'p004.json'),JSON.stringify({item_id:id,slot_path:'plots/p004.json',spec:custom}));
 const p=sample(),run=()=>checkAgainstBase({text:JSON.stringify(p),itemId:id,existing,specs});
 assert.equal(run().stats.peak,2);
 p.heights[5]='0000030000000000';
 assert.throws(run,/height exceeds/);
});
