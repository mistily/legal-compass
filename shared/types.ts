export type IssueSeverity = 'high' | 'medium' | 'informational';

export type ClauseCategory =
  | 'automatic_renewal'
  | 'termination_notice'
  | 'liability_limitation'
  | 'general';

export interface DetectedIssue {
  id: string;
  category: ClauseCategory;
  severity: IssueSeverity;
  title: string;
  summary: string;
  matchedRule: string;
}

export interface ClauseEvidence {
  quote: string;
  indicator: string;
  observation: string;
}

export interface ContractClauseInspectionResult {
  clauseAnalyzed: string;
  contractType: string;
  jurisdiction: string;
  detectedIssues: DetectedIssue[];
  evidence: ClauseEvidence[];
  missingInformation: string[];
  recommendedNextQuestion: string;
  legalVerificationRequired: true;
  verificationNotice: string;
  ruleEngine: string;
  rulesEvaluated: string[];
}

export interface DiscoveredMcpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export interface McpStatusResponse {
  connected: boolean;
  serverInfo: {
    name: string;
    version: string;
  } | null;
  protocolVersion: string | null;
  protocolEra: string | null;
  transport: string;
  tools: DiscoveredMcpTool[];
  error?: string;
}

export type TraceActor = 'MCP Client' | 'MCP Server' | 'Gemini';

export interface ExecutionTraceStep {
  stepNumber: number;
  phase: string;
  actor: TraceActor;
  title: string;
  status: 'completed' | 'failed' | 'skipped';
  durationMs: number;
  detail: string;
  payload?: unknown;
}

export interface AnalyzeClauseResponse {
  analysisSummary: string;
  toolInvoked: boolean;
  selectedToolName: string | null;
  selectedToolArguments: Record<string, unknown> | null;
  toolResult: ContractClauseInspectionResult | null;
  discoveredTools: DiscoveredMcpTool[];
  trace: ExecutionTraceStep[];
  geminiModel: string;
  mcpServerInfo: {
    name: string;
    version: string;
    protocolVersion: string | null;
  };
  totalDurationMs: number;
}
