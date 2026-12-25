export function damageAfterArmor(baseDamage,armorEffect,armorExponent=1,armorValue=0,maxArmor=1000){const armorRatio=maxArmor>0?Math.max(0,Math.min(1,armorValue/maxArmor)):0;const mitigation=Math.min(1,armorEffect*Math.pow(armorRatio,armorExponent));return Math.max(1,Math.round(baseDamage*(1-mitigation)));}

export function calculateAttackDamage(baseDamage,armorEffect,armorExponent,armorValue,maxArmor,physicalMultiplier=1,surgeMultiplier=1){return Math.round(damageAfterArmor(baseDamage,armorEffect,armorExponent,armorValue,maxArmor)*physicalMultiplier*surgeMultiplier);}

export function blockedDamage(incomingDamage,blockPercent=0){return incomingDamage*(1-Math.max(0,Math.min(1,blockPercent)));}

export function projectileHitsBounds(x,y,radius,minX,minY,maxX,maxY){const nearestX=Math.max(minX,Math.min(x,maxX));const nearestY=Math.max(minY,Math.min(y,maxY));return Math.hypot(x-nearestX,y-nearestY)<=radius;}
