import * as THREE from '../vendor/three/three.module.js';

const smooth=(a,b,t)=>a+(b-a)*t;
function rounded(w,h,r){
  const p=new THREE.Shape(),x=-w/2,y=-h/2;
  p.moveTo(x+r,y);p.lineTo(x+w-r,y);p.quadraticCurveTo(x+w,y,x+w,y+r);
  p.lineTo(x+w,y+h-r);p.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  p.lineTo(x+r,y+h);p.quadraticCurveTo(x,y+h,x,y+h-r);p.lineTo(x,y+r);p.quadraticCurveTo(x,y,x+r,y);return p;
}
function hermite(knots,x,k){
  let i=0;while(i<knots.length-2&&x>knots[i+1][0])i++;
  const a=knots[i],b=knots[i+1],dx=b[0]-a[0],t=THREE.MathUtils.clamp((x-a[0])/dx,0,1);
  const before=knots[Math.max(0,i-1)],after=knots[Math.min(knots.length-1,i+2)];
  const ma=(b[k]-before[k])/(b[0]-before[0]),mb=(after[k]-a[k])/(after[0]-a[0]);
  return (2*t*t*t-3*t*t+1)*a[k]+(t*t*t-2*t*t+t)*dx*ma+(-2*t*t*t+3*t*t)*b[k]+(t*t*t-t*t)*dx*mb;
}

// Independently shaped E5, E6 and 923. The reference axis is the car centre, +X is
// the nose, Y is up. Leading car length includes its additional nose overhang.
export function createShinkansenModel(cfg){
  const e5=cfg.family==='e5',yellow=cfg.family==='e923',lengthBody=cfg.carLength,pitch=cfg.pitch,front=cfg.frontX,half=lengthBody/2,hw=cfg.width/2;
  const group=new THREE.Group();group.name=`reward-train-${cfg.id}`;
  const resources={g:new Set(),m:new Set(),t:new Set()},wheels=[],batches=new Map();
  const own=g=>(resources.g.add(g),g),mat=(name,props)=>{const m=new THREE.MeshPhysicalMaterial(props);m.name=name;resources.m.add(m);return m;};
  const white=mat('CAB_PAINT',{color:yellow?'#39444b':'#e6e9e8',roughness:.23,metalness:.17,clearcoat:.75,clearcoatRoughness:.16,side:THREE.DoubleSide});
  const paint=mat('LIVERY_0',{color:cfg.stripes[0],roughness:.22,metalness:.25,clearcoat:.85,clearcoatRoughness:.13,side:THREE.DoubleSide});
  const belt=mat('LIVERY_1',{color:cfg.stripes[1],roughness:.28,metalness:.4,clearcoat:.5,side:THREE.DoubleSide});
  const steel=mat('STAINLESS',{color:'#74858e',metalness:.83,roughness:.32});
  const dark=mat('MACHINERY',{color:'#27343d',metalness:.62,roughness:.48});
  const rubber=mat('RUBBER',{color:'#111b22',roughness:.76,side:THREE.DoubleSide});
  const headlamp=mat('HEADLAMP',{color:'#fff6df',emissive:'#fff1ce',emissiveIntensity:3.8,roughness:.15,side:THREE.DoubleSide});
  const tail=mat('TAILLAMP',{color:'#e63743',emissive:'#ed1b34',emissiveIntensity:1.8,side:THREE.DoubleSide});
  const cabin=mat('CABIN_LIGHT',{color:'#fff2d3',emissive:'#ffe8bd',emissiveIntensity:.35,roughness:.6});
  const console=mat('CAB_CONSOLE',{color:'#263941',roughness:.69});
  const display=mat('CABIN_LIGHT_DASH',{color:'#9fcbc4',emissive:'#73b7b4',emissiveIntensity:.32});
  const bellows=mat('BELLOWS',{color:'#4c5358',roughness:.89,side:THREE.DoubleSide});
  const reflectionData=new Uint8Array(16*64*4);
  for(let y=0;y<64;y++)for(let x=0;x<16;x++){const t=y/63;reflectionData.set([30+60*t,49+72*t,60+76*t,255].map(Math.round),(y*16+x)*4);}
  const reflection=new THREE.DataTexture(reflectionData,16,64);reflection.colorSpace=THREE.SRGBColorSpace;reflection.magFilter=THREE.LinearFilter;reflection.needsUpdate=true;resources.t.add(reflection);
  const glass=mat('GLASS',{color:'#7895a2',map:reflection,transparent:true,opacity:.91,metalness:.05,roughness:.07,clearcoat:1,side:THREE.DoubleSide,depthWrite:false});
  const cabGlass=mat('CAB_GLASS',{color:'#617f91',map:reflection,transparent:true,opacity:.71,roughness:.12,clearcoat:.84,clearcoatRoughness:.075,envMapIntensity:.75,side:THREE.DoubleSide,depthWrite:false});
  const unit=own(new THREE.BoxGeometry(1,1,1)),cylinder=own(new THREE.CylinderGeometry(1,1,1,10));
  const pantoBox=own(unit.clone()),pantoCylinder=own(cylinder.clone());pantoBox.name=pantoCylinder.name='pantograph';
  const helper=new THREE.Object3D(),carMatrix=new THREE.Matrix4(),q=new THREE.Quaternion();
  const add=(geometry,material,x=0,y=0,z=0,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0)=>{
    helper.position.set(x,y,z);helper.rotation.set(rx,ry,rz);helper.scale.set(sx,sy,sz);helper.updateMatrix();
    const key=`${geometry.uuid}/${material.uuid}`;if(!batches.has(key))batches.set(key,{geometry,material,matrices:[]});
    batches.get(key).matrices.push(new THREE.Matrix4().multiplyMatrices(carMatrix,helper.matrix));
  };
  const box=(m,x,y,z,w,h,d)=>add(unit,m,x,y,z,w,h,d);
  const rod=(a,b,r,material,geometry=cylinder)=>{
    const av=new THREE.Vector3(...a),bv=new THREE.Vector3(...b),direction=bv.clone().sub(av);
    q.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.clone().normalize());
    helper.position.copy(av.add(bv).multiplyScalar(.5));helper.quaternion.copy(q);helper.scale.set(r,direction.length(),r);helper.updateMatrix();
    const key=`${geometry.uuid}/${material.uuid}`;if(!batches.has(key))batches.set(key,{geometry,material,matrices:[]});
    batches.get(key).matrices.push(new THREE.Matrix4().multiplyMatrices(carMatrix,helper.matrix));
  };
  const root=yellow?.8:e5?-1.25:-.425;
  const knots=yellow?[[root,hw,3.65,.65],[2.5,1.67,3.52,.67],[4.15,1.61,2.81,.69],[5.8,1.64,2.56,.72],[8.7,1.61,2.07,.76],[10.8,1.49,1.79,.83],[12.3,1.16,1.62,.92],[13.1,.72,1.48,1.01],[front,.035,1.28,1.15]]:
    e5?[[root,hw,3.65,.65],[1,1.61,3.51,.69],[3.2,1.49,3.15,.73],[5.5,1.30,2.65,.77],[8,1.06,2.14,.81],[10.5,.94,1.95,.85],[12.6,.69,1.68,.95],[13.45,.42,1.53,1.07],[front,.035,1.42,1.29]]:
    [[root,hw,3.65,.65],[1.4,1.425,3.43,.69],[3.1,1.29,2.96,.73],[5.8,1.02,2.39,.78],[8,.79,1.94,.82],[10,.66,1.68,.88],[11.8,.46,1.50,.97],[12.42,.29,1.39,1.09],[front,.032,1.31,1.21]];
  function section(x,cab){
    if(!cab||x<=root)return {w:hw,top:3.65,bottom:.65,exponent:.42};
    return {w:Math.max(.02,hermite(knots,x,1)),top:hermite(knots,x,2),bottom:hermite(knots,x,3),exponent:smooth(.42,.85,(x-root)/(front-root))};
  }
  function surface(x,a,cab,lift=0){
    const s=section(x,cab),c=Math.cos(a),sn=Math.sin(a);
    return new THREE.Vector3(x,(s.top+s.bottom)/2+(s.top-s.bottom)/2*Math.sign(c)*Math.pow(Math.abs(c),s.exponent)+lift,s.w*Math.sign(sn)*Math.pow(Math.abs(sn),s.exponent));
  }
  const cut=e5?.6:.80,upper=e5?.642:.831;
  const lowBelt=[.318,.342,1.95],highBelt=[.361,.421,3.38];
  const bandFractions=yellow?[.18,...lowBelt.slice(0,2),...highBelt.slice(0,2)]:[cut,upper];
  const tau=Math.PI*2, windowAngle=.647;
  const windowStart=yellow?1.25:e5?-1.05:-.3,windowEnd=yellow?4.1:e5?4.1:3.45;
  const windowEdge=angle=>(Math.abs(angle)/.66)**6;
  const angles=[...Array.from({length:65},(_,i)=>i*Math.PI/32),windowAngle,tau-windowAngle];
  const angleForFraction=f=>{const level=2*f-1;return Math.acos(Math.sign(level)*Math.abs(level)**(1/.42));};
  const fractionForAngle=a=>(1+Math.sign(Math.cos(a))*Math.abs(Math.cos(a))**.42)/2;
  for(const f of bandFractions){const a=angleForFraction(f);angles.push(a,tau-a);}
  angles.sort((a,b)=>a-b);
  function cabPaintAngle(a,x,f){
    // Keep each colour region welded to the same shell while its boundaries
    // travel down the E6 nose or converge into the two 923 paint tips.
    let target=f;
    if(yellow){
      for(const [low,high,tip] of [lowBelt,highBelt]){
        const falloff=f<low?THREE.MathUtils.smoothstep(f,low-.012,low):THREE.MathUtils.clamp((high-f)/(high-low),0,1);
        target+=(high-low-.001)*falloff*THREE.MathUtils.smoothstep(x,tip-2.8,tip);
      }
    }else if(!e5){
      const falloff=f<cut?THREE.MathUtils.smoothstep(f,.18,cut):1-THREE.MathUtils.smoothstep(f,upper,.95);
      target-=.26*falloff*THREE.MathUtils.smoothstep(x,2.2,10.9);
    }
    const angle=angleForFraction(target);
    return a<=Math.PI?angle:tau-angle;
  }
  function paintRegion(f,x,cab){
    if(!yellow)return f>upper?1:f>cut?2:0;
    if([lowBelt,highBelt].some(([low,high,tip])=>f>low&&f<high&&(!cab||x<tip)))return 2;
    return f<.18?0:1;
  }
  function shell(cab){
    const xs=Array.from({length:13},(_,i)=>-half+(cab?root+half:lengthBody)*i/12);
    if(cab) {
      for(let i=1;i<=80;i++)xs.push(root+(front-root)*i/80);
      xs.push(windowStart,windowEnd);
      if(yellow)xs.push(lowBelt[2],highBelt[2]);
      xs.sort((a,b)=>a-b);
    }
    const positions=[],uv=[],indices=[[],[],[]],stride=angles.length;
    for(const x of xs)for(const a of angles){
      const angle=Math.min(a,tau-a);
      let panelX=x;
      if(cab&&angle<.87){
        const edge=windowEdge(Math.min(angle,windowAngle))*(1-THREE.MathUtils.smoothstep(angle,windowAngle,.87));
        const start=windowStart+.018+.24*edge,end=windowEnd-.018-.40*edge;
        if(x<windowStart)panelX=smooth(-half,start,(x+half)/(windowStart+half));
        else if(x>windowEnd)panelX=smooth(end,front,(x-windowEnd)/(front-windowEnd));
        else panelX=smooth(start,end,(x-windowStart)/(windowEnd-windowStart));
      }
      positions.push(...surface(panelX,cab?cabPaintAngle(a,panelX,fractionForAngle(a)):a,cab));
      uv.push((x+half)/(cab?half+front:lengthBody),a/tau);
    }
    for(let j=0;j<xs.length-1;j++)for(let k=0;k<stride-1;k++){
      const angle=(angles[k]+angles[k+1])/2;
      if(cab&&xs[j]>=windowStart&&xs[j+1]<=windowEnd&&Math.min(angle,tau-angle)<windowAngle)continue;
      const a=j*stride+k,n=a+1,b=a+stride,bn=b+1;
      const f=fractionForAngle(angle);
      indices[paintRegion(f,(xs[j]+xs[j+1])/2,cab)].push(a,n,b,n,bn,b);
    }
    if(cab){
      const centre=positions.length/3,tip=section(front,true);
      positions.push(front,(tip.top+tip.bottom)/2,0);uv.push(1,.5);
      const last=(xs.length-1)*stride;
      for(let k=0;k<stride-1;k++){
        const f=fractionForAngle((angles[k]+angles[k+1])/2);
        indices[paintRegion(f,front,true)].push(centre,last+k,last+k+1);
      }
    }
    const g=own(new THREE.BufferGeometry());g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    const all=[];indices.forEach((list,i)=>{g.addGroup(all.length,list.length,i);all.push(...list);});g.setIndex(all);g.computeVertexNormals();
    // Split the paint regions into geometry batches, retaining smooth normals
    // across the narrow belt; each exported primitive has one PBR material.
    const regions=[];
    for(let m=0;m<3;m++){
      const copy=own(g.clone());copy.clearGroups();copy.setIndex(indices[m]);copy.name=cab?'cab-shell':'car-shell';regions.push(copy);
    }
    return regions;
  }
  const cabShell=shell(true),standardShell=shell(false);
  function patch(x0,x1,a0,a1,material,cab,name,lift=.016,window=false,ring=false){
    const positions=[],uv=[],ix=[],nx=18,ny=16;
    const us=[0,.04,...Array.from({length:nx-1},(_,i)=>(i+1)/nx),.96,1];
    const vs=[0,.041,...Array.from({length:ny-1},(_,i)=>(i+1)/ny),.959,1];
    for(const u of us)for(const v of vs){
      const a=smooth(a0,a1,v),edge=window?windowEdge(Math.min(Math.abs(a),.66)):0;
      const x=smooth(x0+.24*edge,x1-.4*edge,u),p=surface(x,a,cab);
      p.y+=lift*Math.cos(a);p.z+=lift*Math.sin(a);positions.push(...p);uv.push(u,v);
    }
    for(let i=0;i<us.length-1;i++)for(let j=0;j<vs.length-1;j++){
      if(ring&&i>0&&i<us.length-2&&j>0&&j<vs.length-2)continue;
      const a=i*vs.length+j,b=a+vs.length;ix.push(a,a+1,b,a+1,b+1,b);
    }
    const g=own(new THREE.BufferGeometry());g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();g.name=name;return {g,material};
  }
  const gasket=patch(windowStart-.055,windowEnd+.055,-.678,.678,rubber,true,'cab-window-gasket',.029,true,true);
  const canopy=patch(windowStart,windowEnd,-.66,.66,cabGlass,true,'cab-window-glazing',.043,true);
  const lamps=[];
  for(const side of [-1,1]){
    const bank=(x0,x1,a0,a1,lift,name,material)=>patch(x0,x1,Math.min(side*a0,side*a1),Math.max(side*a0,side*a1),material,true,name,lift);
    if(e5){
      // Four lights sit in pairs along the upper edge of the E5 windshield.
      lamps.push(bank(-.55,.14,.037,.36,.064,'canopy-lamp-housing',rubber));
      for(const a of [.113,.263])lamps.push(bank(-.38,-.04,a-.043,a+.043,.076,'canopy-lamp-lens',headlamp));
    }else if(yellow){
      lamps.push(bank(4.48,5.47,.30,.69,.029,'923-lamp-housing',rubber));
      for(const a of [.365,.485,.608])lamps.push(bank(4.76,5.21,a-.037,a+.037,.050,'923-lamp-lens',headlamp));
    }else{
      lamps.push(bank(2.91,4.38,.96,1.19,.035,'e6-cheek-lamp-housing',rubber));
      for(const [x,a] of [[3.24,1.035],[3.85,1.097]])lamps.push(bank(x-.20,x+.20,a-.044,a+.044,.055,'e6-cheek-lamp-lens',headlamp));
    }
  }
  const hatchSeam=(()=>{
    const positions=[],uv=[],indices=[],segments=64;
    for(let i=0;i<=segments;i++){
      const a=tau*i/segments;
      const x=front-(yellow?1.14:e5?1.53:1.72)+(yellow?.18:.50)*(1-Math.cos(a));
      for(const edge of [-1,1]){
        const p=surface(x+edge*.019,a,true);
        p.y+=.040*Math.cos(a);p.z+=.040*Math.sin(a);
        positions.push(...p);uv.push(i/segments,(edge+1)/2);
      }
      if(i<segments){const k=2*i;indices.push(k,k+1,k+2,k+1,k+3,k+2);}
    }
    const seam=own(new THREE.BufferGeometry());
    seam.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    seam.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    seam.setIndex(indices);seam.computeVertexNormals();seam.name='nose-hatch-seam';
    return seam;
  })();
  const inspectionPanel=yellow?[
    patch(6.89,8.08,-.29,.29,rubber,true,'inspection-hatch',.014),
    patch(6.95,7.76,-.23,-.033,cabGlass,true,'inspection-glazing',.027),
    patch(6.95,7.76,.033,.23,cabGlass,true,'inspection-glazing',.027),
  ]:[];
  const windowGeo=own(new THREE.ShapeGeometry(rounded(e5?.83:.76,.78,.12),10));
  const frameGeo=own(new THREE.ShapeGeometry(rounded(e5?.91:.84,.86,.15),10));
  const doorGeo=own(new THREE.ShapeGeometry(rounded(.79,1.94,.11),8));
  const doorInner=own(new THREE.ShapeGeometry(rounded(.73,1.88,.095),8));
  const doorGlass=own(new THREE.ShapeGeometry(rounded(.29,.67,.065),6));
  // Bogie access panels follow the rolled lower body, including the cab's
  // taper. A flat rectangle at maximum body width looked like a white wing.
  const covers=new Map();
  function bogieCover(cab,bx,side){
    const key=`${cab}/${bx}/${side}`;if(covers.has(key))return covers.get(key);
    const p=[],uv=[],ix=[],nx=24,ny=10;
    for(let j=0;j<=ny;j++){
      const y=.69+.66*j/ny,dy=Math.max(0,Math.abs(y-1.02)-.11);
      const inset=.22-Math.sqrt(Math.max(0,.22*.22-dy*dy));
      for(let i=0;i<=nx;i++){
        const x=bx+smooth(-2.225+inset,2.225-inset,i/nx),s=section(x,cab);
        const level=THREE.MathUtils.clamp((y-(s.top+s.bottom)/2)/((s.top-s.bottom)/2),-.998,.998);
        const c=Math.sign(level)*Math.pow(Math.abs(level),1/s.exponent);
        const z=side*(s.w*Math.pow(Math.max(0,1-c*c),s.exponent/2)+.014);
        p.push(x,y,z);uv.push(i/nx,j/ny);
      }
    }
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+nx+1;ix.push(a,a+1,b,a+1,b+1,b);}
    const g=own(new THREE.BufferGeometry());g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();g.name='cab-skirt';covers.set(key,g);return g;
  }
  function sidePlane(g,m,x,y,z){add(g,m,x,y,z,1,1,1,0,z<0?Math.PI:0);}
  const wheelParts=[];
  for(const z of [-cfg.gauge/2,cfg.gauge/2]){
    const g=new THREE.CylinderGeometry(.43,.43,.14,24);g.rotateX(Math.PI/2);g.translate(0,0,z);wheelParts.push(g);
    const hub=new THREE.CylinderGeometry(.18,.18,.17,16);hub.rotateX(Math.PI/2);hub.translate(0,0,z);wheelParts.push(hub);
  }
  const shaft=new THREE.CylinderGeometry(.09,.09,cfg.gauge+.22,10);shaft.rotateX(Math.PI/2);wheelParts.push(shaft);
  const ap=[],an=[],au=[];
  for(const piece of wheelParts){const g=piece.toNonIndexed();for(const name of ['position','normal','uv']){const dst=name==='position'?ap:name==='normal'?an:au;dst.push(...g.getAttribute(name).array);}g.dispose();piece.dispose();}
  const axle=own(new THREE.BufferGeometry());axle.setAttribute('position',new THREE.Float32BufferAttribute(ap,3));axle.setAttribute('normal',new THREE.Float32BufferAttribute(an,3));axle.setAttribute('uv',new THREE.Float32BufferAttribute(au,2));
  const capPositions=[];for(let i=0;i<angles.length-1;i++){const a=surface(-half,angles[i],false),b=surface(-half,angles[i+1],false);capPositions.push(-half,2.15,0,...b,...a);}
  const bulkhead=own(new THREE.BufferGeometry());bulkhead.setAttribute('position',new THREE.Float32BufferAttribute(capPositions,3));bulkhead.computeVertexNormals();bulkhead.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(capPositions.length/3*2),2));
  const jointHalf=(pitch-lengthBody)/2;
  const joint=own(new THREE.CylinderGeometry(1,1,jointHalf+.045,36,1,true));
  joint.rotateZ(-Math.PI/2);
  const jointPositions=joint.attributes.position;
  for(let i=0;i<jointPositions.count;i++){
    const y=jointPositions.getY(i),z=jointPositions.getZ(i);
    const profile=coordinate=>Math.sign(coordinate)*Math.abs(coordinate)**.57;
    jointPositions.setXYZ(i,jointPositions.getX(i),2.15+profile(y)*1.36,profile(z)*(hw-.08));
  }
  joint.computeVertexNormals();joint.name='inter-car-bellows';
  const jointRib=own(joint.clone());jointRib.scale(.17,1.018,1.018);jointRib.translate(0,-.0387,0);
  const metadata=[];
  for(let i=0;i<cfg.cars;i++){
    const cab=i===0||i===cfg.cars-1,rear=i===cfg.cars-1;
    carMatrix.makeRotationY(rear?Math.PI:0);carMatrix.setPosition(-pitch*i,0,0);
    metadata.push({index:i,centerX:-pitch*i,green:false,passengerDoorsPerSide:2});
    (cab?cabShell:standardShell).forEach((g,j)=>add(g,[white,paint,belt][j]));add(bulkhead,rubber);
    if(!cab)add(bulkhead,rubber,0,0,0,1,1,1,0,Math.PI,0);
    for(const end of (cab?[-1]:[-1,1])){
      const center=end*(half+jointHalf/2);
      add(joint,bellows,center);
      add(jointRib,rubber,center);
    }
    const step=yellow?1.98:e5?1.56:1.38;
    for(let x=-half+3.2;x<half-2.3;x+=step){
      if(cab&&x>root-1.2)continue;
      if(yellow&&!cab&&Math.abs(x)<2.5)continue;
      for(const side of [-1,1]){sidePlane(frameGeo,rubber,x,2.61,side*(hw+.012));sidePlane(windowGeo,glass,x,2.61,side*(hw+.024));box(cabin,x,2.96,side*(hw-.12),.62,.025,.03);}
    }
    for(const x of cab?[-half+1.25,root-.82]:[-half+1.25,half-1.25])for(const side of [-1,1]){
      sidePlane(doorGeo,steel,x,2.13,side*(hw+.01));sidePlane(doorInner,yellow?paint:white,x,2.13,side*(hw+.02));sidePlane(doorGlass,glass,x,2.66,side*(hw+.03));
      if(yellow){
        box(belt,x,1.802,side*(hw+.023),.72,.143,.014);
        box(belt,x,1.64,side*(hw+.023),.72,.064,.014);
      }
      box(steel,x+.24,1.92,side*(hw+.045),.024,.13,.024);
    }
    const bogies=cab?cfg.cabBogieCenters:cfg.bogieCenters;
    for(const bx of bogies){
      box(dark,bx,.88,0,3.3,.23,2.0);
      for(const side of [-1,1]){add(bogieCover(cab,bx,side),white);box(dark,bx,.68,side*.93,3.0,.16,.12);}
      for(const dx of [-1.05,1.05]){
        const pivot=new THREE.Group();pivot.name='wheel-axle';pivot.userData={spinAxis:'z',radius:.43};pivot.position.set(-pitch*i+(rear?-bx:bx)+dx,.58,0);
        const wheel=new THREE.Mesh(axle,steel);wheel.castShadow=wheel.receiveShadow=true;pivot.add(wheel);group.add(pivot);wheels.push(pivot);
      }
    }
    const floorEnd=cab?root-.4:half-.5,floorStart=-half+.5;
    for(const z of [-1,1])box(dark,(floorStart+floorEnd)/2,.8,z*.6,floorEnd-floorStart,.25,.5);
    if(cab){
      add(gasket.g,gasket.material);add(canopy.g,canopy.material);for(const p of lamps)add(p.g,rear&&p.material===headlamp?tail:p.material);
      add(hatchSeam,rubber);
      for(const p of inspectionPanel)add(p.g,p.material);
      const dashboardX=windowEnd-.66,dashboardY=section(dashboardX,true).top-.61;
      box(console,dashboardX,dashboardY,0,.72,.23,2.02);
      add(unit,console,dashboardX-.32,dashboardY+.145,-.44,.24,.12,.72,0,0,.20);
      for(const z of [-.69,-.40,-.12])add(unit,display,dashboardX-.40,dashboardY+.218,z,.13,.013,.17,0,0,.20);
      box(console,windowStart+.10,dashboardY-.19,-.47,.22,.90,.47);
      box(console,windowStart-.31,dashboardY+.04,0,.08,1.70,2.49);
      // Paired fine wipers lie on the sloped bubble canopy.
      for(const side of [-1,1]){
        const a=surface(2.4,side*.38,true,.06),b=surface(3.5,side*.17,true,.06);rod([...a],[...b],.014,rubber);
      }
      box(steel,-half+.1,4.0,0,.4,.12,.3);
    }else{
      for(const x of [-5,2.8]){box(paint,x,3.70,0,3.3,.11,1.25);for(let k=0;k<14;k++)box(steel,x-1.4+k*.215,3.77,0,.026,.025,.88);}
    }
    if(!cab&&cfg.pantographCars.includes(i)){
      add(pantoBox,dark,-6,3.86,0,2.1,.1,1.1);
      for(const x of [-6.6,-5.4])for(const z of [-.45,.45])add(pantoCylinder,white,x,3.74,z,.095,.22,.095);
      for(const z of [-.38,.38]){rod([-6.65,3.92,z],[-5.5,4.67,z],.035,steel,pantoCylinder);rod([-5.5,4.67,z],[-6,5.42,z],.03,steel,pantoCylinder);}
      add(pantoBox,dark,-6,5.45,0,.18,.07,1.7);add(pantoBox,steel,-6,5.49,0,.07,.02,1.8);
      for(const side of [-1,1])add(pantoBox,paint,-6,4.04,side*.98,4.3,.7,.14);
    }
  }
  for(const {geometry,material,matrices} of batches.values()){
    const mesh=new THREE.InstancedMesh(geometry,material,matrices.length);matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.instanceMatrix.needsUpdate=true;
    mesh.name=`shinkansen-${geometry.name||material.name}`;mesh.castShadow=!material.transparent&&material!==headlamp&&material!==tail&&material!==cabin;mesh.receiveShadow=!material.transparent;
    mesh.computeBoundingBox();mesh.computeBoundingSphere();group.add(mesh);
  }
  const length=lengthBody+(cfg.cars-1)*pitch+2*cfg.frontExtra,rearX=-(cfg.cars-1)*pitch-front;
  group.userData={trainId:cfg.id,carPitch:pitch,carCount:cfg.cars,length,frontX:front,rearX,wheelRadius:.43,spinAxis:'z',carMetadata:metadata};
  let disposed=false;
  return {group,wheels,length,front:0,frontX:front,rearX,carCount:cfg.cars,wheelRadius:.43,config:cfg,
    setHeadlights(level){headlamp.emissiveIntensity=3.8*level;},
    dispose(){if(disposed)return;disposed=true;group.removeFromParent();group.traverse(o=>{if(o.isInstancedMesh)o.dispose();});for(const g of resources.g)g.dispose();for(const m of resources.m)m.dispose();for(const t of resources.t)t.dispose();group.clear();wheels.length=0;},
  };
}
