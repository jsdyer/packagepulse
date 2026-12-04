import test from 'node:test';
import assert from 'node:assert/strict';
import {series,peak,changes,milestones,prerelease} from '../web/history.mjs';

function record(rows,capture='2026') {
  return {pkg:{capturedAt:capture+'-05-01',versions:rows.map(([version,publishedAt])=>({version,publishedAt}))}};
}
test('annual coverage separates gaps, omitted dates, partial years and prereleases',()=>{
  const a=record([['3.0.0',null],['2.0.0','2025-03-02'],['2.0.0-beta.1','2025-03-01'],['1.0.0','2023-01-01']]);
  const b=record([['1.0.0+build-2','2025-03-02']],'2025');
  const rows=series([a,b],'all');
  assert.deepEqual(rows.map(r=>r.values),[[1,null],[0,null],[2,1],[0,null]]);
  assert.equal(peak(rows,0).key,'2025');
  assert.equal(peak(series([a],'stable'),0).key,'2023');
  assert.deepEqual(series([a,b],'pre')[2].values,[1,0]);
  assert.equal(prerelease('1.0.0+build-2'),false);
  assert.deepEqual(milestones(a.pkg).map(v=>v.version),['1.0.0','2.0.0']);
  assert.deepEqual(series([record([['1.0.0',null]])],'all'),[]);
});
test('daily requests keep missing distinct from zero and retain calendar gaps',()=>{
  const rows=series([{stats:{points:[['2026-01-31',0],['2026-02-02',500]]}},{stats:null}],'cdn');
  assert.deepEqual(rows.map(r=>r.values),[[0,null],[null,null],[500,null]]);
  assert.equal(rows[1].key,'2026-02-01');
  assert.equal(peak(rows,1),null);
  assert.deepEqual(series([{stats:null}],'cdn'),[]);
});
test('diff preserves categories, absent declarations and names shared with Object',()=>{
  const a={dependencies:{gone:'1',same:'1',update:'1'},peerDependencies:{same:'1'}};
  const b={dependencies:{same:'1',update:'2',constructor:'2'},engines:{node:'>=20'}};
  const rows=changes(a,b);
  assert.deepEqual(rows.map(r=>r.action),['Added','Removed','Changed','Removed','Added']);
  assert.deepEqual(rows[0],{label:'Runtime',name:'constructor',before:null,after:'2',action:'Added'});
  assert.equal(rows[3].label,'Peer');
  assert.deepEqual(changes(a,a),[]);
});
