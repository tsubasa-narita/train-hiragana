import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {MOVIES,previewMovie,claimMovie,recordLegacy} from '../src/reward-movies.js';
import {rewardBookId} from '../src/reward.js';
import {TRAINS} from '../src/data.js';

test('the ten CG films have matching books, fast-start H.264 video and AAC sound',async()=>{
  const dir=new URL('../assets/movies/',import.meta.url);
  assert.equal(MOVIES.length,10);
  assert.deepEqual((await readdir(dir)).filter(name=>name.endsWith('.mp4')).sort(),MOVIES.map(m=>m.file+'.mp4').sort());
  for(const movie of MOVIES){
    assert.equal(rewardBookId(movie,TRAINS),movie.id);
    const data=await readFile(new URL(movie.file+'.mp4',dir));
    assert.ok(data.indexOf('moov')>0&&data.indexOf('moov')<data.indexOf('mdat'));
    assert.ok(data.includes('avc1')&&data.includes('mp4a'));
    const offset=data.indexOf('mvhd');
    assert.ok(offset>0);
    assert.equal(data.readUInt32BE(offset+20)/data.readUInt32BE(offset+16),10);
  }
});

test('reservations are stable and films alternate with the original courses without repeats',t=>{
  globalThis.HTMLVideoElement=class {};
  const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const data=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)
  }});
  t.after(()=>{
    delete globalThis.HTMLVideoElement;
    if(storage)Object.defineProperty(globalThis,'localStorage',storage);
    else delete globalThis.localStorage;
  });
  const seen=new Set();
  for(let i=0;i<MOVIES.length;i++){
    const plan=previewMovie();
    if(i===0)assert.ok(['yamanote','keihin-tohoku','laview'].includes(plan.id));
    assert.equal(previewMovie(),plan);
    assert.equal(claimMovie().id,plan.id);
    seen.add(plan.id);
    assert.equal(previewMovie(),undefined);
    recordLegacy({id:'hayabusa'});
  }
  assert.equal(seen.size,MOVIES.length);
  assert.ok(previewMovie());
});
