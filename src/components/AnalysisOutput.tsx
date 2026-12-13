import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  FileSearch,
  HelpCircle,
  Info,
  MessageSquareText,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AnalyzeClauseResponse,
  DetectedIssue,
  IssueSeverity,
} from '../../shared/types';

interface AnalysisOutputProps {
  result: AnalyzeClauseResponse | null;
  isAnalyzing: boolean;
  error: string | null;
  onRunSample: () => void;
}

function SeverityIndicator({ severity }: { severity: IssueSeverity }) {
  if (severity === 'high') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap shrink-0">
        <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
        High Attention
      </span>
    );
  }
  if (severity === 'medium') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        Medium Attention
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
      <Info className="w-3.5 h-3.5" aria-hidden="true" />
      Informational
    </span>
  );
}

function formatCategoryLabel(category: DetectedIssue['category']): string {
  switch (category) {
    case 'automatic_renewal':
      return 'Automatic Renewal';
    case 'termination_notice':
      return 'Termination Notice';
    case 'liability_limitation':
      return 'Liability Limitation';
    default:
      return 'General Scope';
  }
}

function renderInlineFormatting(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono text-xs bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return token;
  });
}

function renderFormattedSummary(text: string) {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
      {blocks.map((block, idx) => {
        const lines = block.split('\n').map((l) => l.trim());
        const headingMatch = /^#{1,4}\s+(.+)$/.exec(lines[0]);

        if (headingMatch && lines.length === 1) {
          return (
            <h3
              key={idx}
              className="text-sm font-semibold text-slate-900 pt-2 first:pt-0"
            >
              {renderInlineFormatting(headingMatch[1])}
            </h3>
          );
        }

        if (headingMatch && lines.length > 1) {
          const rest = lines.slice(1);
          const restIsList = rest.every(
            (l) => l.startsWith('- ') || l.startsWith('* ') || /^\d+\.\s/.test(l)
          );
          return (
            <div key={idx} className="space-y-2 pt-2 first:pt-0">
              <h3 className="text-sm font-semibold text-slate-900">
                {renderInlineFormatting(headingMatch[1])}
              </h3>
              {restIsList ? (
                <ul className="space-y-1.5 pl-4 list-disc text-slate-700">
                  {rest.map((line, lIdx) => (
                    <li key={lIdx}>
                      {renderInlineFormatting(
                        line.replace(/^(-|\*|\d+\.)\s+/, '')
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="whitespace-pre-line">
                  {renderInlineFormatting(rest.join('\n'))}
                </p>
              )}
            </div>
          );
        }

        const isList = lines.every(
          (l) => l.startsWith('- ') || l.startsWith('* ') || /^\d+\.\s/.test(l)
        );
        if (isList) {
          return (
            <ul key={idx} className="space-y-1.5 pl-4 list-disc text-slate-700">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>
                  {renderInlineFormatting(
                    line.replace(/^(-|\*|\d+\.)\s+/, '')
                  )}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={idx} className="whitespace-pre-line">
            {renderInlineFormatting(block)}
          </p>
        );
      })}
    </div>
  );
}

export function AnalysisOutput({
  result,
  isAnalyzing,
  error,
  onRunSample,
}: AnalysisOutputProps) {
  const [copiedQuestion, setCopiedQuestion] = useState(false);

  const handleCopyQuestion = async (question: string) => {
    try {
      await navigator.clipboard.writeText(question);
      setCopiedQuestion(true);
      setTimeout(() => setCopiedQuestion(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts; fail silently
    }
  };

  return (
    <div className="space-y-6">
      {/* Mandatory Qualified Legal Review Warning */}
      <div
        role="note"
        className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 flex items-start gap-3"
      >
        <Scale
          className="w-5 h-5 text-amber-700 mt-0.5 shrink-0"
          aria-hidden="true"
        />
        <div className="text-xs leading-relaxed text-amber-950">
          <p className="font-semibold text-amber-900">
            Qualified Legal Review Required
          </p>
          <p className="mt-1 text-amber-900/90">
            {result?.toolResult?.verificationNotice ??
              'Romanian Legal Compass combines deterministic pattern rules with Gemini explanation for preliminary commercial review only. Output does not verify statutory compliance under Romanian law and must be reviewed by a qualified Romanian lawyer.'}
          </p>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="bg-white border border-red-200 rounded-xl p-5 space-y-2"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-red-700">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            Analysis Could Not Complete
          </div>
          <p className="text-sm text-red-800 leading-relaxed">{error}</p>
          <p className="text-xs text-slate-500">
            Inspect the execution trace below to verify which MCP or Gemini
            steps ran prior to the error.
          </p>
        </div>
      )}

      {/* Loading State */}
      {isAnalyzing && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="h-5 w-52 bg-slate-100 rounded animate-pulse" />
            <div className="h-4 w-28 bg-slate-100 rounded animate-pulse" />
          </div>
          <div className="space-y-2.5">
            <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
            <div className="h-4 w-11/12 bg-slate-100 rounded animate-pulse" />
            <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse" />
          </div>
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="h-16 w-full bg-slate-100 rounded animate-pulse" />
            <div className="h-16 w-full bg-slate-100 rounded animate-pulse" />
          </div>
        </div>
      )}

      {/* Empty State */}
      {!isAnalyzing && !result && !error && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#1E3A5F] mx-auto flex items-center justify-center">
            <FileSearch className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-base font-semibold text-slate-900">
              Ready for End-to-End Clause Inspection
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Click <span className="font-medium text-slate-900">Analyze with Gemini + MCP</span> to
              let Gemini discover <span className="font-mono text-xs">inspect_contract_clause</span>,
              invoke the local MCP server over an in-memory transport, and
              synthesize evidence-backed contract risks.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={onRunSample}
              className="px-4 py-2 text-xs font-medium text-[#1E3A5F] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Run Sample Clause Review
            </button>
          </div>
        </div>
      )}

      {/* Populated State */}
      {!isAnalyzing && result && (
        <div className="space-y-6">
          {/* 1. Gemini Evidence-Based Synthesis */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <MessageSquareText
                  className="w-4 h-4 text-[#1E3A5F] shrink-0"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-slate-900">
                  Gemini Evidence-Based Synthesis
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                <span>{result.geminiModel}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {result.toolInvoked
                    ? `tool: ${result.selectedToolName}`
                    : 'no tool invoked'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{result.totalDurationMs} ms</span>
              </div>
            </div>

            <div className="pt-4">
              {renderFormattedSummary(result.analysisSummary)}
            </div>
          </section>

          {/* 2. Contract Risk Observations (from MCP Tool) */}
          {result.toolResult && (
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Contract Risk Observations
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Deterministic findings returned by{' '}
                    <span className="font-mono">inspect_contract_clause</span>
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                  {result.toolResult.detectedIssues.length} finding(s)
                </span>
              </div>

              <div className="divide-y divide-slate-200">
                {result.toolResult.detectedIssues.map((issue) => (
                  <div key={issue.id} className="py-4 first:pt-4 last:pb-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <SeverityIndicator severity={issue.severity} />
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span>{formatCategoryLabel(issue.category)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{issue.matchedRule.split(':')[0]}</span>
                      </div>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 mt-2">
                      {issue.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed mt-1">
                      {issue.summary}
                    </p>
                    <p className="text-xs font-mono text-slate-500 mt-2">
                      Rule: {issue.matchedRule}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 3. Clause Evidence & Missing Information */}
          {result.toolResult && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div>
                <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200">
                  <h2 className="text-base font-semibold text-slate-900">
                    Verbatim Evidence & Missing Information
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                    {result.toolResult.evidence.length} excerpt(s) ·{' '}
                    {result.toolResult.missingInformation.length} gap(s)
                  </span>
                </div>

                {/* Evidence Excerpts */}
                <div className="mt-4 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Matched Clause Excerpts
                  </h3>
                  {result.toolResult.evidence.map((ev, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5"
                    >
                      <p className="text-sm text-slate-900 italic">
                        “{ev.quote}”
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="font-medium text-[#1E3A5F]">
                          {ev.indicator}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ev.observation}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Missing Information */}
                <div className="mt-6 pt-5 border-t border-slate-200">
                  <h3 className="text-xs font-semibold text-slate-700 mb-2.5">
                    Missing Contractual Details
                  </h3>
                  {result.toolResult.missingInformation.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No missing items flagged by the current deterministic
                      rule set.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-sm text-slate-700">
                      {result.toolResult.missingInformation.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <span
                            className="font-mono text-xs text-slate-400 tabular-nums mt-0.5 shrink-0"
                            aria-hidden="true"
                          >
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span className="leading-relaxed">{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Recommended Next Question */}
                <div className="mt-6 pt-5 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-4 mb-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#1E3A5F]">
                      <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Recommended Next Question
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyQuestion(
                          result.toolResult!.recommendedNextQuestion
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedQuestion ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy question
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg p-3.5 leading-relaxed">
                    {result.toolResult.recommendedNextQuestion}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
