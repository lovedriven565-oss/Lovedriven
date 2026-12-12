import * as THREE from 'three';

// Bake the carving into a single flat-shaded mesh. Local +X points into the passage.
export function carvedPost(fox: boolean) {
  const positions: number[] = [], colors: number[] = [];
  const wood = 0x844421, pine = 0xb76b36, cut = 0xe7ab67, tar = 0x321f26;
  const snow = 0xf2f9ff, wool = 0xb62422, brass = 0xcf8439;
  const tint = new THREE.Color();
  function add(shape: THREE.BufferGeometry, color: number, x: number, y: number, z: number,
               w = 1, h = 1, d = 1, roll = 0, yaw = 0) {
    shape.scale(w,h,d).rotateZ(roll).rotateY(yaw).translate(x,y,z);
    const points = shape.getAttribute('position');
    tint.setHex(color);
    for (let i=0; i<(shape.index?.count ?? points.count); i++) {
      const j = shape.index ? shape.index.getX(i) : i;
      positions.push(points.getX(j),points.getY(j),points.getZ(j));
      colors.push(tint.r,tint.g,tint.b);
    }
    shape.dispose();
  }
  function block(c:number,x:number,y:number,z:number,w:number,h:number,d:number,a=0) {
    add(new THREE.BoxGeometry(),c,x,y,z,w,h,d,a);
  }
  function ring(c:number,y:number,r:number,h:number,x=0) {
    add(new THREE.CylinderGeometry(r,r,h,8),c,x,y,0);
  }
  const radius = fox ? 0.32 : 0.16;
  add(new THREE.CylinderGeometry(radius, radius*1.22, 4.1, 8),wood,0,1.29,0);
  for(const y of [0.26,0.42,2.4,3.22]) ring(tar,y,radius*1.26,0.09);
  ring(wool,2.8,radius*1.22,0.68);
  for (const y of [2.5,3.1]) ring(cut,y,radius*1.24,0.045);
  for (const z of [-1,1]) {
    block(snow,0,2.8,z*radius*1.23,0.19,0.19,0.025,Math.PI/4);
    block(wool,0,2.8,z*radius*1.29,0.105,0.105,0.028,Math.PI/4);
  }
  // Braced bracket with a drift of snow, a handle and a brass lantern.
  block(pine,0.36,3.4,0,1.34,0.16,0.21);
  block(snow,0.36,3.51,0,1.35,0.075,0.23);
  block(wood,0.35,3.08,0,0.73,0.105,0.11,0.86);
  ring(tar,3.17,0.035,0.34,0.83);
  add(new THREE.CylinderGeometry(0.075,0.245,0.17,8),brass,0.83,2.96,0);
  ring(tar,2.86,0.235,0.055,0.83);
  ring(brass,2.37,0.205,0.1,0.83);
  for(const z of [-0.12,0.12]) for(const x of [0.7,0.96]) block(tar,x,2.63,z,0.03,0.48,0.03);

  if(fox) {
    // Radial facets along the neck, brow and tapered muzzle.
    for (const sign of [-1,1]) {
      for (let i=0; i<3; i++) {
        const y = 1.9 - i*0.25;
        for (const side of [-1,1])
          block(i===1 ? cut : tar, side*0.115,y,sign*0.345,0.31,0.05,0.045,side*0.68);
      }
      for (const side of [-1,1])
        block(pine, side*0.214,1.43,sign*0.29,0.04,1.65,0.065);
    }
    ring(brass,0.34,0.406,0.066);
    ring(pine,3.66,0.35,0.27);
    add(new THREE.DodecahedronGeometry(1),pine,-0.04,4.07,0,0.61,0.57,0.52);
    add(new THREE.CylinderGeometry(0.14,0.395,0.89,8),pine,0.52,4.02,0,1,1,1,-1.47);
    add(new THREE.DodecahedronGeometry(1),cut,0.4,3.89,0,0.53,0.18,0.32);
    add(new THREE.DodecahedronGeometry(1),tar,0.97,4.09,0,0.12,0.11,0.16);
    for(const sign of [-1,1]) {
      add(new THREE.ConeGeometry(0.31,0.79,4),pine,-0.22,4.59,sign*0.31,1,1,0.8,0.22);
      add(new THREE.ConeGeometry(0.18,0.54,4),wood,-0.21,4.59,sign*0.415,1,1,0.75,0.22);
      add(new THREE.OctahedronGeometry(1),tar,0.31,4.21,sign*0.37,0.155,0.062,0.074,0.25);
      add(new THREE.OctahedronGeometry(1),cut,0.27,4.29,sign*0.37,0.235,0.042,0.09,-0.22);
      for(let j=0;j<3;j++)
        add(new THREE.OctahedronGeometry(1),j===1?wood:cut,-0.31,4.07-j*0.12,sign*0.335,0.4,0.1,0.13,0.44);
    }
    add(new THREE.DodecahedronGeometry(1),snow,0,4.46,0,0.46,0.15,0.39);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}
