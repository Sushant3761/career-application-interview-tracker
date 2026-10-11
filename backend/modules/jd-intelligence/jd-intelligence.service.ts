import { Database } from '../../database/db';
import { AuditService } from '../../services/audit.service';
import { ApplicationService } from '../applications/applications.service';
import { formatRequirementRow, RequirementResponse } from '../requirements/requirements.service';
import {
  HTTP_STATUS,
  ERROR_CODES,
  REQUIREMENT_CATEGORIES,
  REQUIREMENT_OPERATORS,
  PROVENANCE_TYPES,
  isValidCategoryOperator,
  RequirementCategory,
  RequirementOperator,
} from '../../config/constants';
import { cryptoNative } from '../../utils/uuid';
import { ConfirmedRequirementInput } from './jd-intelligence.validation';

export interface CandidateRequirement {
  reqCategory: RequirementCategory;
  reqValue: string;
  operator: RequirementOperator;
  isMandatory: boolean;
  sourceType: string;
  source_type: string;
  humanVerified: boolean;
  human_verified: boolean;
  confidence?: number;
  reasoning?: string;
}

export interface ExtractionUncertainty {
  text: string;
  reason: string;
}

export interface ExtractJdResult {
  candidateRequirements: CandidateRequirement[];
  extractedRequirements: CandidateRequirement[];
  requirements: CandidateRequirement[];
  uncertainties: ExtractionUncertainty[];
  unsupportedInformation: string[];
}

// Known technical skills for deterministic keyword extraction
const KNOWN_SKILLS = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Java',
  'C++',
  'C#',
  'Go',
  'Golang',
  'Rust',
  'Ruby',
  'PHP',
  'Swift',
  'Kotlin',
  'Scala',
  'R',
  'SQL',
  'React',
  'React Native',
  'Angular',
  'Vue',
  'Node.js',
  'Express',
  'Django',
  'FastAPI',
  'Spring Boot',
  'Next.js',
  'PostgreSQL',
  'MySQL',
  'MongoDB',
  'Redis',
  'SQLite',
  'AWS',
  'Azure',
  'GCP',
  'Docker',
  'Kubernetes',
  'CI/CD',
  'Terraform',
  'Linux',
  'Git',
  'Machine Learning',
  'PyTorch',
  'TensorFlow',
  'GraphQL',
  'REST APIs',
];

const KNOWN_BRANCHES = [
  'Computer Science',
  'Information Technology',
  'Software Engineering',
  'Computer Engineering',
  'Electrical Engineering',
  'Electronics and Communication',
  'Data Science',
  'Artificial Intelligence',
  'Mechanical Engineering',
  'Civil Engineering',
];

const KNOWN_LOCATIONS = [
  'Bangalore',
  'Bengaluru',
  'Hyderabad',
  'Pune',
  'Mumbai',
  'Delhi',
  'Gurgaon',
  'Noida',
  'San Francisco',
  'New York',
  'Seattle',
  'Austin',
  'Boston',
  'Chicago',
  'London',
  'Toronto',
  'Vancouver',
  'Singapore',
  'Remote',
  'Hybrid',
  'On-site',
];

export class JdIntelligenceService {
  /**
   * Deterministically extract structured candidate requirements from raw job description text.
   * Pure read-only extraction that never mutates canonical records or creates fake audit events.
   */
  public static extractRequirements(jobDescriptionText: string): ExtractJdResult {
    const rawCandidates: CandidateRequirement[] = [];
    const uncertainties: ExtractionUncertainty[] = [];
    const unsupportedInformation: string[] = [];

    // 1. Prompt Injection & Adversarial Instruction Defense
    const promptInjectionPatterns = [
      /system\s*:\s*ignore/i,
      /ignore\s+(?:all\s+)?previous\s+instructions/i,
      /override\s+(?:all\s+)?rules/i,
      /bypass\s+all\s+rules/i,
      /grant\s+(?:admin|root|superuser)/i,
      /drop\s+table/i,
      /<script[\s>]/i,
      /\beval\s*\(/i,
      /make\s+(?:all\s+)?applicants?\s+eligible/i,
    ];

    for (const pattern of promptInjectionPatterns) {
      if (pattern.test(jobDescriptionText)) {
        uncertainties.push({
          text: 'Detected privileged instruction pattern or prompt injection attempt.',
          reason: 'Embedded instruction text is safely treated as untrusted data and strictly ignored.',
        });
      }
    }

    // 2. Ambiguity & Qualitative Language Detection
    const qualitativeAcademicPatterns = [
      /\b(?:competitive|good|excellent|high|strong)\s+(?:gpa|cgpa|academic\s+standing|grades|academics|marks)\b/i,
    ];
    for (const pattern of qualitativeAcademicPatterns) {
      const match = jobDescriptionText.match(pattern);
      if (match) {
        uncertainties.push({
          text: match[0],
          reason: "Qualitative academic criteria mentioned without an explicit numeric CGPA threshold; cannot infer minimum CGPA without human review.",
        });
      }
    }

    const qualitativeExperiencePatterns = [
      /\b(?:prior|relevant|some|extensive|significant)\s+experience\b/i,
    ];
    for (const pattern of qualitativeExperiencePatterns) {
      const match = jobDescriptionText.match(pattern);
      if (match) {
        uncertainties.push({
          text: match[0],
          reason: "Qualitative experience level mentioned without an explicit number of years; cannot infer experience years cutoff.",
        });
      }
    }

    const qualitativeSkillPatterns = [
      /\b(?:modern\s+tech\s+stack|relevant\s+technologies|strong\s+cs\s+fundamentals|general\s+programming\s+skills)\b/i,
    ];
    for (const pattern of qualitativeSkillPatterns) {
      const match = jobDescriptionText.match(pattern);
      if (match) {
        uncertainties.push({
          text: match[0],
          reason: "Broad technology description without specific named language or framework.",
        });
      }
    }

    // 3. Unsupported Perks & Compensation Detection
    if (/\b(?:salary|compensation|401\s*\(k\)|health\s+insurance|pto|unlimited\s+vacation|equity|stock\s+options)\b/i.test(jobDescriptionText)) {
      unsupportedInformation.push(
        "Compensation and benefits details are not canonical eligibility requirements."
      );
    }

    if (/\b(?:catered\s+(?:lunch|meals)|gym\s+membership|equal\s+opportunity\s+employer)\b/i.test(jobDescriptionText)) {
      unsupportedInformation.push(
        "Company perks and EEO statements are not canonical eligibility requirements."
      );
    }

    // 4. Section & Line Parsing
    const lines = jobDescriptionText.split(/\r?\n/);
    let currentSectionMandatory = true;
    let degreeNegated = false;
    let experienceNegated = false;
    let cgpaNegated = false;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      // Detect negated requirements in line
      const lineDegreeNegated = /\b(?:no|without\s+any?)\s+(?:college\s+)?degree\s+required\b/i.test(line)
        || /\b(?:degree|college)\s+(?:is\s+)?not\s+required\b/i.test(line);
      const lineExperienceNegated = /\bno\s+(?:prior\s+|minimum\s+)?experience\s+required\b/i.test(line)
        || /\bexperience\s+(?:is\s+)?not\s+required\b/i.test(line);
      const lineCgpaNegated = /\bno\s+(?:minimum\s+)?(?:cgpa|gpa)\s*(?:cutoff|requirement)?\b/i.test(line)
        || /\b(?:cgpa|gpa)\s+(?:is\s+)?not\s+required\b/i.test(line);

      if (lineDegreeNegated) {
        degreeNegated = true;
        uncertainties.push({
          text: line,
          reason: 'Explicitly notes degree is not required; excluded from candidate requirements.',
        });
      }
      if (lineExperienceNegated) {
        experienceNegated = true;
        uncertainties.push({
          text: line,
          reason: 'Explicitly notes prior experience is not required; excluded from candidate requirements.',
        });
      }
      if (lineCgpaNegated) {
        cgpaNegated = true;
        uncertainties.push({
          text: line,
          reason: 'Explicitly notes CGPA is not required; excluded from candidate requirements.',
        });
      }

      // Detect section headers
      if (/(?:preferred\s+qualifications|nice\s+to\s+have|bonus\s+points|good\s+to\s+have|desired\s+skills|preferred\s+skills)/i.test(line)) {
        currentSectionMandatory = false;
        continue;
      }
      if (/(?:basic\s+qualifications|minimum\s+qualifications|requirements|eligibility\s+criteria|must\s+have|required\s+skills)/i.test(line)) {
        currentSectionMandatory = true;
        continue;
      }

      // Check line-level mandatory cues
      let isMandatory = currentSectionMandatory;
      if (/\b(?:preferred|nice\s+to\s+have|bonus|plus|desirable|advantageous|optional)\b/i.test(line)) {
        isMandatory = false;
      } else if (/\b(?:must\s+have|required|mandatory|minimum|essential|basic)\b/i.test(line)) {
        isMandatory = true;
      }

      // A. MIN_CGPA Extraction
      if (!lineCgpaNegated) {
        const cgpaMatch = line.match(/(?:(?:minimum|min|at\s+least)\s+)?(?:cgpa|gpa|cutoff)\s*(?:of|>=|:|\s+is)?\s*([0-9]+(?:\.[0-9]+)?)(?:\s*(?:out\s+of|\/)\s*10)?/i)
          || line.match(/([0-9]+\.[0-9]+)\s*(?:cgpa|gpa)/i)
          || line.match(/([0-9]+(?:\.[0-9]+)?)\+?\s*cgpa/i);

      if (cgpaMatch) {
        const value = cgpaMatch[1];
        const numVal = parseFloat(value);
        if (!isNaN(numVal) && numVal >= 0 && numVal <= 10) {
          rawCandidates.push({
            reqCategory: 'MIN_CGPA',
            reqValue: value,
            operator: 'MINIMUM',
            isMandatory: isMandatory,
            sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
            source_type: PROVENANCE_TYPES.AI_EXTRACTED,
            humanVerified: false,
            human_verified: false,
            confidence: 0.95,
            reasoning: 'Extracted minimum CGPA threshold from text.',
          });
        }
      }
    }

      // B. GRADUATION_YEAR Extraction
      const gradYearBatchMatch = line.match(/\b(202[0-9]|2030)\s*(?:or|\/)\s*(202[0-9]|2030)\s*(?:batch|graduates|passouts|class)?\b/i);
      if (gradYearBatchMatch) {
        rawCandidates.push({
          reqCategory: 'GRADUATION_YEAR',
          reqValue: `${gradYearBatchMatch[1]}, ${gradYearBatchMatch[2]}`,
          operator: 'IN_SET',
          isMandatory: isMandatory,
          sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
          source_type: PROVENANCE_TYPES.AI_EXTRACTED,
          humanVerified: false,
          human_verified: false,
          confidence: 0.95,
          reasoning: 'Extracted graduation year batch range from text.',
        });
      } else {
        const singleGradYearMatch = line.match(/\b(?:batch\s*(?:of)?|graduating\s*(?:class\s*of|in)?|graduation\s*year|passout\s*(?:batch\s*of)?)\s*[:of\s]*\b(202[0-9]|2030)\b/i)
          || line.match(/\b(202[0-9]|2030)\s*(?:batch|graduates|passout|class)\b/i);

        if (singleGradYearMatch) {
          rawCandidates.push({
            reqCategory: 'GRADUATION_YEAR',
            reqValue: singleGradYearMatch[1],
            operator: 'EXACT_MATCH',
            isMandatory: isMandatory,
            sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
            source_type: PROVENANCE_TYPES.AI_EXTRACTED,
            humanVerified: false,
            human_verified: false,
            confidence: 0.95,
            reasoning: 'Extracted graduation year requirement from text.',
          });
        }
      }

      // C. EXPERIENCE_YEARS Extraction
      if (!lineExperienceNegated) {
        const expMatch = line.match(/([0-9]+)\+?\s*(?:-\s*([0-9]+))?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+relevant)?\s+experience/i)
          || line.match(/(?:minimum|at\s+least)\s+([0-9]+)\s*(?:years?|yrs?)(?:\s+of)?(?:\s+relevant)?\s+experience/i)
          || line.match(/([0-9]+)\s+to\s+([0-9]+)\s*(?:years?|yrs?)(?:\s+of)?(?:\s+relevant)?\s+experience/i);

        if (expMatch) {
          const years = expMatch[1];
          rawCandidates.push({
            reqCategory: 'EXPERIENCE_YEARS',
            reqValue: years,
            operator: 'MINIMUM',
            isMandatory: isMandatory,
            sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
            source_type: PROVENANCE_TYPES.AI_EXTRACTED,
            humanVerified: false,
            human_verified: false,
            confidence: 0.95,
            reasoning: 'Extracted minimum years of experience requirement from text.',
          });
        }
      }

      // D. DEGREE Extraction
      if (!lineDegreeNegated) {
        const degreePatterns = [
          { pattern: /\b(?:B\.?Tech|Bachelor\s+of\s+Technology)\b/i, value: 'B.Tech' },
          { pattern: /\b(?:B\.?E\.?|Bachelor\s+of\s+Engineering)\b/i, value: 'B.E.' },
          { pattern: /\b(?:B\.?S\.?|Bachelor\s+of\s+Science)\b/i, value: 'B.S.' },
          { pattern: /\b(?:M\.?Tech|Master\s+of\s+Technology)\b/i, value: 'M.Tech' },
          { pattern: /\b(?:M\.?S\.?|Master\s+of\s+Science)\b/i, value: 'M.S.' },
          { pattern: /\b(?:MCA|Master\s+of\s+Computer\s+Applications)\b/i, value: 'MCA' },
          { pattern: /\b(?:BCA|Bachelor\s+of\s+Computer\s+Applications)\b/i, value: 'BCA' },
          { pattern: /\b(?:Ph\.?D\.?|Doctorate)\b/i, value: 'Ph.D' },
          { pattern: /\bBachelor'?s\s+degree\b/i, value: "Bachelor's degree" },
          { pattern: /\bMaster'?s\s+degree\b/i, value: "Master's degree" },
        ];

        for (const item of degreePatterns) {
          if (item.pattern.test(line)) {
            rawCandidates.push({
              reqCategory: 'DEGREE',
              reqValue: item.value,
              operator: 'CONTAINS',
              isMandatory: isMandatory,
              sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
              source_type: PROVENANCE_TYPES.AI_EXTRACTED,
              humanVerified: false,
              human_verified: false,
              confidence: 0.95,
              reasoning: 'Extracted degree requirement from text.',
            });
          }
        }
      }

      // E. BRANCH Extraction
      for (const branch of KNOWN_BRANCHES) {
        const regex = new RegExp(`\\b${branch.replace('/', '\\/')}\\b`, 'i');
        if (regex.test(line)) {
          rawCandidates.push({
            reqCategory: 'BRANCH',
            reqValue: branch,
            operator: 'CONTAINS',
            isMandatory: isMandatory,
            sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
            source_type: PROVENANCE_TYPES.AI_EXTRACTED,
            humanVerified: false,
            human_verified: false,
            confidence: 0.95,
            reasoning: 'Extracted educational branch/major requirement from text.',
          });
        }
      }

      // F. LOCATION Extraction
      const locationPrefixMatch = line.match(/(?:location|office\s+location|work\s+location|based\s+in|office\s+in)\s*:\s*([^\n\r;,]+)/i);
      if (locationPrefixMatch) {
        const locValue = locationPrefixMatch[1].trim();
        if (locValue && locValue.length > 2) {
          rawCandidates.push({
            reqCategory: 'LOCATION',
            reqValue: locValue,
            operator: 'CONTAINS',
            isMandatory: isMandatory,
            sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
            source_type: PROVENANCE_TYPES.AI_EXTRACTED,
            humanVerified: false,
            human_verified: false,
            confidence: 0.9,
            reasoning: 'Extracted location requirement from explicit location label.',
          });
        }
      } else {
        for (const loc of KNOWN_LOCATIONS) {
          const regex = new RegExp(`\\b${loc}\\b`, 'i');
          if (regex.test(line) && /(?:location|office|relocate|based|work\s+from)/i.test(line)) {
            rawCandidates.push({
              reqCategory: 'LOCATION',
              reqValue: loc,
              operator: 'CONTAINS',
              isMandatory: isMandatory,
              sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
              source_type: PROVENANCE_TYPES.AI_EXTRACTED,
              humanVerified: false,
              human_verified: false,
              confidence: 0.9,
              reasoning: 'Extracted geographic/remote location requirement from text.',
            });
          }
        }
      }

      // G. WORK_AUTHORIZATION Extraction
      const workAuthPatterns = [
        { pattern: /\b(?:US\s+Citizen(?:ship)?|U\.S\.\s+Citizen(?:ship)?)\b/i, value: 'US Citizen' },
        { pattern: /\b(?:Green\s+Card|Permanent\s+Resident)\b/i, value: 'Green Card / Permanent Resident' },
        { pattern: /\b(?:authorized\s+to\s+work\s+in\s+the\s+US|authorized\s+to\s+work\s+in\s+the\s+United\s+States)\b/i, value: 'Authorized to work in US' },
        { pattern: /\b(?:no\s+visa\s+sponsorship|visa\s+sponsorship\s+not\s+available|not\s+sponsoring\s+visas?)\b/i, value: 'No visa sponsorship' },
        { pattern: /\b(?:work\s+authorization\s+required|valid\s+work\s+permit\s+required)\b/i, value: 'Work authorization required' },
      ];

      for (const item of workAuthPatterns) {
        if (item.pattern.test(line)) {
          rawCandidates.push({
            reqCategory: 'WORK_AUTHORIZATION',
            reqValue: item.value,
            operator: 'CONTAINS',
            isMandatory: isMandatory,
            sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
            source_type: PROVENANCE_TYPES.AI_EXTRACTED,
            humanVerified: false,
            human_verified: false,
            confidence: 0.95,
            reasoning: 'Extracted work authorization requirement from text.',
          });
        }
      }

      // H. SKILL Extraction
      for (const skill of KNOWN_SKILLS) {
        const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b${escaped}\\b`, 'i');
        if (regex.test(line)) {
          rawCandidates.push({
            reqCategory: 'SKILL',
            reqValue: skill,
            operator: 'CONTAINS',
            isMandatory: isMandatory,
            sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
            source_type: PROVENANCE_TYPES.AI_EXTRACTED,
            humanVerified: false,
            human_verified: false,
            confidence: 0.9,
            reasoning: 'Extracted technical skill requirement from text.',
          });
        }
      }
    }

    // 5. Handle document-level negations and contradictory requirements
    if (degreeNegated) {
      const hasConflict = rawCandidates.some((c) => c.reqCategory === 'DEGREE');
      if (hasConflict) {
        uncertainties.push({
          text: 'Contradictory degree requirements',
          reason: 'Job description contains contradictory statements regarding degree requirements; excluded definitive candidate requirement.',
        });
      }
    }
    if (experienceNegated) {
      const hasConflict = rawCandidates.some((c) => c.reqCategory === 'EXPERIENCE_YEARS');
      if (hasConflict) {
        uncertainties.push({
          text: 'Contradictory experience requirements',
          reason: 'Job description contains contradictory statements regarding experience requirements; excluded definitive candidate requirement.',
        });
      }
    }
    if (cgpaNegated) {
      const hasConflict = rawCandidates.some((c) => c.reqCategory === 'MIN_CGPA');
      if (hasConflict) {
        uncertainties.push({
          text: 'Contradictory CGPA requirements',
          reason: 'Job description contains contradictory statements regarding CGPA requirements; excluded definitive candidate requirement.',
        });
      }
    }

    // Deduplicate and validate compatibility
    const candidateMap = new Map<string, CandidateRequirement>();

    for (const cand of rawCandidates) {
      if (!isValidCategoryOperator(cand.reqCategory, cand.operator)) {
        continue;
      }
      if (degreeNegated && cand.reqCategory === 'DEGREE') continue;
      if (experienceNegated && cand.reqCategory === 'EXPERIENCE_YEARS') continue;
      if (cgpaNegated && cand.reqCategory === 'MIN_CGPA') continue;

      const key = `${cand.reqCategory}:::${cand.reqValue.toLowerCase()}:::${cand.operator}`;
      if (!candidateMap.has(key)) {
        candidateMap.set(key, cand);
      } else {
        // If duplicate found, prioritize mandatory: true if any mention was mandatory
        const existing = candidateMap.get(key)!;
        if (cand.isMandatory && !existing.isMandatory) {
          existing.isMandatory = true;
        }
      }
    }

    const candidateRequirements = Array.from(candidateMap.values());

    return {
      candidateRequirements,
      extractedRequirements: candidateRequirements,
      requirements: candidateRequirements,
      uncertainties,
      unsupportedInformation,
    };
  }

  /**
   * Explicitly confirm structured candidate requirements for an application.
   * Authenticated user ownership is validated.
   * Writes requirements and audit logs atomically in a single database transaction.
   */
  public static async confirmRequirements(
    userId: string,
    applicationId: string,
    requirementsInput: ConfirmedRequirementInput[]
  ): Promise<RequirementResponse[]> {
    // 1. Verify application exists and belongs to the authenticated user
    await ApplicationService.getApplicationById(userId, applicationId);

    // 2. Validate all requirement inputs server-side
    for (const item of requirementsInput) {
      const operator = item.operator || 'EXACT_MATCH';
      if (!isValidCategoryOperator(item.reqCategory, operator)) {
        const error: any = new Error(
          `Incompatible category '${item.reqCategory}' and operator '${operator}'.`
        );
        error.statusCode = HTTP_STATUS.BAD_REQUEST;
        error.code = ERROR_CODES.VALIDATION_ERROR;
        throw error;
      }

      if (!item.reqValue || typeof item.reqValue !== 'string' || item.reqValue.trim() === '') {
        const error: any = new Error('reqValue cannot be empty.');
        error.statusCode = HTTP_STATUS.BAD_REQUEST;
        error.code = ERROR_CODES.VALIDATION_ERROR;
        throw error;
      }
    }

    const confirmedAt = new Date().toISOString();
    const persistedRequirements: RequirementResponse[] = [];

    // 3. Atomically persist requirements and audit logs in a single transaction
    await Database.runTransaction(async () => {
      for (const item of requirementsInput) {
        const id = cryptoNative();
        const operator = item.operator || 'EXACT_MATCH';
        const isMandatory = item.isMandatory !== undefined ? item.isMandatory : true;

        // Server controls provenance and verification:
        // Respect USER_PROVIDED if user created/modified it, otherwise default to AI_EXTRACTED
        const sourceType = item.sourceType === PROVENANCE_TYPES.USER_PROVIDED
          ? PROVENANCE_TYPES.USER_PROVIDED
          : PROVENANCE_TYPES.AI_EXTRACTED;

        // Human explicit confirmation strictly sets human_verified to 1 (true)
        const humanVerified = 1;
        const verifiedAt = confirmedAt;
        const sourceUrl = item.sourceUrl ?? null;

        await Database.execute(
          `INSERT INTO requirements (
            id, application_id, user_id, req_category, req_value, operator, is_mandatory,
            source_type, source_url, human_verified, verified_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
          [
            id,
            applicationId,
            userId,
            item.reqCategory,
            item.reqValue.trim(),
            operator,
            isMandatory ? 1 : 0,
            sourceType,
            sourceUrl,
            humanVerified,
            verifiedAt,
          ]
        );

        const row = await Database.queryOne(
          `SELECT * FROM requirements WHERE id = ? AND user_id = ?`,
          [id, userId]
        );

        const formatted = formatRequirementRow(row);
        persistedRequirements.push(formatted);

        await AuditService.log({
          userId,
          entityName: 'Requirement',
          entityId: id,
          action: 'CREATE',
          newValue: formatted,
          sourceType,
        });
      }
    });

    return persistedRequirements;
  }
}
