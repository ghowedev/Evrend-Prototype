import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { createPlayerState, PLAYER_MOVEMENT } from './player.js';
import { createEnemyState } from './enemies.js';
import { distance, enemySurfaceDistance, resolveEnemyCollision, buildPath, attackApproachPoint } from './movement.js';
import { weaponRanges, attackInterval, playerWeaponStats, attackStandDurations, surgeAttackCosts, surgeAttackMultipliers, weaponNames } from './weapons.js';
import { combatSpellRanges } from './spells.js';
import { damageAfterArmor, calculateAttackDamage, blockedDamage, projectileHitsBounds } from './combat.js';
import { createSurgeSystem } from './surge.js';
import { initializeInventory } from './inventory.js';
import { initializeDevtools } from './devtools.js';
import { initializeBehaviorGraph } from './behavior-graph.js';
const canvas = document.getElementById('arena');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(900, 900, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#879b78');
scene.fog = new THREE.Fog('#879b78', 22, 44);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
const cameraTarget = new THREE.Vector3();
const cameraFollowPoint = new THREE.Vector3();
let cameraFollowInitialized=false;
let cameraRadius = 16.3;
let cameraYaw = 0, cameraPitch = 0.70;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const ground = new THREE.Mesh(new THREE.PlaneGeometry(19, 19), new THREE.MeshStandardMaterial({ color:'#879b78', roughness:1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const grid = new THREE.GridHelper(18, 24, 0x77876a, 0x819171); grid.position.y = 0.012; scene.add(grid);
scene.add(new THREE.HemisphereLight(0xe8efd9, 0x3d493b, 2.0));
const sun = new THREE.DirectionalLight(0xfff3d7, 2.1); sun.position.set(-5, 12, 7); sun.castShadow = true; scene.add(sun);
const mat = (color, roughness=.78, metalness=0) => new THREE.MeshStandardMaterial({color, roughness, metalness});
const greenMat = mat('#37a84a'), enemyMat = mat('#64383a');
function makePlayer() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.30, .42, 5, 10), greenMat);
  body.position.y = .52; body.castShadow = true; group.add(body);
  const eyeMaterial=mat('#101311',.4),eyeGeometry=new THREE.CapsuleGeometry(.05,.10,3,6);
  for(const x of [-.11,.11]){const eye=new THREE.Mesh(eyeGeometry,eyeMaterial);eye.position.set(x,.70,-.31);eye.scale.set(1.05,1,.60);group.add(eye);}
  return group;
}
const playerMesh = makePlayer(); scene.add(playerMesh);
const shieldHandGroup=new THREE.Group();shieldHandGroup.position.set(-.19,.43,-.42);shieldHandGroup.scale.setScalar(.66);playerMesh.add(shieldHandGroup);
const wardHandGroup=new THREE.Group();wardHandGroup.position.set(-.23,.40,-.38);wardHandGroup.scale.setScalar(.61);playerMesh.add(wardHandGroup);
const shieldShape=new THREE.Shape();shieldShape.moveTo(-.27,.25);shieldShape.lineTo(.27,.25);shieldShape.lineTo(.27,-.08);shieldShape.lineTo(0,-.40);shieldShape.lineTo(-.27,-.08);shieldShape.closePath();
const shieldModel=new THREE.Mesh(new THREE.ExtrudeGeometry(shieldShape,{depth:.10,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.025,bevelThickness:.025}),new THREE.MeshStandardMaterial({color:'#8797a0',metalness:.42,roughness:.43}));shieldModel.castShadow=true;shieldModel.position.z=-.05;shieldHandGroup.add(shieldModel);
const wardShape=new THREE.Shape();wardShape.absellipse(0,0,.25,.34,0,Math.PI*2,false,0);
const wardModel=new THREE.Mesh(new THREE.ExtrudeGeometry(wardShape,{depth:.12,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.045,bevelThickness:.045}),new THREE.MeshStandardMaterial({color:'#9e83d5',metalness:.28,roughness:.3,emissive:'#33204e',emissiveIntensity:.35}));wardModel.castShadow=true;wardModel.position.z=-.06;wardHandGroup.add(wardModel);
const weaponGroup=new THREE.Group();weaponGroup.position.set(0,.44,0);playerMesh.add(weaponGroup);
const weaponParts={};
function weaponPart(name){const group=new THREE.Group();weaponGroup.add(group);weaponParts[name]=group;return group;}
function box(group,size,position,color){const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),mat(color,.55,.12));mesh.position.set(...position);group.add(mesh);return mesh;}
function cylinder(group,radiusTop,radiusBottom,height,position,color,radialSegments=10,rotation=null){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radiusTop,radiusBottom,height,radialSegments),mat(color,.62,.08));mesh.position.set(...position);if(rotation)mesh.rotation.set(...rotation);group.add(mesh);return mesh;}
const sword=weaponPart('sword');box(sword,[.72,.10,.075],[.78,0,0],'#c5cbd0');box(sword,[.08,.09,.34],[.39,0,0],'#8d6840');box(sword,[.25,.075,.075],[.22,0,0],'#514034');
const crossbow=weaponPart('crossbow');crossbow.position.set(.45,-.393,-.47);const crossbowShape=new THREE.Shape();crossbowShape.moveTo(-.40,-.12);crossbowShape.lineTo(0,.28);crossbowShape.lineTo(.40,-.12);crossbowShape.lineTo(-.40,-.12);const crossbowPrism=new THREE.Mesh(new THREE.ExtrudeGeometry(crossbowShape,{depth:.12,bevelEnabled:false}),mat('#32383a',.48,.16));crossbowPrism.rotation.x=-Math.PI/2;crossbowPrism.position.set(0,.39,-.05);crossbow.add(crossbowPrism);const crossbowBody=new THREE.Mesh(new THREE.BoxGeometry(.18,.12,.66),mat('#252a2c',.48,.12));crossbowBody.position.set(0,.39,.30);crossbow.add(crossbowBody);
const maul=weaponPart('maul');maul.position.x=.34;cylinder(maul,.035,.035,.92,[0,.40,0],'#49382d',8);
const maulHeadShape=new THREE.Shape();const maulHalfW=.13,maulHalfH=.21,maulCorner=.045;
maulHeadShape.moveTo(-maulHalfW+maulCorner,-maulHalfH);maulHeadShape.lineTo(maulHalfW-maulCorner,-maulHalfH);maulHeadShape.quadraticCurveTo(maulHalfW,-maulHalfH,maulHalfW,-maulHalfH+maulCorner);maulHeadShape.lineTo(maulHalfW,maulHalfH-maulCorner);maulHeadShape.quadraticCurveTo(maulHalfW,maulHalfH,maulHalfW-maulCorner,maulHalfH);maulHeadShape.lineTo(-maulHalfW+maulCorner,maulHalfH);maulHeadShape.quadraticCurveTo(-maulHalfW,maulHalfH,-maulHalfW,maulHalfH-maulCorner);maulHeadShape.lineTo(-maulHalfW,-maulHalfH+maulCorner);maulHeadShape.quadraticCurveTo(-maulHalfW,-maulHalfH,-maulHalfW+maulCorner,-maulHalfH);
const maulHead=new THREE.Mesh(new THREE.ExtrudeGeometry(maulHeadShape,{depth:.20,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.018,bevelThickness:.018}),mat('#363b40',.62,.08));maulHead.position.set(0,.83,0);maulHead.rotation.set(Math.PI/2,0,0);maul.add(maulHead);
const staff=weaponPart('staff');staff.position.set(.52,-.32,0);cylinder(staff,.035,.035,1.02,[0,.46,0],'#70432c',8);cylinder(staff,.045,.045,.09,[0,.66,0],'#9b7044',8);const staffFork=new THREE.Mesh(new THREE.TorusGeometry(.19,.04,7,18,Math.PI*1.55),mat('#8b4b2e',.48,.08));staffFork.position.set(0,.88,0);staffFork.rotation.z=-.72;staff.add(staffFork);const staffOrb=new THREE.Mesh(new THREE.SphereGeometry(.10,12,10),new THREE.MeshStandardMaterial({color:'#a9df91',emissive:'#558b49',emissiveIntensity:.4,roughness:.28}));staffOrb.position.set(0,.93,0);staff.add(staffOrb);
const weaponIdleAngles={sword:-43*Math.PI/180,crossbow:0,maul:0,staff:0};
const weaponIdlePositions={sword:{x:0,y:0,z:0},crossbow:{x:.45,y:-.393,z:-.47},maul:{x:.34,y:0,z:0},staff:{x:.52,y:-.32,z:0}};
const maulIdleRotation={x:100*Math.PI/180,y:0,z:0};
weaponParts.sword.rotation.y=weaponIdleAngles.sword;
for(const group of Object.values(weaponParts))group.visible=false;
const enemyMesh = new THREE.Mesh(new THREE.BoxGeometry(1.36,1.45,1.36), enemyMat); enemyMesh.position.y=.74; enemyMesh.castShadow=true; enemyMesh.receiveShadow=true; scene.add(enemyMesh);
const rangeRing = new THREE.Mesh(new THREE.RingGeometry(.996,1.002,64), new THREE.MeshBasicMaterial({color:'#eff1dc',transparent:true,opacity:.24,side:THREE.DoubleSide})); rangeRing.rotation.x=-Math.PI/2; rangeRing.position.y=.025; scene.add(rangeRing);
const aura = new THREE.Mesh(new THREE.SphereGeometry(.66,24,16), new THREE.MeshBasicMaterial({color:'#7e9fd0',transparent:true,opacity:.19,wireframe:true,depthWrite:false})); scene.add(aura);
const auraAccentA=new THREE.Mesh(new THREE.SphereGeometry(.70,18,12),new THREE.MeshBasicMaterial({color:'#a88acb',transparent:true,opacity:.12,wireframe:true,depthWrite:false}));scene.add(auraAccentA);
const auraAccentB=new THREE.Mesh(new THREE.SphereGeometry(.62,18,12),new THREE.MeshBasicMaterial({color:'#86c7b9',transparent:true,opacity:.11,wireframe:true,depthWrite:false}));scene.add(auraAccentB);
const glowCanvas=document.createElement('canvas');glowCanvas.width=128;glowCanvas.height=128;const glowContext=glowCanvas.getContext('2d');const glowGradient=glowContext.createRadialGradient(64,64,2,64,64,62);glowGradient.addColorStop(0,'rgba(125,255,153,.48)');glowGradient.addColorStop(.32,'rgba(88,232,121,.31)');glowGradient.addColorStop(.68,'rgba(57,194,95,.13)');glowGradient.addColorStop(1,'rgba(57,194,95,0)');glowContext.fillStyle=glowGradient;glowContext.fillRect(0,0,128,128);const glowTexture=new THREE.CanvasTexture(glowCanvas);
const castingGlow=new THREE.Mesh(new THREE.CircleGeometry(.72,48),new THREE.MeshBasicMaterial({map:glowTexture,transparent:true,opacity:.9,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}));castingGlow.rotation.x=-Math.PI/2;castingGlow.position.y=.052;scene.add(castingGlow);
const attunementGlow=new THREE.Mesh(new THREE.SphereGeometry(.72,18,12),new THREE.MeshBasicMaterial({color:'#55b9ed',transparent:true,opacity:.18,wireframe:true,depthWrite:false}));scene.add(attunementGlow);
const overchargeGlow=new THREE.Mesh(new THREE.SphereGeometry(.78,18,12),new THREE.MeshBasicMaterial({color:'#bd72e5',transparent:true,opacity:.20,wireframe:true,depthWrite:false}));scene.add(overchargeGlow);
const dynamicGroup = new THREE.Group(); scene.add(dynamicGroup);
const destroyableIndicatorCanvas=document.createElement('canvas');destroyableIndicatorCanvas.width=128;destroyableIndicatorCanvas.height=128;
const destroyableIndicatorContext=destroyableIndicatorCanvas.getContext('2d');
destroyableIndicatorContext.save();
destroyableIndicatorContext.beginPath();
const indicatorStart=Math.PI*.75,indicatorEnd=Math.PI*2.25,indicatorSteps=54;
for(let n=0;n<=indicatorSteps;n++){
  const angle=indicatorStart+(indicatorEnd-indicatorStart)*n/indicatorSteps;
  const wave=Math.sin(n/indicatorSteps*Math.PI*24);
  const radius=54+(wave>0?wave*7:0);
  const x=64+Math.cos(angle)*radius,y=64+Math.sin(angle)*radius;
  if(n===0)destroyableIndicatorContext.moveTo(x,y);else destroyableIndicatorContext.lineTo(x,y);
}
for(let n=indicatorSteps;n>=0;n--){
  const angle=indicatorStart+(indicatorEnd-indicatorStart)*n/indicatorSteps;
  const x=64+Math.cos(angle)*43,y=64+Math.sin(angle)*43;
  destroyableIndicatorContext.lineTo(x,y);
}
destroyableIndicatorContext.closePath();destroyableIndicatorContext.fillStyle='rgba(255,211,65,.92)';destroyableIndicatorContext.strokeStyle='rgba(35,31,20,.95)';destroyableIndicatorContext.lineWidth=3;destroyableIndicatorContext.lineJoin='round';destroyableIndicatorContext.fill();destroyableIndicatorContext.stroke();destroyableIndicatorContext.restore();
const destroyableIndicatorTexture=new THREE.CanvasTexture(destroyableIndicatorCanvas);destroyableIndicatorTexture.colorSpace=THREE.SRGBColorSpace;
const coneCanvas=document.createElement('canvas');coneCanvas.width=256;coneCanvas.height=512;const coneCtx=coneCanvas.getContext('2d');coneCtx.shadowColor='rgba(255,105,70,.55)';coneCtx.shadowBlur=20;const coneGradient=coneCtx.createLinearGradient(0,0,0,512);coneGradient.addColorStop(0,'rgba(255,127,93,0)');coneGradient.addColorStop(.14,'rgba(255,113,79,.48)');coneGradient.addColorStop(.55,'rgba(255,88,59,.34)');coneGradient.addColorStop(1,'rgba(255,88,59,.16)');coneCtx.fillStyle=coneGradient;coneCtx.beginPath();coneCtx.moveTo(128,505);coneCtx.lineTo(7,8);coneCtx.lineTo(249,8);coneCtx.closePath();coneCtx.fill();coneCtx.shadowBlur=0;coneCtx.strokeStyle='rgba(255,190,149,.32)';coneCtx.lineWidth=5;coneCtx.stroke();const coneTexture=new THREE.CanvasTexture(coneCanvas);
const keyState = new Set();
let middleDragging=false,lastPointerX=0,lastPointerY=0;
function worldPoint(x,y,height=0) { return new THREE.Vector3((x-450)*.02,height,(y-450)*.02); }
function makeBarSprite() { const c=document.createElement('canvas'); c.width=256;c.height=52;const cx=c.getContext('2d');cx.fillStyle='#20231f';cx.fillRect(0,0,256,52);cx.fillStyle='#111510';cx.beginPath();cx.moveTo(3,3);cx.lineTo(253,3);cx.lineTo(245,49);cx.lineTo(3,49);cx.closePath();cx.fill();const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false}));sprite.scale.set(2.9,.59,1);return {sprite,c,cx,texture}; }
const enemyBar=makeBarSprite();enemyBar.sprite.scale.set(1.8,.31,1);scene.add(enemyBar.sprite);
const enemyArmorBar=makeBarSprite();enemyArmorBar.sprite.scale.set(1.8,.105,1);scene.add(enemyArmorBar.sprite);
const playerBar=makeBarSprite();playerBar.sprite.scale.set(1.1,.20,1);scene.add(playerBar.sprite);
const playerManaBar=makeBarSprite();playerManaBar.sprite.scale.set(1.1,.14,1);scene.add(playerManaBar.sprite);
function makeChargeBar(){const canvas=document.createElement('canvas');canvas.width=256;canvas.height=42;const ctx=canvas.getContext('2d');const texture=new THREE.CanvasTexture(canvas);const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false}));sprite.scale.set(1.7,.25,1);sprite.renderOrder=8;return {canvas,ctx,texture,sprite};}
const chargeBar=makeChargeBar();scene.add(chargeBar.sprite);
function updateChargeBar(progress,color){const {canvas,ctx,texture}=chargeBar;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle='rgba(20,22,22,.9)';ctx.fillRect(4,4,248,34);ctx.fillStyle=color;ctx.shadowColor=color;ctx.shadowBlur=12;ctx.fillRect(8,8,240*Math.max(0,Math.min(1,progress)),26);ctx.shadowBlur=0;ctx.strokeStyle='rgba(239,235,219,.9)';ctx.lineWidth=3;ctx.strokeRect(2,2,252,38);texture.needsUpdate=true;}
function makeAttackTimer(){const c=document.createElement('canvas');c.width=192;c.height=72;const ctx=c.getContext('2d');const texture=new THREE.CanvasTexture(c);const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false}));sprite.scale.set(1.05,.40,1);sprite.renderOrder=10;return {canvas:c,ctx,texture,sprite,last:''};}
const attackTimerLabel=makeAttackTimer();scene.add(attackTimerLabel.sprite);
function updateAttackTimerLabel(value){if(attackTimerLabel.last===value)return;attackTimerLabel.last=value;const {ctx,canvas,texture}=attackTimerLabel;ctx.clearRect(0,0,canvas.width,canvas.height);if(value){ctx.fillStyle='rgba(20,25,23,.88)';ctx.strokeStyle='#d1d7c8';ctx.lineWidth=3;ctx.beginPath();ctx.roundRect(5,5,182,62,13);ctx.fill();ctx.stroke();ctx.fillStyle='#f3f0df';ctx.font='bold 38px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(value,96,36);}texture.needsUpdate=true;}
function makeCastIndicator(){const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;const ctx=canvas.getContext('2d');const texture=new THREE.CanvasTexture(canvas);const mesh=new THREE.Mesh(new THREE.CircleGeometry(.53,48),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}));mesh.rotation.x=-Math.PI/2;mesh.renderOrder=2;return {canvas,ctx,texture,sprite:mesh};}
const castIndicator=makeCastIndicator();scene.add(castIndicator.sprite);
function updateCastIndicator(progress){const {canvas,ctx,texture}=castIndicator;ctx.clearRect(0,0,128,128);ctx.beginPath();ctx.arc(64,64,27,0,Math.PI*2);ctx.fillStyle='rgba(47,105,119,.28)';ctx.fill();ctx.lineWidth=8;ctx.lineCap='round';ctx.strokeStyle='rgba(24,39,43,.82)';ctx.beginPath();ctx.arc(64,64,47,0,Math.PI*2);ctx.stroke();if(progress>0){ctx.strokeStyle='#9ceeff';ctx.shadowColor='#64d9f1';ctx.shadowBlur=9;ctx.beginPath();ctx.arc(64,64,47,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,Math.max(0,progress)));ctx.stroke();ctx.shadowBlur=0;}texture.needsUpdate=true;}
function updateBar(bar, hp, maxHp, color, value=true) { const cx=bar.cx,ratio=Math.max(0,Math.min(1,hp/maxHp));cx.clearRect(0,0,256,52);cx.fillStyle='#111510';cx.beginPath();cx.moveTo(3,3);cx.lineTo(253,3);cx.lineTo(245,49);cx.lineTo(3,49);cx.closePath();cx.fill();cx.save();cx.beginPath();cx.moveTo(5,5);cx.lineTo(250,5);cx.lineTo(242,47);cx.lineTo(5,47);cx.closePath();cx.clip();cx.fillStyle='#343832';cx.fillRect(5,5,245,42);cx.fillStyle=color;cx.fillRect(5,5,245*ratio,42);cx.restore();cx.strokeStyle='#171b16';cx.lineWidth=3;cx.beginPath();cx.moveTo(2,2);cx.lineTo(254,2);cx.lineTo(246,50);cx.lineTo(2,50);cx.closePath();cx.stroke();if(value){cx.font='bold 22px system-ui';cx.textAlign='center';cx.textBaseline='middle';cx.lineWidth=4;cx.strokeStyle='#20231f';cx.strokeText(String(Math.ceil(hp)),128,26);cx.fillStyle='#fff';cx.fillText(String(Math.ceil(hp)),128,26);}bar.texture.needsUpdate=true; }
function makeHitSplat(amount,chip=false){const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;const ctx=canvas.getContext('2d');ctx.beginPath();ctx.arc(64,64,53,0,Math.PI*2);ctx.fillStyle=chip?'#bd7777':'#c83232';ctx.fill();ctx.lineWidth=8;ctx.strokeStyle='#171717';ctx.stroke();ctx.font='bold 48px Arial,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=7;ctx.strokeStyle='#171717';ctx.strokeText(String(amount),64,66);ctx.fillStyle=chip?'#c9c9c9':'#fff';ctx.fillText(String(amount),64,66);const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;return {canvas,ctx,texture};}
function updateHitSplat(h){const {canvas,ctx}=h;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.beginPath();ctx.arc(64,64,53,0,Math.PI*2);ctx.fillStyle=h.chip?'#bd7777':'#c83232';ctx.fill();ctx.lineWidth=8;ctx.strokeStyle='#171717';ctx.stroke();ctx.font='bold 48px Arial,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=7;ctx.strokeStyle='#171717';ctx.strokeText(String(h.amount),64,66);ctx.fillStyle=h.chip?'#c9c9c9':'#fff';ctx.fillText(String(h.amount),64,66);h.texture.needsUpdate=true;}
function clearDynamic(){ while(dynamicGroup.children.length){const o=dynamicGroup.children.pop();o.traverse(child=>{child.geometry?.dispose();if(Array.isArray(child.material))child.material.forEach(m=>m.dispose());else child.material?.dispose();});} }
function line(points,color,opacity=.7){const geometry=new THREE.BufferGeometry().setFromPoints(points);const mesh=new THREE.Line(geometry,new THREE.LineBasicMaterial({color,transparent:opacity<1,opacity}));dynamicGroup.add(mesh);return mesh;}
function resizeScene(){const r=canvas.getBoundingClientRect();renderer.setSize(Math.max(1,r.width),Math.max(1,r.height),false);camera.aspect=r.width/Math.max(1,r.height);camera.updateProjectionMatrix();}
new ResizeObserver(resizeScene).observe(canvas); resizeScene();
let showAttackRange = true;
const attackRangeToggle = document.getElementById('attack-range-toggle');
attackRangeToggle.addEventListener('click', () => {
  showAttackRange = !showAttackRange;
  attackRangeToggle.textContent = showAttackRange ? 'ON' : 'OFF';
  attackRangeToggle.setAttribute('aria-pressed', String(showAttackRange));
});
const player = createPlayerState();
let playerVisualAngle = player.angle;
const enemy = createEnemyState();
let target = null, playerState = 'idle', roll = null, movementPenalty = 0, rollCooldown = 0;
let pathPoints = [], pathIndex = 0;
const moveVelocity={x:0,y:0};
const { speed, rollDuration, rollDistance, penaltyDuration, penaltySpeedMultiplier } = PLAYER_MOVEMENT;
let selectedOffhand = 'shield', offhandBeforeMaul = 'shield';
// Combat calculations and balance data are owned by dedicated modules.
const calculateDamage = (baseDamage, armorEffect, armorExponent = 1, armorValue = enemy.armor) => damageAfterArmor(baseDamage, armorEffect, armorExponent, armorValue, enemy.maxArmor);
function currentAttackRange() { return selectedCombatSpell ? (combatSpellRanges[selectedCombatSpell]||0) : weaponRanges[selectedWeapon]; }
let attackTimer = 0, attackTimerDuration = attackInterval, attackFlash = 0, swingTime = 0, attackMarker = null;
let attackWindup=null;
let projectileTargetId=null, projectileAttackWindup=null, projectileShotInFlight=false;
// Attack stand timings remain internal weapon balance values.
let crossbowKick = 0, staffCastTime = 0, staffCastAngle = 0, hammerSwingTime = 0, pendingFireballCast=null;
const projectiles = [], hitsplats = [], explosions = [], moveClickEffects=[];
let nextProjectileId=1;
let shotTimer = 3, enemyCharge = null, laserBeam = null, previousTime = performance.now();
let forcedAttack = null;
let npcAttackMode = 'auto';
let behaviorGraphController = null;
let activeBehaviorNodeId = null;
let npcMoveAttack={phase:'approach',timer:5,punchTimer:0};
const npcMoveSpeed=115,npcPunchRange=weaponRanges.sword+18,npcPunchWindup=.65,npcPunchDamage=180;
const playerSpeedInput=document.getElementById('player-speed-input');
playerSpeedInput.value=PLAYER_MOVEMENT.speed;
playerSpeedInput.addEventListener('change',()=>{const value=Math.max(50,Math.min(600,Number(playerSpeedInput.value)||PLAYER_MOVEMENT.speed));PLAYER_MOVEMENT.speed=value;playerSpeedInput.value=value;});
let doubleAutoAlways = false, pendingDoubleAuto = null;
let testPlayEnabled = false;
let selectedWeapon = 'sword';
let selectedCombatSpell = null;
let selectedSpellButton=null, spellPointerHold=null;
let overchargeArmed=false, attunementArmed=false, utilityCooldown=0, gamePaused=false;
let weaponSwitchCooldown = 0;
let physicalBuffTimer = 0;
const healFloats=[];
function deselectCombatSpell(){selectedCombatSpell=null;selectedSpellButton=null;document.querySelectorAll('.spell-icon[data-spell-type="combat"]').forEach(item=>item.classList.remove('selected'));}
document.querySelectorAll('.spell-icon').forEach(button=>button.addEventListener('click',()=>{
  if(button.dataset.spell==='attunement'){
    if(utilityCooldown>0)return;
    attunementArmed=!attunementArmed;button.classList.toggle('attunement-active',attunementArmed);
    if(attunementArmed){overchargeArmed=false;document.getElementById('overcharge-icon').classList.remove('armed');}
    return;
  }
  if(button.dataset.spell==='overcharge'){
    if(utilityCooldown>0)return;
    overchargeArmed=!overchargeArmed;button.classList.toggle('armed',overchargeArmed);
    if(overchargeArmed){attunementArmed=false;document.getElementById('attunement-icon').classList.remove('attunement-active');}
    return;
  }
  const alreadySelected=selectedSpellButton===button;
  document.querySelectorAll('.spell-icon').forEach(item=>item.classList.remove('selected'));
  selectedSpellButton=alreadySelected?null:button;
  selectedCombatSpell=button.dataset.spellType==='combat'&&!alreadySelected?button.dataset.spell:null;
  if(!alreadySelected)button.classList.add('selected');
}));
initializeInventory({ player, getAttackTimer:()=>attackTimer, setAttackTimer:value=>{attackTimer=value;}, showPlayerResourceHud:()=>showPlayerResourceHud(), healFloats, getPhysicalBuffTimer:()=>physicalBuffTimer, setPhysicalBuffTimer:value=>{physicalBuffTimer=value;} });
const surgeSystem = createSurgeSystem({ player, explosions });
function addSurge(damage,weapon) { surgeSystem.add(damage,playerWeaponStats[weapon]?.surgeGeneration??3); }

let resourceHudTimer = 0;
function showPlayerResourceHud() {
  resourceHudTimer = 5;
}
function updatePlayerResourceHud(dt = 0) {
  const wrap = document.getElementById('player-resource-bars');
  if (!wrap) return;
  if (resourceHudTimer > 0) {
    resourceHudTimer = Math.max(0, resourceHudTimer - dt);
  }
  const hpFill = document.getElementById('player-health-fill');
  const manaFill = document.getElementById('player-mana-fill');
  const hpValue = document.getElementById('player-health-value');
  const manaValue = document.getElementById('player-mana-value');
  if (hpFill) hpFill.style.width = `${Math.max(0, player.hp / player.maxHp) * 100}%`;
  if (manaFill) manaFill.style.width = `${Math.max(0, player.mana / player.maxMana) * 100}%`;
  if (hpValue) hpValue.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
  if (manaValue) manaValue.textContent = `${Math.ceil(player.mana)} / ${player.maxMana}`;
}

function updateSurgeHud() { surgeSystem.updateHud(); }

function selectWeapon(weapon) {
  if(weapon===selectedWeapon||weaponSwitchCooldown>0||attackWindup||staffCastTime>0)return;
  if(weapon==='hammer'){
    if(selectedOffhand)offhandBeforeMaul=selectedOffhand;
    selectedOffhand=null;
  } else if(selectedWeapon==='hammer') selectedOffhand=offhandBeforeMaul||'shield';
  selectedWeapon = weapon;
  if(surgeSystem.active&&!surgeSystem.canActivate(weapon))surgeSystem.deactivate();
  attackTimer += .35;
  weaponSwitchCooldown = .35;
  document.querySelectorAll('.weapon-key').forEach(slot => slot.classList.toggle('active', slot.dataset.weapon === weapon));
  document.querySelectorAll('.weapon-slot').forEach(slot => slot.classList.toggle('active', slot.dataset.weapon === weapon));
  updateOffhandSlots();
}
function updateOffhandSlots(){document.querySelectorAll('.offhand-slot').forEach(slot=>{const selected=slot.dataset.offhand===selectedOffhand;slot.classList.toggle('active',selected);slot.disabled=selectedWeapon==='hammer';slot.setAttribute('aria-pressed',String(selected));});}
function selectOffhand(offhand){if(selectedWeapon==='hammer'||offhand===selectedOffhand||weaponSwitchCooldown>0)return;selectedOffhand=offhand;offhandBeforeMaul=offhand;attackTimer+=.35;weaponSwitchCooldown=.35;updateOffhandSlots();}
document.querySelectorAll('.offhand-slot').forEach(slot=>slot.addEventListener('click',()=>selectOffhand(slot.dataset.offhand)));
document.querySelectorAll('.weapon-slot').forEach(slot => slot.addEventListener('click', () => selectWeapon(slot.dataset.weapon)));
window.addEventListener('keydown', event => {
  if(event.key==='Escape'){event.preventDefault();if(!event.repeat){gamePaused=!gamePaused;document.getElementById('pause-overlay').classList.toggle('active',gamePaused);if(gamePaused){keyState.clear();spellPointerHold=null;hideSpellCancel();}}return;}
  if(gamePaused)return;
  // Do not let gameplay shortcuts fire while the player is editing Dev Tools inputs.
  const editingControl = event.target instanceof HTMLElement &&
    (event.target.matches('input, select, textarea') || event.target.isContentEditable);
  if (editingControl) return;
  const key = event.key.toLowerCase();
  if (['w','a','s','d'].includes(key)) { event.preventDefault(); keyState.add(key); return; }
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (key === 'f') { surgeSystem.toggle(selectedWeapon); return; }
  if (key === '1') selectWeapon('sword');
  else if (key === '2') selectWeapon('crossbow');
  else if (key === '3') selectWeapon('hammer');
  else if (key === '4') selectWeapon('staff');
  else if (key === 'q') selectOffhand('shield');
  else if (key === 'e') selectOffhand('ward');
});
window.addEventListener('pointerdown',event=>{if(event.button===3){event.preventDefault();selectOffhand('shield');}else if(event.button===4){event.preventDefault();selectOffhand('ward');}},true);
window.addEventListener('keyup', event => {
  keyState.delete(event.key.toLowerCase());
});
window.addEventListener('blur', () => { keyState.clear(); });

function resetScene() {
  behaviorGraphController?.resetRuntime();
  activeBehaviorNodeId = null;
  resourceHudTimer = 0;
  const resourceWrap = document.getElementById('player-resource-bars');
  if (resourceWrap) resourceWrap.classList.add('visible');
  surgeSystem.reset();
  player.x = 450; player.y = 600; player.angle = -Math.PI / 2; playerVisualAngle = player.angle; player.hp = player.maxHp; player.mana = player.maxMana;
  enemy.x = 450; enemy.y = 230; enemy.hp = enemy.maxHp;
  keyState.clear();
  target = null; playerState = 'idle'; roll = null; movementPenalty = 0; rollCooldown = 0; pathPoints = []; pathIndex = 0; attackTimer = 0; attackTimerDuration = attackInterval; attackFlash = 0; weaponSwitchCooldown=0;
  selectedWeapon='sword';document.querySelectorAll('.weapon-key').forEach(slot=>slot.classList.toggle('active',slot.dataset.weapon==='sword'));
  moveVelocity.x=0;moveVelocity.y=0;
  attackWindup=null;projectileTargetId=null;projectileAttackWindup=null;projectileShotInFlight=false;
  selectedOffhand='shield';offhandBeforeMaul='shield';updateOffhandSlots();swingTime = 0; hammerSwingTime = 0; attackMarker = null;pendingDoubleAuto=null;
  gamePaused=false;document.getElementById('pause-overlay').classList.remove('active');selectedCombatSpell=null;selectedSpellButton=null;spellPointerHold=null;hideSpellCancel();overchargeArmed=false;attunementArmed=false;utilityCooldown=0;pendingFireballCast=null;staffCastTime=0;document.getElementById('overcharge-icon').classList.remove('armed');document.getElementById('attunement-icon').classList.remove('attunement-active');document.querySelectorAll('.spell-icon').forEach(button=>button.classList.remove('selected'));physicalBuffTimer=0;document.getElementById('physical-buff').classList.remove('active');document.querySelectorAll('.inventory-item').forEach(button=>{button.disabled=false;button.classList.remove('used');});healFloats.forEach(item=>item.element.remove());healFloats.length=0;
  projectiles.length = 0; hitsplats.forEach(h=>h.texture.dispose());hitsplats.length = 0; explosions.length = 0;moveClickEffects.length=0;shotTimer = 3; enemyCharge = null; laserBeam = null;
}
document.getElementById('reset').addEventListener('click', resetScene);
const testPlayButton = document.getElementById('debug-testplay');
testPlayButton.addEventListener('click', () => {
  testPlayEnabled = !testPlayEnabled;
  testPlayButton.classList.toggle('active', testPlayEnabled);
  testPlayButton.setAttribute('aria-pressed', String(testPlayEnabled));
  testPlayButton.textContent = `Test play: ${testPlayEnabled ? 'ON' : 'OFF'}`;
});
document.querySelectorAll('#debug-attacks [data-attack]').forEach(button => {
  button.addEventListener('click', () => {
    if (document.querySelector('[data-npc-control="debug"]')?.getAttribute('aria-pressed') !== 'true') return;
    behaviorGraphController?.setEnabled(false);
    const selected = button.dataset.attack;
    forcedAttack = forcedAttack === selected ? null : selected;
    document.querySelectorAll('#debug-attacks button').forEach(item => {
      const active = item.dataset.attack === forcedAttack;
      item.classList.toggle('active', active);
      item.setAttribute('aria-pressed', String(active));
    });
  });
});
document.querySelectorAll('#debug-attacks [data-mode]').forEach(button=>button.addEventListener('click',()=>{
  if (document.querySelector('[data-npc-control="debug"]')?.getAttribute('aria-pressed') !== 'true') return;
  behaviorGraphController?.setEnabled(false);
  npcAttackMode=button.dataset.mode;forcedAttack=null;
  document.querySelectorAll('#debug-attacks [data-mode]').forEach(item=>{const active=item.dataset.mode===npcAttackMode;item.classList.toggle('active',active);item.setAttribute('aria-pressed',String(active));});
  document.getElementById('event-attack-buttons').hidden=npcAttackMode!=='events';
  document.getElementById('auto-attack-options').hidden=npcAttackMode!=='auto';
  if(npcAttackMode==='move'){enemyCharge=null;laserBeam=null;npcMoveAttack={phase:'approach',timer:5,punchTimer:0};shotTimer=3;}
}));
document.getElementById('double-auto-toggle').addEventListener('click',event=>{if (document.querySelector('[data-npc-control="debug"]')?.getAttribute('aria-pressed') !== 'true') return;behaviorGraphController?.setEnabled(false);doubleAutoAlways=!doubleAutoAlways;event.currentTarget.textContent=`Double: ${doubleAutoAlways?'ON':'OFF'}`;event.currentTarget.classList.toggle('active',doubleAutoAlways);event.currentTarget.setAttribute('aria-pressed',String(doubleAutoAlways));});

function canvasPoint(event) {
  const r=canvas.getBoundingClientRect();pointer.x=((event.clientX-r.left)/r.width)*2-1;pointer.y=-((event.clientY-r.top)/r.height)*2+1;
  raycaster.setFromCamera(pointer,camera);
  const enemyHit=enemy.hp>0&&raycaster.intersectObject(enemyMesh,false).length>0;
  const hit=raycaster.intersectObject(ground)[0];
  // Project onto the sphere's elevated plane; ground-plane coordinates are offset by camera angle.
  const projectilePlane=new THREE.Plane(new THREE.Vector3(0,1,0),-.62);
  const projectilePoint=raycaster.ray.intersectPlane(projectilePlane,new THREE.Vector3());
  const projectileHit=projectilePoint?projectiles.find(item=>item.type==='destroyable'&&(item.phase==='flight'||item.phase==='hover')&&Math.hypot(item.x-(projectilePoint.x/.02+450),item.y-(projectilePoint.z/.02+450))<=(item.clickRadius??28)):null;
  if(!hit)return {x:player.x,y:player.y,enemyHit,projectileHit};
  return {x:Math.max(0,Math.min(900,hit.point.x/.02+450)),y:Math.max(0,Math.min(900,hit.point.z/.02+450)),enemyHit,projectileHit};
}
canvas.addEventListener('pointerdown',event=>{if(event.button===1){event.preventDefault();middleDragging=true;lastPointerX=event.clientX;lastPointerY=event.clientY;canvas.setPointerCapture(event.pointerId);}});
canvas.addEventListener('pointermove',event=>{if(!middleDragging)return;const dx=event.clientX-lastPointerX,dy=event.clientY-lastPointerY;lastPointerX=event.clientX;lastPointerY=event.clientY;cameraYaw-=dx*.006;cameraPitch=Math.max(.28,Math.min(1.18,cameraPitch+dy*.006));});
function stopMiddleDrag(event){if(middleDragging){middleDragging=false;if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);}}
canvas.addEventListener('pointerup',stopMiddleDrag);canvas.addEventListener('pointercancel',stopMiddleDrag);canvas.addEventListener('auxclick',event=>event.preventDefault());
function followPath(dt, moveSpeed) {
  while(pathIndex<pathPoints.length && distance(player,pathPoints[pathIndex])<3) pathIndex++;
  if(pathIndex>=pathPoints.length) { moveVelocity.x=0;moveVelocity.y=0;return false; }
  const point=pathPoints[pathIndex],dx=point.x-player.x,dy=point.y-player.y,d=Math.hypot(dx,dy)||1;
  player.angle=Math.atan2(dy,dx);
  const response=1-Math.exp(-dt*10);
  moveVelocity.x+=(dx/d*moveSpeed-moveVelocity.x)*response;
  moveVelocity.y+=(dy/d*moveSpeed-moveVelocity.y)*response;
  const velocity=Math.hypot(moveVelocity.x,moveVelocity.y);
  if(velocity>0.001){const step=Math.min(d,velocity*dt);player.x+=moveVelocity.x/velocity*step;player.y+=moveVelocity.y/velocity*step;}
  resolveEnemyCollision(player, enemy);
  return true;
}
function addHitsplat(x,y,amount,targetType,chip=false) {
  const existing = hitsplats.find(h => h.targetType === targetType);
  if (existing) {
    existing.x = x;
    existing.y = y;
    existing.amount = amount;
    existing.chip = chip;
    existing.age = 0;
    updateHitSplat(existing);
  } else {
    hitsplats.push({x,y,amount,targetType,chip,age:0,...makeHitSplat(amount,chip)});
  }
}
function issuePrimaryClick(p){
  const previousClaim=projectiles.find(item=>item.type==='destroyable'&&item.id===projectileTargetId);
  const destroyable=p.projectileHit&&p.projectileHit.hp>0?p.projectileHit:null;
  if(destroyable){
    if(previousClaim&&previousClaim.id!==destroyable.id)previousClaim.claimedByPlayer=false;
    // Projectile handling is an exclusive interaction: leave NPC combat, but
    // preserve the normal attack cooldown clock in the background.
    target=null;playerState='idle';attackWindup=null;pathPoints=[];pathIndex=0;
    projectileTargetId=destroyable.id;destroyable.claimedByPlayer=true;
    projectileAttackWindup=null;projectileShotInFlight=false;moveVelocity.x=0;moveVelocity.y=0;
    const d=Math.hypot(destroyable.x-player.x,destroyable.y-player.y)||1,offset=player.radius+destroyable.radius+weaponRanges[selectedWeapon]-8;
    const approach={x:destroyable.x-(destroyable.x-player.x)/d*offset,y:destroyable.y-(destroyable.y-player.y)/d*offset};
    pathPoints=buildPath(player,enemy,approach);pathIndex=0;return;
  }
  if(previousClaim)previousClaim.claimedByPlayer=false;
  projectileTargetId=null;projectileAttackWindup=null;projectileShotInFlight=false;
  const enemyBox=p.enemyHit||(enemy.hp>0&&p.x>=enemy.x-enemy.size/2&&p.x<=enemy.x+enemy.size/2&&p.y>=enemy.y-enemy.size/2&&p.y<=enemy.y+enemy.size/2);
  if(enemyBox){playerState='attacking';target='enemy';attackMarker={x:enemy.x,y:enemy.y,age:0};pathPoints=buildPath(player, enemy, attackApproachPoint(player, enemy, currentAttackRange()));pathIndex=0;}
  else{playerState='moving';target={x:p.x,y:p.y};pathPoints=buildPath(player, enemy, target);pathIndex=0;moveClickEffects.push({x:p.x,y:p.y,age:0});}
}
const spellCancelIndicator=document.getElementById('spell-cancel-indicator');
function hideSpellCancel(){spellCancelIndicator.style.display='none';spellCancelIndicator.style.setProperty('--cancel-fill','0deg');}
window.addEventListener('pointermove',event=>{if(spellPointerHold){spellPointerHold.clientX=event.clientX;spellPointerHold.clientY=event.clientY;}});
window.addEventListener('pointerup',event=>{
  if(!spellPointerHold)return;
  const hold=spellPointerHold,elapsed=(performance.now()-hold.startedAt)/1000;spellPointerHold=null;hideSpellCancel();
  if(elapsed>=.6){deselectCombatSpell();return;}
  issuePrimaryClick(hold.point);
});
canvas.addEventListener('pointermove',event=>{
  if(middleDragging)return;
  const p=canvasPoint(event);
  const hoveringEnemy=p.enemyHit;
  const hoveringProjectile=!!p.projectileHit;
  canvas.style.cursor=(hoveringEnemy||hoveringProjectile)?'pointer':'crosshair';
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  if(gamePaused)return;
  const p = canvasPoint(e);
  if(attackWindup&&!(e.button===0&&p.projectileHit))return;
  if (staffCastTime > 0) return;
  if(e.button===0&&selectedCombatSpell){e.preventDefault();spellPointerHold={point:p,startedAt:performance.now(),clientX:e.clientX,clientY:e.clientY};return;}
  if (e.button === 2) {
    if (roll || rollCooldown > 0 || (testPlayEnabled && player.hp <= 0)) return;
    moveVelocity.x=0;moveVelocity.y=0;
    let dx=p.x-player.x, dy=p.y-player.y, d=Math.hypot(dx,dy);
    if (d<1) { dx=Math.cos(player.angle); dy=Math.sin(player.angle); }
    player.angle=Math.atan2(dy,dx); roll={angle:player.angle,elapsed:0}; playerState='rolling'; movementPenalty=0; target=null; pathPoints=[]; pathIndex=0;
  } else if (e.button === 0) issuePrimaryClick(p);
});
canvas.addEventListener('wheel',event=>{event.preventDefault();cameraRadius=Math.max(8.5,Math.min(24,cameraRadius*Math.exp(event.deltaY*.001)));},{passive:false});

const damageDebugWindow = document.createElement('div');
Object.assign(damageDebugWindow.style, {
  position:'fixed', right:'12px', top:'12px', zIndex:'10000',
  width:'min(460px, calc(100vw - 24px))', height:'min(350px, 46vh)',
  display:'none', gridTemplateRows:'1fr auto', gap:'7px',
  padding:'8px', boxSizing:'border-box', background:'rgba(12,17,16,.96)',
  border:'1px solid #87958a', borderRadius:'6px',
  boxShadow:'0 3px 14px rgba(0,0,0,.35)'
});
const damageDebugPanel = document.createElement('textarea');
damageDebugPanel.id = 'damage-debug-panel';
damageDebugPanel.setAttribute('aria-label','Damage diagnostic log. Read-only; select and copy text.');
damageDebugPanel.readOnly = true;
damageDebugPanel.spellcheck = false;
damageDebugPanel.value = 'DAMAGE DIAGNOSTICS\nWaiting for incoming hits…';
Object.assign(damageDebugPanel.style, {
  width:'100%', height:'100%', minHeight:'0', padding:'8px',
  boxSizing:'border-box', background:'rgba(12,17,16,.96)',
  color:'#e9eee5', border:'1px solid #87958a', borderRadius:'4px',
  font:'12px/1.5 ui-monospace, monospace', whiteSpace:'pre',
  resize:'none', pointerEvents:'auto', userSelect:'text'
});
const damageDebugCopyButton = document.createElement('button');
damageDebugCopyButton.type = 'button';
damageDebugCopyButton.textContent = 'Copy all diagnostics';
Object.assign(damageDebugCopyButton.style, {
  justifySelf:'end', padding:'6px 12px', color:'#e9eee5',
  background:'#35443b', border:'1px solid #87958a', borderRadius:'4px',
  font:'12px system-ui', cursor:'pointer'
});
damageDebugCopyButton.addEventListener('click', async () => {
  const textToCopy = damageDebugPanel.value;
  try {
    await navigator.clipboard.writeText(textToCopy);
  } catch {
    damageDebugPanel.focus();
    damageDebugPanel.select();
    document.execCommand('copy');
  }
  damageDebugCopyButton.textContent = 'Copied';
  setTimeout(() => { damageDebugCopyButton.textContent = 'Copy all diagnostics'; }, 1200);
});
damageDebugWindow.append(damageDebugPanel, damageDebugCopyButton);
document.body.appendChild(damageDebugWindow);
window.addEventListener('keydown', event => {
  // Ctrl+Alt+X toggles diagnostics.
  if (event.code === 'KeyX' && event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey) {
    event.preventDefault();
    damageDebugWindow.style.display = damageDebugWindow.style.display === 'none' ? 'grid' : 'none';
    if (damageDebugWindow.style.display === 'grid') damageDebugPanel.focus();
  }
});
let damageDebugCount = 0;
const damageDebugEvents = [];
function receivePlayerDamage(amount, damageClass = 'action') {
  const hpBefore = player.hp;
  const offhandAtImpact = selectedOffhand;
  const weaponAtImpact = selectedWeapon;
  const physicalAutoMelee = damageClass === 'physicalAutoMelee';
  const physicalAutoProjectile = damageClass === 'physicalAutoProjectile';
  const physicalAction = damageClass === 'physicalAction';
  const magic = damageClass === 'magic';
  const shieldChip = physicalAutoMelee && offhandAtImpact === 'shield';
  let dealt = amount;
  if (damageClass === 'unblockable') dealt = amount;
  else if (physicalAutoMelee && offhandAtImpact === 'shield') dealt = amount * 0.2;
  else if (physicalAutoProjectile && offhandAtImpact === 'shield') dealt = 0;
  else if (magic && offhandAtImpact === 'ward') dealt = 0;
  if (dealt > 0) {
    player.hp = Math.max(0, player.hp - dealt);
    showPlayerResourceHud();
    addHitsplat(player.x, player.y, Math.round(dealt), 'player', shieldChip);
  }
  const actualLoss = hpBefore - player.hp;
  damageDebugCount++;
  damageDebugEvents.unshift(
    `#${damageDebugCount} ${damageClass} | ${weaponAtImpact} + ${offhandAtImpact || 'none'}\n` +
    `incoming ${amount} → calculated ${dealt} → HP lost ${actualLoss}\n` +
    `HP ${hpBefore} → ${player.hp}`
  );
  if (damageDebugEvents.length > 6) damageDebugEvents.length = 6;
  damageDebugPanel.value = `DAMAGE DIAGNOSTICS · ${damageDebugCount} hit(s)\n` + damageDebugEvents.join('\n------------------------------\n');
  return dealt;
}
function fireFireball(){
  const startX=player.x+Math.cos(player.angle)*30,startY=player.y+Math.sin(player.angle)*30;
  let damage=selectedWeapon==='staff'?playerWeaponStats.staff.damage:20;
  if(overchargeArmed&&player.mana>=60){player.mana-=40;damage*=1.5;overchargeArmed=false;utilityCooldown=5;document.getElementById('overcharge-icon').classList.remove('armed');}
  pendingFireballCast={startX,startY,targetX:enemy.x,targetY:enemy.y,damage};
  player.mana=Math.max(0,player.mana-20);showPlayerResourceHud();staffCastAngle=player.angle;staffCastTime=1.0;
  playerState='casting';target=null;pathPoints=[];pathIndex=0;
  attackTimerDuration=4;attackTimer=4;
}
function consumeAttunement(){if(!attunementArmed)return false;attunementArmed=false;utilityCooldown=5;document.getElementById('attunement-icon').classList.remove('attunement-active');return true;}
function restoreAttunementMana(damage){const restored=Math.round(damage*.10);if(restored<=0)return;player.mana=Math.min(player.maxMana,player.mana+restored);showPlayerResourceHud();const item=document.createElement('div');item.className='mana-float';item.textContent=`+${restored}`;document.body.appendChild(item);healFloats.push({element:item,age:0});}
function fireProjectileDestroyAttack(weapon,projectile) {
  if(!projectile||projectile.hp<=0)return;
  const weaponStats=playerWeaponStats[weapon];
  if(weapon==='crossbow'){
    const dx=projectile.x-player.x,dy=projectile.y-player.y,d=Math.hypot(dx,dy)||1;
    projectiles.push({x:player.x+dx/d*38,y:player.y+dy/d*38,vx:dx/d*weaponStats.speed,vy:dy/d*weaponStats.speed,radius:5,travelled:0,maxDistance:d+70,type:'destroyableBolt',targetProjectileId:projectile.id});
    crossbowKick=.20;projectileShotInFlight=true;
  }else{
    projectile.hp=Math.max(0,projectile.hp-(weaponStats.projectileDamage??1));
    if(projectile.hp<=0){explosions.push({x:projectile.x,y:projectile.y,age:0,type:'destroyableBreak'});projectiles.splice(projectiles.indexOf(projectile),1);projectileTargetId=null;projectileAttackWindup=null;projectileShotInFlight=false;}
  }
  swingTime=weapon==='sword'?.24:0;hammerSwingTime=weapon==='hammer'?.62:0;
}
function firePlayerAttack(weapon) {
  const weaponStats=playerWeaponStats[weapon];
  const surgeAttack=surgeSystem.consumeWeaponAttack(weapon);
  const surgeMultiplier=surgeAttack?(surgeAttackMultipliers[weapon]??1):1;
  attackFlash=0;
  swingTime=weapon==='sword'?.24:0;
  hammerSwingTime=weapon==='hammer'?.62:0;
  crossbowKick=weapon==='crossbow'?.20:0;
  staffCastTime=0;
  if(weapon==='staff'){
    if(player.mana<weaponStats.manaCost){surgeSystem.deactivate();return;}
    player.mana=Math.max(0,player.mana-weaponStats.manaCost);showPlayerResourceHud();
    const startX=player.x+Math.cos(player.angle)*38,startY=player.y+Math.sin(player.angle)*38;
    projectiles.push({x:startX,y:startY,vx:Math.cos(player.angle)*weaponStats.speed,vy:Math.sin(player.angle)*weaponStats.speed,radius:10,damage:weaponStats.damage,armorEffect:weaponStats.armorEffect,armorExponent:1,type:'playerOrb',travelled:0,maxDistance:weaponRanges.staff+55,attuned:false,surgeAttack:false});
  } else if(weapon==='sword'||weapon==='hammer'){
    const attuned=consumeAttunement();
    if(weapon==='hammer')enemy.armor=Math.max(0,enemy.armor-weaponStats.armorReduction);
    const damage=calculateAttackDamage(weaponStats.damage,weaponStats.armorEffect,weaponStats.armorExponent??1,enemy.armor,enemy.maxArmor,physicalBuffTimer>0?2:1,surgeMultiplier);
    enemy.hp=Math.max(0,enemy.hp-damage);if(!surgeAttack)addSurge(damage,weapon);addHitsplat(enemy.x,enemy.y,damage,'enemy');attackFlash=.12;
    if(surgeAttack)explosions.push({x:enemy.x,y:enemy.y,age:0,type:weapon==='sword'?'swordSurgeImpact':'surgeImpact'});
    if(attuned)restoreAttunementMana(damage);
  } else {
    const attuned=consumeAttunement();
    const startX=player.x+Math.cos(player.angle)*38,startY=player.y+Math.sin(player.angle)*38;
    projectiles.push({x:startX,y:startY,vx:Math.cos(player.angle)*weaponStats.speed,vy:Math.sin(player.angle)*weaponStats.speed,radius:weapon==='crossbow'?5:10,damage:weaponStats.damage*(physicalBuffTimer>0?2:1)*surgeMultiplier,armorEffect:weaponStats.armorEffect,armorExponent:weaponStats.armorExponent??1,type:weapon==='crossbow'?'playerBolt':'playerOrb',travelled:0,maxDistance:weaponRanges[weapon]+55,attuned,surgeAttack,weapon});
  }
  attackTimerDuration=weaponStats.interval||attackInterval;attackTimer=attackTimerDuration;
  if(enemy.hp<=0){playerState='idle';target=null;attackWindup=null;}
}

function update(dt) {
  if(gamePaused)return;
  const graphCommand = behaviorGraphController?.update(dt, { enemyHp:enemy.hp, enemyMaxHp:enemy.maxHp, playerHp:player.hp, playerMaxHp:player.maxHp, distance:Math.hypot(player.x-enemy.x,player.y-enemy.y) });
  if (behaviorGraphController?.isEnabled() && !graphCommand) {
    npcAttackMode = 'idle';
    forcedAttack = null;
    doubleAutoAlways = false;
    activeBehaviorNodeId = null;
  }
  if (graphCommand) {
    if (activeBehaviorNodeId !== graphCommand.nodeId || npcAttackMode !== graphCommand.mode) {
      enemyCharge = null; laserBeam = null; pendingDoubleAuto = null; shotTimer = .35;
      if (graphCommand.mode === 'move') npcMoveAttack = { phase:'approach', timer:5, punchTimer:0 };
      activeBehaviorNodeId = graphCommand.nodeId;
    }
    npcAttackMode = graphCommand.mode;
    forcedAttack = graphCommand.forcedAttack ?? null;
    doubleAutoAlways = !!graphCommand.doubleAttack;
  }
  updatePlayerResourceHud(dt);
  utilityCooldown=Math.max(0,utilityCooldown-dt);
  const utilitySection=document.getElementById('spell-utility-section');utilitySection.classList.toggle('cooldown',utilityCooldown>0);
  document.getElementById('utility-spell-cooldown').textContent=utilityCooldown>0?`${utilityCooldown.toFixed(1)}s`:'';
  physicalBuffTimer=Math.max(0,physicalBuffTimer-dt);
  const buffPanel=document.getElementById('physical-buff');buffPanel.classList.toggle('active',physicalBuffTimer>0);
  if(physicalBuffTimer>0){document.getElementById('physical-buff-time').textContent=`${Math.ceil(physicalBuffTimer)}s`;document.getElementById('physical-buff-fill').style.width=`${physicalBuffTimer/30*100}%`;}
  if(spellPointerHold){const held=(performance.now()-spellPointerHold.startedAt)/1000;if(held>=.1){const progress=Math.min(1,(held-.1)/.5);spellCancelIndicator.style.display='block';spellCancelIndicator.style.left=`${spellPointerHold.clientX}px`;spellCancelIndicator.style.top=`${spellPointerHold.clientY}px`;spellCancelIndicator.style.setProperty('--cancel-fill',`${progress*360}deg`);if(progress>=1){spellPointerHold=null;hideSpellCancel();deselectCombatSpell();}}}
  cameraYaw += ((keyState.has('d')?1:0)-(keyState.has('a')?1:0))*1.35*dt;
  cameraPitch = Math.max(.1745,Math.min(1.5184,cameraPitch+((keyState.has('w')?1:0)-(keyState.has('s')?1:0))*1.0*dt));
  rollCooldown = Math.max(0, rollCooldown - dt);
  const playerDead = testPlayEnabled && player.hp <= 0;
  if (playerDead) {
    playerState = 'idle'; target = null; roll = null; pathPoints = []; pathIndex = 0; swingTime = 0;attackWindup=null;
  }
  // One cooldown clock, independent of the current command. Zero means ready.
  attackTimer = Math.max(0, attackTimer - dt);
  const combatSection=document.getElementById('spell-combat-section');combatSection.classList.toggle('cooldown',attackTimer>0);
  document.getElementById('combat-spell-cooldown').textContent=attackTimer>0?`${attackTimer.toFixed(1)}s`:'';
  weaponSwitchCooldown = Math.max(0, weaponSwitchCooldown - dt);
  crossbowKick = Math.max(0, crossbowKick - dt);
  if (staffCastTime > 0) {
    staffCastTime = Math.max(0, staffCastTime - dt);
    if (staffCastTime === 0) {
      if(pendingFireballCast){const cast=pendingFireballCast;projectiles.push({type:'fireball',x:cast.startX,y:cast.startY,startX:cast.startX,startY:cast.startY,targetX:cast.targetX,targetY:cast.targetY,elapsed:0,duration:1.5,radius:32,damage:cast.damage,armorEffect:0,armorExponent:1});pendingFireballCast=null;}
      playerState = 'idle';
      target = null;
      pathPoints = [];
      pathIndex = 0;
    }
  }
  if(attackWindup&&projectileTargetId===null){
    attackWindup.elapsed+=dt;
    if(target==='enemy'&&enemy.hp<=0){attackWindup=null;playerState='idle';target=null;pathPoints=[];pathIndex=0;}
    else if(attackWindup.elapsed>=(attackStandDurations[attackWindup.weapon]||0)){const weapon=attackWindup.weapon;attackWindup=null;player.angle=Math.atan2(enemy.y-player.y,enemy.x-player.x);playerState='attacking';firePlayerAttack(weapon);}
  }
  if(projectileAttackWindup){
    const projectile=projectiles.find(item=>item.id===projectileTargetId&&item.type==='destroyable'&&item.hp>0);
    if(!projectile){projectileAttackWindup=null;projectileTargetId=null;projectileShotInFlight=false;}
    else {
      projectileAttackWindup.elapsed+=dt;
      if(projectileAttackWindup.elapsed>=(attackStandDurations[projectileAttackWindup.weapon]||0)){
        const weapon=projectileAttackWindup.weapon;projectileAttackWindup=null;
        player.angle=Math.atan2(projectile.y-player.y,projectile.x-player.x);
        fireProjectileDestroyAttack(weapon,projectile);
      }
    }
  }
  hammerSwingTime = Math.max(0, hammerSwingTime - dt);


  // A roll owns its movement until it completes, even if a click changes the
  // requested player state while the roll is in progress.
  if (!playerDead && roll) {
    roll.elapsed += dt;
    const t = Math.min(roll.elapsed / rollDuration, 1);
    const rollSpeed = (rollDistance / rollDuration) * (0.55 + 0.9 * (1 - t));
    const step = Math.min(rollSpeed * dt, rollDistance * (1 - Math.min((roll.elapsed-dt)/rollDuration, 1)));
    player.x += Math.cos(roll.angle) * Math.max(0, step);
    player.y += Math.sin(roll.angle) * Math.max(0, step);
    resolveEnemyCollision(player, enemy);
    if (roll.elapsed >= rollDuration) {
      roll = null;
      rollCooldown = 0.5;
      // Resume the most recent click command after the roll rather than
      // leaving a stale roll object or discarding the queued movement.
      playerState = target === 'enemy' ? 'attacking' : (target ? 'moving' : 'idle');
      movementPenalty = penaltyDuration;
    }
  } else if (!playerDead && staffCastTime <= 0) {
    if (movementPenalty > 0) movementPenalty = Math.max(0, movementPenalty - dt);
    const moveSpeed = PLAYER_MOVEMENT.speed * (movementPenalty > 0 ? penaltySpeedMultiplier : 1);

    if(projectileTargetId!==null){
      const projectile=projectiles.find(item=>item.id===projectileTargetId&&item.type==='destroyable'&&item.hp>0);
      if(!projectile){projectileTargetId=null;projectileAttackWindup=null;projectileShotInFlight=false;pathPoints=[];pathIndex=0;}
      else {
        const dx=projectile.x-player.x,dy=projectile.y-player.y,d=Math.hypot(dx,dy)||1,edgeGap=Math.max(0,d-player.radius-projectile.radius),attackRange=weaponRanges[selectedWeapon];
        if(edgeGap>attackRange){const offset=player.radius+projectile.radius+attackRange-8;const approach={x:projectile.x-dx/d*offset,y:projectile.y-dy/d*offset};if(pathIndex>=pathPoints.length||distance(pathPoints[pathPoints.length-1],approach)>12){pathPoints=buildPath(player,enemy,approach);pathIndex=0;}followPath(dt,moveSpeed);}
        else {
          pathPoints=[];pathIndex=0;player.angle=Math.atan2(dy,dx);
          if(!projectileAttackWindup&&!projectileShotInFlight){const standDuration=attackStandDurations[selectedWeapon]||0;if(standDuration>0)projectileAttackWindup={weapon:selectedWeapon,elapsed:0};else fireProjectileDestroyAttack(selectedWeapon,projectile);}
        }
      }
    } else if (playerState === 'attacking') {
      // Normal NPC combat retains its own target, windup, and cooldown.
      if (enemy.hp <= 0) {
        playerState = 'idle';
        target = null;
      } else {
        const nearest = enemySurfaceDistance(player, enemy);
        const edgeGap = Math.max(0, nearest.distance - player.radius);

        const attackRange = currentAttackRange();
        if (edgeGap > attackRange) {
          if (pathIndex >= pathPoints.length) { pathPoints = buildPath(attackApproachPoint(attackRange)); pathIndex = 0; }
          followPath(dt, moveSpeed);
        } else {
          // The player is already within attack range; discard any stale
          // approach route so it cannot remain visible or resume later.
          pathPoints = [];
          pathIndex = 0;
          player.angle = Math.atan2(enemy.y - player.y, enemy.x - player.x);
          // This is the only place an auto-attack can execute.
          if(attackTimer===0){
            if(selectedCombatSpell==='fireball'&&player.mana>=20){fireFireball();deselectCombatSpell();}
            else if(!selectedCombatSpell){
              const standDuration=attackStandDurations[selectedWeapon]||0;
              if(standDuration>0){attackWindup={weapon:selectedWeapon,elapsed:0};playerState='winding';}
              else firePlayerAttack(selectedWeapon);
            }
          }
        }
      }
    } else if (playerState === 'moving' && target && typeof target === 'object') {
      const moving = followPath(dt, moveSpeed);
      if (!moving) { playerState = 'idle'; target = null; pathPoints = []; pathIndex = 0; }
    }
  }

  resolveEnemyCollision(player, enemy);
  const angleDelta = Math.atan2(Math.sin(player.angle - playerVisualAngle), Math.cos(player.angle - playerVisualAngle));
  playerVisualAngle += angleDelta * (1 - Math.exp(-dt * 18));
  player.x = Math.max(player.radius+3, Math.min(900-player.radius-3, player.x));
  player.y = Math.max(player.radius+3, Math.min(900-player.radius-3, player.y));

  // NPC attack cycle: action events or homing physical/magical auto attacks.
  if(pendingDoubleAuto){pendingDoubleAuto.remaining-=dt;if(pendingDoubleAuto.remaining<=0){const style=pendingDoubleAuto.style,dx=player.x-enemy.x,dy=player.y-enemy.y,d=Math.hypot(dx,dy)||1,speed=style==='C'?260:220;projectiles.push({x:enemy.x,y:enemy.y,vx:dx/d*speed,vy:dy/d*speed,radius:style==='C'?8:22,damage:style==='C'?300:180,type:style==='C'?'homing':'magicOrb',damageClass:style==='C'?'physicalAutoProjectile':'magic',remaining:1.25});pendingDoubleAuto=null;shotTimer=3;}}
  if(npcAttackMode==='move'&&enemy.hp>0){
    if(npcMoveAttack.phase==='approach'){
      npcMoveAttack.timer-=dt;
      const dx=player.x-enemy.x,dy=player.y-enemy.y,d=Math.hypot(dx,dy)||1;
      if(d<=npcPunchRange+player.radius){
        npcMoveAttack.phase='telegraph';npcMoveAttack.punchTimer=npcPunchWindup;
        enemyCharge={attack:'movePunch',elapsed:0,duration:npcPunchWindup,angle:Math.atan2(dy,dx)};
      }else{
        const step=Math.min(d-npcPunchRange, npcMoveSpeed*dt);
        enemy.x+=dx/d*step;enemy.y+=dy/d*step;
      }
      if(npcMoveAttack.timer<=0&&npcMoveAttack.phase==='approach'){npcMoveAttack.phase='pause';npcMoveAttack.timer=2;}
    }else if(npcMoveAttack.phase==='telegraph'){
      npcMoveAttack.punchTimer-=dt;
      if(npcMoveAttack.punchTimer<=0){
        receivePlayerDamage(npcPunchDamage,'physicalAutoMelee');
        explosions.push({x:player.x,y:player.y,age:0,type:'homing'});
        enemyCharge=null;npcMoveAttack.phase='pause';npcMoveAttack.timer=2;
      }
    }else{
      npcMoveAttack.timer-=dt;
      if(npcMoveAttack.timer<=0){npcMoveAttack.phase='approach';npcMoveAttack.timer=5;}
    }
  }
  if (enemy.hp > 0 && (npcAttackMode==='auto' || npcAttackMode==='events' || npcAttackMode==='destroyable')) {
    if (!enemyCharge && !laserBeam && !pendingDoubleAuto) {
      shotTimer -= dt;
      if (shotTimer <= 0) {
        const chosenAttack = forcedAttack || (npcAttackMode==='auto' ? (Math.random()<.5?'C':'M') : npcAttackMode==='destroyable' ? 'D' : (Math.random()<.5?'A':'B'));
        const willDouble=npcAttackMode==='auto'&&(doubleAutoAlways||Math.random()<.5);
        if (chosenAttack === 'A') {
          const fastShot = Math.random() < 0.5;
          enemyCharge = { attack: 'A', type: fastShot ? 'fast' : 'heavy', elapsed: 0, duration: fastShot ? 1.05 : 0.62 };
        } else if (chosenAttack === 'B') {
          enemyCharge = { attack: 'B', type: 'laser', elapsed: 0, duration: 1.22, angle: Math.atan2(player.y-enemy.y, player.x-enemy.x) };
        } else if(chosenAttack==='C') {
          enemyCharge = { attack: 'C', type: 'homing', elapsed: 0, duration: 0.42, willDouble };
        } else if(chosenAttack==='D') {
          enemyCharge = { attack: 'D', type: 'destroyable', elapsed: 0, duration: 0.55 };
        } else {
          enemyCharge = { attack: 'M', type: 'magic', elapsed: 0, duration: .7, willDouble };
        }
      }
    } else if (enemyCharge) {
      if (enemyCharge.attack === 'A' && enemyCharge.type === 'fast' && enemyCharge.preFire) {
        // Keep the aim locked and count down the dedicated pre-fire pause.
        enemyCharge.preFireRemaining -= dt;
        if (enemyCharge.preFireRemaining <= 0) {
          laserBeam = { type: 'fastA', angle: enemyCharge.angle, age: 0, duration: 0.24, damage: 300, hit: false, width: 28 };
          enemyCharge = null;
        }
      } else {
        enemyCharge.elapsed += dt;
        // Track the player during the charge and capture the final angle at its end.
        if (enemyCharge.attack === 'A' && enemyCharge.type === 'fast') {
          enemyCharge.angle = Math.atan2(player.y-enemy.y, player.x-enemy.x);
        }
        if (enemyCharge.elapsed >= enemyCharge.duration) {
          if (enemyCharge.attack === 'A' && enemyCharge.type === 'fast') {
            enemyCharge.preFire = true;
            enemyCharge.preFireRemaining = 0.13;
          } else if (enemyCharge.attack === 'A') {
            const dx=player.x-enemy.x, dy=player.y-enemy.y, d=Math.hypot(dx,dy)||1;
            const projectileSpeed = 315;
            projectiles.push({x:enemy.x,y:enemy.y,vx:dx/d*projectileSpeed,vy:dy/d*projectileSpeed,radius:70,damage:500,type:'heavy', turnRate:0.42});
            enemyCharge = null;
          } else if (enemyCharge.attack === 'B') {
            // Wide, forward cone laser. It locks its direction when charging begins.
            laserBeam = { angle: enemyCharge.angle, age: 0, duration: 0.42, damage: 300, hit: false };
            enemyCharge = null;
          } else if(enemyCharge.attack==='C') {
            // Fast homing arrow: tracks the player and resolves a guaranteed hit.
            projectiles.push({x:enemy.x,y:enemy.y,vx:0,vy:0,radius:8,damage:300,type:'homing',damageClass:'physicalAutoProjectile',remaining:1.25});
            if(enemyCharge.willDouble)pendingDoubleAuto={style:'M',remaining:.4};
            enemyCharge = null;
          } else if(enemyCharge.attack==='D') {
            const towardPlayer=Math.atan2(player.y-enemy.y,player.x-enemy.x);
            const travelAngle=towardPlayer+(Math.random()-.5)*.9;
            const travelDistance=105+Math.random()*145;
            const destinationX=Math.max(35,Math.min(865,player.x+Math.cos(travelAngle)*travelDistance));
            const destinationY=Math.max(35,Math.min(865,player.y+Math.sin(travelAngle)*travelDistance));
            projectiles.push({id:nextProjectileId++,x:enemy.x,y:enemy.y,startX:enemy.x,startY:enemy.y,destinationX,destinationY,flightElapsed:0,flightDuration:.75,age:0,hoverDuration:2,homingDuration:.38,radius:17,clickRadius:28,claimedByPlayer:false,hp:1,maxHp:1,damage:180,height:.62,type:'destroyable',phase:'flight'});
            enemyCharge=null;
          } else {
            const dx=player.x-enemy.x,dy=player.y-enemy.y,d=Math.hypot(dx,dy)||1,speed=280;
            projectiles.push({x:enemy.x,y:enemy.y,vx:dx/d*speed,vy:dy/d*speed,radius:22,damage:180,type:'magicOrb',damageClass:'action',remaining:1.25});if(enemyCharge.willDouble)pendingDoubleAuto={style:'C',remaining:.4};enemyCharge=null;
          }
          if (!enemyCharge && !laserBeam) shotTimer = 3;
        }
      }
    }
  } else if(enemy.hp<=0) {
    enemyCharge = null;
    laserBeam = null;
    npcMoveAttack={phase:'approach',timer:5,punchTimer:0};
  }

  if (laserBeam) {
    laserBeam.age += dt;
    if (!laserBeam.hit) {
      const dx=player.x-enemy.x, dy=player.y-enemy.y, d=Math.hypot(dx,dy);
      const angle=Math.atan2(dy,dx);
      const delta=Math.atan2(Math.sin(angle-laserBeam.angle),Math.cos(angle-laserBeam.angle));
      const isFastA = laserBeam.type === 'fastA';
      const inBeam = isFastA
        ? (d < 900 && Math.abs(delta) < Math.atan2(laserBeam.width/2 + player.radius, Math.max(1,d)))
        : (d < 560 && Math.abs(delta) < 0.58);
      if (inBeam) {
        receivePlayerDamage(laserBeam.damage,'action');
        explosions.push({x:player.x,y:player.y,age:0,type:isFastA?'fastA':'laser'});
        laserBeam.hit=true;
      }
    }
    if (laserBeam.age >= laserBeam.duration) { laserBeam=null; shotTimer=3; }
  }
  for (let i=projectiles.length-1; i>=0; i--) {
    const p=projectiles[i];
    if(p.type==='fireball'){
      p.elapsed=Math.min(p.duration,p.elapsed+dt);const progress=p.elapsed/p.duration;p.x=p.startX+(p.targetX-p.startX)*progress;p.y=p.startY+(p.targetY-p.startY)*progress;
      if(p.elapsed>=p.duration){
        if(enemy.hp>0){const dealtDamage=calculateDamage(p.damage,p.armorEffect??0,p.armorExponent??1);enemy.hp=Math.max(0,enemy.hp-dealtDamage);addHitsplat(enemy.x,enemy.y,dealtDamage,'enemy');attackFlash=.12;if(enemy.hp<=0){playerState='idle';target=null;pathPoints=[];pathIndex=0;}}
        explosions.push({x:p.targetX,y:p.targetY,age:0,type:'fireball'});projectiles.splice(i,1);
      }
    } else if(p.type==='destroyableBolt'){
      const previousX=p.x,previousY=p.y;
      const stepX=p.vx*dt,stepY=p.vy*dt;p.x+=stepX;p.y+=stepY;p.travelled+=Math.hypot(stepX,stepY);
      const targetProjectile=projectiles.find(item=>item.id===p.targetProjectileId&&item.type==='destroyable'&&item.hp>0);
      // Test the bolt's entire movement segment, not only its end position, so
      // fast bolts cannot tunnel through a moving/hovering projectile.
      const segmentX=p.x-previousX,segmentY=p.y-previousY;
      const segmentLengthSq=segmentX*segmentX+segmentY*segmentY;
      const segmentT=targetProjectile&&segmentLengthSq>0?Math.max(0,Math.min(1,((targetProjectile.x-previousX)*segmentX+(targetProjectile.y-previousY)*segmentY)/segmentLengthSq)):0;
      const closestX=previousX+segmentX*segmentT,closestY=previousY+segmentY*segmentT;
      if(targetProjectile&&Math.hypot(closestX-targetProjectile.x,closestY-targetProjectile.y)<=p.radius+targetProjectile.radius){
        explosions.push({x:targetProjectile.x,y:targetProjectile.y,age:0,type:'destroyableBreak'});
        // Mark the target for removal by its own loop iteration. Removing two
        // array entries here skipped an index in the reverse update loop.
        targetProjectile.hp=0;
        targetProjectile.phase='destroyed';
        projectiles.splice(i,1);
        if(projectileTargetId===p.targetProjectileId){projectileTargetId=null;projectileAttackWindup=null;projectileShotInFlight=false;pathPoints=[];pathIndex=0;target=null;playerState='idle';attackWindup=null;}
      }else if(p.travelled>=p.maxDistance||p.x<-30||p.x>930||p.x<0||p.x>900||p.y<0||p.y>900){projectiles.splice(i,1);if(projectileTargetId===p.targetProjectileId)projectileShotInFlight=false;}
    } else if (p.type === 'playerBolt' || p.type === 'playerOrb') {
      const stepX = p.vx * dt, stepY = p.vy * dt;
      p.x += stepX; p.y += stepY;
      p.travelled += Math.hypot(stepX, stepY);
      const half = enemy.size / 2;
      const nearestX = Math.max(enemy.x-half, Math.min(p.x, enemy.x+half));
      const nearestY = Math.max(enemy.y-half, Math.min(p.y, enemy.y+half));
      if (enemy.hp > 0 && projectileHitsBounds(p.x,p.y,p.radius,enemy.x-half,enemy.y-half,enemy.x+half,enemy.y+half)) {
        const dealtDamage = calculateDamage(p.damage, p.armorEffect ?? 0, p.armorExponent ?? 1);
        enemy.hp = Math.max(0, enemy.hp-dealtDamage);
        if(p.type==='playerBolt'&&!p.surgeAttack)addSurge(dealtDamage,p.weapon);
        addHitsplat(enemy.x, enemy.y, dealtDamage, 'enemy');
        if(p.surgeAttack)explosions.push({x:enemy.x,y:enemy.y,age:0,type:'surgeImpact'});
        if(p.attuned)restoreAttunementMana(dealtDamage);
        attackFlash = 0.12;
        explosions.push({x:p.x,y:p.y,age:0,type:p.type});
        if (enemy.hp <= 0) { playerState='idle'; target=null; pathPoints=[]; pathIndex=0; }
        projectiles.splice(i,1);
      } else if (p.travelled >= p.maxDistance || p.x<-30 || p.x>930 || p.y<-30 || p.y>930) {
        projectiles.splice(i,1);
      }
    } else if(p.type==='destroyable'){
      if(p.hp<=0){projectiles.splice(i,1);continue;}
      // A successful player target claim suspends the projectile's attack timer
      // until the player's destroy attempt is completed or explicitly abandoned.
      const playerOwnsProjectile=!!(p.claimedByPlayer&&projectileTargetId===p.id);
      if(p.claimedByPlayer&&!playerOwnsProjectile)p.claimedByPlayer=false;
      if(!p.claimedByPlayer)p.age+=dt;
      if(p.phase==='flight'){
        p.flightElapsed=Math.min(p.flightDuration,p.flightElapsed+dt);
        const t=p.flightElapsed/p.flightDuration;
        const eased=1-Math.pow(1-t,3);
        p.x=p.startX+(p.destinationX-p.startX)*eased;
        p.y=p.startY+(p.destinationY-p.startY)*eased;
        if(p.flightElapsed>=p.flightDuration){p.phase='hover';p.age=0;}
      }else if(p.phase==='hover'){
        if(!p.claimedByPlayer&&p.age>=p.hoverDuration){
          p.phase='homing';p.homingElapsed=0;
        }
      }else{
        p.homingElapsed+=dt;
        const dx=player.x-p.x,dy=player.y-p.y,d=Math.hypot(dx,dy)||1;
        const speed=d/Math.max(dt,p.homingDuration-p.homingElapsed+dt);
        p.vx=dx/d*speed;p.vy=dy/d*speed;p.x+=p.vx*dt;p.y+=p.vy*dt;
        
        if(d<=player.radius+p.radius+speed*dt){receivePlayerDamage(p.damage,'unblockable');explosions.push({x:p.x,y:p.y,age:0,type:'destroyableImpact'});projectiles.splice(i,1);}
      }
      if(p.x<-30||p.x>930||p.y<-30||p.y>930)projectiles.splice(i,1);
    } else if (p.type === 'homing' || p.type === 'magicOrb') {
      // Physical and magical auto attacks continuously track the player.
      const dx=player.x-p.x, dy=player.y-p.y, d=Math.hypot(dx,dy)||1;
      const v=d/Math.max(dt,p.remaining);
      p.vx=dx/d*v; p.vy=dy/d*v;
      p.x+=p.vx*dt; p.y+=p.vy*dt;
      p.remaining=Math.max(0,p.remaining-dt);
      if (Math.hypot(player.x-p.x,player.y-p.y) <= player.radius+p.radius) {
        receivePlayerDamage(p.damage, p.damageClass || (p.type==='homing'?'physicalAutoProjectile':'magic'));
        explosions.push({x:player.x,y:player.y,age:0,type:p.type}); projectiles.splice(i,1);
      } else if (p.x<-30||p.x>930||p.y<-30||p.y>930) projectiles.splice(i,1);
    } else {
      // Attack A heavy orb gently steers toward the player with a strict turn-rate limit.
      if (p.type === 'heavy') {
        const speed=Math.hypot(p.vx,p.vy)||315;
        const current=Math.atan2(p.vy,p.vx);
        const desired=Math.atan2(player.y-p.y,player.x-p.x);
        let delta=Math.atan2(Math.sin(desired-current),Math.cos(desired-current));
        delta=Math.max(-p.turnRate*dt,Math.min(p.turnRate*dt,delta));
        const next=current+delta;
        p.vx=Math.cos(next)*speed; p.vy=Math.sin(next)*speed;
      }
      p.x+=p.vx*dt; p.y+=p.vy*dt;
      if (Math.hypot(p.x-player.x,p.y-player.y) <= p.radius+player.radius) {
        receivePlayerDamage(p.damage,'action');
        explosions.push({x:p.x,y:p.y,age:0,type:p.type}); projectiles.splice(i,1);
      } else if (p.x<-30||p.x>930||p.y<-30||p.y>930) projectiles.splice(i,1);
    }
  }
  for(let i=explosions.length-1;i>=0;i--){explosions[i].age+=dt;if(explosions[i].age>.32)explosions.splice(i,1);}
  for(let i=moveClickEffects.length-1;i>=0;i--){moveClickEffects[i].age+=dt;if(moveClickEffects[i].age>.55)moveClickEffects.splice(i,1);}
  if(attackFlash>0) attackFlash=Math.max(0,attackFlash-dt);
  if(swingTime>0) swingTime=Math.max(0,swingTime-dt);
  if(attackMarker){attackMarker.age+=dt;if(attackMarker.age>0.55)attackMarker=null;}
  for(let i=hitsplats.length-1;i>=0;i--){hitsplats[i].age+=dt;if(hitsplats[i].age>=1){hitsplats[i].texture.dispose();hitsplats.splice(i,1);}}
}
function draw(dt=1/60){
  const pp=worldPoint(player.x,player.y),ep=worldPoint(enemy.x,enemy.y),dead=testPlayEnabled&&player.hp<=0;
  playerMesh.position.set(pp.x,0,pp.z);playerMesh.rotation.y=-playerVisualAngle-Math.PI/2;playerMesh.visible=!dead;
  shieldModel.visible=!dead&&selectedOffhand==='shield';wardModel.visible=!dead&&selectedOffhand==='ward';
  attunementGlow.position.set(pp.x,.72,pp.z);attunementGlow.visible=attunementArmed&&!dead;overchargeGlow.position.set(pp.x,.72,pp.z);overchargeGlow.visible=overchargeArmed&&!dead;
  for(const [name,group] of Object.entries(weaponParts))group.visible=!dead&&name===(selectedWeapon==='hammer'?'maul':selectedWeapon);
  const swingProgress=swingTime>0?1-swingTime/.24:0;
  weaponParts.sword.rotation.y=weaponIdleAngles.sword+(swingTime>0?Math.PI*swingProgress:0);
  const crossbowProgress=crossbowKick>0?1-crossbowKick/.20:0;
  weaponParts.crossbow.position.z=weaponIdlePositions.crossbow.z+(crossbowKick>0?Math.sin(crossbowProgress*Math.PI)*.135:0);
  const maulProgress=hammerSwingTime>0?1-hammerSwingTime/.62:0;
  const maulEase=maulProgress<.5?.5*Math.pow(maulProgress*2,2):1-.5*Math.pow((1-maulProgress)*2,2);
  if(hammerSwingTime>0){weaponParts.maul.position.set(.34,0,0);weaponParts.maul.rotation.set(-.80+1.95*maulEase,0,0);}
  else {weaponParts.maul.position.set(weaponIdlePositions.maul.x,weaponIdlePositions.maul.y,weaponIdlePositions.maul.z);weaponParts.maul.rotation.set(maulIdleRotation.x,maulIdleRotation.y,maulIdleRotation.z);}
  const castProgress=staffCastTime>0?1-staffCastTime:0;
  weaponParts.staff.rotation.z=staffCastTime>0?-.42*Math.sin(castProgress*Math.PI):0;
  const enemyVisible=!testPlayEnabled||enemy.hp>0;enemyMesh.position.set(ep.x,.74,ep.z);enemyMesh.visible=enemyVisible;enemyMesh.material.color.set(attackFlash>0?'#a77b69':'#64383a');
  const range=player.radius+currentAttackRange();rangeRing.position.set(pp.x,.026,pp.z);rangeRing.scale.setScalar(range*.02);rangeRing.visible=showAttackRange&&!dead;
  const auraTime=performance.now()/1800;const auraOn=surgeSystem.active&&surgeSystem.value>0&&!dead;aura.position.set(pp.x,.72,pp.z);aura.visible=auraOn;aura.scale.setScalar(1+.045*Math.sin(performance.now()/210));aura.material.color.setHSL(.60+.10*Math.sin(auraTime),.48,.68);auraAccentA.position.copy(aura.position);auraAccentA.visible=auraOn;auraAccentA.rotation.set(auraTime*.22,auraTime*.31,0);auraAccentA.scale.setScalar(1+.06*Math.sin(auraTime*1.2));auraAccentB.position.copy(aura.position);auraAccentB.visible=auraOn;auraAccentB.rotation.set(-auraTime*.27,auraTime*.18,auraTime*.12);auraAccentB.scale.setScalar(1+.05*Math.cos(auraTime*1.1));
  const casting=staffCastTime>0&&!dead,castPulse=.96+.06*Math.sin(performance.now()/85);castingGlow.position.set(pp.x,.052,pp.z);castingGlow.visible=casting;castingGlow.scale.setScalar(castPulse);castIndicator.sprite.visible=casting;castIndicator.sprite.position.set(pp.x,.085,pp.z);if(casting)updateCastIndicator(1-staffCastTime);
  if(!cameraFollowInitialized){cameraFollowPoint.set(pp.x,0,pp.z);cameraFollowInitialized=true;}else cameraFollowPoint.lerp(new THREE.Vector3(pp.x,0,pp.z),1-Math.exp(-dt*2.5));
  cameraTarget.copy(cameraFollowPoint);const horizontal=cameraRadius*Math.cos(cameraPitch);camera.position.set(cameraTarget.x+Math.sin(cameraYaw)*horizontal,cameraTarget.y+cameraRadius*Math.sin(cameraPitch),cameraTarget.z+Math.cos(cameraYaw)*horizontal);camera.lookAt(cameraTarget);
  camera.updateMatrixWorld();
  const arenaRect=canvas.getBoundingClientRect();
  for(let i=healFloats.length-1;i>=0;i--){const item=healFloats[i];item.age+=dt;if(item.age>=1.25){item.element.remove();healFloats.splice(i,1);continue;}const projected=worldPoint(player.x,player.y,1.65).project(camera);item.element.style.left=`${arenaRect.left+(projected.x+1)*arenaRect.width/2}px`;item.element.style.top=`${arenaRect.top+(1-projected.y)*arenaRect.height/2}px`;item.element.style.opacity=String(1-item.age/1.25);item.element.style.transform=`translate(-50%,${-item.age*42}px)`;}
  const timerText=attackTimer>0?(attackTimer>=1?String(Math.ceil(attackTimer)):attackTimer.toFixed(1)):'';const cameraForward=new THREE.Vector3(Math.sin(cameraYaw),0,Math.cos(cameraYaw));attackTimerLabel.sprite.position.set(pp.x+cameraForward.x*.78,.12,pp.z+cameraForward.z*.78);attackTimerLabel.sprite.visible=!!timerText&&!dead;updateAttackTimerLabel(timerText);
  enemyBar.sprite.position.set(ep.x,2.10,ep.z);enemyBar.sprite.visible=enemyVisible;updateBar(enemyBar,enemy.hp,enemy.maxHp,'#c93632');
  enemyArmorBar.sprite.position.set(ep.x,1.88,ep.z);enemyArmorBar.sprite.visible=enemyVisible&&enemy.maxArmor>0;updateBar(enemyArmorBar,enemy.armor,enemy.maxArmor,'#666b70',false);
  playerBar.sprite.position.set(pp.x,1.62,pp.z);playerManaBar.sprite.position.set(pp.x,1.43,pp.z);playerBar.sprite.visible=playerManaBar.sprite.visible=resourceHudTimer>0&&!dead;updateBar(playerBar,player.hp,player.maxHp,'#5cae58');updateBar(playerManaBar,player.mana,player.maxMana,'#438aa9',false);
  clearDynamic();
  if(target&&typeof target==='object'){const marker=new THREE.Mesh(new THREE.RingGeometry(.10,.13,24),new THREE.MeshBasicMaterial({color:'#e7ebd8',side:THREE.DoubleSide}));marker.rotation.x=-Math.PI/2;marker.position.copy(worldPoint(target.x,target.y,.045));dynamicGroup.add(marker);}
  if((playerState==='moving'||playerState==='attacking')&&pathIndex<pathPoints.length){line([pp,...pathPoints.slice(pathIndex).map(p=>worldPoint(p.x,p.y,.04))],0xeff1dc,.48);}
  if(target==='enemy'&&pathPoints.length){const spot=worldPoint(pathPoints[pathPoints.length-1].x,pathPoints[pathPoints.length-1].y,.09),size=.17;line([new THREE.Vector3(spot.x-size,spot.y,spot.z-size),new THREE.Vector3(spot.x+size,spot.y,spot.z+size)],0xe33e39,.95);line([new THREE.Vector3(spot.x-size,spot.y,spot.z+size),new THREE.Vector3(spot.x+size,spot.y,spot.z-size)],0xe33e39,.95);}
  for(const fx of moveClickEffects){const t=fx.age/.55,point=worldPoint(fx.x,fx.y,.065),radius=.12+.38*t;const ripple=new THREE.Mesh(new THREE.RingGeometry(radius*.72,radius,36),new THREE.MeshBasicMaterial({color:'#c9ef91',transparent:true,opacity:.9*(1-t),side:THREE.DoubleSide,depthWrite:false}));ripple.rotation.x=-Math.PI/2;ripple.position.copy(point);dynamicGroup.add(ripple);const core=new THREE.Mesh(new THREE.CircleGeometry(.07*(1-t*.65),20),new THREE.MeshBasicMaterial({color:'#9de7a2',transparent:true,opacity:.42*(1-t),side:THREE.DoubleSide,depthWrite:false}));core.rotation.x=-Math.PI/2;core.position.y=.066;core.position.x=point.x;core.position.z=point.z;dynamicGroup.add(core);for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4,shard=new THREE.Mesh(new THREE.OctahedronGeometry(.035*(1-t*.5)),new THREE.MeshBasicMaterial({color:'#e2f5b6',transparent:true,opacity:.9*(1-t)}));shard.position.set(point.x+Math.cos(a)*radius,point.y+.035,point.z+Math.sin(a)*radius);dynamicGroup.add(shard);}}
  if(target==='enemy'&&enemy.hp>0){const marker=new THREE.Mesh(new THREE.BoxGeometry(1.48,.03,1.48),new THREE.MeshBasicMaterial({color:0xbe3730,transparent:true,opacity:.62}));marker.position.set(ep.x,.05,ep.z);dynamicGroup.add(marker);}
  for(const p of projectiles){
    const point=worldPoint(p.x,p.y,p.type==='destroyable'?(p.height??.62):.55);
    if(p.type==='destroyable'){
      const sphere=new THREE.Mesh(
        new THREE.SphereGeometry(.34,20,16),
        new THREE.MeshStandardMaterial({color:'#8d9eaa',roughness:.32,metalness:.28,emissive:'#263746',emissiveIntensity:.45})
      );
      sphere.position.copy(point);
      dynamicGroup.add(sphere);
      if(p.phase==='flight'||p.phase==='hover'){
        const indicator=new THREE.Sprite(new THREE.SpriteMaterial({map:destroyableIndicatorTexture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
        indicator.position.copy(point);indicator.scale.set(1.24,1.24,1);indicator.renderOrder=29;dynamicGroup.add(indicator);
      }
    } else if(p.type==='destroyableBolt'){
      const bolt=new THREE.Group();bolt.position.copy(point);
      const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,.42,7),new THREE.MeshStandardMaterial({color:'#d9d4bd',metalness:.65,roughness:.3}));
      const tip=new THREE.Mesh(new THREE.ConeGeometry(.075,.18,6),new THREE.MeshStandardMaterial({color:'#d4b46b',metalness:.7,roughness:.25}));
      tip.position.y=.29;bolt.add(shaft,tip);
      const direction=new THREE.Vector3(p.vx,0,p.vy);if(direction.lengthSq()>.001)bolt.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
      dynamicGroup.add(bolt);
    } else if(p.type==='fireball'){
      const flame=new THREE.Group();flame.position.copy(point);flame.rotation.y=performance.now()/180;
      const glow=new THREE.Mesh(new THREE.SphereGeometry(.44,16,12),new THREE.MeshBasicMaterial({color:'#ff672c',transparent:true,opacity:.34,depthWrite:false}));flame.add(glow);
      const core=new THREE.Mesh(new THREE.SphereGeometry(.27,16,12),new THREE.MeshStandardMaterial({color:'#ff8b36',emissive:'#ff3d14',emissiveIntensity:1.5,roughness:.3}));flame.add(core);
      const heart=new THREE.Mesh(new THREE.SphereGeometry(.13,12,10),new THREE.MeshBasicMaterial({color:'#ffe899'}));flame.add(heart);
      for(let r=0;r<2;r++){const ring=new THREE.Mesh(new THREE.TorusGeometry(.34+r*.08,.018,6,18),new THREE.MeshBasicMaterial({color:r?'#ffb14d':'#ffd075',transparent:true,opacity:.78}));ring.rotation.set(.55+r*.9,performance.now()/300+r,0);flame.add(ring);}dynamicGroup.add(flame);
    } else if(p.type==='homing'){
      const arrow=new THREE.Group();arrow.position.copy(point);const direction=new THREE.Vector3(p.vx,0,p.vy);if(direction.lengthSq()<.001)direction.set(0,0,-1);direction.normalize();arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction);
      const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,.46,7),new THREE.MeshStandardMaterial({color:'#d8f8ff',emissive:'#67d9ff',emissiveIntensity:.5}));arrow.add(shaft);
      const tip=new THREE.Mesh(new THREE.ConeGeometry(.10,.24,5),new THREE.MeshStandardMaterial({color:'#a9efff',emissive:'#45bce8',emissiveIntensity:.8}));tip.position.y=.34;arrow.add(tip);
      for(let i=0;i<3;i++){const fin=new THREE.Mesh(new THREE.BoxGeometry(.12,.12,.035),new THREE.MeshStandardMaterial({color:'#48c8f4',emissive:'#237d9b',emissiveIntensity:.35}));fin.position.set(0,-.20,0);fin.rotation.y=i*Math.PI/3;arrow.add(fin);}
      dynamicGroup.add(arrow);
    } else if(p.type==='heavy'){
      const energy=new THREE.Group();energy.position.copy(point);const shell=new THREE.Mesh(new THREE.SphereGeometry(.95,16,12),new THREE.MeshBasicMaterial({color:'#ff7438',transparent:true,opacity:.18,depthWrite:false}));energy.add(shell);
      const core=new THREE.Mesh(new THREE.SphereGeometry(.57,16,12),new THREE.MeshStandardMaterial({color:'#f07836',emissive:'#ff4d1c',emissiveIntensity:1.3,roughness:.24}));energy.add(core);
      const heart=new THREE.Mesh(new THREE.SphereGeometry(.28,12,10),new THREE.MeshBasicMaterial({color:'#ffe4a1'}));energy.add(heart);
      const spin=performance.now()/240;for(let i=0;i<3;i++){const ring=new THREE.Mesh(new THREE.TorusGeometry(.70,.025,6,24),new THREE.MeshBasicMaterial({color:i===0?'#ffd08a':'#ff7c37',transparent:true,opacity:.84}));ring.rotation.set(spin+i*1.05,spin*.7+i*.8,spin*.5);energy.add(ring);}
      dynamicGroup.add(energy);
    } else {
      const color=p.type==='playerOrb'?'#62dfff':p.type==='magicOrb'?'#bd83ff':'#dce5e2',orb=new THREE.Mesh(new THREE.SphereGeometry(Math.max(.07,p.radius*.012),12,10),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.1}));orb.position.copy(point);dynamicGroup.add(orb);
    }
  }
  for(const e of explosions){const t=e.age/.32;const swordSurge=e.type==='swordSurgeImpact';const surgeFx=e.type==='surgeAttack'||e.type==='surgeImpact'||swordSurge;const ring=new THREE.Mesh(new THREE.SphereGeometry((swordSurge?.28:surgeFx?.20:.12)+t*(swordSurge?1.45:surgeFx?1.05:.55),surgeFx?20:12,surgeFx?12:8),new THREE.MeshBasicMaterial({color:swordSurge?new THREE.Color('#f4d98a'):surgeFx?new THREE.Color().setHSL(.60+.10*Math.sin(performance.now()/260),.58,.72):(e.type==='homing'?0xbdeaff:0xffa44a),transparent:true,opacity:(surgeFx?.82:1-t)*(1-t),wireframe:true}));ring.position.copy(worldPoint(e.x,e.y,.35));dynamicGroup.add(ring);if(surgeFx){const flash=new THREE.Mesh(new THREE.CircleGeometry(.20+t*.55,24),new THREE.MeshBasicMaterial({color:'#a9c7e9',transparent:true,opacity:.32*(1-t),side:THREE.DoubleSide,depthWrite:false}));flash.rotation.x=-Math.PI/2;flash.position.set(ring.position.x,.045,ring.position.z);dynamicGroup.add(flash);}}
  chargeBar.sprite.visible=!!enemyCharge&&enemyCharge.attack==='A'&&enemy.hp>0;
  if(enemyCharge){
    const progress=enemyCharge.preFire?1:Math.min(1,enemyCharge.elapsed/enemyCharge.duration);
    if(enemyCharge.attack==='movePunch'){
      const radius=.28+progress*.18;const fist=new THREE.Mesh(new THREE.SphereGeometry(radius,12,10),new THREE.MeshBasicMaterial({color:'#ffb45e',transparent:true,opacity:.45+.35*progress}));fist.position.set(ep.x+Math.cos(enemyCharge.angle)*.85,.78,ep.z+Math.sin(enemyCharge.angle)*.85);dynamicGroup.add(fist);
    } else if(enemyCharge.attack==='A'){
      const color=enemyCharge.type==='fast'?'#ed3f3f':'#ff9a22';chargeBar.sprite.position.set(ep.x,2.40,ep.z);updateChargeBar(progress,color);
    } else if(enemyCharge.attack==='B'){
      const reach=11.2,angle=enemyCharge.angle,dir=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)),right=new THREE.Vector3(-dir.z,0,dir.x),halfWidth=reach*Math.tan(.58),apex=new THREE.Vector3(ep.x,.095,ep.z),far=apex.clone().addScaledVector(dir,reach),left=far.clone().addScaledVector(right,-halfWidth),rightPoint=far.clone().addScaledVector(right,halfWidth),alpha=.18+.20*progress;
      line([apex,left],0xffb18e,alpha);line([left,rightPoint],0xffb18e,alpha);line([rightPoint,apex],0xffb18e,alpha);
    } else if(enemyCharge.attack==='C'){
      const angle=Math.atan2(player.y-enemy.y,player.x-enemy.x),dir=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)),axis=new THREE.Vector3(0,1,0),muzzle=new THREE.Vector3(ep.x,.86,ep.z).addScaledVector(dir,.76),tubeCenter=muzzle.clone().addScaledVector(dir,.43),tubeLength=.86;
      const tube=new THREE.Mesh(new THREE.CylinderGeometry(.16,.22,tubeLength,12),new THREE.MeshStandardMaterial({color:'#15556b',emissive:'#159fc4',emissiveIntensity:.65+progress*.8,metalness:.35,roughness:.38}));tube.position.copy(tubeCenter);tube.quaternion.setFromUnitVectors(axis,dir);dynamicGroup.add(tube);
      const tip=tubeCenter.clone().addScaledVector(dir,tubeLength/2),muzzleRing=new THREE.Mesh(new THREE.TorusGeometry(.19,.035,7,20),new THREE.MeshBasicMaterial({color:'#78e7ff',transparent:true,opacity:.55+.4*progress}));muzzleRing.position.copy(tip);muzzleRing.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),dir);dynamicGroup.add(muzzleRing);
      const charge=new THREE.Mesh(new THREE.SphereGeometry(.12+progress*.07,12,10),new THREE.MeshBasicMaterial({color:'#8cecff',transparent:true,opacity:.38+.45*progress}));charge.position.copy(tip);dynamicGroup.add(charge);
    }
  }
  if(laserBeam){
    const angle=laserBeam.angle,fade=1-laserBeam.age/laserBeam.duration;
    if(laserBeam.type==='fastA'){
      const reach=18,direction=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)),center=new THREE.Vector3(ep.x,.82,ep.z).addScaledVector(direction,reach/2),axis=new THREE.Vector3(0,1,0);
      const glow=new THREE.Mesh(new THREE.CylinderGeometry(.44,.44,reach,16,1,false),new THREE.MeshBasicMaterial({color:'#ffd66b',transparent:true,opacity:.24*fade,depthWrite:false}));glow.position.copy(center);glow.quaternion.setFromUnitVectors(axis,direction);dynamicGroup.add(glow);
      const core=new THREE.Mesh(new THREE.CylinderGeometry(.36,.36,reach,16,1,false),new THREE.MeshBasicMaterial({color:'#fff1a3',transparent:true,opacity:.78*fade,depthWrite:false}));core.position.copy(center);core.quaternion.copy(glow.quaternion);dynamicGroup.add(core);
    } else {
      const reach=11.2,dir=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)),right=new THREE.Vector3(-dir.z,0,dir.x),halfWidth=reach*Math.tan(.58),apex=new THREE.Vector3(ep.x,.08,ep.z),farCenter=apex.clone().addScaledVector(dir,reach),farLeft=farCenter.clone().addScaledVector(right,-halfWidth),farRight=farCenter.clone().addScaledVector(right,halfWidth);
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([...apex.toArray(),...farLeft.toArray(),...farRight.toArray()],3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute([.5,0,0,1,1,1],2));geometry.setIndex([0,1,2]);geometry.computeVertexNormals();const beam=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:'#ff7658',map:coneTexture,transparent:true,opacity:.84*fade,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}));dynamicGroup.add(beam);
    }
  }
  for(const h of hitsplats){const ent=h.targetType==='player'?pp:ep,sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:h.texture,transparent:true,depthTest:false,depthWrite:false}));sprite.scale.set(.42,.42,1);sprite.position.set(ent.x,h.targetType==='player'?.55:.74,ent.z);sprite.renderOrder=20;dynamicGroup.add(sprite);}
  renderer.render(scene,camera);
}function frame(now){const dt=Math.min((now-previousTime)/1000,.05);previousTime=now;update(dt);draw(dt);requestAnimationFrame(frame);}
requestAnimationFrame(frame);
initializeDevtools({ addSurge:()=>surgeSystem.addFlat(50) });
window.__evrendIsPaused = () => gamePaused;
behaviorGraphController = initializeBehaviorGraph({
  onPauseChange(paused) {
    gamePaused = paused;
    if (paused) { keyState.clear(); spellPointerHold = null; hideSpellCancel(); }
  }
});

const graphModeButton = document.querySelector('[data-npc-control="graph"]');
const debugModeButton = document.querySelector('[data-npc-control="debug"]');
const legacyNpcControls = document.getElementById('debug-attacks');
function setNpcControlMode(mode) {
  const useGraph = mode === 'graph';
  graphModeButton.classList.toggle('active', useGraph);
  graphModeButton.setAttribute('aria-pressed', String(useGraph));
  debugModeButton.classList.toggle('active', !useGraph);
  debugModeButton.setAttribute('aria-pressed', String(!useGraph));
  legacyNpcControls.hidden = useGraph;
  document.getElementById('graph-options').hidden = !useGraph;
  if (useGraph) {
    behaviorGraphController?.setEnabled(true);
    activeBehaviorNodeId = null;
  } else {
    behaviorGraphController?.setEnabled(false);
    enemyCharge = null; laserBeam = null; pendingDoubleAuto = null;
    npcAttackMode = 'auto'; forcedAttack = null; doubleAutoAlways = false;
    document.querySelectorAll('#debug-attacks [data-mode]').forEach(item => {
      const active = item.dataset.mode === 'auto';
      item.classList.toggle('active', active); item.setAttribute('aria-pressed', String(active));
    });
    document.getElementById('event-attack-buttons').hidden = true;
    document.getElementById('auto-attack-options').hidden = false;
    const doubleButton = document.getElementById('double-auto-toggle');
    doubleButton.textContent = 'Double: OFF'; doubleButton.classList.remove('active'); doubleButton.setAttribute('aria-pressed', 'false');
    shotTimer = .35;
  }
}
graphModeButton.addEventListener('click', () => setNpcControlMode('graph'));
debugModeButton.addEventListener('click', () => setNpcControlMode('debug'));
setNpcControlMode('graph');
const graphRuntimeStatusEl = document.getElementById('graph-runtime-status');
window.setInterval(() => {
  if (!graphRuntimeStatusEl) return;
  const state = behaviorGraphController?.getStatus?.();
  if (!state) {
    graphRuntimeStatusEl.textContent = 'GRAPH RUNTIME · UNAVAILABLE';
    graphRuntimeStatusEl.dataset.state = 'error';
    return;
  }
  const title = state.nodeTitle || 'No active node';
  graphRuntimeStatusEl.textContent = `GRAPH RUNTIME · ${state.state.toUpperCase()} · ${title} · ${state.mode}`;
  graphRuntimeStatusEl.dataset.state = state.state;
}, 250);
const uiOptions = document.getElementById('ui-options');
const uiOptionsToggle = uiOptions.querySelector('.panel-section-toggle');
uiOptionsToggle.addEventListener('click', () => {
  const expanded = uiOptionsToggle.getAttribute('aria-expanded') !== 'true';
  uiOptionsToggle.setAttribute('aria-expanded', String(expanded));
  uiOptions.classList.toggle('expanded', expanded);
  uiOptions.querySelector('.ui-options-body').hidden = !expanded;
});


const tuningSection=document.getElementById('tuning');
const tuningToggle=tuningSection.querySelector('.panel-section-toggle');
tuningToggle.addEventListener('click',()=>{
  const expanded=tuningToggle.getAttribute('aria-expanded')!=='true';
  tuningToggle.setAttribute('aria-expanded',String(expanded));
  tuningSection.classList.toggle('expanded',expanded);
  tuningSection.querySelector('.tuning-body').hidden=!expanded;
});
const tuningBindings={
  damage:(weapon,value)=>playerWeaponStats[weapon].damage=value,
  interval:(weapon,value)=>playerWeaponStats[weapon].interval=value,
  range:(weapon,value)=>weaponRanges[weapon]=value,
  stand:(weapon,value)=>attackStandDurations[weapon]=value,
  manaCost:(weapon,value)=>{if(playerWeaponStats[weapon].manaCost!==undefined)playerWeaponStats[weapon].manaCost=value;},
  surgeGeneration:(weapon,value)=>playerWeaponStats[weapon].surgeGeneration=value,
  surgeCost:(weapon,value)=>surgeAttackCosts[weapon]=value,
  surgeMultiplier:(weapon,value)=>surgeAttackMultipliers[weapon]=value,
  armorEffect:(weapon,value)=>playerWeaponStats[weapon].armorEffect=value,
  armorExponent:(weapon,value)=>playerWeaponStats[weapon].armorExponent=value
};
const tuningWeapons=['sword','crossbow','hammer','staff'];
const tuningStats=['damage','interval','range','stand','manaCost','surgeGeneration','surgeCost','surgeMultiplier','armorEffect','armorExponent'];
const tuningStorageKey='evrend-tuning-presets-v1';
const tuningActiveKey='evrend-tuning-active-preset-v1';
function readTuningValues(){
  const values={};
  for(const weapon of tuningWeapons){
    values[weapon]={};
    for(const stat of tuningStats){
      const value=stat==='range'?weaponRanges[weapon]:
        stat==='stand'?attackStandDurations[weapon]:
        stat==='surgeCost'?surgeAttackCosts[weapon]:
        stat==='surgeMultiplier'?surgeAttackMultipliers[weapon]:
        playerWeaponStats[weapon][stat];
      if(value!==undefined) values[weapon][stat]=value;
    }
  }
  return values;
}
function applyTuningValues(values){
  for(const weapon of tuningWeapons){
    if(!values?.[weapon]) continue;
    for(const stat of tuningStats){
      const value=values[weapon][stat];
      if(value===undefined) continue;
      if(!Number.isFinite(value)||value<0) throw new Error('Invalid '+weapon+'.'+stat+' value');
      if(stat==='armorEffect'&&value>1) throw new Error('Armor scaling must be between 0 and 1');
      if(stat==='armorExponent'&&value===0) throw new Error('Armor exponent must be greater than 0');
      if(stat==='interval'&&value===0) throw new Error('Attack interval must be greater than 0');
      if(stat==='manaCost'&&playerWeaponStats[weapon].manaCost===undefined) continue;
      tuningBindings[stat]?.(weapon,value);
    }
  }
}
const bakedTuningDefaults=readTuningValues();
let tuningPresets={Default:bakedTuningDefaults};
try{
  const saved=JSON.parse(localStorage.getItem(tuningStorageKey)||'{}');
  if(saved&&typeof saved==='object'&&saved.presets&&typeof saved.presets==='object'){
    for(const [name,values] of Object.entries(saved.presets)){
      if(name!=='Default'&&values&&typeof values==='object') tuningPresets[name]=values;
    }
  }
}catch(error){console.warn('Could not read saved tuning presets.',error);}
let activeTuningPreset=localStorage.getItem(tuningActiveKey)||'Default';
if(!tuningPresets[activeTuningPreset]) activeTuningPreset='Default';
let tuningDirty=false;
const tuningSelect=document.getElementById('tuning-preset-select');
const tuningStatus=document.getElementById('tuning-status');
const tuningSaveButton=document.getElementById('tuning-save');
const tuningInputs=[...document.querySelectorAll('[data-tuning-stat]')];
function persistTuningPresets(){
  try{
    localStorage.setItem(tuningStorageKey,JSON.stringify({presets:tuningPresets}));
    localStorage.setItem(tuningActiveKey,activeTuningPreset);
  }catch(error){setTuningStatus('Could not save to browser storage.');}
}
function setTuningStatus(message){
  tuningStatus.textContent=message;
}
function refreshTuningUI(){
  const values=readTuningValues();
  tuningInputs.forEach(input=>{
    const value=values[input.dataset.weapon]?.[input.dataset.tuningStat];
    if(value!==undefined) input.value=value;
  });
  tuningSelect.innerHTML='';
  Object.keys(tuningPresets).forEach(name=>{
    const option=document.createElement('option');
    option.value=name;option.textContent=name;
    tuningSelect.append(option);
  });
  tuningSelect.value=activeTuningPreset;
  tuningSaveButton.disabled=activeTuningPreset==='Default';
  tuningSaveButton.textContent=activeTuningPreset==='Default'?'Save (use Save As)':'Save';
  tuningStatus.textContent=tuningDirty?'UNSAVED CHANGES':activeTuningPreset+' · SAVED';
}
function updateTuningDirtyState(){
  tuningDirty=JSON.stringify(readTuningValues())!==JSON.stringify(tuningPresets[activeTuningPreset]);
  refreshTuningUI();
}
function loadTuningPreset(name){
  if(!tuningPresets[name]) return;
  applyTuningValues(tuningPresets[name]);
  activeTuningPreset=name;
  tuningDirty=false;
  persistTuningPresets();
  refreshTuningUI();
}
tuningInputs.forEach(input=>{
  input.addEventListener('change',()=>{
    const weapon=input.dataset.weapon,stat=input.dataset.tuningStat,value=Number(input.value);
    const current=readTuningValues()[weapon]?.[stat];
    if(!Number.isFinite(value)||value<0||(stat==='armorEffect'&&value>1)||(stat==='armorExponent'&&value===0)||(stat==='interval'&&value===0)||current===undefined){
      input.value=current??'';setTuningStatus('Invalid value.');return;
    }
    tuningBindings[stat]?.(weapon,value);
    updateTuningDirtyState();
  });
});
tuningSelect.addEventListener('change',()=>loadTuningPreset(tuningSelect.value));
tuningSaveButton.addEventListener('click',()=>{
  if(activeTuningPreset==='Default') return;
  tuningPresets[activeTuningPreset]=readTuningValues();
  tuningDirty=false;persistTuningPresets();refreshTuningUI();
});
document.getElementById('tuning-save-as').addEventListener('click',()=>{
  const name=prompt('Name this preset:');
  if(!name||!name.trim()) return;
  const cleanName=name.trim();
  if(cleanName==='Default'){setTuningStatus('Default is protected. Choose another name.');return;}
  tuningPresets[cleanName]=readTuningValues();
  activeTuningPreset=cleanName;tuningDirty=false;
  persistTuningPresets();refreshTuningUI();
});
document.getElementById('tuning-reset').addEventListener('click',()=>{
  loadTuningPreset(activeTuningPreset);
  setTuningStatus('Restored '+activeTuningPreset+'.');
});
document.getElementById('tuning-copy-values').addEventListener('click',async()=>{
  const payload={project:'Evrend',type:'weapon-tuning-values',version:1,values:readTuningValues()};
  const text=JSON.stringify(payload,null,2);
  try{
    await navigator.clipboard.writeText(text);
    setTuningStatus('Values copied. Paste the JSON into ChatGPT.');
  }catch(error){
    const area=document.createElement('textarea');
    area.value=text;area.style.position='fixed';area.style.opacity='0';
    document.body.append(area);area.select();
    const copied=document.execCommand('copy');area.remove();
    setTuningStatus(copied?'Values copied. Paste the JSON into ChatGPT.':'Clipboard unavailable. Use Export instead.');
  }
});
document.getElementById('tuning-export').addEventListener('click',()=>{
  const payload={project:'Evrend',type:'weapon-tuning-presets',version:1,activePreset,presets:tuningPresets};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='evrend-tuning-presets.json';link.click();URL.revokeObjectURL(url);
});
const tuningImportInput=document.getElementById('tuning-import-file');
document.getElementById('tuning-import').addEventListener('click',()=>tuningImportInput.click());
tuningImportInput.addEventListener('change',async()=>{
  const file=tuningImportInput.files?.[0];if(!file)return;
  try{
    const imported=JSON.parse(await file.text());
    const incoming=imported.presets||{'Imported':imported.values};
    if(!incoming||typeof incoming!=='object') throw new Error('Unrecognized preset file.');
    let count=0;
    for(const [name,values] of Object.entries(incoming)){
      if(name==='Default'||!values||typeof values!=='object') continue;
      const validated=JSON.parse(JSON.stringify(bakedTuningDefaults));
      for(const weapon of tuningWeapons){
        for(const [stat,value] of Object.entries(values[weapon]||{})){
          if(!tuningStats.includes(stat)) continue;
          if(!Number.isFinite(value)||value<0||(stat==='armorEffect'&&value>1)) throw new Error('Invalid '+weapon+'.'+stat);
          if(stat==='manaCost'&&playerWeaponStats[weapon].manaCost===undefined) continue;
          validated[weapon][stat]=value;
        }
      }
      tuningPresets[name]=validated;count++;
    }
    if(!count) throw new Error('No importable presets found.');
    activeTuningPreset=imported.activePreset&&tuningPresets[imported.activePreset]?imported.activePreset:Object.keys(incoming).find(name=>name!=='Default'&&tuningPresets[name])||'Default';
    loadTuningPreset(activeTuningPreset);setTuningStatus('Imported '+count+' preset(s).');
  }catch(error){setTuningStatus('Import failed: '+error.message);}
  tuningImportInput.value='';
});
refreshTuningUI();

const devToolsSection = document.getElementById('debug-tools');
const devToolsToggle = document.getElementById('dev-tools-toggle');
const devToolsBody = devToolsSection.querySelector('.dev-tools-body');
devToolsToggle.addEventListener('click', () => {
  const expanded = devToolsToggle.getAttribute('aria-expanded') !== 'true';
  devToolsToggle.setAttribute('aria-expanded', String(expanded));
  devToolsSection.classList.toggle('collapsed', !expanded);
  devToolsBody.hidden = !expanded;
});
