import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {REWARD_3D_TRAINS} from '../src/reward3d-catalog.js';

for(const name of ['small_hangar_01','shanghai_bund','railway_bridge_02']){
  test(`${name}: mobile reflection data remains HDR and below 500 KB`,async()=>{
    const data=await readFile(new URL(`../assets/reward3d/environment/${name}.hdr`,import.meta.url));
    const header=data.subarray(0,256).toString('ascii');
    assert.match(header,/^#\?RADIANCE/);
    assert.match(header,/FORMAT=32-bit_rle_rgbe/);
    assert.match(header,/-Y 256 \+X 512/);
    assert.ok(data.length<500000,'full-sized photography must not silently inflate mobile downloads');
  });
}

test('Blender asset catalog covers all twelve reward trains',()=>{
  assert.equal(REWARD_3D_TRAINS.length,12);
  assert.equal(new Set(REWARD_3D_TRAINS.map(train=>train.id)).size,12);
});

for(const train of REWARD_3D_TRAINS){
  test(`${train.id}: Blender library is self contained, compressed and preserves reusable prototypes`,async()=>{
    const data=await readFile(new URL(`../assets/reward3d/${train.id}.glb`,import.meta.url));
    assert.equal(data.toString('ascii',0,4),'glTF');assert.equal(data.readUInt32LE(4),2);assert.equal(data.readUInt32LE(8),data.length);
    assert.ok(data.length<2500000,'mobile download stays below 2.5 MB per train');
    const json=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
    assert.ok(json.extensionsUsed.includes('EXT_meshopt_compression'));
    const names=new Set(json.nodes.map(node=>node.name));
    for(const name of ['CAB','STANDARD','PANTOGRAPH','AXLE',...(train.greenCars.length?['GREEN']:[])])assert.ok(names.has(name),`${train.id}/${name}`);
    assert.ok(json.materials.some(m=>m.name.startsWith('HEADLAMP')));
    assert.ok(json.materials.some(m=>m.name.startsWith('CAB_GLASS')));
    if(train.id==='saphir-odoriko'){
      for(const [prototype,parts] of [
        ['CAB',['white-roof','skylight-glazing','cab-side-glazing','auxiliary-lamp']],
        ['STANDARD',['white-roof','skylight-glazing']],
      ]){
        const node=json.nodes.find(item=>item.name===prototype);
        const meshes=node.children.map(index=>json.nodes[index].name);
        for(const part of parts)assert.ok(meshes.some(name=>name.startsWith(part)),`${prototype}/${part}`);
      }
    }
    if(train.id==='rapit'){
      assert.ok(json.materials.some(m=>m.name.startsWith('RAPIT_UPPER_TAIL_LENS')));
      assert.ok(json.materials.some(m=>m.name.startsWith('RAPIT_IDENTIFICATION_LENS')));
    }
    if(train.id==='hinotori'){
      for(const part of ['CAB','COACH']){
        const paint=json.materials.find(m=>m.name.startsWith(`CAB_PAINT_HINOTORI_${part}`));
        assert.ok(Number.isInteger(paint?.pbrMetallicRoughness?.baseColorTexture?.index));
      }
    }
    const shinkansenLamp={
      e5:'canopy-lamp-lens',e6:'e6-cheek-lamp-lens',e923:'923-lamp-lens',
    }[train.family];
    if(shinkansenLamp){
      const cab=json.nodes.find(node=>node.name==='CAB');
      for(const part of [shinkansenLamp,'nose-hatch-seam']){
        assert.ok(cab.children.some(index=>json.nodes[index].name.startsWith(part)),`${train.id}/${part}`);
      }
    }
    assert.ok(json.materials.some(m=>m.pbrMetallicRoughness?.metallicFactor>.5));
    assert.ok(json.buffers.every(b=>!b.uri));assert.ok(json.images.every(i=>i.bufferView!==undefined&&!i.uri));
    assert.ok((await stat(new URL(`../design/reward3d/${train.id}.blend`,import.meta.url))).size>100000);
  });
}
