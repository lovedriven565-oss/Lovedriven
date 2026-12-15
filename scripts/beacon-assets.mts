import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import validator from 'gltf-validator';

const root=resolve('public/models/beacon');
const models=(await readdir(root)).filter(name=>name.endsWith('.glb')).sort();
assert.ok(models.includes('01-mill.glb'));
let total=0;
for(const name of models){
  const bytes=await readFile(resolve(root,name));
  const result=await validator.validateBytes(new Uint8Array(bytes),{uri:name});
  const {numErrors,numWarnings,messages}=result.issues;
  if(numErrors||numWarnings) console.warn(name,messages.slice(0,4));
  assert.equal(numErrors,0,name);
  assert.equal(numWarnings,0,name);
  if(name==='01-mill.glb'){
    const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
    const wheel=json.nodes.find((n:{name:string})=>n.name==='wheel');
    const mill=json.nodes.find((n:{name:string})=>n.name==='mill');
    assert.ok(wheel && mill && wheel.mesh!==mill.mesh && wheel.translation.length===3);
    const primitive=json.meshes[wheel.mesh].primitives[0];
    const pos=json.accessors[primitive.attributes.POSITION];
    for(const axis of [1,2]) assert.ok(Math.abs(pos.min[axis]+pos.max[axis])<.02,'rotor centre');
  }
  total+=bytes.length;
  console.log(name,result.info.totalTriangleCount,'triangles',bytes.length,'bytes');
}
console.log(models.length,'models validated,',total,'bytes');
