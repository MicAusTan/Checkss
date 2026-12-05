// Chess Royale tower balance check: sends fixed attack waves at one enemy Bastion (with the Fortress behind it, no defenders) under several tower settings and prints what happens.
// Run: node tools/royale_balance.js   (edit `cfgs` / `comps` to try your own numbers; the aim is "no single card solos a Bastion, two cards can").
const R=require('../royale.js'); const C='\u03b3';
const COST=t=>R.CARDS[t]?R.CARDS[t].cost:1;
function wave(cfg, units){ // attackers (white) at the left bridge vs the black left Bastion + Fortress, nothing else
  const g=R.create({seed:1,shuffle:false,cfg}); g.st.towers.filter(t=>t.side==='w').forEach(t=>t.hp=t.maxhp=999);
  const bast=g.st.towers.find(t=>t.side==='b'&&t.kind==='bastion'&&t.x0<5), start=bast.hp, F=g.st.towers.find(t=>t.side==='b'&&t.kind==='fortress'); const fs=F.hp;
  units.forEach(([t,x,y])=>{const u=g._.place('w',t,x,y,{ready:0});});
  let tick=0, killedAt=null; while(tick<120&&g.st.units.some(u=>u.side==='w')){g.step();tick++; if(bast.hp<=0&&killedAt==null)killedAt=tick;}
  const left=g.st.units.filter(u=>u.side==='w').length;
  return {bastion: bast.hp<=0?('dead@'+(killedAt/4).toFixed(0)+'s'):bast.hp+'/'+start, fortress:F.hp+'/'+fs, survivors:left, secs:(tick/4).toFixed(0)};
}
const comps={
 'Queen (7)':[['q',2,8]],
 'Queen+Phalanx (9)':[['q',2,8],['p',1,7],['p',2,7],['p',3,7]],
 '2 Rooks (8)':[['r',2,7],['r',3,7]],
 'Knight+Bishop (6)':[['n',2,7],['b',3,7]],
 'Camel+Queen (11)':[[C,1,7],['q',2,8]],
 '5 Pawns (5)':[['p',1,8],['p',2,8],['p',3,8],['p',2,7],['p',3,7]],
};
const cfgs={
 'now (Bastion 20hp 2/2s, Fortress 28hp 3/3s)':{},
 'was (Bastion 14hp)':{BASTION_HP:14},
 'old (24/12hp, 2/3s & 2/4s)':{FORTRESS_HP:24,BASTION_HP:12,FORTRESS_DMG:2,FORTRESS_CD:12,BASTION_DMG:2,BASTION_CD:16},
 'weaker (Bastion 12hp 2/2s, Fortress 24hp 3/3s)':{BASTION_HP:12,FORTRESS_HP:24},
 'stronger (Bastion 16hp 2/2s, Fortress 32hp 3/3s)':{BASTION_HP:16,FORTRESS_HP:32},
};
for(const [cn,cfg] of Object.entries(cfgs)){console.log('\n'+cn); for(const [n,u] of Object.entries(comps)) console.log(('  '+n).padEnd(24),JSON.stringify(wave(cfg,u)));}
