import {
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport, type McpServer } from '@modelcontextprotocol/server';
import type {
  AnalyzeClauseResponse,
  ContractClauseInspectionResult,
  DiscoveredMcpTool,
  ExecutionTraceStep,
  McpStatusResponse,
} from '../shared/types.js';
import {
  InspectContractClauseInputSchema,
  createRomanianLegalCompassMcpServer,
} from './mcpServer.js';

const GEMINI_MODEL = 'gemini-4-hydrogen';

interface McpRuntimeConnection {
  server: McpServer;
  client: Client;
  serverInfo: { name: string; version: string };
  protocolVersion: string | null;
  protocolEra: string | null;
}

let connectionPromise: Promise<McpRuntimeConnection> | null = null;

async function ensureMcpConnection(): Promise<McpRuntimeConnection> {
  if (!connectionPromise) {
    connectionPromise = (async () => {
      const server = createRomanianLegalCompassMcpServer();
      const client = new Client({
        name: 'romanian-legal-compass-client',
        version: '1.0.0',
      });

      const [clientTransport, serverTransport] =
        InMemoryTransport.createLinkedPair();

      await Promise.all([
        server.connect(serverTransport),
        client.connect(clientTransport),
      ]);

      const versionInfo = client.getServerVersion();
      return {
        server,
        client,
        serverInfo: {
          name: versionInfo?.name ?? 'romanian-legal-compass',
          version: versionInfo?.version ?? '1.0.0',
        },
        protocolVersion: client.getNegotiatedProtocolVersion() ?? null,
        protocolEra: client.getProtocolEra() ?? null,
      };
    })().catch((err) => {
      connectionPromise = null;
      throw err;
    });
  }
  return connectionPromise;
}

function sanitizeJsonSchemaForGemini(
  schema: Record<string, unknown>
): Record<string, unknown> {
  const clone: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === '$schema') {
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      clone[key] = sanitizeJsonSchemaForGemini(
        value as Record<string, unknown>
      );
    } else {
      clone[key] = value;
    }
  }
  return clone;
}

function mapMcpToolsToGeminiDeclarations(
  tools: DiscoveredMcpTool[]
): FunctionDeclaration[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description ?? tool.title ?? tool.name,
    parametersJsonSchema: sanitizeJsonSchemaForGemini(tool.inputSchema),
  }));
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets and retry.'
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractToolJsonPayload(
  callResult: Awaited<ReturnType<Client['callTool']>>
): ContractClauseInspectionResult | Record<string, unknown> {
  if (
    'structuredContent' in callResult &&
    callResult.structuredContent &&
    typeof callResult.structuredContent === 'object'
  ) {
    return callResult.structuredContent as ContractClauseInspectionResult;
  }

  const contentBlocks =
    'content' in callResult && Array.isArray(callResult.content)
      ? callResult.content
      : [];
  for (const block of contentBlocks) {
    if (
      block &&
      typeof block === 'object' &&
      'type' in block &&
      block.type === 'text' &&
      'text' in block &&
      typeof block.text === 'string'
    ) {
      try {
        return JSON.parse(block.text) as ContractClauseInspectionResult;
      } catch {
        return { text: block.text };
      }
    }
  }

  return { rawResult: callResult };
}

export async function getMcpStatus(): Promise<McpStatusResponse> {
  try {
    const conn = await ensureMcpConnection();
    const listResult = await conn.client.listTools(undefined, {
      cacheMode: 'refresh',
    });

    const tools: DiscoveredMcpTool[] = listResult.tools.map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema as Record<string, unknown>,
    }));

    return {
      connected: true,
      serverInfo: conn.serverInfo,
      protocolVersion: conn.protocolVersion,
      protocolEra: conn.protocolEra,
      transport: 'InMemoryTransport (linked pair)',
      tools,
    };
  } catch (err) {
    return {
      connected: false,
      serverInfo: null,
      protocolVersion: null,
      protocolEra: null,
      transport: 'InMemoryTransport (linked pair)',
      tools: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export class OrchestrationError extends Error {
  readonly statusCode: number;
  readonly trace: ExecutionTraceStep[];

  constructor(
    message: string,
    statusCode: number,
    trace: ExecutionTraceStep[]
  ) {
    super(message);
    this.name = 'OrchestrationError';
    this.statusCode = statusCode;
    this.trace = trace;
  }
}

export async function analyzeClauseWithGeminiAndMcp(input: {
  clause: string;
  contractType?: string;
  jurisdiction?: string;
}): Promise<AnalyzeClauseResponse> {
  const overallStart = Date.now();
  const trace: ExecutionTraceStep[] = [];

  const contractType = input.contractType?.trim() || 'B2B service agreement';
  const jurisdiction = input.jurisdiction?.trim() || 'Romania';

  // Step 1: Establish / verify MCP connection via linked in-memory transport pair
  const step1Start = Date.now();
  const conn = await ensureMcpConnection();
  trace.push({
    stepNumber: 1,
    phase: 'mcp.initialize',
    actor: 'MCP Client',
    title: 'Establish MCP connection over InMemoryTransport',
    status: 'completed',
    durationMs: Date.now() - step1Start,
    detail: `Connected to MCP server "${conn.serverInfo.name}" v${conn.serverInfo.version} (protocol ${conn.protocolVersion ?? 'negotiated'}).`,
    payload: {
      serverInfo: conn.serverInfo,
      protocolVersion: conn.protocolVersion,
      protocolEra: conn.protocolEra,
      transport: 'InMemoryTransport.createLinkedPair()',
    },
  });

  // Step 2: Call listTools() to discover available tools
  const step2Start = Date.now();
  const listToolsResult = await conn.client.listTools(undefined, {
    cacheMode: 'refresh',
  });
  const discoveredTools: DiscoveredMcpTool[] = listToolsResult.tools.map(
    (tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema as Record<string, unknown>,
    })
  );

  trace.push({
    stepNumber: 2,
    phase: 'mcp.tools/list',
    actor: 'MCP Server',
    title: 'Discover available MCP tools via listTools()',
    status: 'completed',
    durationMs: Date.now() - step2Start,
    detail: `Discovered ${discoveredTools.length} tool(s): ${discoveredTools.map((t) => t.name).join(', ')}.`,
    payload: { tools: discoveredTools },
  });

  // Step 3: Map discovered MCP tool definitions to Gemini FunctionDeclarations
  const step3Start = Date.now();
  const functionDeclarations = mapMcpToolsToGeminiDeclarations(discoveredTools);
  trace.push({
    stepNumber: 3,
    phase: 'gemini.tools.declare',
    actor: 'MCP Client',
    title: 'Convert MCP tool schemas to Gemini FunctionDeclarations',
    status: 'completed',
    durationMs: Date.now() - step3Start,
    detail: `Mapped ${functionDeclarations.length} MCP tool schema(s) into Gemini functionDeclarations.`,
    payload: { functionDeclarations },
  });

  // Step 4: Send contract review request to Gemini
  const step4Start = Date.now();
  let ai: GoogleGenAI;
  try {
    ai = createGeminiClient();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    trace.push({
      stepNumber: 4,
      phase: 'gemini.generateContent',
      actor: 'Gemini',
      title: 'Send contract review request to Gemini',
      status: 'failed',
      durationMs: Date.now() - step4Start,
      detail: message,
    });
    throw new OrchestrationError(message, 500, trace);
  }

  const systemInstruction = [
    'You are the Romanian Legal Compass review assistant.',
    'When given a contract clause to review, you MUST first call the appropriate discovered contract inspection tool so your analysis is grounded in deterministic tool evidence.',
    'Do NOT invent or fabricate Romanian Civil Code articles, statutory citations, or legal precedents.',
    'Do NOT claim that legal compliance has been verified.',
    'After receiving the tool output, provide a clear, concise, evidence-based explanation covering:',
    '1) Key contractual risk observations grounded in the tool output and exact clause wording,',
    '2) What evidence was found in the clause,',
    '3) What operational or legal information is missing,',
    '4) The recommended next question for the counterparty or legal team,',
    '5) An explicit reminder that qualified Romanian legal counsel review is required.',
  ].join(' ');

  const userPrompt = [
    `Please review the following contract clause.`,
    `Contract type: ${contractType}`,
    `Jurisdiction: ${jurisdiction}`,
    '',
    `Clause:`,
    `"""`,
    input.clause,
    `"""`,
  ].join('\n');

  const userContent: Content = {
    role: 'user',
    parts: [{ text: userPrompt }],
  };

  let response1;
  try {
    response1 = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [userContent],
      config: {
        systemInstruction,
        tools: [{ functionDeclarations }],
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    trace.push({
      stepNumber: 4,
      phase: 'gemini.generateContent',
      actor: 'Gemini',
      title: 'Send contract review request to Gemini',
      status: 'failed',
      durationMs: Date.now() - step4Start,
      detail: `Gemini API error: ${message}`,
    });
    throw new OrchestrationError(`Gemini API call failed: ${message}`, 502, trace);
  }

  // Step 5: Read Gemini's actual function-call response
  const functionCalls = response1.functionCalls ?? [];
  const firstModelContent = response1.candidates?.[0]?.content;

  trace.push({
    stepNumber: 4,
    phase: 'gemini.generateContent',
    actor: 'Gemini',
    title: 'Gemini model turn 1 (tool selection)',
    status: 'completed',
    durationMs: Date.now() - step4Start,
    detail:
      functionCalls.length > 0
        ? `Gemini autonomously requested ${functionCalls.length} tool call(s): ${functionCalls.map((fc) => fc.name).join(', ')}.`
        : 'Gemini responded directly without emitting a function call.',
    payload: {
      model: GEMINI_MODEL,
      functionCalls: functionCalls.map((fc) => ({
        id: fc.id,
        name: fc.name,
        args: fc.args,
      })),
    },
  });

  if (functionCalls.length === 0 || !firstModelContent) {
    return {
      analysisSummary:
        response1.text ??
        'Gemini returned a response without invoking an MCP tool.',
      toolInvoked: false,
      selectedToolName: null,
      selectedToolArguments: null,
      toolResult: null,
      discoveredTools,
      trace,
      geminiModel: GEMINI_MODEL,
      mcpServerInfo: {
        name: conn.serverInfo.name,
        version: conn.serverInfo.version,
        protocolVersion: conn.protocolVersion,
      },
      totalDurationMs: Date.now() - overallStart,
    };
  }

  // Step 6 & 7: Validate selected tool and arguments, then invoke via client.callTool()
  const functionResponseParts: Array<{
    functionResponse: {
      id?: string;
      name: string;
      response: Record<string, unknown>;
    };
  }> = [];

  let primaryToolName: string | null = null;
  let primaryToolArgs: Record<string, unknown> | null = null;
  let primaryToolResult: ContractClauseInspectionResult | null = null;

  for (const call of functionCalls) {
    const toolName = call.name ?? '';
    const validateStart = Date.now();

    const matchedTool = discoveredTools.find((t) => t.name === toolName);
    if (!matchedTool) {
      const errMsg = `Gemini selected unknown tool "${toolName}" not present in MCP tools/list.`;
      trace.push({
        stepNumber: trace.length + 1,
        phase: 'mcp.validateToolCall',
        actor: 'MCP Client',
        title: `Validate tool call "${toolName}"`,
        status: 'failed',
        durationMs: Date.now() - validateStart,
        detail: errMsg,
        payload: { requestedTool: toolName, args: call.args },
      });
      throw new OrchestrationError(errMsg, 400, trace);
    }

    let validatedArgs: Record<string, unknown>;
    if (toolName === 'inspect_contract_clause') {
      const parsed = InspectContractClauseInputSchema.safeParse({
        ...(call.args ?? {}),
        contractType:
          (call.args as Record<string, unknown> | undefined)?.contractType ??
          contractType,
        jurisdiction:
          (call.args as Record<string, unknown> | undefined)?.jurisdiction ??
          jurisdiction,
      });

      if (!parsed.success) {
        const errMsg = `Tool argument validation failed for "${toolName}": ${parsed.error.issues.map((i) => i.message).join('; ')}`;
        trace.push({
          stepNumber: trace.length + 1,
          phase: 'mcp.validateToolCall',
          actor: 'MCP Client',
          title: `Validate arguments for "${toolName}"`,
          status: 'failed',
          durationMs: Date.now() - validateStart,
          detail: errMsg,
          payload: { rawArgs: call.args, issues: parsed.error.issues },
        });
        throw new OrchestrationError(errMsg, 400, trace);
      }

      validatedArgs = parsed.data;
    } else {
      validatedArgs = (call.args as Record<string, unknown>) ?? {};
    }

    trace.push({
      stepNumber: trace.length + 1,
      phase: 'mcp.validateToolCall',
      actor: 'MCP Client',
      title: `Validate tool "${toolName}" and Zod input schema`,
      status: 'completed',
      durationMs: Date.now() - validateStart,
      detail: `Verified "${toolName}" is registered in tools/list and passed Zod v4 input validation.`,
      payload: {
        tool: toolName,
        callId: call.id ?? null,
        validatedArguments: validatedArgs,
      },
    });

    // Step 7: Invoke the tool through client.callTool()
    const callStart = Date.now();
    let mcpCallResult;
    try {
      mcpCallResult = await conn.client.callTool({
        name: toolName,
        arguments: validatedArgs,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      trace.push({
        stepNumber: trace.length + 1,
        phase: 'mcp.tools/call',
        actor: 'MCP Server',
        title: `Execute MCP tool "${toolName}"`,
        status: 'failed',
        durationMs: Date.now() - callStart,
        detail: `MCP callTool failed: ${errMsg}`,
        payload: { arguments: validatedArgs },
      });
      throw new OrchestrationError(`MCP callTool failed: ${errMsg}`, 500, trace);
    }

    const extractedPayload = extractToolJsonPayload(mcpCallResult);

    if ('isError' in mcpCallResult && mcpCallResult.isError) {
      trace.push({
        stepNumber: trace.length + 1,
        phase: 'mcp.tools/call',
        actor: 'MCP Server',
        title: `Execute MCP tool "${toolName}"`,
        status: 'failed',
        durationMs: Date.now() - callStart,
        detail: `MCP tool returned isError=true.`,
        payload: {
          arguments: validatedArgs,
          result: mcpCallResult,
        },
      });
    } else {
      trace.push({
        stepNumber: trace.length + 1,
        phase: 'mcp.tools/call',
        actor: 'MCP Server',
        title: `Invoke client.callTool("${toolName}")`,
        status: 'completed',
        durationMs: Date.now() - callStart,
        detail: `MCP server executed "${toolName}" and returned structured JSON inspection output.`,
        payload: {
          arguments: validatedArgs,
          result: extractedPayload,
        },
      });
    }

    if (!primaryToolName) {
      primaryToolName = toolName;
      primaryToolArgs = validatedArgs;
      if (
        extractedPayload &&
        typeof extractedPayload === 'object' &&
        'detectedIssues' in extractedPayload
      ) {
        primaryToolResult =
          extractedPayload as ContractClauseInspectionResult;
      }
    }

    functionResponseParts.push({
      functionResponse: {
        id: call.id,
        name: toolName,
        response: {
          output: extractedPayload,
        },
      },
    });
  }

  // Step 8 & 9: Return MCP tool result to Gemini as functionResponse and generate final answer
  const step8Start = Date.now();
  let response2;
  try {
    response2 = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        userContent,
        firstModelContent,
        {
          role: 'user',
          parts: functionResponseParts,
        },
      ],
      config: {
        systemInstruction,
        tools: [{ functionDeclarations }],
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    trace.push({
      stepNumber: trace.length + 1,
      phase: 'gemini.functionResponse',
      actor: 'Gemini',
      title: 'Return MCP tool result & synthesize final answer',
      status: 'failed',
      durationMs: Date.now() - step8Start,
      detail: `Gemini turn 2 failed: ${message}`,
    });
    throw new OrchestrationError(
      `Gemini final synthesis failed: ${message}`,
      502,
      trace
    );
  }

  const finalSummary =
    response2.text?.trim() ||
    'Gemini completed the MCP tool round-trip but returned empty text.';

  trace.push({
    stepNumber: trace.length + 1,
    phase: 'gemini.functionResponse',
    actor: 'Gemini',
    title: 'Send functionResponse & generate evidence-based explanation',
    status: 'completed',
    durationMs: Date.now() - step8Start,
    detail:
      'Gemini received the MCP tool output via functionResponse and generated the final evidence-based contract explanation.',
    payload: {
      functionResponsesSent: functionResponseParts.map((p) => ({
        id: p.functionResponse.id ?? null,
        name: p.functionResponse.name,
      })),
      explanationPreview:
        finalSummary.length > 260
          ? `${finalSummary.slice(0, 257)}...`
          : finalSummary,
    },
  });

  return {
    analysisSummary: finalSummary,
    toolInvoked: true,
    selectedToolName: primaryToolName,
    selectedToolArguments: primaryToolArgs,
    toolResult: primaryToolResult,
    discoveredTools,
    trace,
    geminiModel: GEMINI_MODEL,
    mcpServerInfo: {
      name: conn.serverInfo.name,
      version: conn.serverInfo.version,
      protocolVersion: conn.protocolVersion,
    },
    totalDurationMs: Date.now() - overallStart,
  };
}
