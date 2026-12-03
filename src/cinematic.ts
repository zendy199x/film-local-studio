import type {Blueprint,Shot} from './contracts.ts';
export function cinematicEnabled(){return process.env.STUDIO_CINEMATIC_GUARD==='1';}
// Do not change the user's art direction or plot. High controls generation size, not export size.
export function generationSize(b:Pick<Blueprint,'quality'|'width'|'height'>){const [w,h]=b.quality==='high'?[1024,576]:b.quality==='draft'?[640,384]:[768,448];return b.width>b.height?{width:w,height:h}:{width:h,height:w};}
export function guardCinematic(b:Blueprint){
 if(!cinematicEnabled()||b.quality!=='high'){return;}
 for(const s of b.shots){
  const speed=s.h3Speed||process.env.STUDIO_H3_SPEED||'auto';
  if(s.engine==='h3'&&['flex','tristep','turbo'].includes(speed)){
   throw new Error(s.id+': High cinematic quality does not allow an explicitly locked accelerated lane; use auto so take 1 is fast-checked and any failed take falls back to High Best.');
  }
 }
}
export function cinematicMotionExpected(s:Shot){return s.motionExpected??(cinematicEnabled()&&!/\b(static|locked.off|still|stationary)\b/i.test(s.camera));}
export const cinematicStill='Cinematic feature-film composition in the chosen art style; coherent spatial depth appropriate to the chosen medium, motivated key and fill light, material texture and contact shadows, readable eye lines, natural anatomy and expressive but subtle acting. Avoid flat cutout appearance, excessive blur, text overlays and random props.';
export const cinematicMotion='Natural weight transfer and inertia, anticipatory movement and follow-through, stable anatomy and spatial relationships, coherent parallax, deliberate camera acceleration, consistent shadows, no unintended morphing or jump cuts. Time each visible contact and sound cue to the described action. Hold the emotional reaction at the end when appropriate.';

export function assertNativeQuality(b:Blueprint,stream:{width?:number;height?:number}){if(!cinematicEnabled()||b.quality!=='high'){return;}const want=generationSize(b);if(!stream.width||!stream.height||stream.width<want.width||stream.height<want.height){throw new Error(`High render returned ${stream.width}x${stream.height}; expected at least ${want.width}x${want.height}. Check model/runner quality; do not silently upscale.`);}}
