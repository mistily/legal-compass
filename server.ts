import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import {
  OrchestrationError,
  analyzeClauseWithGeminiAndMcp,
  getMcpStatus,
} from './server/mcpGeminiOrchestrator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AnalyzeRequestSchema = z.object({
  clause: z
    .string()
    .trim()
    .min(1, 'Please enter a contract clause to analyze.')
    .max(12000, 'Clause text must be under 12,000 characters.'),
  contractType: z
    .string()
    .trim()
    .max(200)
    .optional()
    .default('B2B service agreement'),
  jurisdiction: z.string().trim().max(120).optional().default('Romania'),
});

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '256kb' }));

  app.get('/api/mcp/status', async (_req, res) => {
    try {
      const status = await getMcpStatus();
      res.status(status.connected ? 200 : 500).json(status);
    } catch (err) {
      res.status(500).json({
        connected: false,
        serverInfo: null,
        protocolVersion: null,
        protocolEra: null,
        transport: 'InMemoryTransport (linked pair)',
        tools: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/analyze', async (req, res) => {
    const parsed = AnalyzeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
        trace: [],
      });
      return;
    }

    try {
      const result = await analyzeClauseWithGeminiAndMcp(parsed.data);
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof OrchestrationError) {
        res.status(err.statusCode).json({
          error: err.message,
          trace: err.trace,
        });
        return;
      }

      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected server error.',
        trace: [],
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Romanian Legal Compass server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Romanian Legal Compass server:', err);
  process.exit(1);
});
