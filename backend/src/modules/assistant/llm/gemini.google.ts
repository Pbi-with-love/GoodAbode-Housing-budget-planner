import { GoogleGenAI } from '@google/genai';
import { EMBEDDING_DIM, normalize } from './embedder.js';
import type { Embedder } from './embedder.js';

export function createGoogleGemini(opts: { apiKey: string; embedModel: string; batchSize: number }): Embedder {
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
  };
}
