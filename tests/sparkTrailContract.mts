import assert from 'node:assert/strict';
import { OrderSession } from '../src/lanterns/beacon/session';
import { routes } from '../src/lanterns/beacon/profile';
import { clamp } from '../src/lanterns/course';

const quiet=()=>{};
const idle={held:false,pressed:null};

// Contract for the upcoming Spark-trail implementation in the first 270 m.
// It intentionally uses only normal steering input and public order state:
// no writes to energy, checkpoints, trail state or internals.

function freshRun() {
  const session=new OrderSession('standard','journey');
  session.start(0,100);
  return session;
}

// 1. Accidental contact with the trail is not a reward. A deterministic
// pseudorandom slalom crosses the centreline and any narrow visual trace many
// times before z=270, but must leave the coil empty.
{
  const session=freshRun(),order=session.current;
  let crossings=0,previousSign=0;
  while(order.race.z<270 && order.frame<120*30) {
    const z=order.race.z;
    // Piecewise deterministic “random” target: unpredictable to a trail
    // implementation, repeatable for QA. It changes side every 9–17 m.
    const segment=Math.floor(z/13);
    const pseudo=((segment*1103515245+12345)>>>8)%1000/1000;
    const target=(pseudo>.5?1:-1)*(2.2+pseudo*5.8);
    session.step(clamp((target-order.race.x)*.39,-1,1),idle,quiet);
    const sign=Math.sign(order.race.x);
    if(sign && previousSign && sign!==previousSign)crossings++;
    if(sign)previousSign=sign;
  }
  assert.ok(order.race.z>=270,'random trail-crossing run did not reach z=270');
  assert.ok(crossings>=8,'random control did not cross the centre enough: '+crossings);
  assert.equal(order.energy,0,'randomly crossing Spark trail must not award charge');
  console.log(`spark contract · random trail crossings before z=270 · crossings=${crossings}, energy=${order.energy}`);
}

// 2. A genuinely clean banked arc before the river may pay, but the reserve
// entering the mill episode is capped at 60. The trail must not stack extra
// charge on top of the existing clean-arc reward.
{
  const session=freshRun(),order=session.current,line=routes.standard.line;
  while(order.race.z<800 && order.frame<120*45) {
    const aim=line(order.race.z+10);
    session.step(clamp((aim-order.race.x)*.39,-1,1),idle,quiet);
  }
  assert.ok(order.race.z>=800,'clean-arc run did not reach the river approach');
  assert.ok(order.energy<=60,'reserve before the river exceeds 60: '+order.energy);
  console.log(`spark contract · clean arc before river · z=${order.race.z.toFixed(1)}, energy=${order.energy}`);
}

console.log('spark trail contract ready: both rules executed');
