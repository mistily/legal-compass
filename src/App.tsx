import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  AnalyzeClauseResponse,
  ExecutionTraceStep,
  McpStatusResponse,
} from '../shared/types';
import { AnalysisOutput } from './components/AnalysisOutput';
import { ExecutionTracePanel } from './components/ExecutionTracePanel';
import { McpToolsPanel } from './components/McpToolsPanel';

const SAMPLE_ROMANIAN_CLAUSE =
  'Contractul se reînnoiește automat pentru perioade succesive de 12 luni. Încetarea contractului se notifică în scris.';

const SAMPLE_LIABILITY_CLAUSE =
  'Răspunderea Prestatorului pentru orice daune directe sau indirecte decurgând din executarea prezentului contract este exclusă în totalitate, indiferent de temeiul juridic invocat.';

export default function App() {
  const [clause, setClause] = useState(SAMPLE_ROMANIAN_CLAUSE);
  const [contractType, setContractType] = useState('B2B service agreement');
  const [jurisdiction, setJurisdiction] = useState('Romania');

  const [mcpStatus, setMcpStatus] = useState<McpStatusResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] =
    useState<AnalyzeClauseResponse | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [trace, setTrace] = useState<ExecutionTraceStep[]>([]);

  const fetchMcpStatus = useCallback(async () => {
    setIsLoadingStatus(true);
    try {
      const response = await fetch('/api/mcp/status');
      const data = (await response.json()) as McpStatusResponse;
      setMcpStatus(data);
    } catch (err) {
      setMcpStatus({
        connected: false,
        serverInfo: null,
        protocolVersion: null,
        protocolEra: null,
        transport: 'InMemoryTransport (linked pair)',
        tools: [],
        error:
          err instanceof Error
            ? err.message
            : 'Unable to reach /api/mcp/status.',
      });
    } finally {
      setIsLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void fetchMcpStatus();
  }, [fetchMcpStatus]);

  const handleAnalyze = async (overrideClause?: string) => {
    const clauseToAnalyze = (overrideClause ?? clause).trim();
    if (!clauseToAnalyze) {
      setAnalysisError('Please enter a contract clause before running analysis.');
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);
    setAnalysisResult(null);
    setTrace([]);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clause: clauseToAnalyze,
          contractType: contractType.trim() || 'B2B service agreement',
          jurisdiction: jurisdiction.trim() || 'Romania',
        }),
      });

      const payload = (await response.json()) as
        | AnalyzeClauseResponse
        | { error?: string; trace?: ExecutionTraceStep[] };

      if (!response.ok) {
        const errPayload = payload as {
          error?: string;
          trace?: ExecutionTraceStep[];
        };
        if (Array.isArray(errPayload.trace)) {
          setTrace(errPayload.trace);
        }
        setAnalysisError(
          errPayload.error ?? `Request failed with status ${response.status}.`
        );
        return;
      }

      const successPayload = payload as AnalyzeClauseResponse;
      setAnalysisResult(successPayload);
      setTrace(successPayload.trace);
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'Network error while contacting the backend.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleResetToSample = () => {
    setClause(SAMPLE_ROMANIAN_CLAUSE);
    setContractType('B2B service agreement');
    setJurisdiction('Romania');
    setAnalysisError(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Three-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#clause-workspace"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Romanian Legal Compass
          </a>

          <nav
            aria-label="Workspace sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#clause-workspace"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Clause Review
            </a>
            <a
              href="#mcp-tools"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              MCP Tools
            </a>
            <a
              href="#execution-trace"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Execution Trace
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleResetToSample}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Reset Sample
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 space-y-8">
        {/* Workspace Overview & Live MCP Connection Readout */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200">
          <div className="max-w-2xl space-y-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              Romanian B2B Contract Clause Inspection
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Server-side Gemini function calling paired with an in-memory Model
              Context Protocol server for deterministic review of automatic
              renewal, termination notice, and liability clauses.
            </p>
          </div>

          {/* Real MCP Connection Status */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0">
            <div className="flex items-center gap-2 text-xs font-medium">
              {isLoadingStatus ? (
                <>
                  <Loader2
                    className="w-4 h-4 text-slate-500 animate-spin"
                    aria-hidden="true"
                  />
                  <span className="text-slate-600">Connecting MCP...</span>
                </>
              ) : mcpStatus?.connected ? (
                <>
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-800">MCP Connected</span>
                </>
              ) : (
                <>
                  <WifiOff
                    className="w-4 h-4 text-red-700"
                    aria-hidden="true"
                  />
                  <span className="text-red-700">MCP Disconnected</span>
                </>
              )}
            </div>

            {mcpStatus?.connected && mcpStatus.serverInfo && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-700">{mcpStatus.serverInfo.name}</span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span>
                  {mcpStatus.protocolVersion
                    ? `spec ${mcpStatus.protocolVersion}`
                    : 'InMemoryTransport'}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void fetchMcpStatus()}
              disabled={isLoadingStatus}
              aria-label="Refresh MCP connection status"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A5F] hover:underline disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoadingStatus ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>
        </section>

        {/* Primary 2-Column Workspace */}
        <div
          id="clause-workspace"
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
        >
          {/* Left Column: Clause Editor & Discovered MCP Tools */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Contract Clause Input
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Enter a Romanian or bilingual B2B clause for inspection
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {clause.length} chars
                </span>
              </div>

              {/* Sample Selector Controls */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600 block">
                  Sample Clauses
                </span>
                <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setClause(SAMPLE_ROMANIAN_CLAUSE)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      clause === SAMPLE_ROMANIAN_CLAUSE
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Auto-Renewal & Notice
                  </button>
                  <button
                    type="button"
                    onClick={() => setClause(SAMPLE_LIABILITY_CLAUSE)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      clause === SAMPLE_LIABILITY_CLAUSE
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Liability Exclusion
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClause('');
                      setAnalysisError(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-md text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0 ml-auto"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Context Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="contract-type"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Contract Type
                  </label>
                  <input
                    id="contract-type"
                    type="text"
                    value={contractType}
                    onChange={(e) => setContractType(e.target.value)}
                    placeholder="B2B service agreement"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A5F] focus:border-transparent"
                  />
                </div>
                <div>
                  <label
                    htmlFor="jurisdiction"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Jurisdiction
                  </label>
                  <input
                    id="jurisdiction"
                    type="text"
                    value={jurisdiction}
                    onChange={(e) => setJurisdiction(e.target.value)}
                    placeholder="Romania"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A5F] focus:border-transparent"
                  />
                </div>
              </div>

              {/* Clause Textarea */}
              <div>
                <label
                  htmlFor="clause-textarea"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Clause Text
                </label>
                <textarea
                  id="clause-textarea"
                  rows={6}
                  value={clause}
                  onChange={(e) => setClause(e.target.value)}
                  placeholder="Paste a Romanian B2B service contract clause here..."
                  className="w-full px-3.5 py-3 text-sm text-slate-900 bg-slate-50/50 border border-slate-200 rounded-lg leading-relaxed focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#1E3A5F] focus:border-transparent resize-y"
                />
              </div>

              {/* Primary Action CTA */}
              <div className="pt-1">
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => void handleAnalyze()}
                  className="w-full px-5 py-3 text-sm font-semibold text-white bg-[#1E3A5F] hover:bg-[#172e4c] disabled:opacity-60 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {isAnalyzing && (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  )}
                  {isAnalyzing
                    ? 'Running Gemini + MCP...'
                    : 'Analyze with Gemini + MCP'}
                </button>
              </div>
            </section>

            {/* Discovered MCP Tools */}
            <McpToolsPanel
              tools={mcpStatus?.tools ?? []}
              isLoading={isLoadingStatus}
              connected={Boolean(mcpStatus?.connected)}
              error={mcpStatus?.error}
            />
          </div>

          {/* Right Column: Evidence-Based Risks & Recommendations */}
          <div className="lg:col-span-7">
            <AnalysisOutput
              result={analysisResult}
              isAnalyzing={isAnalyzing}
              error={analysisError}
              onRunSample={() => {
                setClause(SAMPLE_ROMANIAN_CLAUSE);
                void handleAnalyze(SAMPLE_ROMANIAN_CLAUSE);
              }}
            />
          </div>
        </div>

        {/* Bottom Full-Width Execution Trace */}
        <ExecutionTracePanel trace={trace} isAnalyzing={isAnalyzing} />
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Romanian Legal Compass · Preliminary B2B Clause Inspection</span>
          <span>
            Requires review by a qualified Romanian lawyer before commercial use
          </span>
        </div>
      </footer>
    </div>
  );
}
