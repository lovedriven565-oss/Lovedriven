import * as T from 'three';
import type { Craft } from '../craft';
import { atmosphere, type Light } from './light';

// Keep the baked vertex colours (including the red and ochre waymarks).
// World-space grain spans the joints of the batched wooden structures.
export function timberMaterial(light:Light) {
  return new T.ShaderMaterial({
    uniforms:light.uniforms,vertexColors:true,side:T.DoubleSide,
    vertexShader:`
      varying vec3 world,paint;
      void main(){
        paint=color;
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      varying vec3 world,paint;
      void main(){
        vec3 n=normalize(cross(dFdx(world),dFdy(world)));
        float vertical=1.-abs(n.y);
        vec2 face=vec2(dot(world.xz,abs(n.zx)),world.y);
        vec2 uv=mix(world.xz,face,vertical);
        float knot=texture2D(grain,uv*.29).b;
        vec3 grainColor=texture2D(grain,uv*vec2(.73,.094)+vec2(knot*.069,0.)).rgb;
        float fiber=texture2D(grain,uv*vec2(1.82,.33)).g;
        float patina=.52+.54*grainColor.r+.37*fiber+.14*knot;
        vec3 c=paint*patina;
        float cap=smoothstep(.72,.93,n.y+.31*(grainColor.g-.55));
        float bare=1.-smoothstep(.2,.48,paint.b);
        float window=smoothstep(.55,1.,paint.r)*(1.-smoothstep(.12,.38,paint.b));
        vec3 snow=vec3(.55,.74,.92)*(.62+.52*grainColor.b);
        c=mix(c,snow,cap*bare*(1.-window)*.83);
        c*=mix(vec3(1.),vec3(.4,.49,.79),dusk);
        c+=window*vec3(.78,.32,.021);
        gl_FragColor=vec4(air(c,world),1.);
        #include <colorspace_fragment>
      }`
  });
}

export function timber(batch:Craft,material:T.ShaderMaterial) {
  const mesh=batch.mesh();
  mesh.material.dispose();
  return new T.Mesh(mesh.geometry,material);
}
