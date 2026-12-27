export const weaponRanges={sword:40,hammer:44,staff:160,crossbow:270};
export const attackInterval=2.025;
export const playerWeaponStats={
  sword:{damage:100,armorEffect:.50,armorExponent:1,interval:2.025,surgeGeneration:3},
  hammer:{damage:180,armorEffect:.50,armorExponent:1,interval:4.2,armorReduction:100,surgeGeneration:3},
  crossbow:{damage:100,armorEffect:.90,armorExponent:.90,speed:920,interval:2.025,surgeGeneration:3},
  staff:{damage:30,armorEffect:0,armorExponent:1,speed:470,interval:2.025,manaCost:10,surgeGeneration:0}
};
export const attackStandDurations={sword:.2,crossbow:.2,hammer:.3,staff:.3};
export const surgeAttackCosts={sword:10,crossbow:10,hammer:15,staff:0};
export const surgeAttackMultipliers={sword:2,crossbow:2,hammer:1.5,staff:1};
export const weaponNames=Object.freeze({sword:'Sword (1)',crossbow:'Crossbow (2)',hammer:'Warhammer (3)',staff:'Staff (4)'});
