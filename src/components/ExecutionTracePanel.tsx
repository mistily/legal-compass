import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Terminal,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ExecutionTraceStep } from '../../shared/types';

interface ExecutionTracePanelProps {
  trace: ExecutionTraceStep[];
  isAnalyzing: boolean;
}

export function ExecutionTracePanel({
  trace,
  isAnalyzing,
}: ExecutionTracePanelProps) {
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>(
    {}
  );

  // Automatically expand the key Gemini functionCall and MCP callTool steps when a new trace arrives
  useEffect(() => {
    if (trace.length === 0) {
      setExpandedSteps({});
      return;
    }
    const defaults: Record<number, boolean> = {};
    for (const step of trace) {
      if (
        step.phase === 'gemini.generateContent' ||
        step.phase === 'mcp.tools/call' ||
        step.status === 'failed'
      ) {
        defaults[step.stepNumber] = true;
      }
    }
    setExpandedSteps(defaults);
  }, [trace]);

  const toggleStep = (stepNumber: number) => {
    setExpandedSteps((prev) => ({
      ...prev,
      [stepNumber]: !prev[stepNumber],
    }));
  };

  const expandAll = () => {
    const next: Record<number, boolean> = {};
    for (const step of trace) {
      if (step.payload !== undefined) {
        next[step.stepNumber] = true;
      }
    }
    setExpandedSteps(next);
  };

  const collapseAll = () => {
    setExpandedSteps({});
  };

  return (
    <section
      id="execution-trace"
      className="bg-white border border-slate-200 rounded-xl p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <Terminal
            className="w-4 h-4 text-[#1E3A5F] shrink-0"
            aria-hidden="true"
          />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tool-Call Execution Trace
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Actual MCP handshake, <span className="font-mono">listTools()</span>{' '}
              schema discovery, Gemini <span className="font-mono">functionCall</span>,
              and <span className="font-mono">callTool()</span> round-trip payloads
            </p>
          </div>
        </div>

        {trace.length > 0 && (
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {trace.length} step(s)
            </span>
            <button
              type="button"
              onClick={expandAll}
              className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Expand all
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Collapse all
            </button>
          </div>
        )}
      </div>

      {isAnalyzing ? (
        <div className="pt-5 space-y-3">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-12 w-full bg-slate-100 rounded-lg animate-pulse"
            />
          ))}
        </div>
      ) : trace.length === 0 ? (
        <div className="pt-5 text-sm text-slate-500">
          Run an analysis to inspect the live server-side Gemini-to-MCP
          execution trace, arguments, and tool responses.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 mt-2">
          {trace.map((step) => {
            const isExpanded = Boolean(expandedSteps[step.stepNumber]);
            const hasPayload = step.payload !== undefined;

            return (
              <div key={step.stepNumber} className="py-4 first:pt-4 last:pb-1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="font-mono text-xs tabular-nums text-slate-400 mt-0.5 shrink-0">
                      {String(step.stepNumber).padStart(2, '0')}.
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {step.title}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs font-medium text-slate-600">
                          {step.actor}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          {step.phase}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {step.detail}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {step.durationMs} ms
                    </span>
                    {step.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
                        <CheckCircle2
                          className="w-3.5 h-3.5"
                          aria-hidden="true"
                        />
                        Completed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 whitespace-nowrap shrink-0">
                        <AlertCircle
                          className="w-3.5 h-3.5"
                          aria-hidden="true"
                        />
                        Failed
                      </span>
                    )}

                    {hasPayload && (
                      <button
                        type="button"
                        onClick={() => toggleStep(step.stepNumber)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            Hide JSON
                          </>
                        ) : (
                          <>
                            <ChevronRight className="w-3.5 h-3.5" />
                            Inspect JSON
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {hasPayload && isExpanded && (
                  <div className="mt-3 pl-7">
                    <pre className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3.5 overflow-x-auto leading-relaxed max-h-80">
                      {JSON.stringify(step.payload, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
