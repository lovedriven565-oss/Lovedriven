import * as T from 'three';
import { clamp, mix } from '../course';

// Keep the original neck attachment. A cambered cross section gives the cloth
// a readable edge even when it twists away from the sun in the chase view.
export function courierScarf(parent:T.Object3D) {
  const segments=18, folds=4;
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
  return (time:number,speed:number,steer=0,reduced=false)=>{
    const wind=clamp(speed/43,0,1);
    const t=time*(reduced?.87:2+wind*5);
    for(let i=0;i<=segments;i++){
      const u=i/segments;
      const wave=Math.sin(u*6.4-t);
      const width=.125+.039*Math.sin(Math.PI*u)-.015*u;
      const y=u*mix(-.58,.14,wind)+.16*Math.sin(u*2.7)+u*wave*(reduced?.024:.09);
      const x=u*(.84+.13*Math.cos(u*6-t*.77)-steer*.007);
      const tail=-u*mix(.5,1.51,wind);
      const twist=.51+u*.36*Math.sin(u*7.9-t*.7);
      for(let j=0;j<=folds;j++){
        const s=j*2/folds-1;
        const roll=(1-s*s)*(.032+.027*Math.sin(u*11-t*1.07));
        position.setXYZ(i*(folds+1)+j,
          x+width*s*Math.cos(twist),y+width*s*Math.sin(twist)+roll,tail+width*s*.44);
      }
    }
    position.needsUpdate=true;
    geometry.computeVertexNormals();
  };
}
