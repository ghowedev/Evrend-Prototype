import {surgeAttackCosts} from './weapons.js';
export function createSurgeSystem({player,explosions,updateHud}){
  let value=0,active=false;
  const costForWeapon=weapon=>surgeAttackCosts[weapon]??0;
  const canActivate=weapon=>costForWeapon(weapon)>0&&value>=costForWeapon(weapon);
  const sync=()=>{
    const fill=document.getElementById('surge-fill'),label=document.getElementById('surge-value'),wrap=document.getElementById('surge-wrap');
    if(fill)fill.style.height=`${value}%`;
    if(label)label.textContent=`${value}%`;
    if(wrap)wrap.classList.toggle('active',active&&value>0);
    updateHud?.(value,active);
  };
  return {
    get value(){return value;},
    get active(){return active;},
    add(damage,multiplier=3){value=Math.min(100,value+multiplier*Math.max(1,Math.floor(damage*.03)));sync();},
    addFlat(amount){value=Math.min(100,value+amount);sync();},
    consume(cost){value=Math.max(0,value-cost);if(value===0)active=false;sync();},
    consumeWeaponAttack(weapon){
      const cost=costForWeapon(weapon);
      if(!active||cost===0||value<cost)return false;
      value-=cost;
      active=false;
      explosions.push({x:player.x,y:player.y,age:0,type:'surgeAttack'});
      sync();
      return true;
    },
    deactivate(){active=false;sync();},
    canActivate,
    toggle(weapon){if(active){active=false;}else{active=canActivate(weapon);}sync();},
    reset(){value=0;active=false;sync();},
    updateHud:sync
  };
}
