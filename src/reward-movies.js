import {REWARD_3D_TRAINS} from './reward3d-catalog.js';

const extras = [
  {id:'keihin-tohoku',name:'けいひんとうほくせん',model:'E233系1000番台',image:'go-home-keihin-tohoku.webp',color:'#4d9fcc',bookId:'keihin-tohoku'},
  {id:'nanbu',name:'なんぶせん',model:'E233系8000番台',image:'extra-nanbu.webp',color:'#ffcb24',bookId:'nanbu'},
  {id:'asoboy',name:'あそぼーい',model:'キハ183系',image:'go-home-asoboy.webp',color:'#262732',bookId:'asoboy'}
];
export const MOVIES = [
  ['yamanote','yamanote','ひこうきと そらの たび'],
  ['keihin-tohoku','keihin','おおきな ふねと よっと'],
  ['laview','laview','もみじと ろーぷうぇい'],
  ['toyoko','toyoko','おーろらと かんらんしゃ'],
  ['nanbu','nanbu','おおきな たきと あかい とり'],
  ['saphir-odoriko','saphir','いるかと うみを はしろう'],
  ['asoboy','asoboy','ききゅうと おはなばたけ'],
  ['yokosuka','yokosuka','じんべえざめと うみの なか'],
  ['shonan-shinjuku','shonan','さくらと こいのぼり'],
  ['saikyo','saikyo','よぞらに ひらく はなび']
].map(([id,file,title])=>({
  ...[...REWARD_3D_TRAINS,...extras].find(t=>t.id===id),sceneId:'movie',file,title
}));

// Alternate films and the original interactive renderer. Reserve only one
// download and never consume a film for a quiz abandoned before the reward.
const key='train-movie-bag-v2';
let state, pending;
function read(){
  if(state)return state;
  try{state=JSON.parse(localStorage.getItem(key));}catch{}
  if(!Array.isArray(state?.bag))state={bag:[]};
  return state;
}
function save(next){
  state=next;
  try{localStorage.setItem(key,JSON.stringify(next));}catch{}
}
export function movieFor(id){return MOVIES.find(m=>m.id===id);}
export function previewMovie(){
  const {bag,last,legacy}=read();
  if(legacy || !globalThis.HTMLVideoElement)return;
  if(pending)return pending;
  const available=MOVIES.filter(m=>bag.includes(m.id));
  // Introduce a new film before continuing through the complete catalogue.
  const pool=available.length?available:last?MOVIES:MOVIES.slice(0,3);
  const different=pool.filter(m=>m.id!==last);
  const choices=different.length?different:pool;
  return pending=choices[Math.floor(Math.random()*choices.length)];
}
export function claimMovie(){
  const plan=previewMovie();
  if(!plan)return;
  const ids=read().bag.filter(id=>movieFor(id));
  save({bag:(ids.length?ids:MOVIES.map(m=>m.id)).filter(id=>id!==plan.id),last:plan.id,legacy:true});
  pending=null;
  return {...plan};
}
export function recordLegacy(train){
  save({...read(),legacy:false,last:train.id});
}

let download;
export function fetchMovie(plan){
  if(download?.id===plan.id)return download.promise;
  // A new service-worker cache can still see an old 30 fps file in the HTTP
  // cache. Revalidate on its first miss. Later plays use the stored Blob.
  const promise=fetch(new URL('../assets/movies/'+plan.file+'.mp4',import.meta.url),{cache:'no-cache'}).then(async response=>{
    if(!response.ok)throw Error('Movie unavailable');
    const file=await response.blob();
    return file.type==='video/mp4'?file:file.slice(0,file.size,'video/mp4');
  });
  download={id:plan.id,promise};
  promise.catch(()=>{if(download?.promise===promise)download=null;});
  return promise;
}

export function createMovieScene(canvas,plan,{onFrame,onComplete,onError,onMuted}){
  const video=document.createElement('video');
  video.playsInline=true;
  video.preload='auto';
  video.className='reward-movie';
  video.setAttribute('aria-label',canvas.getAttribute('aria-label'));
  canvas.replaceWith(video);
  let url,disposed=false,playing=false,frame;
  function tick(){
    onFrame(Math.min(1,video.currentTime/10));
    if(playing)frame=requestAnimationFrame(tick);
  }
  function pause(){
    playing=false;
    cancelAnimationFrame(frame);
    video.pause();
  }
  async function play(){
    playing=true;
    try{await video.play();}
    catch(error){
      if(!playing||disposed)return;
      if(error.name!=='NotAllowedError'||video.muted)return onError();
      video.muted=true;
      onMuted();
      try{await video.play();}catch{if(playing&&!disposed)onError();}
    }
    if(playing&&!disposed){cancelAnimationFrame(frame);tick();}
  }
  video.onended=()=>{pause();onComplete();};
  return {
    async preparePlayback(){
      const blob=await fetchMovie(plan);
      if(disposed)return;
      url=URL.createObjectURL(blob);
      await new Promise((resolve,reject)=>{
        video.onloadeddata=resolve;
        video.onerror=reject;
        video.src=url;
      });
      video.onerror=onError;
    },
    play,pause,resume:play,
    get elapsed(){return video.currentTime*1000;},
    setSound(enabled){video.muted=!enabled;},
    seek(ms){video.currentTime=Math.min(ms/1000,9.96);},
    dispose(){
      disposed=true;pause();video.onerror=video.onended=video.onloadeddata=null;
      video.removeAttribute('src');video.load();video.replaceWith(canvas);
      if(url)URL.revokeObjectURL(url);
    }
  };
}
