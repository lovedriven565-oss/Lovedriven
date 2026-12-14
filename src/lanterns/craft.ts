import * as T from 'three';

// Bake the painted faces of each group into one draw call.
export class Craft {
  private xyz:number[] = [];
  private rgb:number[] = [];
  private color = new T.Color();
  private point = new T.Vector3();
  private normal = new T.Vector3();
  private rotation = new T.Euler();

  add(g:T.BufferGeometry, tint:number, x:number,y:number,z:number, roll=0,yaw=0,pitch=0, light=false) {
    const p=g.getAttribute('position'), n=g.getAttribute('normal');
    const base=this.color.setHex(tint);
    this.rotation.set(pitch,yaw,roll,'YXZ');
    for (let i=0;i<(g.index?.count??p.count);i++) {
      const j=g.index?.getX(i)??i;
      const pos=this.point.fromBufferAttribute(p,j).applyEuler(this.rotation);
      const normal=this.normal.fromBufferAttribute(n,j).applyEuler(this.rotation);
      const sun=Math.max(0,.76*normal.y-.53*normal.x-.37*normal.z);
      const ambient=.5+.13*normal.y;
      this.xyz.push(pos.x+x,pos.y+y,pos.z+z);
      this.rgb.push(base.r*(light?1:ambient*.79+.73*sun),
        base.g*(light?1:ambient*.96+.57*sun),base.b*(light?1:ambient*1.32+.32*sun));
    }
    g.dispose();
  }
  box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0,yaw=0,light=false) {
    this.add(new T.BoxGeometry(w,h,d),c,x,y,z,roll,yaw,0,light);
  }
  mesh() {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
    return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  }
}
