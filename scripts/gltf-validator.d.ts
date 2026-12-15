declare module 'gltf-validator' {
  interface Report {
    issues:{numErrors:number; numWarnings:number; messages:{code:string;message:string}[]};
    info:{totalTriangleCount:number};
  }
  const validator:{validateBytes(bytes:Uint8Array,options:{uri:string}):Promise<Report>};
  export default validator;
}
