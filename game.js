const menu=document.getElementById('menu');
const arsenal=document.getElementById('arsenal');
const game=document.getElementById('game');
const renderHost=document.getElementById('renderHost');

const botCount=document.getElementById('botCount');
const mapSelect=document.getElementById('mapSelect');
const quality=document.getElementById('quality');
const blueScoreEl=document.getElementById('blueScore');
const redScoreEl=document.getElementById('redScore');
const statusEl=document.getElementById('status');

let scene,camera,renderer,clock,raycaster;
let currentMap='forest';
let vehicles=[];
let activeVehicle=null;
let tankInterior=null;
let heliInterior=null;
let heliCameraKick=0;
let heliMGKick=0;
let heliUpHeld=false,heliDownHeld=false;
let botRaycaster=null;
let running=false,animId=0;
let bots=[],obstacles=[],trees=[],casings=[];
let bulletBlockers=[];
let reloadTilt=0;
let blueScore=0,redScore=0;
let weapon=null,muzzleFlash=null,recoil=0;
let isAiming=false;
let aimBlend=0;
let reloadAnim=0;
let reloadPhase=0;
let magMesh=null;
let leftHand=null,rightHand=null;
let leftForearm=null,rightForearm=null;
let reloadMagGhost=null;
let weaponBobTime=0;
let tankCameraKick=0;
let tankMGKick=0;
let tankWeaponMode='cannon';
let playerWeaponMode='rifle';
let flags={blue:null,red:null};
let ctf={blueCaptures:0,redCaptures:0};

const keys={};
const joystickMove={x:0,y:0};
let yaw=0,pitch=0;
let touchingLook=false,lastTouchX=0,lastTouchY=0;

const player={
  hp:100,
  ammo:30,
  reload:0,
  shootCd:0,
  team:'blue',
  speed:7.8,
  vy:0,
  onGround:true,
  crouched:false,
  standingHeight:1.7,
  crouchHeight:1.08
};

document.getElementById('arsenalBtn').onclick=()=>{
  menu.classList.add('hidden');
  arsenal.classList.remove('hidden');
};

document.getElementById('backBtn').onclick=()=>{
  arsenal.classList.add('hidden');
  menu.classList.remove('hidden');
};

document.getElementById('playBtn').onclick=()=>{
  currentMap=mapSelect ? mapSelect.value : 'forest';
  startGame(parseInt(botCount.value,10));
};

function startGame(n){
  if(typeof THREE==='undefined'){
    alert('No se pudo cargar el motor 3D. Revisa la conexión a internet.');
    return;
  }

  menu.classList.add('hidden');
  arsenal.classList.add('hidden');
  game.classList.remove('hidden');

  stopRendererOnly();

  running=true;
  blueScore=0;
  redScore=0;
  bots=[];
  obstacles=[];
  trees=[];
  casings=[];
  bulletBlockers=[];
  vehicles=[];
  flags={blue:null,red:null}; ctf={blueCaptures:0,redCaptures:0};
  activeVehicle=null;
  yaw=0;
  pitch=0;
  recoil=0;
  Object.assign(player,{hp:100,ammo:30,reload:0,shootCd:0,vy:0,onGround:true,crouched:false});

  initThree();
  if(currentMap==='mountain') buildMountainBase();
  else buildMap();
  buildWeapon();
  spawnBots(n);

  clock=new THREE.Clock();
  animate();
}

function initThree(){
  scene=new THREE.Scene();
  scene.background=new THREE.Color(0xa7cde1);
  scene.fog=new THREE.Fog(0xa7cde1,currentMap==='mountain'?150:60,currentMap==='mountain'?360:135);

  camera=new THREE.PerspectiveCamera(72,innerWidth/innerHeight,0.08,currentMap==='mountain'?520:170);
  camera.position.set(currentMap==='mountain'?-125:-28,mapHeight(currentMap==='mountain'?-125:-28,0)+1.7,0);
  scene.add(camera);

  const q=quality.value;
  renderer=new THREE.WebGLRenderer({
    antialias:q!=='low',
    powerPreference:'high-performance'
  });

  renderer.setSize(innerWidth,innerHeight,false);

  const pxRatio=
    q==='low' ? 1 :
    q==='medium' ? Math.min(devicePixelRatio,1.25) :
    Math.min(devicePixelRatio,1.5);

  renderer.setPixelRatio(pxRatio);
  renderer.outputEncoding=THREE.sRGBEncoding;
  renderer.shadowMap.enabled=quality.value!=='low';
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.05;

  renderHost.innerHTML='';
  renderHost.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xeaf6ff,0x3d5139,1.95));

  const sun=new THREE.DirectionalLight(0xfff0d6,1.6);
  sun.position.set(24,38,18);
  sun.castShadow=quality.value!=='low';
  const shadowRes=quality.value==='high'?1536:1024;
  sun.shadow.mapSize.set(shadowRes,shadowRes);
  sun.shadow.camera.left=-45;
  sun.shadow.camera.right=45;
  sun.shadow.camera.top=35;
  sun.shadow.camera.bottom=-35;
  scene.add(sun);

  raycaster=new THREE.Raycaster();
  botRaycaster=new THREE.Raycaster();

  const sunDisc=new THREE.Mesh(
    new THREE.SphereGeometry(2.2,16,10),
    new THREE.MeshBasicMaterial({color:0xffe8a8})
  );
  sunDisc.position.set(42,30,-70);
  scene.add(sunDisc);

}

function stopRendererOnly(){
  cancelAnimationFrame(animId);
  if(renderer){
    renderer.dispose();
    renderer.domElement.remove();
    renderer=null;
  }
}

function terrainHeight(x,z){
  // Multiple layers of gentle hills for a more natural battlefield.
  const broad=Math.sin(x*0.055)*1.8 + Math.cos(z*0.060)*1.5;
  const medium=Math.sin((x+z)*0.095)*0.85 + Math.cos((x-z)*0.075)*0.65;
  const detail=Math.sin(x*0.18)*0.22 + Math.cos(z*0.16)*0.20;

  // Flatter spawn zones.
  const leftSpawn=Math.exp(-((x+30)*(x+30)+z*z)/100);
  const rightSpawn=Math.exp(-((x-30)*(x-30)+z*z)/100);
  const flatten=Math.max(leftSpawn,rightSpawn);

  // Slightly flatter central lane.
  const centerLane=Math.exp(-(x*x)/140)*0.35;

  return (broad+medium+detail)*(1-flatten*0.80)*(1-centerLane*0.45);
}

function buildMap(){
  // Higher subdivision terrain for smoother hills.
  const geo=new THREE.PlaneGeometry(96,64,64,44);
  const pos=geo.attributes.position;

  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i);
    const localY=pos.getY(i);
    const worldZ=-localY;
    pos.setZ(i,terrainHeight(x,worldZ));
  }

  pos.needsUpdate=true;
  geo.computeVertexNormals();

  const grassMat=new THREE.MeshLambertMaterial({
    color:0x557a3d,
    side:THREE.DoubleSide
  });

  const ground=new THREE.Mesh(geo,grassMat);
  ground.rotation.x=-Math.PI/2;
  ground.receiveShadow=quality.value!=='low';
  scene.add(ground);
  bulletBlockers.push(ground);

  // Dirt roads
  const pathMat=new THREE.MeshLambertMaterial({color:0x957b55});
  addPath(0,0,5.5,60,pathMat);
  addPath(-18,-10,28,4.5,pathMat);
  addPath(18,11,28,4.5,pathMat);
  addPath(-2,-20,32,3.5,pathMat);

  // Concrete cover
  const wallMat=new THREE.MeshLambertMaterial({color:0x646b70});
  [
    [0,-10,4,3,11],
    [1,11,4,3,10],
    [-11,1,5,3,4],
    [11,-1,5,3,4],
    [-22,-13,7,3,3],
    [22,13,7,3,3],
    [-25,8,5,3,3],
    [25,-8,5,3,3]
  ].forEach(s=>addBoxObstacle(s[0],s[1],s[2],s[3],s[4],wallMat));

  // Wooden crates and low cover
  const crateMat=new THREE.MeshLambertMaterial({color:0x765a38});
  [
    [-7,-17,2.4,2.3,2.4],
    [8,16,2.4,2.3,2.4],
    [-17,9,2.8,2.0,2.5],
    [18,-9,2.8,2.0,2.5],
    [-5,18,2.5,1.7,2.5],
    [6,-19,2.5,1.7,2.5]
  ].forEach(s=>addBoxObstacle(s[0],s[1],s[2],s[3],s[4],crateMat));

  // Sandbag-style low barricades
  const sandMat=new THREE.MeshLambertMaterial({color:0x8b8064});
  [
    [-14,-5,5,1.0,1.4],
    [14,5,5,1.0,1.4],
    [-27,-3,4,1.0,1.4],
    [27,3,4,1.0,1.4]
  ].forEach(s=>addBoxObstacle(s[0],s[1],s[2],s[3],s[4],sandMat));

  addTrees();
  addRocks();
  addTinyRocks();
  addGrassPatches();
  addExtraShrubs();
}
function addExtraShrubs(){
  const extra=[
    [-35,-15],[-33,18],[-24,5],[-20,-20],[-12,21],[-8,-18],
    [8,19],[12,-21],[20,20],[24,-5],[33,-18],[35,15],
    [-3,14],[4,-14],[16,4],[-16,-4]
  ];
  extra.forEach((p,i)=>addShrub(p[0],p[1],0.70+(i%4)*0.10));
}


function addShrub(x,z,scale=1){
  const mat=new THREE.MeshLambertMaterial({color:0x3d6d35});
  const bush=new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.55*scale,0),
    mat
  );
  bush.scale.set(1.2,0.75,1.0);
  bush.position.set(x,terrainHeight(x,z)+0.35*scale,z);
  bush.castShadow=quality.value!=='low';
  scene.add(bush);
}

function addGrassPatches(){
  const positions=[
    [-33,-6],[-28,14],[-20,20],[-14,-13],[-9,9],
    [8,-10],[15,16],[21,-15],[29,7],[34,-11],
    [-4,22],[4,-22],[18,5],[-18,-4],[26,20]
  ];

  positions.forEach((p,i)=>addShrub(p[0],p[1],0.8+(i%4)*0.12));
}


function mapHeight(x,z){
  if(currentMap!=='mountain') return terrainHeight(x,z);
  const rolling=Math.sin(x*.011)*3.2 + Math.cos(z*.013)*2.7 + Math.sin((x+z)*.008)*1.8;
  const ridgeL=Math.exp(-((x+205)*(x+205))/2400)*28;
  const ridgeR=Math.exp(-((x-205)*(x-205))/2400)*30;
  const ridgeN=Math.exp(-((z+145)*(z+145))/1900)*24;
  const ridgeS=Math.exp(-((z-145)*(z-145))/1900)*22;
  const peaks=18*Math.exp(-(((x+120)*(x+120))/1200+((z-100)*(z-100))/900))
             +20*Math.exp(-(((x-115)*(x-115))/1100+((z+95)*(z+95))/850));
  const basin=Math.exp(-(x*x+z*z)/22000)*2.4;
  return Math.max(0, rolling+ridgeL+ridgeR+ridgeN+ridgeS+peaks-basin);
}

function buildMountainBase(){
  const geo=new THREE.PlaneGeometry(520,360,110,76);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), z=-p.getY(i);
    p.setZ(i,mapHeight(x,z));
  }
  p.needsUpdate=true; geo.computeVertexNormals();
  const ground=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({color:0x4f6e43}));
  ground.rotation.x=-Math.PI/2; ground.receiveShadow=quality.value!=='low'; scene.add(ground); bulletBlockers.push(ground);

  const roadMat=new THREE.MeshLambertMaterial({color:0x776b58});
  const addMountainPath=(x,z,w,d)=>{ const g=new THREE.PlaneGeometry(w,d); const m=new THREE.Mesh(g,roadMat); m.rotation.x=-Math.PI/2; m.position.set(x,mapHeight(x,z)+.04,z); scene.add(m); };
  addMountainPath(0,0,8,310); addMountainPath(-105,-55,150,7); addMountainPath(105,55,150,7);

  const mountainMat=new THREE.MeshLambertMaterial({color:0x5d625c});
  [[-238,-132,34,72],[238,-125,38,82],[-235,130,35,76],[236,132,40,86],[-125,-168,32,70],[125,168,36,78],[-175,30,28,62],[178,-20,30,68]]
    .forEach(([x,z,r,h])=>{ const m=new THREE.Mesh(new THREE.ConeGeometry(r,h,14),mountainMat); m.position.set(x,mapHeight(x,z)+h/2-3,z); m.castShadow=quality.value!=='low'; m.receiveShadow=quality.value!=='low'; scene.add(m); bulletBlockers.push(m); obstacles.push({type:'circle',x,z,r:r*.72}); });

  const wallMat=new THREE.MeshLambertMaterial({color:0xa89f8c});
  const roofMat=new THREE.MeshLambertMaterial({color:0x5e4a3d});
  const buildings=[[-160,-60],[-130,45],[-90,-72],[-45,54],[0,-65],[42,62],[90,-48],[132,40],[164,-55],[-24,8],[26,-8]];
  buildings.forEach(([x,z],i)=>{ const w=9+(i%3)*2,d=8+(i%2)*2,h=5+(i%3)*.7; const house=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),wallMat); house.position.set(x,mapHeight(x,z)+h/2,z); scene.add(house); bulletBlockers.push(house); obstacles.push({type:'box',mesh:house,x,z,w,d}); const roof=new THREE.Mesh(new THREE.ConeGeometry(Math.max(w,d)*.72,2.4,4),roofMat); roof.rotation.y=Math.PI/4; roof.position.set(x,mapHeight(x,z)+h+1.1,z); scene.add(roof); bulletBlockers.push(roof); });

  const hangarMat=new THREE.MeshLambertMaterial({color:0x66706b});
  [[-205,92],[-205,120],[205,-92],[205,-120]].forEach(([x,z])=>{ const h=new THREE.Mesh(new THREE.BoxGeometry(22,7,15),hangarMat); h.position.set(x,mapHeight(x,z)+3.5,z); scene.add(h); bulletBlockers.push(h); obstacles.push({type:'box',mesh:h,x,z,w:22,d:15}); });

  const treeCount=quality.value==='low'?90:(quality.value==='medium'?150:220);
  for(let i=0;i<treeCount;i++){ const x=-248+Math.random()*496,z=-168+Math.random()*336; if(Math.abs(x)<175&&Math.abs(z)<85&&Math.random()<.74) continue; const sc=.9+Math.random()*.9; const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.22*sc,.32*sc,3*sc,7),new THREE.MeshLambertMaterial({color:0x5b402b})); const crown=new THREE.Mesh(new THREE.ConeGeometry(1.5*sc,3.6*sc,8),new THREE.MeshLambertMaterial({color:0x2e5a34})); const g=new THREE.Group(); trunk.position.y=1.5*sc;crown.position.y=3.9*sc;g.add(trunk,crown);g.position.set(x,mapHeight(x,z),z);scene.add(g);bulletBlockers.push(trunk);obstacles.push({type:'circle',x,z,r:.58*sc}); }

  addMountainGrass();
  createFlag(-220,0,'blue'); createFlag(220,0,'red');

  [[-190,-35],[-185,25],[-150,75],[-120,-85],[190,35],[185,-25],[150,-75],[120,85]].forEach(([x,z],i)=>createTank(x,z,i<4?'blue':'red'));
  [[-205,102],[-205,130],[-165,-115],[205,-102],[205,-130],[165,115]].forEach(([x,z],i)=>createHelicopter(x,z,1.15,i<3?'blue':'red'));
}

function createFlag(x,z,team){
  const g=new THREE.Group(); const pole=new THREE.Mesh(new THREE.CylinderGeometry(.08,.08,5,8),new THREE.MeshLambertMaterial({color:0x555555})); pole.position.y=2.5; g.add(pole); const cloth=new THREE.Mesh(new THREE.PlaneGeometry(2.3,1.25),new THREE.MeshLambertMaterial({color:team==='blue'?0x2e72ff:0xe43c35,side:THREE.DoubleSide})); cloth.position.set(1.15,4.25,0); g.add(cloth); const base=new THREE.Mesh(new THREE.CylinderGeometry(4.2,4.2,.18,24),new THREE.MeshLambertMaterial({color:team==='blue'?0x244a88:0x8a2c28,transparent:true,opacity:.6})); base.position.y=.09; g.add(base); g.position.set(x,mapHeight(x,z),z); scene.add(g); flags[team]={team,mesh:g,home:new THREE.Vector3(x,mapHeight(x,z),z)};
}


function addMountainGrass(){
  const count=quality.value==='low'?180:(quality.value==='medium'?360:620);
  const mat=new THREE.MeshLambertMaterial({color:0x3f6e36,side:THREE.DoubleSide});
  const geo=new THREE.PlaneGeometry(.12,.65);
  for(let i=0;i<count;i++){
    const x=-248+Math.random()*496;
    const z=-168+Math.random()*336;
    if(Math.abs(x)<10 && Math.abs(z)<8 && Math.random()<.75) continue;
    const g=new THREE.Group();
    const a=new THREE.Mesh(geo,mat);
    const b=new THREE.Mesh(geo,mat);
    a.position.y=.33; b.position.y=.33;
    a.rotation.y=Math.random()*Math.PI;
    b.rotation.y=a.rotation.y+Math.PI/2;
    const sc=.65+Math.random()*.95;
    g.scale.set(sc,sc,sc);
    g.add(a,b);
    g.position.set(x,mapHeight(x,z)+.01,z);
    g.rotation.y=Math.random()*Math.PI;
    scene.add(g);
  }
}

function createTank(x,z,team){
  const g=new THREE.Group();
  const armor=new THREE.MeshLambertMaterial({color:0x45503e});
  const armor2=new THREE.MeshLambertMaterial({color:0x5d674e});
  const armorDark=new THREE.MeshLambertMaterial({color:0x30372f});
  const dark=new THREE.MeshLambertMaterial({color:0x111512});
  const steel=new THREE.MeshLambertMaterial({color:0x262c28});
  const rubber=new THREE.MeshLambertMaterial({color:0x0b0d0c});
  const glass=new THREE.MeshPhongMaterial({color:0x7d9286,shininess:90});

  // Chasis inferior y blindaje inclinado.
  const lower=new THREE.Mesh(new THREE.BoxGeometry(5.9,.76,3.5),dark);
  lower.position.y=.62; g.add(lower);
  const body=new THREE.Mesh(new THREE.BoxGeometry(5.25,1.02,3.08),armor);
  body.position.y=1.27; g.add(body);
  const glacis=new THREE.Mesh(new THREE.BoxGeometry(4.85,.54,1.05),armor2);
  glacis.position.set(0,1.55,-1.38); glacis.rotation.x=-.30; g.add(glacis);
  const rearPlate=new THREE.Mesh(new THREE.BoxGeometry(4.9,.8,.28),armorDark);
  rearPlate.position.set(0,1.28,1.58); g.add(rearPlate);

  // Orugas, ruedas, tensores y faldones laterales.
  for(const side of [-1,1]){
    const track=new THREE.Mesh(new THREE.BoxGeometry(.62,.82,4.9),rubber);
    track.position.set(side*2.58,.61,0); g.add(track);
    const skirt=new THREE.Mesh(new THREE.BoxGeometry(.18,.70,4.62),armorDark);
    skirt.position.set(side*2.89,1.08,0); g.add(skirt);
    for(let i=0;i<6;i++){
      const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.39,.39,.64,14),steel);
      wheel.rotation.z=Math.PI/2;
      wheel.position.set(side*2.59,.63,-1.95+i*.78); g.add(wheel);
      const hub=new THREE.Mesh(new THREE.CylinderGeometry(.14,.14,.67,12),armor2);
      hub.rotation.z=Math.PI/2; hub.position.copy(wheel.position); g.add(hub);
    }
    for(let i=0;i<12;i++){
      const plate=new THREE.Mesh(new THREE.BoxGeometry(.66,.10,.34),steel);
      plate.position.set(side*2.59,.17,-2.16+i*.39); g.add(plate);
      const topPlate=plate.clone(); topPlate.position.y=1.05; g.add(topPlate);
    }
  }

  // Faros, rejillas y detalles del casco.
  for(const side of [-1,1]){
    const light=new THREE.Mesh(new THREE.CylinderGeometry(.17,.17,.14,10),glass);
    light.rotation.x=Math.PI/2; light.position.set(side*1.75,1.63,-1.74); g.add(light);
  }
  for(let i=0;i<5;i++){
    const vent=new THREE.Mesh(new THREE.BoxGeometry(.45,.06,.8),steel);
    vent.position.set(-1.1+i*.55,1.82,.82); g.add(vent);
  }

  const turret=new THREE.Group(); turret.position.y=2.04; g.add(turret);
  const ring=new THREE.Mesh(new THREE.CylinderGeometry(1.48,1.56,.34,18),dark); turret.add(ring);
  const top=new THREE.Mesh(new THREE.CylinderGeometry(1.18,1.52,.84,16),armor2);
  top.position.y=.42; turret.add(top);
  const turretFront=new THREE.Mesh(new THREE.BoxGeometry(2.1,.72,.85),armor);
  turretFront.position.set(0,.42,-1.04); turretFront.rotation.x=-.08; turret.add(turretFront);
  const mantlet=new THREE.Mesh(new THREE.BoxGeometry(1.12,.78,.40),dark);
  mantlet.position.set(0,.40,-1.48); turret.add(mantlet);
  const cannon=new THREE.Mesh(new THREE.CylinderGeometry(.135,.19,5.6,12),steel);
  cannon.rotation.x=Math.PI/2; cannon.position.set(0,.40,-4.02); turret.add(cannon);
  cannon.userData.baseZ=cannon.position.z;
  const muzzle=new THREE.Mesh(new THREE.CylinderGeometry(.20,.20,.55,12),dark);
  muzzle.rotation.x=Math.PI/2; muzzle.position.set(0,.40,-6.72); turret.add(muzzle);
  muzzle.userData.baseZ=muzzle.position.z;

  const hatch=new THREE.Mesh(new THREE.CylinderGeometry(.49,.49,.14,14),dark);
  hatch.position.set(.48,.92,.08); turret.add(hatch);
  const optic=new THREE.Mesh(new THREE.BoxGeometry(.34,.28,.42),glass);
  optic.position.set(-.52,.92,-.50); turret.add(optic);

  // Ametralladora de torreta visible.
  const mgMount=new THREE.Group(); mgMount.position.set(.78,1.0,-.15); turret.add(mgMount);
  const mgBody=new THREE.Mesh(new THREE.BoxGeometry(.22,.22,.72),dark); mgMount.add(mgBody);
  const mgBarrel=new THREE.Mesh(new THREE.CylinderGeometry(.035,.045,1.65,8),steel);
  mgBarrel.rotation.x=Math.PI/2; mgBarrel.position.z=-1.08; mgMount.add(mgBarrel);

  const antenna=new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,1.7,6),dark);
  antenna.position.set(-.78,1.48,.48); turret.add(antenna);

  g.traverse(o=>{if(o.isMesh){o.castShadow=quality.value!=='low';o.receiveShadow=quality.value!=='low';}});
  g.position.set(x,mapHeight(x,z),z);
  scene.add(g);
  vehicles.push({type:'tank',mesh:g,turret,cannon,muzzle,mgMount,team,occupiedBy:null,speed:8,turn:1.3,cooldown:0,hp:320,maxHp:320,radius:3.2});
}

function createHelicopter(x,z,altitude,team){
  const g=new THREE.Group();
  const mat=new THREE.MeshLambertMaterial({color:0x3f4b43});
  const mat2=new THREE.MeshLambertMaterial({color:0x566257});
  const dark=new THREE.MeshLambertMaterial({color:0x171b18});
  const glass=new THREE.MeshPhongMaterial({color:0x6e8c91,transparent:true,opacity:.58,shininess:100});
  const steel=new THREE.MeshLambertMaterial({color:0x303633});

  const body=new THREE.Mesh(new THREE.SphereGeometry(1.45,14,10),mat); body.scale.set(1.55,.82,1.8); body.position.set(0,.15,-.55); g.add(body);
  const cockpit=new THREE.Mesh(new THREE.SphereGeometry(1.12,14,9),glass); cockpit.scale.set(1.18,.72,1.10); cockpit.position.set(0,.28,-1.75); g.add(cockpit);
  const tail=new THREE.Mesh(new THREE.BoxGeometry(.52,.58,5.8),mat2); tail.position.set(0,.25,3.4); tail.rotation.x=-.05; g.add(tail);
  const tailFin=new THREE.Mesh(new THREE.BoxGeometry(.16,1.8,1.25),mat); tailFin.position.set(0,1.05,6.0); tailFin.rotation.x=-.22; g.add(tailFin);

  // Tren de aterrizaje para que repose visualmente sobre el suelo.
  for(const side of [-1,1]){
    const skid=new THREE.Mesh(new THREE.CylinderGeometry(.08,.08,4.4,8),steel); skid.rotation.x=Math.PI/2; skid.position.set(side*1.18,-1.0,.15); g.add(skid);
    for(const zz of [-1.15,1.05]){ const strut=new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,1.05,7),steel); strut.position.set(side*.88,-.55,zz); strut.rotation.z=side*.28; g.add(strut); }
  }

  const rotor=new THREE.Group(); rotor.position.y=1.55; g.add(rotor);
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(.18,.22,.35,10),steel); rotor.add(hub);
  for(let i=0;i<4;i++){ const blade=new THREE.Mesh(new THREE.BoxGeometry(8.7,.055,.18),dark); blade.position.x=4.35; blade.rotation.y=i*Math.PI/2; rotor.add(blade); }
  const tailRotor=new THREE.Group(); tailRotor.position.set(.34,.75,6.08); tailRotor.rotation.z=Math.PI/2; g.add(tailRotor);
  const tr1=new THREE.Mesh(new THREE.BoxGeometry(2.2,.06,.12),dark); tailRotor.add(tr1); const tr2=tr1.clone(); tr2.rotation.y=Math.PI/2; tailRotor.add(tr2);

  // Pilones y cohetes.
  for(const side of [-1,1]){
    const pylon=new THREE.Mesh(new THREE.BoxGeometry(2.1,.16,.42),steel); pylon.position.set(side*1.8,-.12,-.25); g.add(pylon);
    for(let k=0;k<3;k++){ const rocket=new THREE.Mesh(new THREE.CylinderGeometry(.09,.11,1.45,8),dark); rocket.rotation.x=Math.PI/2; rocket.position.set(side*(1.45+k*.32),-.35,-.9); g.add(rocket); }
  }
  const gun=new THREE.Mesh(new THREE.CylinderGeometry(.065,.085,1.8,8),dark); gun.rotation.x=Math.PI/2; gun.position.set(.62,-.48,-2.55); g.add(gun);

  g.traverse(o=>{if(o.isMesh){o.castShadow=quality.value!=='low';o.receiveShadow=quality.value!=='low';}});
  g.position.set(x,mapHeight(x,z)+altitude,z);
  scene.add(g);
  vehicles.push({type:'heli',mesh:g,rotor,tailRotor,team,occupiedBy:null,speed:22,turn:1.45,altitude,cooldown:0,hp:240,maxHp:240,radius:3.0});
}


function nearestFreeVehicle(maxDist=7){
  let best=null,dist=maxDist;
  for(const v of vehicles){
    if(v.occupiedBy) continue;
    const d=v.mesh.position.distanceTo(camera.position);
    if(d<dist){best=v;dist=d;}
  }
  return best;
}

function setTankInterior(show){
  if(show && !tankInterior){
    tankInterior=new THREE.Group();
    const metal=new THREE.MeshBasicMaterial({color:0x171b17,depthTest:false});
    const panelMat=new THREE.MeshBasicMaterial({color:0x252b24,depthTest:false});
    const glassMat=new THREE.MeshBasicMaterial({color:0x354038,transparent:true,opacity:.38,depthTest:false});

    // Vista frontal de artillero: el centro queda abierto para ver el campo de batalla.
    // Solo se ven bordes del visor y un panel bajo, parecido a una óptica de tanque moderna.
    const top=new THREE.Mesh(new THREE.BoxGeometry(3.0,.16,.22),metal); top.position.set(0,1.12,-.88); tankInterior.add(top);
    const left=new THREE.Mesh(new THREE.BoxGeometry(.18,1.75,.22),metal); left.position.set(-1.45,.18,-.88); tankInterior.add(left);
    const right=left.clone(); right.position.x=1.45; tankInterior.add(right);
    const panel=new THREE.Mesh(new THREE.BoxGeometry(3.0,.46,.28),panelMat); panel.position.set(0,-.98,-.86); tankInterior.add(panel);

    // Ventana/óptica frontal sutil, sin bloquear la visión.
    const glass=new THREE.Mesh(new THREE.PlaneGeometry(2.35,1.42),glassMat); glass.position.set(0,.12,-.92); tankInterior.add(glass);
    const sight=new THREE.Mesh(new THREE.RingGeometry(.075,.095,24),new THREE.MeshBasicMaterial({color:0xd4ddd0,depthTest:false}));
    sight.position.set(0,.02,-.78); tankInterior.add(sight);

    tankInterior.renderOrder=999;
    camera.add(tankInterior);
  }
  if(tankInterior) tankInterior.visible=!!show;
}

function setHeliInterior(show){
  if(show && !heliInterior){
    heliInterior=new THREE.Group();
    const frame=new THREE.MeshBasicMaterial({color:0x101412,depthTest:false});
    const panelMat=new THREE.MeshBasicMaterial({color:0x202823,depthTest:false});
    const glassMat=new THREE.MeshBasicMaterial({color:0x476468,transparent:true,opacity:.14,depthTest:false});
    const top=new THREE.Mesh(new THREE.BoxGeometry(3.2,.12,.16),frame); top.position.set(0,1.10,-.90); heliInterior.add(top);
    const left=new THREE.Mesh(new THREE.BoxGeometry(.14,1.85,.18),frame); left.position.set(-1.5,.18,-.90); heliInterior.add(left);
    const right=left.clone(); right.position.x=1.5; heliInterior.add(right);
    const panel=new THREE.Mesh(new THREE.BoxGeometry(3.1,.52,.28),panelMat); panel.position.set(0,-.96,-.84); heliInterior.add(panel);
    const glass=new THREE.Mesh(new THREE.PlaneGeometry(2.65,1.45),glassMat); glass.position.set(0,.14,-.94); heliInterior.add(glass);
    heliInterior.renderOrder=999; camera.add(heliInterior);
  }
  if(heliInterior) heliInterior.visible=!!show;
}

function updateVehicleUI(){
  const inTank=!!(activeVehicle && activeVehicle.type==='tank');
  const inHeli=!!(activeVehicle && activeVehicle.type==='heli');
  const inVehicle=inTank||inHeli;
  const ids=['crouchBtn','jumpBtn','aimBtn','fireBtn','vehicleBtn'];
  ids.forEach(id=>{const el=document.getElementById(id); if(el) el.style.display=inVehicle?'none':'';});
  const weaponControls=document.getElementById('tankWeaponControls');
  const tankExit=document.getElementById('tankExitBtn');
  const vertical=document.getElementById('heliVerticalControls');
  const primary=document.getElementById('tankCannonBtn');
  const mg=document.getElementById('tankMgBtn');
  if(weaponControls) weaponControls.style.display=inVehicle?'flex':'none';
  if(vertical) vertical.style.display=inHeli?'flex':'none';
  if(tankExit){ tankExit.style.display=inVehicle?'block':'none'; tankExit.textContent=inHeli?'SALIR DEL HELICÓPTERO':'SALIR DEL TANQUE'; }
  if(primary) primary.textContent=inHeli?'🚀 MISIL':'💥 CAÑÓN';
  if(mg) mg.textContent='🔥 AMETRALLADORA';
  if(weapon) weapon.visible=!inVehicle&&playerWeaponMode==='rifle';
  const sw=document.getElementById('weaponSwitchBtn'); if(sw) sw.style.display=inVehicle?'none':'';
  const cross=document.getElementById('crosshair');
  if(cross) cross.classList.toggle('tankCrosshair',inVehicle);
}


function toggleVehicle(){
  if(!running || currentMap!=='mountain') return;

  if(activeVehicle){
    const p=activeVehicle.mesh.position;
    setTankInterior(false);
    setHeliInterior(false);
    heliUpHeld=heliDownHeld=false;
    activeVehicle.occupiedBy=null;
    camera.position.set(p.x+3,p.y+1.7,p.z+3);
    activeVehicle=null;
    updateVehicleUI();
    return;
  }

  const v=nearestFreeVehicle();
  if(v){
    activeVehicle=v;
    v.occupiedBy='player';
    if(v.type==='tank'){ yaw=v.mesh.rotation.y; pitch=0; tankCameraKick=0; tankMGKick=0; }
    if(v.type==='heli'){ yaw=v.mesh.rotation.y; pitch=0; heliCameraKick=0; heliMGKick=0; }
    setTankInterior(v.type==='tank');
    setHeliInterior(v.type==='heli');
    updateVehicleUI();
  }
}

function updatePlayerVehicle(dt){
  if(!activeVehicle) return false;

  const v=activeVehicle;
  let forward=0,turn=0;
  if(keys['w']||keys['arrowup']||joystickMove.y<-.15) forward+=1;
  if(keys['s']||keys['arrowdown']||joystickMove.y>.15) forward-=1;
  if(keys['a']||keys['arrowleft']||joystickMove.x<-.15) turn+=1;
  if(keys['d']||keys['arrowright']||joystickMove.x>.15) turn-=1;

  v.mesh.rotation.y+=turn*v.turn*dt;
  const dir=new THREE.Vector3(-Math.sin(v.mesh.rotation.y),0,-Math.cos(v.mesh.rotation.y));

  if(v.type==='tank'){
    v.mesh.position.addScaledVector(dir,forward*v.speed*dt);
    v.mesh.position.y=mapHeight(v.mesh.position.x,v.mesh.position.z);

    tankCameraKick=Math.max(0,tankCameraKick-dt*2.9);
    tankMGKick=Math.max(0,tankMGKick-dt*11);

    // Primera persona frontal: cámara centrada en la parte delantera del tanque,
    // alineada con la torreta para apuntar como un artillero desde el frente.
    const eyeLocal=new THREE.Vector3(0,2.78,-2.05 + tankCameraKick*.10);
    const eyeWorld=eyeLocal.applyQuaternion(v.mesh.quaternion).add(v.mesh.position);
    camera.position.lerp(eyeWorld,Math.min(1,dt*16));
    camera.rotation.order='YXZ';
    camera.rotation.y=yaw;
    camera.rotation.x=THREE.MathUtils.clamp(pitch + tankCameraKick*.065 + tankMGKick*.012,-.55,.40);

    // La torreta sigue la dirección de la vista mientras el casco puede girar por separado.
    if(v.turret){
      let rel=yaw-v.mesh.rotation.y;
      rel=Math.atan2(Math.sin(rel),Math.cos(rel));
      v.turret.rotation.y=rel;
    }
    if(v.cannon){
      v.cannon.position.z=v.cannon.userData.baseZ + tankCameraKick*.72;
      if(v.muzzle) v.muzzle.position.z=v.muzzle.userData.baseZ + tankCameraKick*.72;
    }
  }else{
    const lift=((keys[' ']||heliUpHeld)?1:0)-((keys['c']||heliDownHeld)?1:0);
    v.altitude=THREE.MathUtils.clamp(v.altitude+lift*11*dt,1.15,42);
    { const nx=v.mesh.position.x+dir.x*forward*v.speed*dt, nz=v.mesh.position.z+dir.z*forward*v.speed*dt; if(!vehiclePositionBlocked(v,nx,nz)){v.mesh.position.x=nx;v.mesh.position.z=nz;} }
    v.mesh.position.x=THREE.MathUtils.clamp(v.mesh.position.x,-248,248);
    v.mesh.position.z=THREE.MathUtils.clamp(v.mesh.position.z,-168,168);
    v.mesh.position.y=mapHeight(v.mesh.position.x,v.mesh.position.z)+v.altitude;
    v.rotor.rotation.y+=dt*(v.altitude>1.3?28:18);
    if(v.tailRotor) v.tailRotor.rotation.x+=dt*34;
    heliCameraKick=Math.max(0,heliCameraKick-dt*3.4);
    heliMGKick=Math.max(0,heliMGKick-dt*12);

    // Primera persona desde la cabina, mirando al frente como en un helicóptero de combate.
    const eyeLocal=new THREE.Vector3(0,.52,-2.10 + heliCameraKick*.08);
    const eyeWorld=eyeLocal.applyQuaternion(v.mesh.quaternion).add(v.mesh.position);
    camera.position.lerp(eyeWorld,Math.min(1,dt*15));
    camera.rotation.order='YXZ';
    camera.rotation.y=yaw;
    camera.rotation.x=THREE.MathUtils.clamp(pitch + heliCameraKick*.045 + heliMGKick*.01,-.75,.45);
  }
  return true;
}

function updateBotVehicles(dt){
  if(currentMap!=='mountain') return;

  // Free bots can enter nearby free vehicles.
  for(const b of bots){
    if(b.vehicle) continue;
    for(const v of vehicles){
      if(v.occupiedBy) continue;
      if(b.mesh.position.distanceTo(v.mesh.position)<3.8){
        v.occupiedBy=b;
        v.team=b.team;
        b.vehicle=v;
        b.mesh.visible=false;
        break;
      }
    }
  }

  // Simple vehicle AI.
  for(const v of vehicles){
    if(!v.occupiedBy || v.occupiedBy==='player') continue;
    const b=v.occupiedBy;
    const target=b.team==='red'
      ? camera.position
      : (findNearestEnemyBot(b)?.mesh.position || camera.position);

    const dx=target.x-v.mesh.position.x;
    const dz=target.z-v.mesh.position.z;
    const desired=Math.atan2(dx,dz);
    let diff=Math.atan2(Math.sin(desired-v.mesh.rotation.y),Math.cos(desired-v.mesh.rotation.y));
    v.mesh.rotation.y+=Math.max(-v.turn*dt,Math.min(v.turn*dt,diff));

    const dir=new THREE.Vector3(-Math.sin(v.mesh.rotation.y),0,-Math.cos(v.mesh.rotation.y));
    const d=Math.hypot(dx,dz);

    if(v.type==='tank'){
      if(d>12) v.mesh.position.addScaledVector(dir,v.speed*.55*dt);
      v.mesh.position.y=mapHeight(v.mesh.position.x,v.mesh.position.z);
    }else{
      if(d>15) v.mesh.position.addScaledVector(dir,v.speed*.45*dt);
      v.mesh.position.y=mapHeight(v.mesh.position.x,v.mesh.position.z)+v.altitude;
      v.rotor.rotation.y+=dt*20;
    }

    v.cooldown-=dt;
    if(v.cooldown<=0 && b.team==='red' && d<32){
      // Vehicle attack remains blocked by major map geometry.
      const origin=v.mesh.position.clone().add(new THREE.Vector3(0,2,0));
      const aim=camera.position.clone().sub(origin);
      const dist=aim.length(); aim.normalize();
      botRaycaster.set(origin,aim); botRaycaster.far=Math.max(0,dist-.2);
      const blocked=botRaycaster.intersectObjects(bulletBlockers,true).length>0;
      if(!blocked) player.hp-=v.type==='tank'?24:14;
      v.cooldown=v.type==='tank'?1.4:.9;
    }
  }
}

function addPath(x,z,w,d,mat){
  const g=new THREE.PlaneGeometry(w,d);
  const m=new THREE.Mesh(g,mat);
  m.rotation.x=-Math.PI/2;
  m.position.set(x,terrainHeight(x,z)+0.035,z);
  scene.add(m);
}

function addBoxObstacle(x,z,w,h,d,mat){
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  mesh.position.set(x,terrainHeight(x,z)+h/2,z);
  mesh.castShadow=quality.value!=='low';
  mesh.receiveShadow=quality.value!=='low';
  scene.add(mesh);
  obstacles.push({type:'box',mesh,x,z,w,d});
  bulletBlockers.push(mesh);
}

function addTrees(){
  const trunkMat=new THREE.MeshLambertMaterial({color:0x62452d});
  const leafMat=new THREE.MeshLambertMaterial({color:0x2f6332});
  const darkLeafMat=new THREE.MeshLambertMaterial({color:0x28552c});

  const positions=[
    [-40,-24],[-38,-12],[-39,3],[-36,17],[-31,26],
    [40,-24],[38,-13],[39,2],[36,17],[31,26],
    [-27,-27],[-15,-28],[-2,-27],[13,-28],[26,-26],
    [-26,27],[-14,29],[0,28],[14,29],[27,26],
    [-24,-17],[-19,-12],[-16,16],[-23,20],
    [24,17],[19,12],[16,-16],[23,-20],
    [-12,-18],[-8,15],[9,-15],[12,18],
    [-30,10],[30,-10],[-7,-7],[7,8]
  ];

  positions.forEach((p,i)=>{
    const scale=0.82+(i%6)*0.07;
    addTree(p[0],p[1],scale,trunkMat,i%3?leafMat:darkLeafMat);
  });
}
function addTree(x,z,scale,trunkMat,leafMat){
  const group=new THREE.Group();

  const trunk=new THREE.Mesh(
    new THREE.CylinderGeometry(0.22*scale,0.30*scale,2.5*scale,7),
    trunkMat
  );
  trunk.position.y=1.25*scale;
  trunk.castShadow=quality.value!=='low';
  group.add(trunk);

  const crown1=new THREE.Mesh(
    new THREE.ConeGeometry(1.35*scale,2.7*scale,8),
    leafMat
  );
  crown1.position.y=3.0*scale;
  crown1.castShadow=quality.value!=='low';
  group.add(crown1);

  const crown2=new THREE.Mesh(
    new THREE.ConeGeometry(1.05*scale,2.1*scale,8),
    leafMat
  );
  crown2.position.y=4.1*scale;
  crown2.castShadow=quality.value!=='low';
  group.add(crown2);

  group.position.set(x,mapHeight(x,z),z);
  group.traverse(o=>{
    if(o.isMesh){
      o.castShadow=quality.value!=='low';
      o.receiveShadow=quality.value!=='low';
    }
  });
  scene.add(group);

  // Tronco bloquea disparos.
  bulletBlockers.push(trunk);

  trees.push(group);
  obstacles.push({type:'circle',x,z,r:0.58*scale});
}

function addTinyRocks(){
  if(quality.value==='low')return;
  const mat=new THREE.MeshLambertMaterial({color:0x74756e});
  for(let i=0;i<28;i++){
    const x=-39+Math.random()*78;
    const z=-24+Math.random()*48;
    const s=0.12+Math.random()*0.20;
    const r=new THREE.Mesh(new THREE.DodecahedronGeometry(s,0),mat);
    r.scale.set(1.2,0.6,1);
    r.position.set(x,terrainHeight(x,z)+s*0.3,z);
    r.rotation.set(Math.random(),Math.random(),Math.random());
    r.castShadow=quality.value!=='low';
    scene.add(r);
  }
}


function addRocks(){
  const rockMat=new THREE.MeshLambertMaterial({color:0x6a6a62});
  const rockPositions=[
    [-20,-2,1.5],[-13,20,1.1],[13,-20,1.2],[20,3,1.6],
    [-30,-18,1.0],[30,18,1.0],[-6,22,0.9],[7,-23,0.9]
  ];

  for(const [x,z,s] of rockPositions){
    const rock=new THREE.Mesh(
      new THREE.DodecahedronGeometry(s,0),
      rockMat
    );
    rock.scale.set(1.25,0.75,1.0);
    rock.position.set(x,terrainHeight(x,z)+s*0.45,z);
    rock.rotation.set(Math.random(),Math.random(),Math.random());
    scene.add(rock);
    bulletBlockers.push(rock);
    obstacles.push({type:'circle',x,z,r:s*0.8});
  }
}


function buildWeapon(){
  weapon=new THREE.Group();

  const steel=new THREE.MeshLambertMaterial({color:0x24282b});
  const steelDark=new THREE.MeshLambertMaterial({color:0x151719});
  const steelEdge=new THREE.MeshLambertMaterial({color:0x474d52});
  const wood=new THREE.MeshLambertMaterial({color:0x7a4a2a});
  const woodDark=new THREE.MeshLambertMaterial({color:0x4b2d1b});
  const skin=new THREE.MeshLambertMaterial({color:0xc8956c});
  const sleeve=new THREE.MeshLambertMaterial({color:0x2e4439});
  const brass=new THREE.MeshLambertMaterial({color:0xb28b34});

  // AK receiver
  const receiver=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.19,0.60),steel);
  receiver.position.set(0,0,0.02); weapon.add(receiver);

  const lower=new THREE.Mesh(new THREE.BoxGeometry(0.20,0.07,0.43),steelDark);
  lower.position.set(0,-0.12,0.06); weapon.add(lower);

  const dust=new THREE.Mesh(new THREE.BoxGeometry(0.205,0.075,0.50),steelDark);
  dust.position.set(0,0.13,0.03); weapon.add(dust);

  for(const z of [0.20,0.05,-0.14]){
    for(const x of [-0.116,0.116]){
      const r=new THREE.Mesh(new THREE.SphereGeometry(0.017,8,5),steelEdge);
      r.position.set(x,0.015,z);
      weapon.add(r);
    }
  }

  const grip=new THREE.Mesh(new THREE.BoxGeometry(0.115,0.34,0.17),woodDark);
  grip.position.set(0,-0.25,0.18); grip.rotation.x=-0.20; weapon.add(grip);

  const stock1=new THREE.Mesh(new THREE.BoxGeometry(0.20,0.22,0.36),wood);
  stock1.position.set(0,-0.015,0.49); weapon.add(stock1);

  const stock2=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.25,0.30),wood);
  stock2.position.set(0,-0.02,0.78); weapon.add(stock2);

  const buttPlate=new THREE.Mesh(new THREE.BoxGeometry(0.225,0.27,0.055),steelDark);
  buttPlate.position.set(0,-0.02,0.96); weapon.add(buttPlate);

  const lowerHandguard=new THREE.Mesh(new THREE.BoxGeometry(0.21,0.19,0.46),wood);
  lowerHandguard.position.set(0,-0.015,-0.47); weapon.add(lowerHandguard);

  const upperHandguard=new THREE.Mesh(new THREE.BoxGeometry(0.18,0.10,0.41),woodDark);
  upperHandguard.position.set(0,0.12,-0.47); weapon.add(upperHandguard);

  const gasTube=new THREE.Mesh(new THREE.CylinderGeometry(0.029,0.029,0.48,10),steelDark);
  gasTube.rotation.x=Math.PI/2; gasTube.position.set(0,0.165,-0.50); weapon.add(gasTube);

  const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.021,0.024,0.82,12),steelDark);
  barrel.rotation.x=Math.PI/2; barrel.position.set(0,0,-1.04); weapon.add(barrel);

  const gasBlock=new THREE.Mesh(new THREE.BoxGeometry(0.095,0.13,0.10),steel);
  gasBlock.position.set(0,0.11,-0.80); weapon.add(gasBlock);

  const sightBase=new THREE.Mesh(new THREE.BoxGeometry(0.10,0.10,0.09),steelDark);
  sightBase.position.set(0,0.11,-0.98); weapon.add(sightBase);

  const sightLeft=new THREE.Mesh(new THREE.BoxGeometry(0.018,0.16,0.025),steelDark);
  sightLeft.position.set(-0.038,0.21,-0.98); weapon.add(sightLeft);
  const sightRight=sightLeft.clone(); sightRight.position.x=0.038; weapon.add(sightRight);

  const frontPost=new THREE.Mesh(new THREE.BoxGeometry(0.014,0.13,0.022),steelEdge);
  frontPost.position.set(0,0.21,-0.98); weapon.add(frontPost);

  const muzzle=new THREE.Mesh(new THREE.CylinderGeometry(0.039,0.039,0.15,12),steelEdge);
  muzzle.rotation.x=Math.PI/2; muzzle.position.set(0,0,-1.50); weapon.add(muzzle);

  const rearSightBase=new THREE.Mesh(new THREE.BoxGeometry(0.10,0.045,0.16),steelDark);
  rearSightBase.position.set(0,0.18,-0.14); weapon.add(rearSightBase);

  const rearSightLeaf=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.025,0.19),steelEdge);
  rearSightLeaf.position.set(0,0.215,-0.18); weapon.add(rearSightLeaf);

  magMesh=new THREE.Group();
  const m1=new THREE.Mesh(new THREE.BoxGeometry(0.14,0.21,0.20),steelDark);
  const m2=new THREE.Mesh(new THREE.BoxGeometry(0.14,0.20,0.19),steelDark);
  const m3=new THREE.Mesh(new THREE.BoxGeometry(0.135,0.18,0.18),steelDark);
  m1.position.set(0,0,0);
  m2.position.set(0,-0.17,0.04); m2.rotation.x=0.18;
  m3.position.set(0,-0.33,0.10); m3.rotation.x=0.34;
  magMesh.add(m1,m2,m3);

  magMesh.position.set(0,-0.23,-0.045);
  magMesh.rotation.x=0.18;
  weapon.add(magMesh);

  const chargingHandle=new THREE.Mesh(new THREE.BoxGeometry(0.105,0.035,0.08),steelDark);
  chargingHandle.position.set(0.145,0.06,0.02); weapon.add(chargingHandle);
  weapon.userData.chargingHandle=chargingHandle;

  const safety=new THREE.Mesh(new THREE.BoxGeometry(0.012,0.035,0.30),steelEdge);
  safety.position.set(0.116,0.04,0.06); weapon.add(safety);

  const port=new THREE.Mesh(new THREE.BoxGeometry(0.014,0.075,0.15),brass);
  port.position.set(0.116,0.02,-0.02); weapon.add(port);

  muzzleFlash=new THREE.Mesh(
    new THREE.SphereGeometry(0.066,7,5),
    new THREE.MeshBasicMaterial({color:0xffd75f})
  );
  muzzleFlash.position.set(0,0,-1.60);
  muzzleFlash.visible=false;
  weapon.add(muzzleFlash);

  // Hands and sleeves
  rightForearm=new THREE.Mesh(new THREE.CylinderGeometry(0.085,0.11,0.58,10),sleeve);
  rightForearm.rotation.z=Math.PI/2.55;
  rightForearm.rotation.x=-0.15;
  rightForearm.position.set(0.29,-0.40,0.37);
  weapon.add(rightForearm);

  rightHand=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.17,0.22),skin);
  rightHand.position.set(0.07,-0.29,0.16);
  rightHand.rotation.set(-0.18,0.08,-0.05);
  weapon.add(rightHand);

  leftForearm=new THREE.Mesh(new THREE.CylinderGeometry(0.085,0.11,0.60,10),sleeve);
  leftForearm.rotation.z=-Math.PI/2.5;
  leftForearm.rotation.x=0.10;
  leftForearm.position.set(-0.26,-0.31,-0.33);
  weapon.add(leftForearm);

  leftHand=new THREE.Mesh(new THREE.BoxGeometry(0.17,0.15,0.22),skin);
  leftHand.position.set(-0.06,-0.20,-0.48);
  leftHand.rotation.set(0.02,-0.05,0.06);
  weapon.add(leftHand);

  weapon.userData.hipPos=new THREE.Vector3(0.39,-0.30,-0.80);
  weapon.userData.aimPos=new THREE.Vector3(0,-0.235,-0.58);
  weapon.userData.hipRot=new THREE.Euler(-0.055,-0.05,0);
  weapon.userData.aimRot=new THREE.Euler(-0.010,0,0);

  weapon.position.copy(weapon.userData.hipPos);
  weapon.rotation.copy(weapon.userData.hipRot);

  camera.add(weapon);
}
function makeBot(team,x,z){
  const group=new THREE.Group();

  const uniformMat=new THREE.MeshLambertMaterial({
    color:team==='blue'?0x355f84:0x7b3d36
  });
  const vestMat=new THREE.MeshLambertMaterial({color:0x303733});
  const skinMat=new THREE.MeshLambertMaterial({color:0xc7936c});
  const darkMat=new THREE.MeshLambertMaterial({color:0x202426});
  const bootMat=new THREE.MeshLambertMaterial({color:0x151719});

  const torso=new THREE.Mesh(new THREE.BoxGeometry(0.70,1.00,0.42),uniformMat);
  torso.position.y=1.16; group.add(torso);

  const vest=new THREE.Mesh(new THREE.BoxGeometry(0.77,0.62,0.50),vestMat);
  vest.position.y=1.20; group.add(vest);

  const head=new THREE.Mesh(new THREE.BoxGeometry(0.48,0.50,0.46),skinMat);
  head.position.y=1.94; group.add(head);

  const helmet=new THREE.Mesh(
    new THREE.SphereGeometry(0.30,10,6,0,Math.PI*2,0,Math.PI/2),
    darkMat
  );
  helmet.position.y=2.18; group.add(helmet);

  const legL=new THREE.Mesh(new THREE.BoxGeometry(0.24,0.76,0.25),uniformMat);
  legL.position.set(-0.18,0.43,0); group.add(legL);

  const legR=legL.clone(); legR.position.x=0.18; group.add(legR);

  const bootL=new THREE.Mesh(new THREE.BoxGeometry(0.27,0.20,0.38),bootMat);
  bootL.position.set(-0.18,0.08,-0.06); group.add(bootL);

  const bootR=bootL.clone(); bootR.position.x=0.18; group.add(bootR);

  const armL=new THREE.Mesh(new THREE.BoxGeometry(0.20,0.72,0.20),uniformMat);
  armL.position.set(-0.47,1.22,-0.03);
  armL.rotation.z=-0.20; group.add(armL);

  const armR=armL.clone();
  armR.position.x=0.47;
  armR.rotation.z=0.20;
  group.add(armR);

  const gun=new THREE.Group();
  const gunBody=new THREE.Mesh(new THREE.BoxGeometry(0.12,0.12,0.76),darkMat);
  gun.add(gunBody);

  const gunStock=new THREE.Mesh(new THREE.BoxGeometry(0.13,0.14,0.25),darkMat);
  gunStock.position.z=0.48; gun.add(gunStock);

  const gunBarrel=new THREE.Mesh(new THREE.CylinderGeometry(0.018,0.018,0.30,8),darkMat);
  gunBarrel.rotation.x=Math.PI/2;
  gunBarrel.position.z=-0.50;
  gun.add(gunBarrel);

  gun.position.set(0.28,1.34,-0.45);
  group.add(gun);

  group.position.set(x,mapHeight(x,z),z);
  scene.add(group);

  return {
    mesh:group,
    body:vest,
    legL,legR,armL,armR,
    team,
    hp:100,
    speed:3.6+Math.random()*1.25,
    cd:Math.random()*0.6,
    strafe:Math.random()<0.5?-1:1,
    dodgeTimer:0.55+Math.random()*1.0,
    preferredRange:7+Math.random()*5,
    anim:Math.random()*Math.PI*2
  };
}
function spawnBots(n){
  for(let i=0;i<n;i++){
    if(currentMap==='mountain'){
      bots.push(makeBot('blue',-220+Math.random()*24,-80+Math.random()*160));
      bots.push(makeBot('red',196+Math.random()*24,-80+Math.random()*160));
    }else{
      bots.push(makeBot('blue',-29+Math.random()*8,-17+Math.random()*34));
      bots.push(makeBot('red',21+Math.random()*8,-17+Math.random()*34));
    }
  }
}

function animate(){
  if(!running)return;
  animId=requestAnimationFrame(animate);

  const dt=Math.min(clock.getDelta(),0.033);

  updatePlayer(dt);
  updateBots(dt);
  updateBotVehicles(dt);
  updateCaptureFlags(dt);
  updateCasings(dt);
  updateWeapon(dt);

  blueScoreEl.textContent=blueScore;
  redScoreEl.textContent=redScore;
  statusEl.textContent=(activeVehicle&&activeVehicle.type==='tank') ? `TANQUE · ${tankWeaponMode==='cannon'?'CAÑÓN':'AMETRALLADORA'} · Vida ${Math.max(0,Math.round(player.hp))}` : (activeVehicle&&activeVehicle.type==='heli') ? `HELICÓPTERO · ALT ${Math.round(activeVehicle.altitude)} m · Vida ${Math.max(0,Math.round(player.hp))}` : (player.reload>0 ? `Vida ${Math.max(0,Math.round(player.hp))} · RECARGANDO...` : `Vida ${Math.max(0,Math.round(player.hp))} · ${playerWeaponMode==='launcher'?'LANZACOHETES ∞':'Munición '+player.ammo}`);

  renderer.render(scene,camera);
}

function startReload(){
  if(!running)return;
  if(player.reload>0)return;
  if(player.ammo>=30)return;

  player.reload=2.25;
  reloadAnim=0;
  reloadPhase=1;
  isAiming=false;
  const ab=document.getElementById('aimBtn');
  if(ab)ab.textContent='APUNTAR';
}

function jumpPlayer(){
  if(!running)return;
  if(player.onGround && !player.crouched && player.reload<=0){
    player.vy=6.4;
    player.onGround=false;
  }
}

function toggleCrouch(){
  if(!running)return;
  player.crouched=!player.crouched;
  const btn=document.getElementById('crouchBtn');
  if(btn)btn.textContent=player.crouched?'LEVANTAR':'AGACHAR';
}

function updatePlayer(dt){
  player.shootCd-=dt;
  if(updatePlayerVehicle(dt)) return;

  if(player.reload>0){
    player.reload-=dt;
    reloadAnim+=dt;

    if(player.reload<=0){
      player.reload=0;
      player.ammo=30;
      reloadAnim=0;
      reloadPhase=0;
    }
  }

  camera.rotation.order='YXZ';
  camera.rotation.y=yaw;
  camera.rotation.x=pitch;

  const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
  const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
  const move=new THREE.Vector3();

  if(keys['w']||keys['arrowup'])move.add(forward);
  if(keys['s']||keys['arrowdown'])move.sub(forward);
  if(keys['d']||keys['arrowright'])move.add(right);
  if(keys['a']||keys['arrowleft'])move.sub(right);

  if(Math.abs(joystickMove.y)>0.03){
    move.addScaledVector(forward,-joystickMove.y);
  }
  if(Math.abs(joystickMove.x)>0.03){
    move.addScaledVector(right,joystickMove.x);
  }

  const moveSpeed=player.speed*(player.crouched?0.55:1);

  if(move.lengthSq()>0){
    move.normalize().multiplyScalar(moveSpeed*dt);
    const next=camera.position.clone().add(move);

    if(!pointBlocked(next.x,next.z)){
      camera.position.x=next.x;
      camera.position.z=next.z;
    }
  }

  const worldX=currentMap==='mountain'?152:42, worldZ=currentMap==='mountain'?102:27;
  camera.position.x=Math.max(-worldX,Math.min(worldX,camera.position.x));
  camera.position.z=Math.max(-worldZ,Math.min(worldZ,camera.position.z));

  const groundY=mapHeight(camera.position.x,camera.position.z);
  const targetHeight=player.crouched?player.crouchHeight:player.standingHeight;

  // Gravity and jumping.
  if(!player.onGround){
    player.vy-=15.5*dt;
    camera.position.y+=player.vy*dt;

    if(camera.position.y<=groundY+targetHeight){
      camera.position.y=groundY+targetHeight;
      player.vy=0;
      player.onGround=true;
    }
  }else{
    // Smoothly transition standing/crouching height.
    const wanted=groundY+targetHeight;
    camera.position.y += (wanted-camera.position.y)*Math.min(1,dt*13);
  }

  if(player.hp<=0){
    redScore++;
    player.hp=100;
    player.ammo=30;
    player.vy=0;
    player.onGround=true;
    player.crouched=false;
    camera.position.set(currentMap==='mountain'?-125:-28,mapHeight(currentMap==='mountain'?-125:-28,0)+player.standingHeight,0);
  }
}

function updateWeapon(dt){
  if(weapon) weapon.visible=!activeVehicle;
  // Spring-like recoil recovery.
  recoil=Math.max(0,recoil-dt*(isAiming?7.2:6.0));

  const targetAim=(isAiming && player.reload<=0)?1:0;
  const aimSpeed=10;
  aimBlend += (targetAim-aimBlend)*Math.min(1,dt*aimSpeed);

  if(weapon){
    const hip=weapon.userData.hipPos;
    const aim=weapon.userData.aimPos;

    weapon.position.set(
      THREE.MathUtils.lerp(hip.x,aim.x,aimBlend),
      THREE.MathUtils.lerp(hip.y,aim.y,aimBlend),
      THREE.MathUtils.lerp(hip.z,aim.z,aimBlend)
    );

    const hr=weapon.userData.hipRot;
    const ar=weapon.userData.aimRot;

    weapon.rotation.set(
      THREE.MathUtils.lerp(hr.x,ar.x,aimBlend),
      THREE.MathUtils.lerp(hr.y,ar.y,aimBlend),
      THREE.MathUtils.lerp(hr.z,ar.z,aimBlend)
    );

    // More physical-looking kick: rearward + upward + tiny sideways kick.
    weapon.position.z += recoil*0.10;
    weapon.position.y += recoil*0.018;
    weapon.rotation.x += recoil*0.075;
    weapon.rotation.y += Math.sin(performance.now()*0.035)*recoil*0.007;
    weapon.rotation.z += Math.sin(performance.now()*0.021)*recoil*0.004;

    if(isAiming && player.reload<=0){
      const breathe=Math.sin(performance.now()*0.0024)*0.0016;
      weapon.position.y+=breathe;
    }else if(player.reload<=0){
      const moving=keys['w']||keys['a']||keys['s']||keys['d']||
                   keys['arrowup']||keys['arrowdown']||keys['arrowleft']||keys['arrowright']||
                   Math.abs(joystickMove.x)>0.05||Math.abs(joystickMove.y)>0.05;

      if(moving){
        weaponBobTime+=dt*8.0;
        weapon.position.x+=Math.sin(weaponBobTime)*0.008;
        weapon.position.y+=Math.abs(Math.cos(weaponBobTime))*0.007;
      }
    }

    // Default hand positions.
    if(leftHand){
      leftHand.position.set(-0.06,-0.20,-0.48);
      leftHand.rotation.set(0.02,-0.05,0.06);
    }
    if(leftForearm){
      leftForearm.position.set(-0.25,-0.31,-0.32);
      leftForearm.rotation.z=-Math.PI/2.5;
      leftForearm.rotation.x=0.10;
    }

    const ch=weapon.userData.chargingHandle;
    if(ch)ch.position.z=0.02;

    if(player.reload>0){
      const t=reloadAnim;

      // Smooth rifle tilt during reload.
      reloadTilt += (1-reloadTilt)*Math.min(1,dt*12);
      weapon.rotation.z += 0.52*reloadTilt;
      weapon.rotation.x += 0.18*reloadTilt;
      weapon.position.x += 0.11*reloadTilt;
      weapon.position.y -= 0.065*reloadTilt;

      // Hand reaches magazine.
      if(leftHand && leftForearm && t<0.55){
        const p=Math.min(1,t/0.55);
        const smooth=p*p*(3-2*p);

        leftHand.position.x=THREE.MathUtils.lerp(-0.06,0.00,smooth);
        leftHand.position.y=THREE.MathUtils.lerp(-0.20,-0.43,smooth);
        leftHand.position.z=THREE.MathUtils.lerp(-0.48,-0.04,smooth);

        leftForearm.position.x=THREE.MathUtils.lerp(-0.25,-0.10,smooth);
        leftForearm.position.y=THREE.MathUtils.lerp(-0.31,-0.36,smooth);
        leftForearm.position.z=THREE.MathUtils.lerp(-0.32,-0.10,smooth);
      }

      // Magazine out / in with eased timing.
      if(magMesh){
        if(t>=0.42 && t<0.88){
          let p=(t-0.42)/0.46;
          p=p*p*(3-2*p);

          magMesh.position.y=-0.24-0.38*p;
          magMesh.position.x=0.05*p;
          magMesh.rotation.x=0.18+0.45*p;

          if(leftHand){
            leftHand.position.set(
              0.02+0.05*p,
              -0.40-0.30*p,
              -0.02+0.08*p
            );
          }
        }else if(t>=0.88 && t<1.12){
          magMesh.position.set(0.05,-0.62,0.03);
          magMesh.rotation.x=0.63;
          if(leftHand)leftHand.position.set(0.07,-0.70,0.08);
        }else if(t>=1.12 && t<1.62){
          let p=(t-1.12)/0.50;
          p=p*p*(3-2*p);

          magMesh.position.x=0.05-0.05*p;
          magMesh.position.y=-0.62+0.38*p;
          magMesh.position.z=0.03-0.08*p;
          magMesh.rotation.x=0.63-0.45*p;

          if(leftHand){
            leftHand.position.set(
              0.07-0.08*p,
              -0.70+0.45*p,
              0.08-0.10*p
            );
          }
        }else if(t>=1.62){
          magMesh.position.set(0,-0.24,-0.05);
          magMesh.rotation.x=0.18;
        }
      }

      // Hand reaches charging handle.
      if(leftHand && leftForearm && t>=1.62 && t<2.10){
        let p=(t-1.62)/0.48;
        p=p*p*(3-2*p);

        leftHand.position.x=THREE.MathUtils.lerp(-0.01,0.16,p);
        leftHand.position.y=THREE.MathUtils.lerp(-0.25,0.06,p);
        leftHand.position.z=THREE.MathUtils.lerp(-0.02,0.02,p);

        leftForearm.position.x=THREE.MathUtils.lerp(-0.18,0.02,p);
        leftForearm.position.y=THREE.MathUtils.lerp(-0.31,-0.10,p);
        leftForearm.position.z=THREE.MathUtils.lerp(-0.20,0.03,p);
      }

      // Charging handle pull and snap forward.
      if(ch){
        if(t>=1.78 && t<1.95){
          let p=(t-1.78)/0.17;
          p=p*p*(3-2*p);
          ch.position.z=0.02+0.22*p;
        }else if(t>=1.95 && t<2.08){
          let p=(t-1.95)/0.13;
          ch.position.z=0.24-0.22*p;
        }
      }
    }else{
      reloadTilt+=(0-reloadTilt)*Math.min(1,dt*14);

      if(magMesh){
        magMesh.position.set(0,-0.24,-0.05);
        magMesh.rotation.x=0.18;
      }
    }
  }

  if(camera){
    const desiredFov=(isAiming && player.reload<=0)?58:72;
    camera.fov += (desiredFov-camera.fov)*Math.min(1,dt*10);
    camera.updateProjectionMatrix();
  }

  if(muzzleFlash){
    muzzleFlash.visible=recoil>0.80 && player.reload<=0;
  }
}
function updateBots(dt){
  for(const b of bots){
    if(b.vehicle) continue;
    b.cd-=dt;
    const hostileVehicle=nearestEnemyVehicle(b.team,b.mesh.position,32);
    if(hostileVehicle && b.cd<=0){ damageVehicle(hostileVehicle, b.team==='red'?12:14, b.team); b.cd=.45+Math.random()*.25; }
    b.dodgeTimer-=dt;
    b.anim+=dt*b.speed*3.0;

    let tx,tz,targetBot=null;

    if(b.team==='red'){
      tx=camera.position.x;
      tz=camera.position.z;
    }else{
      targetBot=findNearestEnemyBot(b);
      if(!targetBot)continue;
      tx=targetBot.mesh.position.x;
      tz=targetBot.mesh.position.z;
    }

    const dx=tx-b.mesh.position.x;
    const dz=tz-b.mesh.position.z;
    const dist=Math.hypot(dx,dz)||1;

    b.mesh.rotation.y=Math.atan2(dx,dz);

    let moveX=0,moveZ=0;

    if(dist>b.preferredRange){
      moveX=dx/dist;
      moveZ=dz/dist;
    }else{
      moveX=(-dz/dist)*b.strafe*0.90;
      moveZ=(dx/dist)*b.strafe*0.90;
    }

    if(b.dodgeTimer<=0){
      b.strafe*=-1;
      b.dodgeTimer=0.45+Math.random()*0.95;
    }

    const nx=b.mesh.position.x+moveX*b.speed*dt;
    const nz=b.mesh.position.z+moveZ*b.speed*dt;

    const moving=Math.hypot(moveX,moveZ)>0.05;

    if(!pointBlocked(nx,nz)){
      b.mesh.position.x=nx;
      b.mesh.position.z=nz;
      b.mesh.position.y=mapHeight(nx,nz);
    }else{
      b.strafe*=-1;
    }

    if(moving){
      const swing=Math.sin(b.anim)*0.42;
      b.legL.rotation.x=swing;
      b.legR.rotation.x=-swing;
      b.armL.rotation.x=-swing*0.40;
      b.armR.rotation.x=swing*0.40;
    }else{
      b.legL.rotation.x*=0.82;
      b.legR.rotation.x*=0.82;
      b.armL.rotation.x*=0.82;
      b.armR.rotation.x*=0.82;
    }

    const canAttack=b.cd<=0 && dist<26;

    if(canAttack){
      // RED BOTS: must have a completely clear line of sight to the player.
      if(b.team==='red'){
        if(!hasClearShotToPlayer(b)){
          // Wall/tree/rock in between: do not damage or "shoot through" cover.
          b.cd=0.12;
          continue;
        }

        const hitChance=Math.max(0.30,0.84-dist*0.018);

        if(Math.random()<hitChance){
          const dmg=dist<9 ? 17+Math.random()*8 : 10+Math.random()*7;
          player.hp-=dmg;
        }

        b.cd=0.28+Math.random()*0.30;
      }else if(targetBot){
        // BLUE BOT LOS to RED BOT
        const origin=new THREE.Vector3(
          b.mesh.position.x,
          b.mesh.position.y+1.45,
          b.mesh.position.z
        );
        const target=new THREE.Vector3(
          targetBot.mesh.position.x,
          targetBot.mesh.position.y+1.35,
          targetBot.mesh.position.z
        );
        const dir=target.clone().sub(origin);
        const targetDist=dir.length();
        dir.normalize();

        botRaycaster.set(origin,dir);
        botRaycaster.far=targetDist-0.15;

        const blockers=botRaycaster.intersectObjects(bulletBlockers,true);

        if(blockers.length===0){
          const hitChance=Math.max(0.32,0.82-dist*0.017);

          if(Math.random()<hitChance){
            const dmg=dist<9 ? 23 : 15;
            targetBot.hp-=dmg;

            if(targetBot.hp<=0){
              blueScore++;
              respawnBot(targetBot);
            }
          }
        }

        b.cd=0.28+Math.random()*0.30;
      }
    }
  }
}
function hasClearShotToPlayer(bot){
  if(!botRaycaster || !camera)return false;

  const origin=new THREE.Vector3(
    bot.mesh.position.x,
    bot.mesh.position.y+1.45,
    bot.mesh.position.z
  );

  const target=new THREE.Vector3(
    camera.position.x,
    camera.position.y-0.10,
    camera.position.z
  );

  const dir=target.clone().sub(origin);
  const dist=dir.length();

  if(dist<=0.05)return true;

  dir.normalize();
  botRaycaster.set(origin,dir);
  botRaycaster.far=dist-0.15;

  const hits=botRaycaster.intersectObjects(bulletBlockers,true);
  return hits.length===0;
}

function findNearestEnemyBot(bot){
  let best=null;
  let bestD=Infinity;

  for(const e of bots){
    if(e.team===bot.team)continue;

    const dx=e.mesh.position.x-bot.mesh.position.x;
    const dz=e.mesh.position.z-bot.mesh.position.z;
    const d=dx*dx+dz*dz;

    if(d<bestD){
      bestD=d;
      best=e;
    }
  }

  return best;
}

function findBotFromObject(obj){
  let node=obj;
  while(node){
    const b=bots.find(x=>x.mesh===node);
    if(b) return b;
    node=node.parent;
  }
  return null;
}

function shootTankWeapon(mode='cannon'){
  if(!running || !activeVehicle || activeVehicle.type!=='tank' || player.shootCd>0) return;
  const isCannon=mode==='cannon';
  player.shootCd=isCannon?1.15:.105;
  if(isCannon) tankCameraKick=1;
  else tankMGKick=Math.min(1,tankMGKick+.55);

  raycaster.setFromCamera(new THREE.Vector2(isCannon?0:(Math.random()-.5)*.008,isCannon?0:(Math.random()-.5)*.008),camera);
  const enemyMeshes=bots.filter(b=>b.team==='red'&&!b.vehicle).flatMap(b=>b.mesh.children.filter(o=>o.isMesh));
  const hits=raycaster.intersectObjects([...bulletBlockers,...enemyMeshes],true);
  if(!hits.length) return;

  const first=hits[0];
  const hitBot=findBotFromObject(first.object);
  if(isCannon){
    createExplosion(first.point,5.5);
    if(hitBot){ hitBot.hp-=135; if(hitBot.hp<=0){blueScore++;respawnBot(hitBot);} }
    // Daño por onda expansiva a enemigos cercanos.
    for(const b of bots){
      if(b.team!=='red' || b.vehicle) continue;
      const d=b.mesh.position.distanceTo(first.point);
      if(d<5.5){ b.hp-=Math.max(0,85-d*12); if(b.hp<=0){blueScore++;respawnBot(b);} }
    }
  }else{
    if(hitBot){hitBot.hp-=20;if(hitBot.hp<=0){blueScore++;respawnBot(hitBot);}}
    else createImpact(first.point,first.face?first.face.normal:null);
  }
}

function shootHeliWeapon(mode='missile'){
  if(!running || !activeVehicle || activeVehicle.type!=='heli' || player.shootCd>0) return;
  const missile=mode==='missile';
  player.shootCd=missile?.85:.095;
  if(missile) heliCameraKick=1; else heliMGKick=Math.min(1,heliMGKick+.55);
  raycaster.setFromCamera(new THREE.Vector2(missile?0:(Math.random()-.5)*.010,missile?0:(Math.random()-.5)*.010),camera);
  const enemyMeshes=bots.filter(b=>b.team==='red'&&!b.vehicle).flatMap(b=>b.mesh.children.filter(o=>o.isMesh));
  const hits=raycaster.intersectObjects([...bulletBlockers,...enemyMeshes],true);
  if(!hits.length) return;
  const first=hits[0], hitBot=findBotFromObject(first.object);
  if(missile){
    createExplosion(first.point,4.7);
    for(const b of bots){
      if(b.team!=='red'||b.vehicle) continue;
      const d=b.mesh.position.distanceTo(first.point);
      if(d<4.7){ b.hp-=Math.max(0,110-d*16); if(b.hp<=0){blueScore++;respawnBot(b);} }
    }
  }else{
    if(hitBot){ hitBot.hp-=18; if(hitBot.hp<=0){blueScore++;respawnBot(hitBot);} }
    else createImpact(first.point,first.face?first.face.normal:null);
  }
}

function createExplosion(point,radius=5){
  const flashGeom=new THREE.SphereGeometry(.45,10,8);
  const flashMat=new THREE.MeshBasicMaterial({color:0xffa32b,transparent:true,opacity:.95});
  const flash=new THREE.Mesh(flashGeom,flashMat);
  flash.position.copy(point); scene.add(flash);

  const light=new THREE.PointLight(0xff9a33,4.5,16);
  light.position.copy(point).add(new THREE.Vector3(0,1,0)); scene.add(light);

  const debris=[];
  const particleMat=new THREE.MeshLambertMaterial({color:0x3c342d});
  for(let i=0;i<18;i++){
    const m=new THREE.Mesh(new THREE.SphereGeometry(.08+Math.random()*.10,5,4),particleMat);
    m.position.copy(point).add(new THREE.Vector3((Math.random()-.5)*.5,Math.random()*.4,(Math.random()-.5)*.5));
    const vel=new THREE.Vector3((Math.random()-.5)*7,2+Math.random()*5,(Math.random()-.5)*7);
    scene.add(m); debris.push({m,vel});
  }
  let t=0;
  function step(){
    t+=.016;
    const scale=1+Math.min(1,t/.18)*radius*1.15;
    flash.scale.setScalar(scale);
    flash.material.opacity=Math.max(0,.95-t*2.5);
    light.intensity=Math.max(0,4.5-t*9);
    for(const p of debris){p.vel.y-=7*.016;p.m.position.addScaledVector(p.vel,.016);}
    if(t<.55) requestAnimationFrame(step);
    else{
      scene.remove(flash,light); flashGeom.dispose(); flashMat.dispose();
      for(const p of debris){scene.remove(p.m);p.m.geometry.dispose();}
      particleMat.dispose();
    }
  }
  step();
}

function shootPlayer(){
  if(activeVehicle){
    if(activeVehicle.type==='tank'){ shootTankWeapon(tankWeaponMode); return; }
    if(activeVehicle.type==='heli'){ shootHeliWeapon('missile'); return; }
    if(player.shootCd>0)return;
    player.shootCd=.35;
    raycaster.setFromCamera(new THREE.Vector2(0,0),camera);
    const enemyMeshes=bots.filter(b=>b.team==='red'&&!b.vehicle).flatMap(b=>b.mesh.children.filter(o=>o.isMesh));
    const hits=raycaster.intersectObjects([...bulletBlockers,...enemyMeshes],true);
    if(hits.length){
      const hitBot=findBotFromObject(hits[0].object);
      if(hitBot){hitBot.hp-=45;if(hitBot.hp<=0){blueScore++;respawnBot(hitBot);}}
      else createImpact(hits[0].point,hits[0].face?hits[0].face.normal:null);
    }
    return;
  }

  if(!running || player.reload>0 || player.shootCd>0 || player.ammo<=0)return;

  player.ammo--;
  player.shootCd=0.145;
  recoil=Math.min(1.35,recoil+0.78+Math.random()*0.18);

  ejectCasing();

  const spread=isAiming?0.0025:0.016;
  raycaster.setFromCamera(
    new THREE.Vector2(
      (Math.random()-.5)*spread,
      (Math.random()-.5)*spread
    ),
    camera
  );

  // IMPORTANT: perform one raycast over both enemy hitboxes and blocking map geometry.
  const enemyBodies=bots
    .filter(b=>b.team==='red')
    .flatMap(b=>b.mesh.children.filter(o=>o.isMesh));

  const rayTargets=[...bulletBlockers,...enemyBodies];
  const hits=raycaster.intersectObjects(rayTargets,true);

  if(hits.length){
    const firstHit=hits[0];
    const obj=firstHit.object;

    // Walk up through parents to see whether this mesh belongs to a bot.
    let node=obj;
    let hitBot=null;

    while(node && !hitBot){
      hitBot=bots.find(b=>b.mesh===node);
      node=node.parent;
    }

    if(hitBot && hitBot.team==='red'){
      hitBot.hp-=34;

      if(hitBot.hp<=0){
        blueScore++;
        respawnBot(hitBot);
      }
    }else{
      createImpact(firstHit.point,firstHit.face?firstHit.face.normal:null);
    }
  }

  if(player.ammo<=0){
    setTimeout(()=>startReload(),120);
  }
}
function createImpact(point,normal){
  const geom=new THREE.SphereGeometry(0.035,5,4);
  const mat=new THREE.MeshBasicMaterial({color:0xe5d7b0});
  const mark=new THREE.Mesh(geom,mat);
  mark.position.copy(point);

  if(normal){
    mark.position.addScaledVector(normal,0.015);
  }

  scene.add(mark);

  setTimeout(()=>{
    scene.remove(mark);
    geom.dispose();
    mat.dispose();
  },220);
}

function ejectCasing(){
  if(!camera)return;

  const mat=new THREE.MeshLambertMaterial({color:0xc89b3c});
  const mesh=new THREE.Mesh(
    new THREE.CylinderGeometry(0.025,0.025,0.10,7),
    mat
  );
  mesh.rotation.z=Math.PI/2;

  const p=new THREE.Vector3(0.36,-0.18,-0.55);
  camera.localToWorld(p);
  mesh.position.copy(p);
  scene.add(mesh);

  const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  const up=new THREE.Vector3(0,1,0);
  const forward=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);

  const velocity=right.multiplyScalar(2.1+Math.random()*0.9)
    .add(up.multiplyScalar(1.4+Math.random()*0.7))
    .add(forward.multiplyScalar(-0.3+Math.random()*0.35));

  casings.push({
    mesh,
    velocity,
    spin:new THREE.Vector3(
      (Math.random()-.5)*12,
      (Math.random()-.5)*12,
      (Math.random()-.5)*12
    ),
    life:3.2
  });

  // Limita la cantidad para no bajar los FPS.
  if(casings.length>40){
    const old=casings.shift();
    scene.remove(old.mesh);
    old.mesh.geometry.dispose();
    old.mesh.material.dispose();
  }
}

function updateCasings(dt){
  for(let i=casings.length-1;i>=0;i--){
    const c=casings[i];
    c.life-=dt;

    c.velocity.y-=8.8*dt;
    c.mesh.position.addScaledVector(c.velocity,dt);
    c.mesh.rotation.x+=c.spin.x*dt;
    c.mesh.rotation.y+=c.spin.y*dt;
    c.mesh.rotation.z+=c.spin.z*dt;

    const floor=terrainHeight(c.mesh.position.x,c.mesh.position.z)+0.04;

    if(c.mesh.position.y<floor){
      c.mesh.position.y=floor;
      c.velocity.y=Math.abs(c.velocity.y)*0.24;
      c.velocity.x*=0.65;
      c.velocity.z*=0.65;
      c.spin.multiplyScalar(0.72);
    }

    if(c.life<=0){
      scene.remove(c.mesh);
      c.mesh.geometry.dispose();
      c.mesh.material.dispose();
      casings.splice(i,1);
    }
  }
}

function respawnBot(bot){
  bot.hp=100;

  bot.mesh.position.x=bot.team==='blue'
    ? -29+Math.random()*8
    : 21+Math.random()*8;

  bot.mesh.position.z=-17+Math.random()*34;
  bot.mesh.position.y=terrainHeight(bot.mesh.position.x,bot.mesh.position.z);
  bot.cd=1;
}

function pointBlocked(x,z){
  for(const o of obstacles){
    if(o.type==='box'){
      if(
        Math.abs(x-o.x)<o.w/2+0.45 &&
        Math.abs(z-o.z)<o.d/2+0.45
      ){
        return true;
      }
    }else if(o.type==='circle'){
      const dx=x-o.x;
      const dz=z-o.z;
      if(dx*dx+dz*dz<(o.r+0.42)*(o.r+0.42)){
        return true;
      }
    }
  }

  return false;
}


function vehiclePositionBlocked(v,nx,nz){
  if(Math.abs(nx)>248||Math.abs(nz)>168) return true;
  if(pointBlocked(nx,nz)) return true;
  for(const o of vehicles){ if(o===v||!o.mesh.visible) continue; const dx=nx-o.mesh.position.x,dz=nz-o.mesh.position.z; if(dx*dx+dz*dz<(v.radius+o.radius-.5)*(v.radius+o.radius-.5)) return true; }
  return false;
}
function damageVehicle(v,amount,attackerTeam){
  if(!v||v.hp<=0||v.team===attackerTeam) return;
  v.hp-=amount;
  if(v.hp<=0){ createExplosion(v.mesh.position.clone().add(new THREE.Vector3(0,1.5,0)),6.5); if(v.occupiedBy&&v.occupiedBy!=='player'){ const b=v.occupiedBy;b.vehicle=null;b.mesh.visible=true;respawnBot(b); } if(v.occupiedBy==='player'){ player.hp=0; activeVehicle=null; setTankInterior(false); setHeliInterior(false); updateVehicleUI(); } v.occupiedBy=null; v.mesh.visible=false; setTimeout(()=>{ v.hp=v.maxHp; v.mesh.visible=true; v.mesh.position.copy(v.spawn||v.mesh.position); v.mesh.position.y=mapHeight(v.mesh.position.x,v.mesh.position.z)+(v.type==='heli'?1.15:0); },7000); }
}
function nearestEnemyVehicle(team,from,max=70){ let best=null,bd=max; for(const v of vehicles){ if(!v.mesh.visible||v.team===team||v.hp<=0) continue; const d=from.distanceTo(v.mesh.position); if(d<bd){bd=d;best=v;} } return best; }
function nearestEnemyBotPosition(b){ let best=null,bd=1e9; for(const e of bots){ if(e===b||e.team===b.team||e.vehicle||!e.mesh.visible) continue; const d=b.mesh.position.distanceTo(e.mesh.position); if(d<bd){bd=d;best=e;} } return best; }
function updateBotVehicles(dt){
  if(currentMap!=='mountain') return;
  for(const b of bots){ if(b.vehicle) continue; for(const v of vehicles){ if(v.occupiedBy||!v.mesh.visible||v.team!==b.team) continue; if(b.mesh.position.distanceTo(v.mesh.position)<4.2){v.occupiedBy=b;b.vehicle=v;b.mesh.visible=false;break;} } }
  for(const v of vehicles){
    if(!v.mesh.visible||!v.occupiedBy||v.occupiedBy==='player') continue;
    const b=v.occupiedBy; const enemyBot=nearestEnemyBotPosition(b); const enemyVeh=nearestEnemyVehicle(b.team,v.mesh.position,85); let target=null,targetVehicle=null;
    if(enemyVeh && (!enemyBot || v.mesh.position.distanceTo(enemyVeh.mesh.position)<v.mesh.position.distanceTo(enemyBot.mesh.position)+12)){target=enemyVeh.mesh.position;targetVehicle=enemyVeh;} else if(enemyBot) target=enemyBot.mesh.position; else target=(b.team==='blue'?flags.red?.home:flags.blue?.home)||new THREE.Vector3(0,0,0);
    const dx=target.x-v.mesh.position.x,dz=target.z-v.mesh.position.z,d=Math.hypot(dx,dz)||1; const desired=Math.atan2(dx,dz); let diff=Math.atan2(Math.sin(desired-v.mesh.rotation.y),Math.cos(desired-v.mesh.rotation.y)); v.mesh.rotation.y+=THREE.MathUtils.clamp(diff,-v.turn*dt,v.turn*dt); const dir=new THREE.Vector3(-Math.sin(v.mesh.rotation.y),0,-Math.cos(v.mesh.rotation.y));
    const speedMul=v.type==='tank'?.62:.46; const nx=v.mesh.position.x+dir.x*v.speed*speedMul*dt,nz=v.mesh.position.z+dir.z*v.speed*speedMul*dt; if(d>(v.type==='tank'?15:20)&&!vehiclePositionBlocked(v,nx,nz)){v.mesh.position.x=nx;v.mesh.position.z=nz;}
    if(v.type==='tank') v.mesh.position.y=mapHeight(v.mesh.position.x,v.mesh.position.z); else {v.altitude=Math.max(v.altitude,7);v.mesh.position.y=mapHeight(v.mesh.position.x,v.mesh.position.z)+v.altitude;v.rotor.rotation.y+=dt*24;if(v.tailRotor)v.tailRotor.rotation.x+=dt*30;}
    v.cooldown-=dt; if(v.cooldown<=0&&d<(v.type==='tank'?58:72)){
      if(targetVehicle){damageVehicle(targetVehicle,v.type==='tank'?72:42,b.team);} else if(enemyBot){enemyBot.hp-=v.type==='tank'?80:35;if(enemyBot.hp<=0){if(b.team==='blue')blueScore++;else redScore++;respawnBot(enemyBot);}} v.cooldown=v.type==='tank'?1.5:.7;
    }
  }
}
function updateCaptureFlags(dt){
  if(currentMap!=='mountain'||!flags.blue||!flags.red)return;
  for(const team of ['blue','red']){ const enemy=team==='blue'?'red':'blue'; const f=flags[enemy]; let count=0; for(const b of bots){ if(b.team===team&&!b.vehicle&&b.mesh.visible&&b.mesh.position.distanceTo(f.home)<5) count++; } if(count>=2){ ctf[team+'Captures']+=dt; if(ctf[team+'Captures']>5){ if(team==='blue')blueScore+=5; else redScore+=5; ctf[team+'Captures']=0; } } else ctf[team+'Captures']=Math.max(0,ctf[team+'Captures']-dt*.5); }
}
function respawnBot(bot){ bot.hp=100; if(currentMap==='mountain'){ bot.mesh.position.x=bot.team==='blue'?-220+Math.random()*18:202+Math.random()*18; bot.mesh.position.z=-45+Math.random()*90; bot.mesh.position.y=mapHeight(bot.mesh.position.x,bot.mesh.position.z); } else { bot.mesh.position.x=bot.team==='blue'?-29+Math.random()*8:21+Math.random()*8; bot.mesh.position.z=-17+Math.random()*34; bot.mesh.position.y=terrainHeight(bot.mesh.position.x,bot.mesh.position.z);} bot.cd=1; }
function shootLauncher(){
  if(!running||activeVehicle||player.shootCd>0)return; player.shootCd=1.05; recoil=1.35; raycaster.setFromCamera(new THREE.Vector2(0,0),camera); const enemyBodies=bots.filter(b=>b.team==='red').flatMap(b=>b.mesh.children.filter(o=>o.isMesh)); const vehMeshes=vehicles.filter(v=>v.team!=='blue'&&v.mesh.visible).map(v=>v.mesh); const hits=raycaster.intersectObjects([...bulletBlockers,...enemyBodies,...vehMeshes],true); if(!hits.length)return; const pt=hits[0].point; createExplosion(pt,5.5); for(const b of bots){if(b.team==='red'&&!b.vehicle){const d=b.mesh.position.distanceTo(pt);if(d<5.5){b.hp-=Math.max(0,120-d*15);if(b.hp<=0){blueScore++;respawnBot(b);}}}} for(const v of vehicles){if(v.team!=='blue'&&v.mesh.visible&&v.mesh.position.distanceTo(pt)<7)damageVehicle(v,110,'blue');}
}
const originalShootPlayer=shootPlayer;
shootPlayer=function(){ if(!activeVehicle&&playerWeaponMode==='launcher'){shootLauncher();return;} return originalShootPlayer(); };
function updateWeaponSwitchUI(){ const b=document.getElementById('weaponSwitchBtn'); if(!b)return; b.textContent=playerWeaponMode==='rifle'?'CAMBIAR: LANZACOHETES':'CAMBIAR: RIFLE'; b.style.display=activeVehicle?'none':''; if(weapon) weapon.visible=!activeVehicle&&playerWeaponMode==='rifle'; }
addEventListener('keydown',e=>{
  keys[e.key.toLowerCase()]=true;

  if(e.key.toLowerCase()==='r'){
    startReload();
  }

  if(e.key.toLowerCase()==='e') toggleVehicle();

  if(e.code==='Space'){
    e.preventDefault();
    jumpPlayer();
  }

  if(e.key.toLowerCase()==='c'){
    toggleCrouch();
  }

  if(e.key==='Escape' && running){
    running=false;
    isAiming=false;
    aimBlend=0;
    stopRendererOnly();
    game.classList.add('hidden');
    menu.classList.remove('hidden');
  }
});

addEventListener('keyup',e=>{
  keys[e.key.toLowerCase()]=false;
});

addEventListener('mousemove',e=>{
  if(!running)return;

  if(document.pointerLockElement===renderer?.domElement){
    yaw-=e.movementX*0.0022;
    pitch-=e.movementY*0.0022;
    pitch=Math.max(-1.35,Math.min(1.35,pitch));
  }
});


document.addEventListener('contextmenu',e=>{
  if(running)e.preventDefault();
});


document.addEventListener('mousedown',e=>{
  if(!running)return;

  if(e.button===2){
    if(player.reload<=0){
      isAiming=!isAiming;
    }
    e.preventDefault();
  }
});

document.addEventListener('mousedown',()=>{
  if(!running)return;

  if(matchMedia('(pointer:fine)').matches){
    if(document.pointerLockElement!==renderer.domElement){
      renderer.domElement.requestPointerLock?.();
    }else{
      shootPlayer();
    }
  }
});

renderHost.addEventListener('touchstart',e=>{
  if(!running)return;
  const t=e.touches[0];
  touchingLook=true;
  lastTouchX=t.clientX;
  lastTouchY=t.clientY;
},{passive:true});

renderHost.addEventListener('touchmove',e=>{
  if(!running||!touchingLook)return;
  const t=e.touches[0];
  const dx=t.clientX-lastTouchX;
  const dy=t.clientY-lastTouchY;

  yaw-=dx*0.006;
  pitch-=dy*0.006;
  pitch=Math.max(-1.25,Math.min(1.25,pitch));

  lastTouchX=t.clientX;
  lastTouchY=t.clientY;
},{passive:true});

renderHost.addEventListener('touchend',()=>{
  touchingLook=false;
},{passive:true});



const joystick=document.getElementById('joystick');
const joystickKnob=document.getElementById('joystickKnob');
let joystickPointerId=null;

function updateJoystickFromPointer(clientX,clientY){
  if(!joystick||!joystickKnob)return;

  const rect=joystick.getBoundingClientRect();
  const cx=rect.left+rect.width/2;
  const cy=rect.top+rect.height/2;

  let dx=clientX-cx;
  let dy=clientY-cy;

  const max=rect.width*0.34;
  const len=Math.hypot(dx,dy);

  if(len>max){
    dx=dx/len*max;
    dy=dy/len*max;
  }

  joystickMove.x=dx/max;
  joystickMove.y=dy/max;

  joystickKnob.style.transform=
    `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
}

function resetJoystick(){
  joystickMove.x=0;
  joystickMove.y=0;
  if(joystickKnob){
    joystickKnob.style.transform='translate(-50%,-50%)';
  }
}

if(joystick){
  joystick.addEventListener('pointerdown',e=>{
    e.preventDefault();
    joystickPointerId=e.pointerId;
    joystick.setPointerCapture?.(e.pointerId);
    updateJoystickFromPointer(e.clientX,e.clientY);
  });

  joystick.addEventListener('pointermove',e=>{
    if(e.pointerId!==joystickPointerId)return;
    e.preventDefault();
    updateJoystickFromPointer(e.clientX,e.clientY);
  });

  const endJoystick=e=>{
    if(e.pointerId!==joystickPointerId)return;
    joystickPointerId=null;
    resetJoystick();
  };

  joystick.addEventListener('pointerup',endJoystick);
  joystick.addEventListener('pointercancel',endJoystick);
  joystick.addEventListener('lostpointercapture',()=>{
    joystickPointerId=null;
    resetJoystick();
  });
}


const aimBtn=document.getElementById('aimBtn');

if(aimBtn){
  aimBtn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    if(!running || player.reload>0)return;
    isAiming=!isAiming;
    aimBtn.textContent=isAiming?'SALIR MIRA':'APUNTAR';
  });
}


const vehicleBtn=document.getElementById('vehicleBtn');
const jumpBtn=document.getElementById('jumpBtn');
const crouchBtn=document.getElementById('crouchBtn');

if(vehicleBtn){
  vehicleBtn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    toggleVehicle();
  });
}

if(jumpBtn){
  jumpBtn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    jumpPlayer();
  });
}

if(crouchBtn){
  crouchBtn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    toggleCrouch();
  });
}

document.getElementById('fireBtn').addEventListener('touchstart',e=>{
  e.preventDefault();
  shootPlayer();
},{passive:false});

document.getElementById('fireBtn').addEventListener('mousedown',shootPlayer);

const tankCannonBtn=document.getElementById('tankCannonBtn');
const tankMgBtn=document.getElementById('tankMgBtn');
const tankExitBtn=document.getElementById('tankExitBtn');
if(tankCannonBtn){
  tankCannonBtn.addEventListener('pointerdown',e=>{e.preventDefault(); if(activeVehicle?.type==='heli') shootHeliWeapon('missile'); else {tankWeaponMode='cannon';shootTankWeapon('cannon');}});
}
if(tankMgBtn){
  tankMgBtn.addEventListener('pointerdown',e=>{e.preventDefault(); if(activeVehicle?.type==='heli') shootHeliWeapon('mg'); else {tankWeaponMode='mg';shootTankWeapon('mg');}});
}
if(tankExitBtn){
  tankExitBtn.addEventListener('pointerdown',e=>{e.preventDefault();toggleVehicle();});
}


const heliUpBtn=document.getElementById('heliUpBtn');
const heliDownBtn=document.getElementById('heliDownBtn');
function bindHold(btn,setter){
  if(!btn) return;
  btn.addEventListener('pointerdown',e=>{e.preventDefault();setter(true);});
  ['pointerup','pointercancel','pointerleave'].forEach(ev=>btn.addEventListener(ev,()=>setter(false)));
}
bindHold(heliUpBtn,v=>heliUpHeld=v);
bindHold(heliDownBtn,v=>heliDownHeld=v);

addEventListener('resize',()=>{
  if(!renderer||!camera)return;

  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight,false);
});
