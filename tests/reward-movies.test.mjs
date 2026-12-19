import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {MOVIES,previewMovie,claimMovie,recordLegacy} from '../src/reward-movies.js';
import {rewardBookId} from '../src/reward.js';
import {TRAINS} from '../src/data.js';

// Read the box boundaries instead of matching byte strings in the H.264
// payload. Our short FFmpeg exports use 32-bit sizes and version-0 headers.
function boxes(buffer,type){
  const result=[];
  for(let pos=0;pos<buffer.length;){
    const size=buffer.readUInt32BE(pos);
    assert.ok(size>=8&&pos+size<=buffer.length,'valid MP4 box size');
    if(buffer.toString('ascii',pos+4,pos+8)===type)result.push(buffer.subarray(pos+8,pos+size));
    pos+=size;
  }
  return result;
}
function box(buffer,type){
  const parts=boxes(buffer,type);
  assert.equal(parts.length,1,'one '+type+' box');
  return parts[0];
}
function track(movie,type){
  const media=boxes(movie,'trak').map(t=>box(t,'mdia')).find(m=>box(m,'hdlr').toString('ascii',8,12)===type);
  assert.ok(media,'has '+type+' track');
  const header=box(media,'mdhd'),samples=box(box(media,'minf'),'stbl');
  assert.equal(header[0],0);
  return {
    timescale:header.readUInt32BE(12),
    descriptions:box(samples,'stsd').subarray(8),
    timing:box(samples,'stts'),
    count:box(samples,'stsz').readUInt32BE(8)
  };
}

test('all ten films have matching books, fast-start 720p H.264, stable frame timing and AAC',async()=>{
  const dir=new URL('../assets/movies/',import.meta.url);
  const original30fps=new Set(['asoboy','saphir','yokosuka']);
  assert.equal(MOVIES.length,10);
  assert.deepEqual((await readdir(dir)).filter(name=>name.endsWith('.mp4')).sort(),MOVIES.map(m=>m.file+'.mp4').sort());
  for(const movie of MOVIES){
    assert.equal(rewardBookId(movie,TRAINS),movie.id);
    const data=await readFile(new URL(movie.file+'.mp4',dir));
    const container=box(data,'moov'),header=box(container,'mvhd');
    assert.ok(container.byteOffset<box(data,'mdat').byteOffset,'metadata before media');
    assert.equal(header[0],0);
    assert.equal(header.readUInt32BE(16)/header.readUInt32BE(12),10);
    const video=track(container,'vide'),audio=track(container,'soun');
    const avc=box(video.descriptions,'avc1');
    assert.deepEqual([avc.readUInt16BE(24),avc.readUInt16BE(26)],[1280,720]);
    const fps=original30fps.has(movie.file)?30:60;
    assert.equal(video.count,fps*10,movie.file);
    assert.equal(video.timing.readUInt32BE(4),1,'constant frame duration');
    assert.equal(video.timing.readUInt32BE(8),video.count);
    assert.equal(video.timescale/video.timing.readUInt32BE(12),fps,movie.file);
    assert.equal(box(audio.descriptions,'mp4a').readUInt16BE(16),2,'stereo');
    assert.equal(audio.timescale,48000);
    assert.ok(audio.count>0);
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
