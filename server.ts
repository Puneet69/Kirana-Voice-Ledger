import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { GoogleGenAI, Modality, Type, type LiveServerMessage } from '@google/genai';
import { WebSocketServer } from 'ws';
import { z } from 'zod';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ParseRequestSchema = z.object({
  transcript: z.string().min(1).max(600),
  language: z.enum(['hi', 'en', 'mr', 'gu', 'ta']).default('hi'),
  customerNames: z.array(z.string().max(120)).max(100).default([]),
});

const LLMVoiceItemSchema = z.object({
  intent: z.enum([
    'add_credit',
    'add_payment',
    'check_balance',
    'daily_summary',
    'transaction_history',
    'list_overdue',
    'unknown',
  ]),
  customerName: z.string().default(''),
  amount: z.number().positive().nullable().default(null),
  mode: z.enum(['cash', 'upi', 'other']).default('other'),
  description: z.string().max(240).default(''),
  dateOffsetDays: z.number().int().min(-365).max(365).default(0),
  promiseOffsetDays: z.number().int().min(0).max(365).nullable().default(null),
});

const LLMParseResultSchema = z.object({
  items: z.array(LLMVoiceItemSchema).min(1),
});

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      llmProxyEnabled:
        process.env.ENABLE_LLM_VOICE_PROXY === 'true' && Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/voice/parse', async (req, res) => {
    const parsedReq = ParseRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      res.status(400).json({ error: 'Invalid voice parse request payload.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    const proxyEnabled = process.env.ENABLE_LLM_VOICE_PROXY !== 'false';
    if (!proxyEnabled || !apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({ error: 'LLM voice proxy not configured; use local parser.' });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const { transcript, customerNames } = parsedReq.data;
      const systemInstruction = [
        'You parse Indian kirana shopkeeper Hindi/Hinglish/regional voice ledger commands into structured JSON.',
        'Intents: add_credit (udhaar/credit given to customer), add_payment (jama/payment received from customer), check_balance, daily_summary, transaction_history, list_overdue, unknown.',
        'Strip honorifics like ji/bhai/bhaiya/didi/aunty/uncle/sahab from customerName.',
        'dateOffsetDays: 0 for aaj/today, -1 for kal (past), -2 for parso (past), -7 for last week.',
        'promiseOffsetDays: null unless customer promised future payment (1 for kal, 2 for parso, 7 for next week).',
        `Known customer names: ${customerNames.join(', ') || 'none'}.`,
      ].join(' ');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Transcript: "${transcript}"`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    intent: { type: Type.STRING },
                    customerName: { type: Type.STRING },
                    amount: { type: Type.NUMBER, nullable: true },
                    mode: { type: Type.STRING },
                    description: { type: Type.STRING },
                    dateOffsetDays: { type: Type.INTEGER },
                    promiseOffsetDays: { type: Type.INTEGER, nullable: true },
                  },
                  required: ['intent', 'customerName'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const rawJson = JSON.parse(rawText);
      const validated = LLMParseResultSchema.safeParse(rawJson);
      if (!validated.success) {
        res.status(502).json({ error: 'LLM output failed schema validation.' });
        return;
      }

      res.json(validated.data);
    } catch {
      res.status(502).json({ error: 'LLM voice parsing unavailable.' });
    }
  });

  const httpServer = http.createServer(app);

  const wss = new WebSocketServer({ server: httpServer, path: '/live' });
  wss.on('connection', async (clientWs) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      clientWs.send(JSON.stringify({ error: 'Gemini API key not configured. Set GEMINI_API_KEY in Secrets.' }));
      clientWs.close();
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const session = await ai.live.connect({
        model: 'gemini-3.8-live',
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
            if (audio) clientWs.send(JSON.stringify({ audio }));
            if (message.serverContent?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
        },
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
          },
          systemInstruction: 'You are a helpful real-time AI assistant for Indian kirana shopkeepers named Kirana Live AI. Converse naturally and helpfully in English or Hindi/Hinglish regarding ledger entries, payments, and store operations.',
        },
      });

      clientWs.on('message', (data) => {
        try {
          const parsed = JSON.parse(data.toString());
          if (parsed.audio) {
            session.sendRealtimeInput({
              audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          }
        } catch {
          // ignore
        }
      });

      clientWs.on('close', () => {
        void session.close();
      });
    } catch (err) {
      clientWs.send(
        JSON.stringify({
          error: err instanceof Error ? err.message : 'Live session initialization failed.',
        }),
      );
      clientWs.close();
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Vite 8 injects /@vite/client which unconditionally calls transport.connect()
    // even when hmr/ws are false, causing unhandled WebSocket rejections behind proxies
    // and SendBeforeConnectError when plugins (like vite-plugin-pwa) call import.meta.hot.send().
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled in preview */',
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;',
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;',
          );
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Kirana Voice Ledger server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer();
