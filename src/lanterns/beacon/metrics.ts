// Device diagnostics are opt-in. Track display time BEFORE the physics clamp.
// A histogram avoids retaining every frame or periodically sorting a run.
export class RideMeter {
  private bins=new Uint32Array(1001);
  frames=0;
  elapsed=0;
  slow=0;
  worst=0;
  triangles=0;
  calls=0;
  peakAt=0;

  reset(){
    this.bins.fill(0);
    this.frames=this.elapsed=this.slow=this.worst=0;
    this.triangles=this.calls=this.peakAt=0;
  }

  sample(ms:number,z:number,render:{triangles:number;calls:number}){
    if(ms<=0 || !Number.isFinite(ms))return;
    this.frames++;
    this.elapsed+=ms;
    if(ms>50)this.slow++;
    if(ms>this.worst){
      this.worst=ms;
      this.peakAt=z;
    }
    this.bins[Math.min(1000,Math.round(ms))]++;
    this.triangles=Math.max(this.triangles,render.triangles);
    this.calls=Math.max(this.calls,render.calls);
  }

  get fps(){return this.elapsed?Math.round(this.frames*1000/this.elapsed):0;}

  get p95(){
    let cutoff=Math.ceil(.95*this.frames);
    for(let i=0;i<this.bins.length;i++) if((cutoff-=this.bins[i])<=0)return i;
    return 1000;
  }
}
