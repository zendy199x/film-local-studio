import type { Blueprint, Shot } from './contracts.ts';
export type Continuity = { profiles: Record<string,{wardrobes:Record<string,string>;initial:string}>; props: Record<string,{description:string;initial:string}>; beats:{id:string;purpose:string}[] };
export type PropTransition = {from:string;to:string;reason:string};
export type Direction = { beat:string; purpose:string; emotion:string; screenDirection:string; wardrobeIds:Record<string,string>; propBefore:Record<string,string>; propAfter:Record<string,string>; propTransitions?:Record<string,PropTransition>; startFrame:string; endFrame:string; wardrobeChangeReason?:Record<string,string>; matchPrevious?:boolean; musicGain?:number };
const valid=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0;
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const own=(x:object,k:string)=>Object.hasOwn(x,k);
export const continuityContract=`Continuity ledger — mandatory deterministic preflight:
1. Initialize a global state map from continuity.props[id].initial and character initial wardrobe IDs. Walk ALL shots in chronological order, including across locations and time jumps; absent props retain their last state.
2. For every prop used, propBefore[id] must be a VERBATIM COPY (case, punctuation, spacing included) of its latest recorded state, NOT a paraphrase. propAfter[id] must use the same ID and a nonempty state. If unchanged, copy propBefore exactly. Changes shown on screen go in action, startFrame/endFrame and propAfter. Never place a change that happens during the shot in propBefore.
3. A justified off-screen change between cuts may use direction.propTransitions: {"envelope":{"from":"Open on the desk.","to":"In Minh's pocket.","reason":"After leaving the clinic, Minh puts the envelope in his pocket before the next scene."}}. from MUST equal the last ledger state verbatim, to MUST equal this shot's propBefore[id] verbatim. Only use this for a plausible omitted event, never on the first shot or with matchPrevious:true; never hide a major story beat. Do not add transitions for mere paraphrases: reuse the existing string instead. Both propBefore and propAfter must contain that ID. The reason is story context, not an extra on-screen action. No automatic resets.
4. Always supply wardrobeIds, propBefore and propAfter objects, even empty {}. Each wardrobe change needs wardrobeChangeReason as an OBJECT keyed by the changed character ID, e.g. {"minh":"Puts on a protective apron for work."}, not a string. Use declared IDs and exact wardrobe keys. All beats must occur in declared order.
5. Before emitting JSON, simulate the ledger from the initial states through every shot; apply any explicit propTransitions, compare every propBefore with the ledger, then update with propAfter. Check wardrobe changes, matchPrevious, dialogue, selected output settings and licensing. Repair ALL inconsistencies in your draft, then repeat the check. Return only the final JSON, never the internal ledger or analysis. Do not delete props or dialogue to evade validation.`;
type ContinuityCheck={
  continuity:Continuity;
  state:Record<string,string>;
  last:Record<string,string>;
  wardrobeState:Record<string,string>;
  issue:(message:string)=>void;
};

function failContinuity(message:string):never{
  throw new Error('Continuity: '+message);
}

function validateContinuityDefinition(b:Blueprint,c:Continuity){
  if(!record(c.profiles)||!record(c.props)||!Array.isArray(c.beats)||!c.beats.length){
    failContinuity('profiles, props, beats required');
  }
  const unique=new Set(c.beats.map(item=>item?.id));
  if(unique.size!==c.beats.length||c.beats.some(item=>!item||!valid(item.id)||!valid(item.purpose))){
    failContinuity('invalid beats');
  }
  for(const person of b.characters){
    const profile=c.profiles[person.id];
    const invalid=!profile||!record(profile.wardrobes)||!own(profile.wardrobes,profile.initial)
      ||!valid(profile.wardrobes[profile.initial])
      ||Object.values(profile.wardrobes).some(value=>!valid(value));
    if(invalid){failContinuity('missing wardrobe profile '+person.id);}
  }
  return unique;
}

function continuityState(c:Continuity,issue:(message:string)=>void):ContinuityCheck{
  const state:Record<string,string>=Object.create(null);
  const last:Record<string,string>=Object.create(null);
  for(const [id,prop] of Object.entries(c.props)){
    if(!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)||!prop||!valid(prop.description)||!valid(prop.initial)){
      failContinuity('invalid prop '+id);
    }
    state[id]=prop.initial;
    last[id]='continuity.props.initial';
  }
  return {
    continuity:c,
    state,
    last,
    wardrobeState:Object.fromEntries(Object.entries(c.profiles).map(([id,profile])=>[id,profile.initial])),
    issue
  };
}

function checkBeat(check:ContinuityCheck,d:Direction,shotId:string,previous:number,seen:Set<string>){
  const index=check.continuity.beats.findIndex(beat=>beat.id===d.beat);
  if(index<0||index<previous||index>previous+1){check.issue('beat order '+shotId);}
  if(index<0){return previous;}
  seen.add(d.beat);
  return index;
}

function checkDirectionFields(d:Direction,shotId:string,issue:ContinuityCheck['issue']){
  for(const key of ['purpose','emotion','screenDirection','startFrame','endFrame'] as const){
    if(!valid(d[key])){issue(shotId+' missing '+key);}
  }
}

function checkWardrobes(check:ContinuityCheck,s:Shot,d:Direction){
  if(d.wardrobeChangeReason!==undefined&&!record(d.wardrobeChangeReason)){
    check.issue(s.id+' wardrobeChangeReason must be an object keyed by character ID');
  }
  for(const id of s.cast){
    const wardrobe=d.wardrobeIds[id];
    const known=own(check.continuity.profiles[id].wardrobes,wardrobe)
      &&valid(check.continuity.profiles[id].wardrobes[wardrobe]);
    if(!known){check.issue(s.id+' unknown wardrobe '+id);}
    if(check.wardrobeState[id]!==wardrobe&&!valid(d.wardrobeChangeReason?.[id])){
      check.issue(s.id+' unexplained wardrobe change '+id);
    }
    check.wardrobeState[id]=wardrobe;
  }
  for(const id of Object.keys(d.wardrobeIds)){
    if(!s.cast.includes(id)){check.issue(s.id+' wardrobe outside cast '+id);}
  }
}

function applyPropTransitions(check:ContinuityCheck,s:Shot,d:Direction,index:number){
  if(d.propTransitions===undefined){return;}
  if(!record(d.propTransitions)){
    check.issue(s.id+' propTransitions must be an object');
    return;
  }
  for(const [id,transition] of Object.entries(d.propTransitions)){
    const validTransition=index>0&&!d.matchPrevious&&own(check.state,id)
      &&own(d.propBefore,id)&&own(d.propAfter,id)&&record(transition)
      &&valid(transition.reason)&&valid(transition.from)&&valid(transition.to)
      &&transition.from!==transition.to&&transition.from===check.state[id]
      &&transition.to===d.propBefore[id];
    if(!validTransition){
      check.issue(s.id+' invalid prop transition '+id+'; require previous state, exact propBefore target, reason, both prop maps, and a cut after the first shot');
      continue;
    }
    check.state[id]=transition.to;
    check.last[id]=s.id+'.propTransitions';
  }
}

function checkPropBefore(check:ContinuityCheck,s:Shot,d:Direction){
  for(const [id,value] of Object.entries(d.propBefore)){
    if(!own(check.state,id)){
      check.issue(s.id+' unknown prop '+id);
      continue;
    }
    if(!valid(value)||check.state[id]!==value){
      check.issue(s.id+' prop mismatch '+id+' expected '+JSON.stringify(check.state[id])+' (from '+check.last[id]+'); received '+JSON.stringify(value));
    }
  }
}

function checkPropAfter(check:ContinuityCheck,s:Shot,d:Direction){
  for(const [id,value] of Object.entries(d.propAfter)){
    if(!own(check.state,id)||!own(d.propBefore,id)||!valid(value)){
      check.issue(s.id+' prop change without before '+id);
      continue;
    }
    check.state[id]=value;
    check.last[id]=s.id+'.propAfter';
  }
}

function checkMatchPrevious(b:Blueprint,s:Shot,d:Direction,index:number,issue:ContinuityCheck['issue']){
  if(!d.matchPrevious){return;}
  const previous=b.shots[index-1];
  const sameLocation=previous?.location===s.location;
  const sameCast=previous?.cast.join()===s.cast.join();
  const sameWardrobe=JSON.stringify(previous?.direction?.wardrobeIds)===JSON.stringify(d.wardrobeIds);
  if(!sameLocation||!sameCast||!sameWardrobe){
    issue(s.id+' matchPrevious requires same location/cast/wardrobe');
  }
}

function checkShot(check:ContinuityCheck,b:Blueprint,s:Shot,index:number,previous:number,seen:Set<string>){
  const d=s.direction;
  if(!d){
    check.issue('missing direction '+s.id);
    return previous;
  }
  const nextBeat=checkBeat(check,d,s.id,previous,seen);
  checkDirectionFields(d,s.id,check.issue);
  if(!record(d.wardrobeIds)||!record(d.propBefore)||!record(d.propAfter)){
    check.issue(s.id+' state missing: wardrobeIds, propBefore, propAfter must be objects (use {} for no props)');
    return nextBeat;
  }
  checkWardrobes(check,s,d);
  applyPropTransitions(check,s,d,index);
  checkPropBefore(check,s,d);
  checkPropAfter(check,s,d);
  checkMatchPrevious(b,s,d,index,check.issue);
  if(d.musicGain!==undefined&&(!Number.isFinite(d.musicGain)||d.musicGain<0||d.musicGain>1)){
    check.issue(s.id+' invalid musicGain');
  }
  return nextBeat;
}

export function checkContinuity(b:Blueprint) {
  if(!b.continuity){return;}
  const unique=validateContinuityDefinition(b,b.continuity);
  const issues:string[]=[];
  const check=continuityState(b.continuity,message=>issues.push(message));
  const seen=new Set<string>();
  let previous=-1;
  for(const [index,shot] of b.shots.entries()){
    previous=checkShot(check,b,shot,index,previous,seen);
  }
  if(seen.size!==unique.size){check.issue('unused story beat');}
  if(issues.length){
    failContinuity(`${issues.length} issue(s)\n`+issues.map((message,index)=>`${index+1}. ${message}`).join('\n'));
  }
}
export function continuityPrompt(b:Blueprint,s:Shot){const d=s.direction;if(!d||!b.continuity){return '';}const c=b.continuity;return `Exact wardrobe: ${s.cast.map(id=>id+': '+c.profiles[id].wardrobes[d.wardrobeIds[id]]).join('; ')}. Story purpose: ${d.purpose}. Emotion: ${d.emotion}. Screen direction: ${d.screenDirection}. Props at start: ${Object.entries(d.propBefore).map(([id,v])=>c.props[id].description+' ('+v+')').join('; ')}. `}
