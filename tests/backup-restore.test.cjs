// Regression test for backup import with isolated browser storage.
// Run with: node tests/backup-restore.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function runTests(source, assert) {
  const names=['getMonthKey','dateKey','todayISO','entryStorageKey','safeArray','loadCategories','saveCategories','loadPlanningData','uid','materializeRecurringMonth','migrateLegacyMonth','loadEntriesForMonth','loadMonthData','loadNotes','allRelevantStorage','backupStamp','exportBackup','importBackupFile'];
  function extract(name) {
    const start=source.indexOf('function '+name+'(');
    if(start<0) throw Error('Function not found: '+name);
    const line=source.slice(start,source.indexOf('\n',start));
    if(line.trim().endsWith('}')) return line;
    return source.slice(start,source.indexOf('\n}',start)+2);
  }
  const keysStart=source.indexOf('const KEYS = {');
  const keysEnd=source.indexOf('\n};',keysStart)+3;
  const factory=new Function('initial','accept',source.slice(keysStart,keysEnd)+'\n'+names.map(extract).join('\n')+`
    const map = new Map(Object.entries(initial));
    const localStorage = {
      get length(){ return map.size; },
      key(i){ return [...map.keys()][i] ?? null; },
      getItem(k){ return map.get(k) ?? null; },
      setItem(k,v){ map.set(k,String(v)); },
      removeItem(k){ map.delete(k); }
    };
    let currentDate = new Date(2026,11,1);
    let cards = [], recurringRules = [], categories = [], entries = [], notes = [];
    let ledgerDayFilter = null;
    let toast, downloaded;
    const DEFAULT_CATEGORIES = ['Moradia'];
    const APP_VERSION = 'test';
    const field = {value:''};
    const $ = () => field;
    const confirm = () => accept;
    class Blob { constructor(parts) { this.text = parts.join(''); } }
    class FileReader { readAsText(file){ this.result = file; this.onload(); } }
    function downloadBlob(blob){ downloaded = blob.text; }
    function renderAll(){}
    function renderNotes(){}
    function renderLastBackup(){}
    function showToast(message){ toast = message; }
    loadPlanningData();
    return {
      exportBackup(){ exportBackup(); return downloaded; },
      importBackup(text){ importBackupFile(text); return toast; },
      reloadMonth(){ loadMonthData(); },
      inspect(){ return {storage:Object.fromEntries(map),cards,recurringRules,notes,entries,month:getMonthKey()}; }
    };`);
  const k={month:'lc:v3:month',cards:'lc:v3:cards',rules:'lc:v3:recurring',notes:'lc:v4:notes',dec:'lc:v3:entries:2026-12',jan:'lc:v3:entries:2027-01'};
  const rule=id=>({id,active:true,type:'expense',description:id,value:25,category:'Moradia',startDate:'2026-12-01',day:8});
  const oldEntry={id:'old-manual',type:'expense',description:'Original December',value:31,date:'2026-12-03',paid:true};
  const entry={id:'backup-manual',type:'expense',description:'Backup January',value:12.34,date:'2027-01-04',paid:true};
  const card={id:'new-card',name:'New card',limit:100};
  const note={id:'pinned',title:'Backup note',body:'fiction',pinned:true,created:1,updated:2};
  const saved={[k.month]:'2027-01',[k.cards]:JSON.stringify([card]),[k.rules]:JSON.stringify([rule('new-rule')]),[k.notes]:JSON.stringify([note]),[k.jan]:JSON.stringify([entry])};
  const backup=factory(saved,true).exportBackup();
  const destination={[k.month]:'2026-12',[k.cards]:JSON.stringify([{id:'old-card'}]),[k.rules]:JSON.stringify([rule('old-rule')]),[k.dec]:JSON.stringify([oldEntry]),[k.jan]:JSON.stringify([])};
  const populated=factory(destination,true);
  assert.equal(populated.importBackup(backup),'Backup importado com sucesso.');
  const restored=populated.inspect();
  assert.equal(restored.month,'2027-01');
  assert.equal(restored.storage[k.dec],destination[k.dec],'unrelated previously selected month must not be mutated');
  assert.deepEqual(restored.entries.map(e=>e.recurringId||e.id).sort(),['backup-manual','new-rule']);
  assert.deepEqual(restored.cards,[card]);
  assert.deepEqual(restored.recurringRules,[rule('new-rule')]);
  assert.deepEqual(restored.notes,[note]);
  assert.equal(restored.entries.find(e=>e.id==='backup-manual').value,12.34);
  populated.reloadMonth();
  assert.deepEqual(populated.inspect().entries.map(e=>e.recurringId||e.id).sort(),['backup-manual','new-rule'],'reload must not add duplicates');
  const fresh=factory({},true);
  assert.equal(fresh.importBackup(backup),'Backup importado com sucesso.');
  assert.deepEqual(fresh.inspect().cards,[card],'cards must be available immediately in a fresh destination');
  assert.deepEqual(fresh.inspect().notes,[note]);
  assert.deepEqual(fresh.inspect().entries.map(e=>e.recurringId||e.id).sort(),['backup-manual','new-rule']);
  const cancelled=factory(destination,false);
  cancelled.importBackup(backup);
  assert.deepEqual(cancelled.inspect().storage,destination,'cancelled import must not modify storage');
  const invalid=factory(destination,true);
  assert.equal(invalid.importBackup('not JSON'),'Arquivo de backup inválido.');
  assert.deepEqual(invalid.inspect().storage,destination,'invalid import must not modify storage');
  return 'OK: populated and fresh restore, cards and pinned notes, no old recurrence or duplicate, cancellation and invalid import';
}

if(require.main === module){
  console.log(runTests(fs.readFileSync(path.join(__dirname,'..','js','app.js'),'utf8'),assert));
}
module.exports=runTests;
