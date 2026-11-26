import { GoogleGenAI, type FunctionCallingConfigMode, type Part, type ThinkingLevel } from '@google/genai';
import { EMBEDDING_DIM, normalize } from './gemini.client.js';
import type { GeminiClient } from './gemini.client.js';

export function createGoogleGemini(opts: { apiKey: string; embedModel: string; batchSize: number; chatModel?: string; chatThinking?: string }): GeminiClient {
  const level = (opts.chatThinking ?? 'medium').toUpperCase();
  if (!['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'].includes(level)) throw new Error(`Unknown GEMINI_CHAT_THINKING: ${opts.chatThinking}`);
  const ai = new GoogleGenAI({ apiKey: opts.apiKey });
  return {
    embedModel: opts.embedModel,
    async embed(texts, task) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += opts.batchSize) {
        const contents = texts.slice(i, i + opts.batchSize);
        const res = await ai.models.embedContent({
          model: opts.embedModel,
          contents,
          config: { taskType: task, outputDimensionality: EMBEDDING_DIM },
        });
        const embeddings = res.embeddings ?? [];
        if (embeddings.length !== contents.length) {
          throw new Error(`Gemini returned ${embeddings.length} embeddings for ${contents.length} inputs`);
        }
        for (const e of embeddings) {
          const values = e.values ?? [];
          if (values.length !== EMBEDDING_DIM) {
            throw new Error(`Gemini returned a vector of length ${values.length}, expected ${EMBEDDING_DIM}`);
          }
          out.push(normalize(values));
        }
      }
      return out;
    },
    async *streamChat({ system, contents, tools, signal, forceText }) {
      if (!opts.chatModel) throw new Error('GEMINI_CHAT_MODEL is not set (chat model)');
      const stream = await ai.models.generateContentStream({
        model: opts.chatModel,
        contents,
        config: {
          systemInstruction: system,
          tools: tools.length ? [{ functionDeclarations: tools }] : undefined,
          // NONE forces text but keeps the declarations, which the history's functionCall parts need.
          ...(forceText && { toolConfig: { functionCallingConfig: { mode: 'NONE' as FunctionCallingConfigMode } } }),
          thinkingConfig: { thinkingLevel: level as ThinkingLevel },
          abortSignal: signal,
        },
      });
      const parts: Part[] = [];
      let finishReason: string | undefined;
      for await (const chunk of stream) {
        finishReason = chunk.candidates?.[0]?.finishReason ?? finishReason;
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          parts.push(part);
          if (part.text && !part.thought) yield { type: 'text', text: part.text };
        }
      }
      yield { type: 'done', content: { role: 'model', parts }, ...(finishReason && { finishReason }) };
    },
  };
}
