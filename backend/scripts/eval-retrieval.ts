import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Embedder } from '../src/modules/assistant/llm/embedder.js';
import { parseEvalFixture, readOnly, recordingEmbedder, runRetrievalEval, formatReport } from '../src/modules/assistant/retrieval/retrieval-eval.js';
import { EvalRepository } from '../src/modules/assistant/retrieval/retrieval-eval.repository.js';
import { AmenitiesRepository, AmenitiesService } from '../src/modules/amenities/index.js';

function argValue(name: string): string | undefined {
  return process.argv.slice(2).find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
}

const delayArg = argValue('--delay-ms');
const delayMs = delayArg === undefined ? 1000 : Number(delayArg);
if (!Number.isInteger(delayMs) || delayMs < 0) {
  console.error('--delay-ms must be a non-negative integer.');
  process.exitCode = 1;
} else {
  const fixturePath = resolve(process.cwd(), argValue('--fixture') ?? 'eval/retrieval-questions.json');
  let questions;
  try {
    questions = parseEvalFixture(JSON.parse(await readFile(fixturePath, 'utf8')) as unknown);
  } catch (error) {
    console.error(`Could not load retrieval eval fixture: ${(error as Error).message}`);
    process.exitCode = 1;
  }

  if (questions) {
    const { config } = await import('../src/config.js');
    const embedder: Embedder = config.geminiApiKey && config.geminiEmbedModel
      ? (await import('../src/modules/assistant/index.js')).createGoogleGemini({
        apiKey: config.geminiApiKey, embedModel: config.geminiEmbedModel, batchSize: config.embedBatchSize,
      })
      : { embedModel: 'none', embed: async () => { throw new Error('no Gemini key'); } };
    const recorded = recordingEmbedder(embedder);
    const { sql } = await import('../src/infrastructure/database.js');
    const { RetrievalService, RetrievalRepository } = await import('../src/modules/assistant/index.js');
    try {
      const report = await readOnly(sql, async (tx) => {
        const repo = new RetrievalRepository(tx);
        const evalRepo = new EvalRepository(tx);
        const amenities = await new AmenitiesService(new AmenitiesRepository(tx)).list();
        const [listingNames, knowledge, coverage] = await Promise.all([
          evalRepo.publishedListingNames(), evalRepo.knowledgeKeys(), evalRepo.coverage(recorded.embedModel),
        ]);
        return runRetrievalEval({
          service: new RetrievalService(repo, recorded, recorded.embedModel), repo, embedder: recorded,
          known: { listingNames: new Set(listingNames), knowledge }, coverage,
          amenityKeys: amenities.map((amenity) => amenity.key), delayMs,
        }, questions);
      });
      console.log(formatReport(report));
    } catch (error) {
      console.error(`Retrieval eval failed: ${(error as Error).message}`);
      process.exitCode = 1;
    } finally {
      await sql.end();
    }
  }
}
