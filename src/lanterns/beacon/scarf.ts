import * as T from 'three';
import { clamp, mix } from '../course';

type Constraint = { a:number; b:number; rest:number; stiffness:number };
type Collider = { center:T.Vector3; radius:number };

// Keep the original neck attachment. A cambered cross section gives the cloth
// a readable edge even when it twists away from the sun in the chase view.
export function courierScarf(parent:T.Object3D) {
  const segments=18, folds=4, cols=folds+1, rows=segments+1, count=rows*cols;
  const pinRows=3, pinnedCount=pinRows*cols;
  const geometry=new T.PlaneGeometry(1,1,folds,segments);
  const position=geometry.getAttribute('position');
  const cloth=new T.Mesh(geometry,new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      varying vec2 weave;
      varying vec3 norm;
      void main(){
        norm=normalMatrix*normal;
        weave=vec2(uv.x,1.-uv.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 weave;
      varying vec3 norm;
      void main(){
        float x=weave.x, y=weave.y;
        float strand=fract(x*9.);
        if(y>.913+.073*abs(sin(floor(x*9.)*5.)) || (y>.889 && strand<.21)) discard;
        vec3 n=normalize(norm);
        float light=abs(dot(n,normalize(vec3(-.72,.59,.22))));
        float rim=1.-abs(n.z);
        vec3 color=mix(vec3(.29,.002,.006),vec3(.99,.019,.011),light);
        color+=vec3(.20,.015,.022)*rim;
        float edge=min(x,1.-x);
        float hem=(1.-smoothstep(.0,.045,abs(edge-.085)))*.32;
        float stripe=1.-smoothstep(.007,.018,abs(y-.855));
        color+=vec3(.74,.24,.055)*(hem+stripe*.86);
        color*=.92+.08*cos((x+y*4.)*64.);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  }));
  cloth.position.set(.19,1.18,-.46);
  cloth.frustumCulled=false;
  parent.add(cloth);

  const index=(row:number,col:number)=>row*cols+col;
  const local: T.Vector3[]=[];
  const points: T.Vector3[]=[];
  const previous: T.Vector3[]=[];
  const inverse=new T.Matrix4();
  const constraints: Constraint[]=[];
  const rootStiffness=[58,38,22];
  const colliders: Collider[]=[
    {center:new T.Vector3(.02,-.10,.12),radius:.21},
    {center:new T.Vector3(0,-.30,.08),radius:.25},
  ];
  const tmp=new T.Vector3(), delta=new T.Vector3(), velocity=new T.Vector3();
  const forward=new T.Vector3(), side=new T.Vector3(), acceleration=new T.Vector3();
  const pinCenter=new T.Vector3(), lastPinCenter=new T.Vector3(), pinDelta=new T.Vector3();
  const pinWorld=new T.Vector3(), targetWorld=new T.Vector3();
  const colliderWorlds=colliders.map(()=>new T.Vector3());
  const springTargets=Array.from({length:count},()=>new T.Vector3());

  function authored(row:number,col:number){
    const u=row/segments, s=col*2/folds-1;
    const wave=Math.sin(u*6.4);
    const width=.125+.039*Math.sin(Math.PI*u)-.015*u;
    const y=u*mix(-.58,.14,0)+.16*Math.sin(u*2.7)+u*wave*.09;
    const x=u*(.84+.13*Math.cos(u*6));
    const tail=-u*mix(.5,1.51,0);
    const twist=.51+u*.36*Math.sin(u*7.9);
    const roll=(1-s*s)*(.032+.027*Math.sin(u*11));
    return new T.Vector3(
      x+width*s*Math.cos(twist),
      y+width*s*Math.sin(twist)+roll,
      tail+width*s*.44,
    );
  }

  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    const p=authored(row,col);
    local.push(p);
    points.push(p.clone());
    previous.push(p.clone());
  }
  function constraint(a:number,b:number,stiffness=1){
    constraints.push({a,b,rest:local[a].distanceTo(local[b]),stiffness});
  }
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    const at=index(row,col);
    if(row+1<rows)constraint(at,index(row+1,col));
    if(col+1<cols)constraint(at,index(row,col+1));
    if(row+1<rows&&col+1<cols){
      constraint(at,index(row+1,col+1),.72);
      constraint(index(row,col+1),index(row+1,col),.72);
    }
    if(row+2<rows)constraint(at,index(row+2,col),.36);
  }

  let initialized=false;
  function initialize(matrix:T.Matrix4){
    for(let i=0;i<count;i++){
      points[i].copy(local[i]).applyMatrix4(matrix);
      previous[i].copy(points[i]);
    }
    pinCenter.set(0,0,0);
    for(let row=0;row<pinRows;row++)for(let col=0;col<cols;col++)pinCenter.add(points[index(row,col)]);
    pinCenter.multiplyScalar(1/pinnedCount);
    lastPinCenter.copy(pinCenter);
    initialized=true;
  }

  function writePins(matrix:T.Matrix4){
    pinCenter.set(0,0,0);
    for(let row=0;row<pinRows;row++)for(let col=0;col<cols;col++){
      const at=index(row,col);
      pinWorld.copy(local[at]).applyMatrix4(matrix);
      points[at].copy(pinWorld);
      previous[at].copy(pinWorld);
      pinCenter.add(pinWorld);
    }
    pinCenter.multiplyScalar(1/pinnedCount);
  }

  function collide(i:number){
    for(let c=0;c<colliders.length;c++){
      delta.subVectors(points[i],colliderWorlds[c]);
      const d=delta.length(),radius=colliders[c].radius;
      if(d>1e-5&&d<radius)points[i].addScaledVector(delta,(radius-d)/d);
    }
  }

  function satisfy(c:Constraint){
    const a=points[c.a],b=points[c.b];
    delta.subVectors(b,a);
    const d=delta.length();
    if(d<1e-6)return;
    const pinnedA=c.a<pinnedCount,pinnedB=c.b<pinnedCount;
    if(pinnedA&&pinnedB)return;
    const correction=(d-c.rest)/d*c.stiffness;
    if(pinnedA)b.addScaledVector(delta,-correction);
    else if(pinnedB)a.addScaledVector(delta,correction);
    else {
      a.addScaledVector(delta,correction*.5);
      b.addScaledVector(delta,-correction*.5);
    }
  }

  return (time:number,speed:number,steer=0,reduced=false,dt=1/60)=>{
    cloth.updateWorldMatrix(true,false);
    if(!initialized)initialize(cloth.matrixWorld);
    writePins(cloth.matrixWorld);

    pinDelta.subVectors(pinCenter,lastPinCenter);
    if(pinDelta.lengthSq()>9){
      // Repairs and route resets teleport the sled. Move the cloth with the
      // anchor instead of stretching it across the course for one frame.
      for(let i=pinnedCount;i<count;i++){
        points[i].add(pinDelta);
        previous[i].add(pinDelta);
      }
    }
    lastPinCenter.copy(pinCenter);

    forward.set(0,0,1).transformDirection(cloth.matrixWorld);
    side.set(forward.z,0,-forward.x);
    if(side.lengthSq()<1e-5)side.set(1,0,0);
    side.normalize();
    const wind=clamp(speed/43,0,1);
    const gustScale=(reduced?.24:1)*wind*wind;
    const frameDt=clamp(dt||1/60,1/240,.045);
    const steps=Math.max(1,Math.ceil(frameDt/(1/90)));
    const h=frameDt/steps;
    const h2=h*h;
    for(let c=0;c<colliders.length;c++)
      colliderWorlds[c].copy(colliders[c].center).applyMatrix4(cloth.matrixWorld);
    for(let row=pinRows;row<6;row++)for(let col=0;col<cols;col++){
      const at=index(row,col);
      springTargets[at].copy(local[at]).applyMatrix4(cloth.matrixWorld);
    }

    for(let step=0;step<steps;step++){
      for(let i=pinnedCount;i<count;i++){
        const row=Math.floor(i/cols),col=i%cols;
        const u=row/segments,s=col*2/folds-1;
        const p=points[i],old=previous[i];
        velocity.subVectors(p,old).multiplyScalar(reduced?.992:.996);
        old.copy(p);

        acceleration.set(0,-9.8,0);
        if(h>1e-6){
          tmp.copy(velocity).divideScalar(h);
          const airSpeed=tmp.length();
          if(airSpeed>1e-4){
            // Light cloth has strong nonlinear drag. This is what makes the
            // scarf stream behind the moving rider instead of merely swinging
            // in the rider's local frame.
            const drag=Math.min(2.8,.52+.027*airSpeed);
            acceleration.addScaledVector(tmp,-drag);
          }
        }
        acceleration.addScaledVector(side,-steer*.42);
        // The shoulder wake is asymmetric: air escaping around the raised
        // shoulder carries the loose end sideways instead of letting it hide
        // exactly behind the rider in the chase view.
        acceleration.addScaledVector(side,wind*wind*12*(reduced?.55:1));
        if(row>=pinRows&&row<6){
          // The first hand-width of a tied scarf is not a free pendulum: the
          // knot and shoulder keep it aimed over the shoulder, while the rest
          // of the cloth remains fully simulated.
          targetWorld.copy(springTargets[i]).sub(p);
          acceleration.addScaledVector(targetWorld,rootStiffness[row-pinRows]??0);
        }
        if(gustScale>0){
          const travelling=time*(2.4+wind*3.6)-u*(5.2+wind*2.4)+s*.38;
          const eddy=time*(6.1+wind*4.8)-u*10.7+s*1.53;
          const loose=.18+.82*u;
          const lateral=(Math.sin(travelling)*4.1+Math.sin(eddy)*1.25)*gustScale*loose;
          const lift=(Math.cos(travelling*.83+1.1)*1.65+Math.cos(eddy*.71)*.48)*gustScale*loose;
          const stream=Math.sin(eddy*.49+u*3.2)*.42*gustScale*loose;
          acceleration.addScaledVector(side,lateral);
          acceleration.y+=lift;
          acceleration.addScaledVector(forward,stream);
        }
        p.add(velocity).addScaledVector(acceleration,h2);
        collide(i);
      }
      for(let iteration=0;iteration<5;iteration++){
        for(const c of constraints)satisfy(c);
        for(let i=pinnedCount;i<count;i++)collide(i);
      }
    }

    inverse.copy(cloth.matrixWorld).invert();
    for(let i=0;i<count;i++){
      tmp.copy(points[i]).applyMatrix4(inverse);
      position.setXYZ(i,tmp.x,tmp.y,tmp.z);
    }
    position.needsUpdate=true;
    geometry.computeVertexNormals();
  };
}
