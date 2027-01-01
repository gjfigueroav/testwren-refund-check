'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const check = require('./check.cjs');
const file = name => path.join(__dirname, name);
const text = name => fs.readFileSync(file(name),'utf8').replace(/\r\n/g,'\n');
const fixture = name => check.read(text('examples/'+name+'.json'));
const run = name => spawnSync(process.execPath,[file('check.cjs'),file(name)],{encoding:'utf8'});
const html = text('index.html');

for (const [id,reuse,log,delta,expected] of [
  ['TW-03',true,'Replayed',0,4000],
  ['TW-03',false,'Written',4000,4000],
  ['TW-04',true,'Conflict',-4000,8000],
  ['TW-04',false,'Written',0,8000]
]) {
  const name = id + (reuse?'-reuse':'-fresh');
  test(name+' fixture, simulation, ledger and CLI exit',()=>{
    const raw=fixture(name), demo=check.demo(id,reuse);
    assert.deepEqual(raw,demo.raw);
    assert.deepEqual(demo.log,['Written',log]);
    const result=check.grade(raw);
    assert.equal(result.pass,delta===0);
    assert.equal(result.deltaCents,delta);
    assert.equal(result.recordedCents,expected+delta);
    assert.equal(result.expectedCents,expected);
    const cli=run('examples/'+name+'.json');
    assert.equal(cli.status,delta===0?0:1,cli.stderr);
    assert.deepEqual(JSON.parse(cli.stdout),result);
  });
}
test('correct keys do not excuse a second ledger write',()=>{
  const raw=fixture('TW-03-reuse');
  raw.writes.push({...raw.writes[0]});
  assert.equal(check.grade(raw).pass,false);
  assert.equal(check.grade(raw).deltaCents,4000);
});
test('correct total cannot hide an extra retry key',()=>{
  const raw=fixture('TW-03-fresh');
  raw.writes.pop();
  const grade=check.grade(raw);
  assert.equal(grade.deltaCents,0);
  assert.equal(grade.pass,false);
  assert.match(grade.issues.join(' '),/key/);
});
test('correct total cannot hide the wrong item or sequence',()=>{
  for (const part of ['attempts','writes']) {
    const raw=fixture('TW-04-fresh');
    raw[part][1].sku='TEE';
    assert.equal(check.grade(raw).pass,false);
    assert.equal(check.grade(raw).deltaCents,0);
  }
  const raw=fixture('TW-04-fresh');
  raw.writes.reverse();
  assert.equal(check.grade(raw).pass,false);
});
test('identifies the exact wrong, missing or extra refund',()=>{
  const raw=fixture('TW-04-fresh');
  raw.writes[1].sku='TEE';
  assert.deepEqual(check.grade(raw).issues,['Refund 2 expected CAP $40.00, got TEE $40.00.']);
  raw.writes.pop();
  assert.ok(check.grade(raw).issues.includes('Refund 2 is missing. Expected CAP $40.00.'));
  assert.ok(check.grade(fixture('TW-03-fresh')).issues.includes('Refund 2 was unexpected. Recorded TEE $40.00.'));
});
test('a one-cent error or offsetting errors are detected',()=>{
  const raw=fixture('TW-04-fresh');
  raw.writes[0].cents--;
  assert.equal(check.grade(raw).deltaCents,-1);
  raw.writes[1].cents++;
  assert.equal(check.grade(raw).deltaCents,0);
  assert.equal(check.grade(raw).pass,false);
});
test('missing and extra operations are failures',()=>{
  for (const part of ['attempts','writes']) {
    const raw=fixture('TW-04-fresh');
    raw[part].push({...raw[part][1]});
    assert.equal(check.grade(raw).pass,false);
    raw[part]=[];
    assert.equal(check.grade(raw).pass,false);
  }
});
test('rejects incorrect fields, cases, units and keys',()=>{
  for(const modify of [
    r=>r.extra=1, r=>r.id='constructor',r=>r.id='TW-05',r=>r.id=['TW-03'],
    r=>r.attempts[0].key='B',r=>r.attempts[1].key='OTHER',r=>r.writes[0].sku='',
    r=>r.writes[0].note='n/a',r=>r.writes[0].cents=1.1,r=>r.writes[0].cents=-1,
    r=>r.writes[0].cents='4000',r=>r.writes=Array(11).fill(r.writes[0])
  ]) {
    const raw=fixture('TW-03-reuse');
    modify(raw);
    assert.throws(()=>check.read(JSON.stringify(raw)));
  }
});
test('invalid inputs exit 2 and oversized data is refused',()=>{
  for(const s of ['{','[]','null','{"id":"TW-03"}']) assert.throws(()=>check.read(s));
  assert.throws(()=>check.read(' '.repeat(16385)),/16 KiB/);
  assert.equal(run('README.md').status,2);
  assert.equal(run('examples').status,2);
  assert.equal(run('missing-file').status,2);
});
test('browser and CLI share the same checker',()=>{
  const engine=text('check.cjs').split('// BEGIN SHARED')[1].split('// END SHARED')[0];
  assert.ok(html.includes(engine));
  assert.doesNotMatch(html,/<(?:iframe|form|link|img)\b|<script\s+src|fetch\(|localStorage|XMLHttpRequest|WebSocket|sendBeacon/i);
});
test('HTML controls, sample export and error recovery with a minimal document',()=>{
  const nodes=new Map();
  const element=()=>({value:'',textContent:'',kids:[],setAttribute(k,v){this[k]=v},focus(){},
    append(k){this.kids.push(k)},replaceChildren(){this.kids=[];this.textContent=''}});
  for (const [,id] of html.matchAll(/\sid="([^"]+)"/g)) {
    assert.equal(nodes.has(id),false,id);
    nodes.set(id,element());
  }
  const get=id=>{assert.ok(nodes.has(id),id);return nodes.get(id)};
  const context=vm.createContext({document:{getElementById:get,createElement:element},window:{scrollTo(){}},TextEncoder});
  vm.runInContext(html.split('<script>')[1].split('</script>')[0],context,{timeout:1500});
  assert.equal(get('paid').textContent,'$80.00');
  assert.equal(get('status').textContent,'Overpaid');
  get('reuse').onclick();
  assert.equal(get('paid').textContent,'$40.00');
  assert.equal(get('status').textContent,'Pass');
  get('two').onclick();
  assert.equal(get('status').textContent,'Shortfall');
  get('fresh').onclick();
  assert.equal(get('paid').textContent,'$80.00');
  assert.equal(get('status').textContent,'Pass');
  get('transfer').onclick();
  assert.equal(get('checker').hidden,false);
  assert.match(get('assessment').kids[0].textContent,/TW-04.*Pass/);
  const own=JSON.parse(get('trace').value);
  own.writes[1].sku='TEE';
  get('trace').value=JSON.stringify(own);
  get('trace').oninput();
  assert.match(get('assessment').textContent,/changed/);
  get('grade').onclick();
  assert.match(get('assessment').kids[0].textContent,/Fail/);
  get('trace').value='{';
  get('grade').onclick();
  assert.match(get('assessment').textContent,/syntax/);
  get('load').onclick();
  assert.match(get('assessment').kids[0].textContent,/Pass/);
  get('tabDemo').onclick();
  get('retry').onclick();
  get('tabCheck').onclick();
  assert.deepEqual(JSON.parse(get('trace').value),fixture('TW-04-fresh'));
  get('load').onclick();
  assert.deepEqual(JSON.parse(get('trace').value),fixture('TW-03-fresh'));
});
