import * as THREE from '../vendor/three/three.module.js';

// Cubic radiance compression keeps bright cloud edges in a small 8-bit map.
// Each scene owns its GPU texture. Only the two source images stay cached.
const daylight='kloppenheim_06', twilight='blouberg_sunrise_2';
const skies={
  depot:     {map:daylight, offset:.073, horizon:0xe1dac3, zenith:0x488bd0, exposure:[.61,.68,.74]},
  skybridge: {map:daylight, offset:.097, horizon:0xc2e2f3, zenith:0x2566ab, exposure:[.55,.73,.90]},
  sakura:    {map:daylight, offset:.277, horizon:0xffdbbd, zenith:0x6b92c6, exposure:[.94,.72,.64]},
  snow:      {map:twilight, offset:.082, horizon:0x899abf, zenith:0x111f49},
  night:     {map:twilight, offset:.517, horizon:0x203153, zenith:0x030619}
};
const images=new Map(), requests=new Map();
export function prepareSky(scenario){
  const name=skies[scenario]?.map;
  if(!name||images.has(name))return;
  if(!requests.has(name)){
    const url=new URL(`../assets/reward3d/environment/${name}_sky.webp`,import.meta.url);
    requests.set(name,new THREE.ImageLoader().loadAsync(url.href)
      .then(image=>{images.set(name,image);})
      .catch(()=>{ /* Keep the procedural sky if the optional map is unavailable. */ })
      .finally(()=>requests.delete(name)));
  }
  return requests.get(name);
}

// The same shader can also draw a completely procedural sky when offline.
const CLOUD_RELIEF = `
  float cloudHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float cloudNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f *= f * (3.0 - 2.0 * f);
    vec2 offset = vec2(1.0, 0.0);
    return mix(mix(cloudHash(i), cloudHash(i + offset.xy), f.x),
      mix(cloudHash(i + offset.yx), cloudHash(i + 1.0), f.x), f.y);
  }
  float cloudField(vec2 p) {
    mat2 rotate = mat2(.82, .57, -.57, .82);
    return cloudNoise(p) * .56 + cloudNoise(rotate * p * 2.12 + 6.7) * .29
      + cloudNoise(p * 4.42 - 3.8) * .15;
  }
  vec3 seasonalClouds(vec3 sky, vec3 ray, vec2 wind, vec3 lightDirection,
    vec3 shadowColor, vec3 lightColor, float coverage) {
    float band = smoothstep(.012, .13, ray.y) * (1.0 - smoothstep(.54, .82, ray.y));
    if (band <= .001) return sky;
    vec2 p = ray.xz * vec2(1.65, 2.25) / max(.2, ray.y + .22) + wind;
    float density = cloudField(p);
    float opacity = smoothstep(coverage, coverage + .19, density) * band;
    if (opacity <= .001) return sky;
    float relief = density - cloudField(p + lightDirection.xz * .25 + vec2(.035, -.075));
    float lit = smoothstep(-.055, .11, relief + ray.y * .14);
    float facing = pow(max(0.0, dot(ray, lightDirection)), 6.0);
    vec3 cloud = mix(shadowColor, lightColor, clamp(lit + .19 * facing, 0.0, 1.0));
    return mix(sky, cloud, opacity);
  }
`;

export function createSkyMaterial(scenario,keep){
  const preset=skies[scenario];
  const image=images.get(preset.map);
  const map=image?keep(new THREE.Texture(image)):null;
  if(map){
    map.name=preset.map+'-sky';
    map.wrapS=THREE.RepeatWrapping;
    map.flipY=false;
    map.needsUpdate=true;
  }
  return keep(new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    defines:{SKY_MAP:map?1:0,SKY_SNOW:scenario==='snow'?1:0,SKY_NIGHT:scenario==='night'?1:0},
    uniforms:{
      time:{value:0},panorama:{value:map},longitude:{value:preset.offset},
      horizon:{value:new THREE.Color(preset.horizon)},zenith:{value:new THREE.Color(preset.zenith)},
      balance:{value:new THREE.Vector3(...(preset.exposure||[1,1,1]))}
    },
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`
      varying vec3 direction;
      uniform vec3 horizon,zenith,balance;
      uniform float time,longitude;
      uniform sampler2D panorama;
      #if !SKY_MAP
        ${CLOUD_RELIEF}
      #endif
      void main(){
        vec3 ray=normalize(direction);
        float h=max(0.,ray.y);
        vec3 color=mix(horizon,zenith,pow(smoothstep(-.03,.65,h),.56));
        vec3 sun=normalize(vec3(.55,.76,-.43));
        #if SKY_SNOW
          float west=pow(max(0.,dot(ray,normalize(vec3(.55,.17,.82)))),4.);
          color=mix(color,vec3(.86,.35,.34),(.28+west*.37)*exp(-6.3*abs(ray.y-.065)));
        #elif SKY_NIGHT
          float dusk=pow(max(0.,dot(ray,normalize(vec3(-.6,.025,.8)))),12.)*exp(-h*13.);
          color+=vec3(.081,.02,.031)*dusk;
        #endif
        #if SKY_MAP
          // 2048 x 480, covering the first 84.375 degrees from the zenith.
          // The bottom edge fades into the same haze as the distant terrain.
          float azimuth=atan(-ray.z,-ray.x)*.159154943+.5;
          vec2 uv=vec2(azimuth+longitude+.00046*time,acos(min(h,1.))*.636619772);
          vec3 radiance=texture2D(panorama,uv).rgb;
          radiance=8.*radiance*radiance*radiance;
          float band=smoothstep(-.03,.124,ray.y);
          #if SKY_SNOW || SKY_NIGHT
            float level=dot(radiance,vec3(.2126,.7152,.0722));
            color*=mix(1.,.55+.62*min(level,2.),band);
          #else
            color=mix(color,radiance*balance,band*.89);
          #endif
        #else
          color=seasonalClouds(color,ray,vec2(1.8+time*.004,8.5),sun,
            color*.68,color*1.47,.46);
        #endif
        #if SKY_SNOW
          float lunar=length(ray-normalize(vec3(-.92,.275,.47)));
          color+=vec3(.32,.4,.61)*exp(-lunar*27.);
          color=mix(color,vec3(1.75,1.85,2.1),1.-smoothstep(.008,.0105,lunar));
        #elif !SKY_NIGHT
          float glare=max(0.,dot(ray,sun));
          color+=vec3(1.,.76,.44)*(.22*pow(glare,18.)+2.7*pow(glare,1100.));
        #endif
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
}
