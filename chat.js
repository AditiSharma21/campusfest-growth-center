// Vercel Serverless Function: POST /api/chat  (GET returns which providers are configured)
import { handleChat, providerStatus } from '../llmProxy.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method === 'GET') return res.status(200).json(providerStatus(process.env));
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const out = await handleChat(body, process.env);
    return res.status(out.status).json(out.json);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
