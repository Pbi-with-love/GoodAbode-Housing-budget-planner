import { normalize } from '../../../src/modules/assistant/llm/gemini.client.js';

describe('normalize', () => {
  it('returns a unit vector', () => {
    const [a, b] = normalize([3, 4]);
    expect(a).toBeCloseTo(0.6);
    expect(b).toBeCloseTo(0.8);
  });

  it('leaves a zero vector unchanged', () => {
    expect(normalize([0, 0])).toEqual([0, 0]);
  });
});
