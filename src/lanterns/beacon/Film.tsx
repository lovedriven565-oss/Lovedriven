import { useEffect, useRef } from 'react';

type Connection = EventTarget & { saveData?:boolean; effectiveType?:string; downlink?:number };
type Shot = 'mill' | 'bridge' | 'homecoming';

// The poster is also a complete screen on WebViews without video autoplay.
// No src attribute or preloader is created for the movie in low-data mode.
export function Film({shot}:{shot:Shot}) {
  const film=useRef<HTMLVideoElement>(null);
  const base='/films/beacon/'+shot;
  useEffect(()=>{
    const video=film.current!;
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const network=(navigator as Navigator & {connection?:Connection}).connection;
    let generation=0;
    function stop(){
      generation++;
      video.pause();
      video.hidden=true;
      if(video.hasAttribute('src')){
        video.removeAttribute('src');
        video.load();
      }
    }
    function play(){
      if(document.hidden || motion.matches || network?.saveData ||
         ['slow-2g','2g','3g'].includes(network?.effectiveType || '') ||
         (network?.downlink ?? 10)<1) return stop();
      if(video.hasAttribute('src'))return;
      const attempt=++generation;
      video.muted=true;
      video.src=base+'.mp4';
      video.play().then(()=>{
        if(generation===attempt)video.hidden=false;
      }).catch(()=>{ if(generation===attempt)stop(); });
    }
    motion.addEventListener('change',play);
    network?.addEventListener?.('change',play);
    document.addEventListener('visibilitychange',play);
    window.addEventListener('pagehide',stop);
    window.addEventListener('pageshow',play);
    video.addEventListener('error',stop);
    play();
    return ()=>{
      motion.removeEventListener('change',play);
      network?.removeEventListener?.('change',play);
      document.removeEventListener('visibilitychange',play);
      window.removeEventListener('pagehide',stop);
      window.removeEventListener('pageshow',play);
      video.removeEventListener('error',stop);
      stop();
    };
  },[base]);
  return <div className={'beacon-film film-'+shot} aria-hidden="true">
    <img alt="" fetchPriority="high" src={base+'.webp'}/>
    <video ref={film} muted playsInline loop={shot!=='homecoming'} preload="none" hidden
      poster={base+'.webp'} disablePictureInPicture/>
  </div>;
}
