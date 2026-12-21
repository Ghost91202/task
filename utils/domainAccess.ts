// Project Adaptive — Domain Access Control & Content Relevance Engine
// Enforces domain isolation for Rooms, Groups, and Community Feed:
//   - Even PUBLIC rooms/groups restrict cross-domain users unless explicitly approved by an admin.
//   - Example: a Class 10th student cannot join a DSA / Software Dev room without admin approval.
//   - Example: a Working Professional cannot join a Study / Exam Prep room without admin approval.

import type { PersonaSubtype, UserPersona } from '../types/adaptive';
import type { ProfessionalJobRole } from '../types/roleIntelligence';

export type AccessDomain =
  | 'school_k12'
  | 'college_study'
  | 'competitive_exam'
  | 'software_tech'
  | 'design_creative'
  | 'business_freelance'
  | 'general';

export const DOMAIN_LABELS: Record<AccessDomain, string> = {
  school_k12: 'School (K-12)',
  college_study: 'College & University',
  competitive_exam: 'Competitive Exams',
  software_tech: 'Software & Tech / DSA',
  design_creative: 'Design & Creative',
  business_freelance: 'Business & Freelance',
  general: 'General Focus',
};

export interface UserDomainContext {
  persona: UserPersona;
  subtype: PersonaSubtype;
  jobRole: ProfessionalJobRole;
}

export function getUserDomain(ctx: UserDomainContext): AccessDomain {
  if (ctx.persona === 'student') {
    if (ctx.subtype === 'school') return 'school_k12';
    if (ctx.subtype === 'competitive_exam') return 'competitive_exam';
    if (ctx.subtype === 'college') return 'college_study';
    return 'general';
  }
  switch (ctx.jobRole) {
    case 'software_developer':
      return 'software_tech';
    case 'ui_ux_designer':
    case 'graphic_designer':
    case 'content_creator':
      return 'design_creative';
    case 'freelancer':
    case 'entrepreneur':
    case 'product_manager':
    case 'project_manager':
    case 'marketing':
    case 'sales':
    case 'consultant':
      return 'business_freelance';
    default:
      return 'general';
  }
}

const DOMAIN_KEYWORDS: { domain: AccessDomain; pattern: RegExp }[] = [
  {
    domain: 'software_tech',
    pattern: /\b(dsa|data structures|algorithms|leetcode|code|coding|developer|software|programming|backend|frontend|api|react|python|java|system design|devops|git|pr review|debugging|sprint)\b/i,
  },
  {
    domain: 'design_creative',
    pattern: /\b(ui\/ux|ux research|figma|wireframe|prototype|graphic design|branding|design system|portfolio|video editing|thumbnail|creator)\b/i,
  },
  {
    domain: 'business_freelance',
    pattern: /\b(freelance|client|invoice|startup|founder|saas|marketing|seo|sales|pitch|roadmap|consulting|revenue|billable)\b/i,
  },
  {
    domain: 'competitive_exam',
    pattern: /\b(jee|neet|upsc|gate|cat|pyq|mock test|air|exam prep|competitive exam)\b/i,
  },
  {
    domain: 'school_k12',
    pattern: /\b(class 9|class 10|class 11|class 12|10th|12th|cbse|icse|board exam|homework|ncert|school study|mathematics|algebra|trigonometry)\b/i,
  },
  {
    domain: 'college_study',
    pattern: /\b(semester|college|university|campus|internal exam|practical|thesis|study room|study group|co-study|flashcard|revision)\b/i,
  },
];

export function classifyContentDomain(text: string): AccessDomain {
  const clean = text.trim();
  // Explicit school grades take precedence over incidental technology terms.
  if (/\b(?:class|grade)\s*(?:1[0-2]|[1-9])\b|\b(?:cbse|icse)\b/i.test(clean)) return 'school_k12';
  if (!clean) return 'general';
  const path=learningPath(clean);
  if(path.grade||path.board)return 'school_k12';
  if(path.exam)return 'competitive_exam';
  if(path.degree||path.semester)return 'college_study';
  for (const entry of DOMAIN_KEYWORDS) {
    if (entry.pattern.test(clean)) return entry.domain;
  }
  return 'general';
}

export interface DomainAccessDecision {
  allowed: boolean;
  requiresAdminApproval: boolean;
  userDomain: AccessDomain;
  targetDomain: AccessDomain;
  reason: string;
}

/**
 * Evaluates whether a user can join a room or group directly.
 * Cross-domain access ALWAYS requires explicit admin approval — even for public rooms/groups!
 */
export function checkRoomOrGroupAccess(input: {
  user: UserDomainContext;
  targetTitle: string;
  targetDescription?: string | null;
  targetSubjectOrTag?: string | null;
  explicitDomain?: AccessDomain | null;
  isAdminOrHost?: boolean;
  isAlreadyApprovedMember?: boolean;
}): DomainAccessDecision {
  const userDomain = getUserDomain(input.user);
  const combined = [input.targetTitle, input.targetDescription ?? '', input.targetSubjectOrTag ?? ''].join(' ');
  const targetDomain = input.explicitDomain ?? classifyContentDomain(combined);

  if (input.isAdminOrHost || input.isAlreadyApprovedMember) {
    return {
      allowed: true,
      requiresAdminApproval: false,
      userDomain,
      targetDomain,
      reason: 'Access granted as approved member or host.',
    };
  }

  // Open general rooms/groups allow everyone
  if (targetDomain === 'general') {
    return {
      allowed: true,
      requiresAdminApproval: false,
      userDomain,
      targetDomain,
      reason: 'Open general focus space.',
    };
  }

  // Same-domain users can join directly
  if (userDomain === targetDomain) {
    return {
      allowed: true,
      requiresAdminApproval: false,
      userDomain,
      targetDomain,
      reason: `Matches your ${DOMAIN_LABELS[userDomain]} domain.`,
    };
  }

  // Working professionals cannot join student study/exam rooms without admin approval
  const isStudentTarget =
    targetDomain === 'school_k12' ||
    targetDomain === 'college_study' ||
    targetDomain === 'competitive_exam';
  const isProUser = input.user.persona === 'professional';

  if (isProUser && isStudentTarget) {
    return {
      allowed: false,
      requiresAdminApproval: true,
      userDomain,
      targetDomain,
      reason: `This is a ${DOMAIN_LABELS[targetDomain]} space. Working professionals need admin approval to join — even when public.`,
    };
  }

  // School K-12 students (e.g., Class 10th) or other cross-domain users cannot join DSA / Tech / Business spaces without approval
  return {
    allowed: false,
    requiresAdminApproval: true,
    userDomain,
    targetDomain,
    reason: `This ${DOMAIN_LABELS[targetDomain]} space is restricted to matching domain members. Request admin approval to join from ${DOMAIN_LABELS[userDomain]}.`,
  };
}

/**
 * Scores community post relevance for the current user's persona & domain.
 */
export function getPostDomainRelevance(
  user: UserDomainContext,
  postText: string
): { domain: AccessDomain; relevant: boolean; score: number } {
  const userDomain = getUserDomain(user);
  const domain = classifyContentDomain(postText);

  if (domain === userDomain) return { domain, relevant: true, score: 100 };
  if (domain === 'general') return { domain, relevant: true, score: 50 };

  // Avoid showing student/exam posts to professionals by default
  const isStudentPost =
    domain === 'school_k12' || domain === 'college_study' || domain === 'competitive_exam';
  if (user.persona === 'professional' && isStudentPost) {
    return { domain, relevant: false, score: 0 };
  }
  if (user.persona === 'student' && user.subtype === 'school' && !isStudentPost) {
    return { domain, relevant: false, score: 10 };
  }
  return { domain, relevant: false, score: 20 };
}

// Relevance metadata only. No branch here can grant membership.
export function learningPath(text:string) {
  const clean=text.trim();
  const grade=clean.match(/\b(?:class|grade)\s*(1[0-2]|[1-9])\b/i)?.[1];
  const board=clean.match(/\b(cbse|icse|isc|igcse|ib)\b/i)?.[1]?.toUpperCase();
  const degree=clean.match(/\b(bca|mca|b\.?tech|m\.?tech|mba|bsc|msc)\b/i)?.[1]?.toUpperCase();
  const semester=clean.match(/\bsem(?:ester)?\s*(\d{1,2})\b/i)?.[1];
  const exam=clean.match(/\b(jee|neet|upsc|gate|cat|ssc)\b/i)?.[1]?.toUpperCase();
  const subject=clean.match(/\b(mathematics|physics|chemistry|biology|english|history|economics|computer science)\b/i)?.[1]?.toLowerCase();
  const specialization=clean.match(/\b(backend|frontend|full stack|devops|machine learning|mobile|data science|ui\/ux)\b/i)?.[1]?.toLowerCase();
  return {grade,board,degree,semester,exam,subject,specialization};
}

export function rankInterest(user:UserDomainContext,text:string,interests:string[],education?:string){
  const base=getPostDomainRelevance(user,text);
  const tokens=new Set(text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu)??[]);
  const matching=interests.some(interest=>{
    const terms=interest.toLowerCase().match(/[\p{L}\p{N}+#]+/gu)??[];
    return terms.length>0&&terms.every(t=>tokens.has(t));
  });
  let bonus=matching?15:0;
  if(education && user.persona==='student'){
    const profile=learningPath(education),post=learningPath(text);
    for(const key of ['grade','board','degree','semester','exam','subject','specialization'] as const){
      if(profile[key] && post[key])bonus+=profile[key]===post[key]?8:-8;
    }
  }
  return {...base,score:base.score+bonus};
}
