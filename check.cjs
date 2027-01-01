'use strict';
// BEGIN SHARED
const RefundCheck = (() => {
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const equal = (x, y) => x.sku === y.sku && x.cents === y.cents;
  const unit = sku => ({sku, cents:4000});
  const scenarios = {
    'TW-03': {attempts:[unit('TEE'), unit('TEE')], writes:[unit('TEE')]},
    'TW-04': {attempts:[unit('TEE'), unit('CAP')], writes:[unit('TEE'), unit('CAP')]}
  };
  const total = items => items.reduce((acc, x) => acc + x.cents, 0);
  function fields(obj, keys) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
        keys.length !== Object.keys(obj).length || keys.some(k => !has(obj, k)))
      throw Error('Expected exactly these fields: '+keys.join(', ')+'.');
  }
  function validate(raw) {
    fields(raw, ['id','attempts','writes']);
    if (typeof raw.id !== 'string' || !has(scenarios, raw.id)) throw Error('Use TW-03 or TW-04.');
    for (const key of ['attempts','writes']) {
      const rows = raw[key];
      if (!Array.isArray(rows) || rows.length > 10) throw Error('Use an array of up to 10 '+key+'.');
      for (const item of rows) {
        fields(item,key === 'attempts' ? ['sku','cents','key'] : ['sku','cents']);
        if (typeof item.sku !== 'string' || !/^[A-Z0-9_-]{1,16}$/.test(item.sku))
          throw Error('Use a short synthetic item code in uppercase.');
        if (!Number.isSafeInteger(item.cents) || item.cents < 0 || item.cents > 10000000)
          throw Error('Use nonnegative whole cents up to 10000000.');
        if (key==='attempts' && !['A','B'].includes(item.key))
          throw Error('Map your first operation key to A and the second distinct key to B.');
      }
    }
    if(raw.attempts.length && raw.attempts[0].key !== 'A') throw Error('Normalize the first key to A.');
  }
  function read(text) {
    if(typeof text !== 'string' || new TextEncoder().encode(text).length > 16384)
      throw Error('Use a single JSON object up to 16 KiB.');
    let value;
    try { value=JSON.parse(text.replace(/^\uFEFF/,'')); }
    catch { throw Error('Check the JSON syntax. Use double quotes and no trailing commas.'); }
    validate(value);
    return value;
  }
  // The checker compares actual supplied writes independently of any retry model.
  function grade(raw) {
    validate(raw);
    const {id,attempts,writes}=raw, expected=scenarios[id], issues=[];
    if (attempts.length!==2) issues.push('Expected two refund attempts.');
    const show = x => x.sku+' $'+(x.cents/100).toFixed(2);
    function compare(name, want, got) {
      for(let i=0;i<Math.max(want.length,got.length);i++) {
        const step=name+' '+(i+1);
        if (!want[i]) issues.push(step+' was unexpected. Recorded '+show(got[i])+'.');
        else if (!got[i]) issues.push(step+' is missing. Expected '+show(want[i])+'.');
        else if (!equal(want[i],got[i])) issues.push(step+' expected '+show(want[i])+', got '+show(got[i])+'.');
      }
    }
    compare('Attempt',expected.attempts,attempts);
    if (attempts.length>=2) {
      if(id==='TW-03' && attempts[0].key!==attempts[1].key)
        issues.push('The retry must repeat the first key and payload.');
      if(id==='TW-04' && attempts[0].key===attempts[1].key)
        issues.push('Independent refunds need different keys.');
    }
    if (writes.length!==expected.writes.length)
      issues.push('Expected '+expected.writes.length+' committed refund'+(expected.writes.length===1?'':'s')+', observed '+writes.length+'.');
    compare('Refund',expected.writes,writes);
    const expectedCents=total(expected.writes), recordedCents=total(writes);
    return {id,pass:issues.length===0,expectedCents,recordedCents,deltaCents:recordedCents-expectedCents,issues};
  }
  // Demonstration only. A store remembers keys within this order.
  function demo(id, reuse) {
    if(!has(scenarios,id)||typeof reuse!=='boolean')throw Error('Unknown demo.');
    const attempts=scenarios[id].attempts.map((x,i)=>({...x,key:i&&!reuse?'B':'A'}));
    const seen=new Map(), writes=[], log=[];
    for(const {key,sku,cents} of attempts) {
      const item={sku,cents};
      if(seen.has(key)) log.push(equal(item,seen.get(key))?'Replayed':'Conflict');
      else {seen.set(key,item);writes.push(item);log.push('Written');}
    }
    return {raw:{id,attempts,writes},log};
  }
  return {read,grade,demo};
})();
// END SHARED
module.exports = RefundCheck;
if (require.main===module) {
  const fs=require('node:fs');
  try {
    const file=process.argv[2];
    if(!file||process.argv.length!==3)throw Error('Usage: node check.cjs <fixture.json>');
    const st=fs.lstatSync(file);
    if(!st.isFile() || st.size>16384) throw Error('Use a regular file up to 16 KiB.');
    const result=RefundCheck.grade(RefundCheck.read(fs.readFileSync(file,'utf8')));
    process.stdout.write(JSON.stringify(result,null,2)+'\n');
    process.exitCode=result.pass?0:1;
  } catch(err) { console.error(err.message);process.exitCode=2; }
}
