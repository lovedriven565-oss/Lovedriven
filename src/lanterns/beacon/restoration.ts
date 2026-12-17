import { bookRevision, readBeaconRestored } from './logbook';

// Sample on approach and after a journal write, never poll storage per frame.
export function villageState() {
  let revision=-1;
  let restored=false;
  return (near:boolean)=>{
    if(!near) {
      revision=-1;
      return false;
    }
    if(revision!==bookRevision) {
      restored=readBeaconRestored();
      revision=bookRevision;
    }
    return restored;
  };
}
