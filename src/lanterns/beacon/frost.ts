import * as T from 'three';
import { createRng } from '../../data/gameData';

// Stress grows inwards from the sides of the raised sheet. Encode the
// surface and the submerged faults separately so the latter shift with
// the eye. One unique map for the whole 66 m, no tiled crack pattern.
export function frostLines(){
  const canvas=document.createElement('canvas');
  const w=canvas.width=320,h=canvas.height=2048;
  const context=canvas.getContext('2d');
  if(!context){
    const blank=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);
    blank.needsUpdate=true;
    return blank;
  }
  const c=context;
  c.fillStyle='black';
  c.fillRect(0,0,w,h);
  c.globalCompositeOperation='lighter';
  c.lineJoin='round';
  const random=createRng(7219);
  function fissure(x:number,y:number,angle:number,length:number,width:number,n:number){
    const steps=3+Math.floor(random()*4);
    const branch=1+Math.floor(random()*(steps-2));
    let bx=0,by=0,side=0;
    c.lineWidth=width;
    c.beginPath();
    c.moveTo(x,y);
    for(let i=0;i<steps;i++){
      const drift=angle+(random()-.5)*1.24;
      const d=(.51+.96*random())*length/steps;
      x+=Math.cos(drift)*d;
      y+=Math.sin(drift)*d*.8;
      c.lineTo(x,y);
      if(i===branch){
        bx=x;
        by=y;
        side=drift+(random()>.5?1:-1)*(.59+random()*.91);
      }
    }
    c.stroke();
    if(n>0){
      fissure(bx,by,side,length*.46,width*.63,n-1);
      if(n>1)fissure(x,y,angle+.7*(random()-.5),length*.58,width*.69,n-1);
    }
  }
  for(let i=0;i<69;i++){
    const left=i%2===0;
    c.strokeStyle=i%3?'#00ff00':'#ff0000';
    fissure(left?0:w,random()*h,(left?0:Math.PI)+(random()-.5)*2,
      57+random()*116,.67+random()*.99,2);
  }
  // Trapped air gathers in small irregular clusters, below the polished top.
  c.fillStyle='#0000ff';
  for(let i=0;i<93;i++){
    const x=random()*w,y=random()*h;
    for(let k=0;k<8;k++){
      c.beginPath();
      c.arc(x+(random()-.5)*19,y+(random()-.5)*56,.25+random()**3*1.72,0,Math.PI*2);
      c.fill();
    }
  }
  const lines=new T.CanvasTexture(canvas);
  lines.anisotropy=2;
  return lines;
}
