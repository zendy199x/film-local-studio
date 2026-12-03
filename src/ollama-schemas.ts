export const visionJudgmentSchema = {
    type:'object',
    additionalProperties:false,
    required:['pass','identity','style','composition','continuity','defects','repair'],
    properties:{
        pass:{type:'boolean',description:'True only if every candidate can be accepted. A true pass REQUIRES an empty defects array and empty repair string.'},
        identity:{type:'number',minimum:0,maximum:1},
        style:{type:'number',minimum:0,maximum:1},
        composition:{type:'number',minimum:0,maximum:1},
        continuity:{type:'number',minimum:0,maximum:1},
        defects:{type:'array',description:'Only blocking candidate defects. Must be [] when pass is true. Never include praise, summaries, observations of correct details or non-blocking notes.',items:{type:'string',maxLength:160},maxItems:12},
        repair:{type:'string',maxLength:480,description:'One concise corrective instruction for the next take. Must be an empty string when pass is true.'}
    }
} as const;

export const styleJudgmentSchema = {
    type:'object',
    additionalProperties:false,
    required:['style','medium','defects','repair'],
    properties:{
        style:{type:'number',minimum:0,maximum:1},
        medium:{type:'string',maxLength:40},
        defects:{type:'array',items:{type:'string',maxLength:120},maxItems:4},
        repair:{type:'string',maxLength:240}
    }
} as const;

export const styleScoreSchema = {
    type:'object',
    additionalProperties:false,
    required:['style'],
    properties:{style:{type:'number',minimum:0,maximum:1}}
} as const;

export const styleThinkingParseSchema = {
    type:'object',
    additionalProperties:false,
    required:['found','style'],
    properties:{
        found:{type:'boolean'},
        style:{type:'number',minimum:0,maximum:1}
    }
} as const;

export const assetAuditSchema = {
    type:'object',
    additionalProperties:false,
    required:['personCount','subjectCount','collage','repeatedSubjects','text','wrongSubject','defects','repair'],
    properties:{
        personCount:{type:'integer',minimum:0},
        subjectCount:{type:'integer',minimum:0},
        collage:{type:'boolean'},
        repeatedSubjects:{type:'boolean'},
        text:{type:'boolean',description:'True for any visible printed, handwritten or letter-like marks on the candidate, even when too small or blurred to read.'},
        wrongSubject:{type:'boolean'},
        defects:{type:'array',items:{type:'string',maxLength:120},maxItems:6},
        repair:{type:'string',maxLength:240}
    }
} as const;

export const mediumRiskSchema = {
    type:'object',
    additionalProperties:false,
    required:['photoreal','toy','collage'],
    properties:{
        photoreal:{type:'boolean'},
        toy:{type:'boolean'},
        collage:{type:'boolean'}
    }
} as const;

export const revisionProposalSchema = {
    type:'object',
    additionalProperties:false,
    required:['patch','note'],
    properties:{
        patch:{
            type:'object',
            additionalProperties:true,
            properties:{
                framing:{type:'string'},camera:{type:'string'},action:{type:'string'},lighting:{type:'string'},sound:{type:'string'},
                soundMode:{enum:['native','regenerate','silent']},dialogue:{type:['object','null']},direction:{type:'object'},referenceIds:{type:'array',items:{type:'string'},maxItems:12},endKeyframe:{type:'boolean'},motionExpected:{type:'boolean'},cinematic:{type:'object'}
            }
        },
        note:{type:'string'}
    }
} as const;

export const blueprintSchema = {
    type:'object',
    additionalProperties:true,
    required:['schemaVersion','id','title','style','fps','subtitles','width','height','imageEngine','quality','usage','characters','locations','shots','music'],
    properties:{
        schemaVersion:{const:1},
        id:{type:'string'},
        title:{type:'string'},
        style:{type:'string'},
        fps:{enum:[24,30,60,120]},
        subtitles:{enum:['none','en','vi','both']},
        width:{type:'integer'},
        height:{type:'integer'},
        imageEngine:{enum:['flux3','h3image','mflux','auto']},
        quality:{enum:['draft','standard','high']},
        usage:{enum:['personal','commercial']},
        mediaRoute:{enum:['auto','phosphene','wan','multi']},
        upscaleMethod:{enum:['lanczos','ai','auto']},
        takeCount:{enum:[1,2,3]},
        characters:{type:'array',minItems:1,maxItems:100,items:{type:'object',additionalProperties:true,required:['id','description','voice'],properties:{id:{type:'string'},description:{type:'string'},voice:{enum:['ryan','aiden','serena','vivian','uncle_fu','dylan','eric','ono_anna','sohee']}}}},
        locations:{type:'array',minItems:1,maxItems:100,items:{type:'object',additionalProperties:true,required:['id','description'],properties:{id:{type:'string'},description:{type:'string'}}}},
        shots:{type:'array',minItems:1,maxItems:100,items:{type:'object',additionalProperties:true,required:['id','seconds','cast','location','wardrobe','framing','camera','action','lighting','sound','engine'],properties:{id:{type:'string'},seconds:{type:'number',minimum:1,maximum:10},cast:{type:'array',items:{type:'string'}},location:{type:'string'},wardrobe:{type:'string'},framing:{type:'string'},camera:{type:'string'},action:{type:'string'},lighting:{type:'string'},sound:{type:'string'},engine:{enum:['h3','ltx']},soundMode:{enum:['native','regenerate','silent']},referenceIds:{type:'array',items:{type:'string'},maxItems:12}}}},
        music:{type:'object',additionalProperties:true,required:['mode'],properties:{mode:{enum:['none','file','yue2']},file:{type:'string'},style:{type:'string'},nonCommercialAccepted:{type:'boolean'},rights:{type:'object',additionalProperties:false,required:['basis','confirmed'],properties:{basis:{enum:['owned','licensed']},confirmed:{type:'boolean'},source:{type:'string'}}}}},
        review:{type:'object',additionalProperties:true,required:['mode','attempts','threshold'],properties:{mode:{enum:['technical','vision']},attempts:{enum:[1,2,3]},threshold:{type:'number',minimum:.5,maximum:1},speech:{type:'boolean'}}},
        sequence:{type:'object',additionalProperties:false,required:['mode'],properties:{mode:{enum:['auto','native','per-shot']},maxShots:{enum:[2,3,4]}}}
    }
} as const;
