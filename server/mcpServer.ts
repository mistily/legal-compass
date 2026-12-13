import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type {
  ClauseEvidence,
  ContractClauseInspectionResult,
  DetectedIssue,
} from '../shared/types.js';

export const InspectContractClauseInputSchema = z.object({
  clause: z
    .string()
    .trim()
    .min(1, 'Contract clause text must not be empty.')
    .describe(
      'The Romanian or bilingual B2B contract clause text to inspect for automatic renewal, termination notice, or liability limitation terms.'
    ),
  contractType: z
    .string()
    .trim()
    .default('B2B service agreement')
    .describe('Contract type context (default: "B2B service agreement").'),
  jurisdiction: z
    .string()
    .trim()
    .default('Romania')
    .describe('Applicable jurisdiction context (default: "Romania").'),
});

const DetectedIssueSchema = z.object({
  id: z.string(),
  category: z.enum([
    'automatic_renewal',
    'termination_notice',
    'liability_limitation',
    'general',
  ]),
  severity: z.enum(['high', 'medium', 'informational']),
  title: z.string(),
  summary: z.string(),
  matchedRule: z.string(),
});

const ClauseEvidenceSchema = z.object({
  quote: z.string(),
  indicator: z.string(),
  observation: z.string(),
});

export const InspectContractClauseOutputSchema = z.object({
  clauseAnalyzed: z.string(),
  contractType: z.string(),
  jurisdiction: z.string(),
  detectedIssues: z.array(DetectedIssueSchema),
  evidence: z.array(ClauseEvidenceSchema),
  missingInformation: z.array(z.string()),
  recommendedNextQuestion: z.string(),
  legalVerificationRequired: z.literal(true),
  verificationNotice: z.string(),
  ruleEngine: z.string(),
  rulesEvaluated: z.array(z.string()),
});

/**
 * Normalizes Romanian diacritics and folds to lowercase while preserving
 * character-by-character index alignment with the original string.
 */
function foldRomanianForMatching(input: string): string {
  return input
    .replace(/[ăâĂÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[șşȘŞ]/g, 's')
    .replace(/[țţȚŢ]/g, 't')
    .toLowerCase();
}

/**
 * Extracts the exact original sentence or phrase around a regex match in the folded text,
 * anchored to the un-modified clause text so quotes are always verbatim.
 */
function extractVerbatimSentence(
  originalClause: string,
  foldedClause: string,
  pattern: RegExp
): string | null {
  const match = pattern.exec(foldedClause);
  if (!match || match.index === undefined) {
    return null;
  }

  const idx = match.index;
  // Find sentence boundaries (., ;, newline) around the matched index
  let start = idx;
  while (start > 0 && !/[.;\n]/.test(originalClause[start - 1])) {
    start--;
  }
  while (start < originalClause.length && /\s/.test(originalClause[start])) {
    start++;
  }

  let end = idx + match[0].length;
  while (end < originalClause.length && !/[.;\n]/.test(originalClause[end])) {
    end++;
  }
  if (end < originalClause.length && originalClause[end] === '.') {
    end++;
  }

  return originalClause.slice(start, end).trim() || originalClause.slice(idx, idx + match[0].length);
}

function addUniqueMissing(target: string[], item: string) {
  if (!target.includes(item)) {
    target.push(item);
  }
}

export function inspectRomanianClauseDeterministic(params: {
  clause: string;
  contractType?: string;
  jurisdiction?: string;
}): ContractClauseInspectionResult {
  const clause = params.clause.trim();
  const contractType = params.contractType?.trim() || 'B2B service agreement';
  const jurisdiction = params.jurisdiction?.trim() || 'Romania';

  const folded = foldRomanianForMatching(clause);

  const detectedIssues: DetectedIssue[] = [];
  const evidence: ClauseEvidence[] = [];
  const missingInformation: string[] = [];

  // 1. Automatic Renewal Rules
  const autoRenewalPattern =
    /(reinnoi|prelungi\w*\s+automat|tacit\w*|perioade?\s+succesive|de\s+drept|automatic\s+renewal|auto[- ]?renew|renews?\s+automatically)/;
  const hasAutoRenewal = autoRenewalPattern.test(folded);

  if (hasAutoRenewal) {
    const renewalQuote = extractVerbatimSentence(clause, folded, autoRenewalPattern);
    const durationMatch = /(\d+)\s*(luni|luna|ani|an|zile|months?|years?|days?)/.exec(folded);
    const optOutDeadlinePattern =
      /(cu\s+cel\s+putin\s+\d+|inainte\s+(?:de|cu)\s+(?:expirare|\d+)|termen\s+de\s+preaviz|opozitie\s+scrisa|refuz\s+scris|opt[- ]?out|prior\s+to\s+expiration|before\s+(?:the\s+)?renewal)/;
    const hasOptOutDeadline = optOutDeadlinePattern.test(folded);

    const renewalCapPattern =
      /(maximum\s+\d+\s*(?:reinnoiri|perioade)|cel\s+mult\s+\d+|limitat\w*\s+la\s+\d+|o\s+singura\s+data|once)/;
    const hasRenewalCap = renewalCapPattern.test(folded);

    const feeAdjustmentPattern =
      /(tarif|pret|onorariu|indexa|majora|ajustare|fee|pricing|price\s+increase)/;
    const hasFeeClause = feeAdjustmentPattern.test(folded);

    if (renewalQuote) {
      evidence.push({
        quote: renewalQuote,
        indicator: 'Automatic renewal language detected',
        observation: durationMatch
          ? `Clause specifies automatic continuation for successive periods of ${durationMatch[1]} ${durationMatch[2]}.`
          : 'Clause contains automatic or tacit renewal wording without an explicit period duration in the excerpt.',
      });
    }

    if (!hasOptOutDeadline) {
      detectedIssues.push({
        id: 'auto-renewal-missing-opt-out-window',
        category: 'automatic_renewal',
        severity: 'high',
        title: 'Automatic renewal lacks an explicit non-renewal notice deadline',
        summary:
          'The clause triggers automatic renewal into successive terms, but does not state how many calendar or business days prior to expiration a party must notify non-renewal to prevent lock-in.',
        matchedRule: 'RO-RENEW-01: Auto-renewal trigger without opt-out cutoff deadline',
      });
      addUniqueMissing(
        missingInformation,
        'Exact non-renewal opt-out deadline prior to term expiry (e.g., 30 or 60 calendar days before the end of the current period).'
      );
    } else {
      detectedIssues.push({
        id: 'auto-renewal-lock-in-term',
        category: 'automatic_renewal',
        severity: 'informational',
        title: 'Automatic renewal mechanism present with notice reference',
        summary:
          'Automatic renewal wording is paired with a pre-expiration reference; verify that the cutoff window aligns operationally with internal contract calendars.',
        matchedRule: 'RO-RENEW-02: Auto-renewal with opt-out window check',
      });
    }

    if (!hasRenewalCap) {
      addUniqueMissing(
        missingInformation,
        'Maximum number of consecutive automatic renewals or explicit conversion to an indefinite term.'
      );
    }

    if (!hasFeeClause) {
      addUniqueMissing(
        missingInformation,
        'Fee/pricing adjustment conditions or indexation caps applicable during renewed periods.'
      );
    }
  }

  // 2. Termination Notice Rules
  const terminationPattern =
    /(incetare\w*|rezilier\w*|denuntare\w*|notific\w*\s+(?:in\s+scris|scrisa)|preaviz|termination|written\s+notice|terminate)/;
  const hasTermination = terminationPattern.test(folded);

  if (hasTermination) {
    const terminationQuote = extractVerbatimSentence(clause, folded, terminationPattern);
    const terminationSentencesFolded = folded
      .split(/[.;\n]+/)
      .filter((s) => terminationPattern.test(s))
      .join('. ');
    const terminationScope = terminationSentencesFolded || folded;

    const writtenFormPattern = /(in\s+scris|forma\s+scrisa|written\s+notice|in\s+writing)/;
    const hasWrittenForm = writtenFormPattern.test(terminationScope);

    const noticePeriodPattern =
      /(\d+)\s*(zile\s+lucratoare|zile\s+calendaristice|zile|luni|saptamani|business\s+days|calendar\s+days|days|months)/;
    const noticePeriodMatch = noticePeriodPattern.exec(terminationScope);

    const deliveryMethodPattern =
      /(curier|posta|scrisoare\s+recomandata|confirmare\s+de\s+primire|e-?mail|semnatura\s+electronica|adresa\s+de\s+corespondenta|registered\s+mail|courier)/;
    const hasDeliveryMethod = deliveryMethodPattern.test(terminationScope);

    const groundsPattern =
      /(unilateral\w*|fara\s+justa\s+cauza|fara\s+invocarea|neexecutare|culpa|incalcare|remediere|for\s+convenience|for\s+cause|material\s+breach|cure\s+period)/;
    const hasGrounds = groundsPattern.test(terminationScope);

    if (terminationQuote) {
      evidence.push({
        quote: terminationQuote,
        indicator: 'Termination / notice language detected',
        observation: hasWrittenForm
          ? 'Clause requires written notification for termination, enabling documentary trace check.'
          : 'Clause addresses termination mechanics without explicitly confirming written form in this excerpt.',
      });
    }

    if (!noticePeriodMatch) {
      detectedIssues.push({
        id: 'termination-missing-notice-period',
        category: 'termination_notice',
        severity: 'high',
        title: 'Termination notice specifies no advance notice period',
        summary:
          'Although termination notice is referenced, the clause omits the required notice duration (number of calendar or business days) and when termination takes legal/operational effect.',
        matchedRule: 'RO-TERM-01: Termination notice without advance notice period',
      });
      addUniqueMissing(
        missingInformation,
        'Advance notice duration for termination (e.g., number of calendar days vs. business days) and effective termination date rule.'
      );
    }

    if (hasWrittenForm && !hasDeliveryMethod) {
      detectedIssues.push({
        id: 'termination-ambiguous-written-delivery',
        category: 'termination_notice',
        severity: 'medium',
        title: 'Written notice delivery channel and proof of receipt are unspecified',
        summary:
          'Requiring notice "în scris" without specifying accepted channels (registered mail with acknowledgment, courier, qualified electronic signature, or designated email addresses) creates evidentiary ambiguity on when notice is deemed received.',
        matchedRule: 'RO-TERM-02: Generic "în scris" requirement without delivery/receipt rules',
      });
      addUniqueMissing(
        missingInformation,
        'Accepted written notice delivery channels (e.g., registered mail with receipt, courier, e-mail with read confirmation, or e-signature) and deemed-receipt timing.'
      );
    }

    if (!hasGrounds) {
      addUniqueMissing(
        missingInformation,
        'Clarification of whether termination covers unilateral termination without cause (denunțare unilaterală), termination for breach (reziliere), and any mandatory cure period.'
      );
    }
  }

  // 3. Liability Limitation Rules
  const liabilityPattern =
    /(raspundere\w*|limitare\w*\s+raspunder|despagubir\w*|daune|prejudici\w*|plafon|excludere\w*|culpa\s+grava|dol|intentie|liability|limitation\s+of\s+liability|consequential|indemnif\w*)/;
  const hasLiability = liabilityPattern.test(folded);

  if (hasLiability) {
    const liabilityQuote = extractVerbatimSentence(clause, folded, liabilityPattern);
    const capPattern =
      /(plafon|limitat\w*\s+la|nu\s+va\s+depasi|maximum|valoare\w*\s+contractului|onorari\w*|suma\s+de|capped\s+at|aggregate\s+liability)/;
    const hasCap = capPattern.test(folded);

    const carveOutPattern =
      /(culpa\s+grava|dol|intentie|frauda|rea[- ]credinta|vatamare\s+corporala|gross\s+negligence|willful\s+misconduct|intent|fraud)/;
    const hasCarveOuts = carveOutPattern.test(folded);

    const indirectDamagesPattern =
      /(daune\s+indirecte|beneficiu\s+nerealizat|profit\s+pierdut|pierdere\s+de\s+venit|consequential|indirect\s+damages|loss\s+of\s+profit)/;
    const hasIndirectExclusion = indirectDamagesPattern.test(folded);

    if (liabilityQuote) {
      evidence.push({
        quote: liabilityQuote,
        indicator: 'Liability limitation / damages language detected',
        observation: hasCap
          ? 'Clause references a limitation or cap on financial liability.'
          : 'Clause references liability or damages without a clearly quantified monetary cap in the excerpt.',
      });
    }

    if (!hasCap) {
      detectedIssues.push({
        id: 'liability-unclear-cap',
        category: 'liability_limitation',
        severity: 'high',
        title: 'Liability language lacks an explicit monetary cap or calculation basis',
        summary:
          'The clause addresses liability or damages, but does not define an explicit aggregate cap (such as fees paid over a 12-month period or a fixed EUR/RON ceiling).',
        matchedRule: 'RO-LIAB-01: Liability clause without clear monetary ceiling',
      });
      addUniqueMissing(
        missingInformation,
        'Exact aggregate liability cap amount or fee-multiplier formula (e.g., 100% of fees paid in the preceding 12 months).'
      );
    }

    if (!hasCarveOuts) {
      detectedIssues.push({
        id: 'liability-missing-mandatory-carveouts',
        category: 'liability_limitation',
        severity: 'high',
        title: 'Intentional misconduct and gross negligence carve-outs are not stated',
        summary:
          'The excerpt does not explicitly carve out intentional misconduct (dol / intenție) or gross negligence (culpă gravă) from the limitation or exclusion of liability. Under Romanian contract practice, unqualified exclusions of liability carry enforceability risks that require qualified legal assessment.',
        matchedRule: 'RO-LIAB-02: Absence of explicit intent / gross negligence carve-outs',
      });
      addUniqueMissing(
        missingInformation,
        'Explicit carve-outs from the liability cap (such as intentional misconduct, gross negligence, confidentiality/IP indemnity, or unpaid service fees).'
      );
    }

    if (!hasIndirectExclusion) {
      addUniqueMissing(
        missingInformation,
        'Whether indirect/consequential damages or loss of profit (beneficiu nerealizat) are excluded or subject to a separate sub-cap.'
      );
    }
  }

  // 4. Fallback if none of the deterministic rules matched
  if (!hasAutoRenewal && !hasTermination && !hasLiability) {
    detectedIssues.push({
      id: 'general-no-target-pattern',
      category: 'general',
      severity: 'informational',
      title: 'No automatic renewal, termination notice, or liability limitation patterns detected',
      summary:
        'The deterministic rule engine inspected the clause for Romanian/English automatic renewal, termination notice, and liability limitation indicators, and found no matching keywords in the supplied excerpt.',
      matchedRule: 'RO-GEN-00: Outside current deterministic clause-family scope',
    });
    evidence.push({
      quote: clause.length > 180 ? `${clause.slice(0, 177)}...` : clause,
      indicator: 'Unmatched clause family',
      observation:
        'Text does not contain recognized markers for automatic renewal, termination notice, or liability limitation.',
    });
    addUniqueMissing(
      missingInformation,
      'Surrounding contract clauses (e.g., Term & Renewal, Termination, Liability) to verify whether these obligations appear elsewhere in the agreement.'
    );
  }

  // Choose highest-priority recommended next question
  let recommendedNextQuestion =
    'Can you provide the surrounding Term, Termination, and Liability sections of the agreement so qualified Romanian legal counsel can review them in context?';

  if (hasAutoRenewal && hasTermination && !detectedIssues.some((d) => d.id === 'auto-renewal-missing-opt-out-window')) {
    recommendedNextQuestion =
      'What exact notice deadline (in calendar or business days before renewal) and approved delivery channel govern termination or non-renewal under this agreement?';
  } else if (detectedIssues.some((d) => d.id === 'auto-renewal-missing-opt-out-window')) {
    recommendedNextQuestion =
      'How many calendar days before the end of each 12-month term must written non-renewal notice be delivered, and through which specific communication channel (registered mail, courier, or designated email) is notice deemed received?';
  } else if (detectedIssues.some((d) => d.id === 'termination-missing-notice-period')) {
    recommendedNextQuestion =
      'What advance notice period (calendar vs. business days), termination grounds (for convenience vs. breach), and formal notice delivery method apply?';
  } else if (detectedIssues.some((d) => d.category === 'liability_limitation')) {
    recommendedNextQuestion =
      'What is the intended aggregate monetary cap on liability, and does the full contract explicitly carve out intentional misconduct, gross negligence, and unpaid fees?';
  }

  return {
    clauseAnalyzed: clause,
    contractType,
    jurisdiction,
    detectedIssues,
    evidence,
    missingInformation,
    recommendedNextQuestion,
    legalVerificationRequired: true,
    verificationNotice:
      'Deterministic pattern inspection only. Results do not verify legal compliance under Romanian law and must be reviewed by a qualified Romanian lawyer before commercial reliance.',
    ruleEngine: 'romanian-legal-compass-deterministic-v1',
    rulesEvaluated: [
      'automatic_renewal',
      'termination_notice',
      'liability_limitation',
    ],
  };
}

export function createRomanianLegalCompassMcpServer(): McpServer {
  const server = new McpServer({
    name: 'romanian-legal-compass',
    version: '1.0.0',
  });

  server.registerTool(
    'inspect_contract_clause',
    {
      title: 'Inspect Romanian B2B Contract Clause',
      description:
        'Deterministically inspects a Romanian or bilingual B2B service contract clause for automatic renewal, termination notice, and liability limitation risks. Returns structured issues, verbatim clause evidence, missing information, and a recommended next question without fabricating statutory citations.',
      inputSchema: InspectContractClauseInputSchema,
      outputSchema: InspectContractClauseOutputSchema,
    },
    async ({ clause, contractType, jurisdiction }) => {
      const result = inspectRomanianClauseDeterministic({
        clause,
        contractType,
        jurisdiction,
      });

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
        structuredContent: result as unknown as Record<string, unknown>,
      };
    }
  );

  return server;
}
