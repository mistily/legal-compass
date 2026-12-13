import { ChevronDown, ChevronRight, Wrench } from 'lucide-react';
import { useState } from 'react';
import type { DiscoveredMcpTool } from '../../shared/types';

interface McpToolsPanelProps {
  tools: DiscoveredMcpTool[];
  isLoading: boolean;
  connected: boolean;
  error?: string;
}

export function McpToolsPanel({
  tools,
  isLoading,
  connected,
  error,
}: McpToolsPanelProps) {
  const [expandedTool, setExpandedTool] = useState<string | null>(
    'inspect_contract_clause'
  );

  return (
    <section
      id="mcp-tools"
      className="bg-white border border-slate-200 rounded-xl p-6"
    >
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Discovered MCP Tools
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live output from <span className="font-mono">client.listTools()</span>
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
          {isLoading ? 'Discovering...' : `${tools.length} registered`}
        </span>
      </div>

      {isLoading ? (
        <div className="pt-4 space-y-3">
          <div className="h-4 w-48 bg-slate-100 rounded animate-pulse" />
          <div className="h-16 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      ) : !connected && error ? (
        <div className="pt-4 text-sm text-red-700 bg-red-50/60 border border-red-200 rounded-lg p-3 mt-4">
          {error}
        </div>
      ) : tools.length === 0 ? (
        <p className="pt-4 text-sm text-slate-500">
          No MCP tools were returned by the server.
        </p>
      ) : (
        <div className="divide-y divide-slate-200 mt-2">
          {tools.map((tool) => {
            const isExpanded = expandedTool === tool.name;
            return (
              <div key={tool.name} className="pt-4 pb-2 first:pt-3">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedTool(isExpanded ? null : tool.name)
                  }
                  className="w-full flex items-start justify-between gap-3 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] rounded-md p-1 -m-1"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Wrench
                      className="w-4 h-4 text-[#1E3A5F] mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-medium text-slate-900">
                          {tool.name}
                        </span>
                        {tool.title && (
                          <>
                            <span
                              className="text-slate-300"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                            <span className="text-xs text-slate-500">
                              {tool.title}
                            </span>
                          </>
                        )}
                      </div>
                      {tool.description && (
                        <p className="text-xs text-slate-600 leading-relaxed mt-1.5">
                          {tool.description}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="text-slate-400 group-hover:text-slate-700 mt-0.5 shrink-0">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {isExpanded && (
                  <div className="mt-3 pt-3 border-t border-slate-100">
                    <div className="text-xs font-medium text-slate-500 mb-1.5">
                      JSON Input Schema (sent to Gemini)
                    </div>
                    <pre className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-x-auto leading-relaxed">
                      {JSON.stringify(tool.inputSchema, null, 2)}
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
