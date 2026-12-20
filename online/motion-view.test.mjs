import test from 'node:test';
import assert from 'node:assert/strict';
import {motionView} from './public/motion.js';
import {fdTownBlocked,FD_TOWN_W,FD_TOWN_H} from './town.mjs';
import {CONFIG} from './server.mjs';

const hero=(id,x,y,props={})=>Object.freeze({id,x,y,dx:1,dy:0,moving:false,attacking:false,...props});
const me=hero('a',300,300),peer=hero('b',330,320);
const meadow=Object.freeze({map:'meadow',width:1920,height:1280});
function scene(players=[me],progress={},world=meadow){
  return Object.freeze({self:players[0].id,world,players:Object.freeze(players),progress:Object.freeze({hp:100,...progress})});
}
function start(state=scene()){
  const poses=motionView();
  poses.sync(state,0,true);
  poses.frame(0);
  return poses;
}
function at(poses,time,p=me){
  poses.frame(time);
  return poses.actor(p);
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

test('local input moves before the next reply, caps travel and settles after release',()=>{
  for(const [x,y] of [[1,0],[1,1],[0,-1],[-1,1]]){
    const poses=start();
    poses.input(x,y,0);
    const first=at(poses,16);
    assert.ok((first.x-me.x)*x+(first.y-me.y)*y>0);
    assert.ok(Math.abs(distance(first,me)-CONFIG.speed*.016)<.2);
    for(let now=32;now<=224;now+=16)assert.ok(distance(at(poses,now),me)<=21);
    poses.input(0,0,224);
    for(let now=240;now<=512;now+=16)at(poses,now);
    assert.equal(distance(poses.actor(me),me),0);
    assert.equal(poses.active(),false);
    assert.deepEqual([me.x,me.y,me.moving],[300,300,false]);
  }
});

test('late replies cannot leave a hero running indefinitely or carry prediction through a reset',()=>{
  const poses=start();
  poses.input(1,0,0);
  assert.ok(at(poses,20).x>me.x);
  for(let now=40;now<=680;now+=20)assert.ok(distance(at(poses,now),me)<=21);
  assert.equal(distance(poses.actor(me),me),0);
  poses.reset();
  assert.equal(poses.active(),false);
  assert.equal(poses.actor(me),me);
  const next=hero('c',303,302);
  poses.sync(scene([next]),700,true);
  assert.equal(distance(at(poses,740,next),next),0);
});

test('reversing before an acknowledgement turns from the current pose without a jump',()=>{
  const poses=start();
  poses.input(1,0,0);
  const previousX=at(poses,48).x;
  assert.ok(previousX>me.x);
  poses.input(-1,0,48);
  assert.equal(at(poses,48).x,previousX);
  const reversed=at(poses,64);
  assert.ok(reversed.x<previousX&&reversed.x>me.x);
  assert.equal(reversed.dx,-1);
  const blocked=hero('a',303,300);
  poses.sync(scene([blocked],{ailments:{stun:2}}),80);
  assert.equal(distance(at(poses,80,blocked),blocked),0);
  assert.equal(poses.active(),false);
});

test('repeated keys cannot renew stale motion, and a fresh scene must not inherit a held direction',()=>{
  const walking=hero('a',300,300,{moving:true});
  const state=scene([walking]),poses=start(state);
  poses.input(1,0,0);
  assert.ok(at(poses,16,walking).x>walking.x);
  for(let t=40;t<=640;t+=40){
    poses.input(1,0,t);
    assert.ok(distance(at(poses,t,walking),walking)<=21);
  }
  assert.equal(distance(poses.actor(walking),walking),0);
  assert.equal(poses.active(),false);
  poses.sync(state,700,true);
  poses.sync(state,780);
  assert.equal(distance(at(poses,820,walking),walking),0);
  poses.input(0,-1,820);
  assert.ok(at(poses,836,walking).y<walking.y);
});

test('slow, immobilization and attack facing stay consistent with confirmed status',()=>{
  function advance(progress,p=me){
    const poses=start(scene([p],progress));
    poses.input(0,1,0);
    return at(poses,32,p);
  }
  const normal=advance({}),slow=advance({ailments:{slow:1}});
  assert.ok(slow.y>me.y&&slow.y<normal.y);
  for(const progress of [{ailments:{root:2}},{ailments:{stun:1}},{hp:0}]){
    assert.equal(distance(advance(progress),me),0);
  }
  const archer=hero('a',300,300,{weapon:'bow',attacking:true,dx:-1,dy:0});
  const shot=advance({},archer);
  assert.deepEqual([shot.dx,shot.dy,shot.attacking],[-1,0,true]);
});

test('predicted steps respect field edges and the town lamp footprint',()=>{
  for(const [p,x,y] of [[hero('a',23,23),-1,-1],[hero('a',1897,1257),1,1]]){
    const poses=start(scene([p]));
    poses.input(x,y,0);
    for(let t=16;t<200;t+=16){
      const view=at(poses,t,p);
      assert.ok(view.x>=22&&view.y>=22&&view.x<=meadow.width-22&&view.y<=meadow.height-22);
    }
  }
  const town={map:'town',width:FD_TOWN_W,height:FD_TOWN_H},walker=hero('a',846,304);
  assert.equal(fdTownBlocked(walker.x,walker.y),false);
  assert.equal(fdTownBlocked(walker.x+10,walker.y),true);
  const poses=start(scene([walker],{},town));
  poses.input(1,0,0);
  for(let t=16;t<200;t+=16){
    const view=at(poses,t,walker);
    assert.equal(fdTownBlocked(view.x,view.y),false);
  }
});

test('peer motion stays between confirmed endpoints, keeps equipment and stops drawing at rest',()=>{
  const poses=start(scene([me,peer]));
  const goal=hero('b',344,327,{moving:true,weapon:'staff',pet:'ม้า',level:7});
  poses.sync(scene([me,goal]),100);
  assert.ok(poses.active());
  let prior=peer.x,intermediate=false;
  for(let t=100;t<=340;t+=10){
    const view=at(poses,t,goal);
    assert.ok(view.x>=prior&&view.x<=goal.x&&view.y>=peer.y&&view.y<=goal.y);
    assert.deepEqual([view.weapon,view.pet,view.level],['staff','ม้า',7]);
    if(view.x>peer.x&&view.x<goal.x)intermediate=true;
    prior=view.x;
  }
  assert.ok(intermediate);
  assert.equal(distance(poses.actor(goal),goal),0);
  const stopped=hero('b',344,327);
  poses.sync(scene([me,stopped]),350);
  at(poses,600,stopped);
  assert.equal(poses.active(),false);
});

test('teleports, newly visible actors and fresh scenes discard positions from the old scene',()=>{
  for(const event of ['jump','visible','recovery','map','self']){
    const poses=start(scene([me,peer]));
    const walking=hero('b',340,320,{moving:true});
    poses.sync(scene([me,walking]),90);
    at(poses,110,walking);
    if(event==='visible')poses.sync(scene([me]),120);
    const other=hero('b',event==='jump'?540:345,325);
    const world=event==='map'?{map:'field',width:960,height:640}:meadow;
    const owner=event==='self'?hero('c',300,300):me;
    poses.sync(scene([owner,other],{},world),140,event==='recovery');
    assert.equal(distance(at(poses,140,other),other),0,event);
  }
});
