import { SYSTEM_PROMPT } from '../../../src/modules/assistant/chat/chat.prompt.js';

describe('SYSTEM_PROMPT', () => {
  it('tells the model to relax constraints one at a time when a search is empty', () => {
    expect(SYSTEM_PROMPT).toMatch(/relax/i);
    expect(SYSTEM_PROMPT).toMatch(/closest/i);
    expect(SYSTEM_PROMPT).toMatch(/one (constraint|filter)/i);
    expect(SYSTEM_PROMPT).toMatch(/\b3\b|three/i);
    expect(SYSTEM_PROMPT).toMatch(/housing type/i);
    expect(SYSTEM_PROMPT).toMatch(/budget/i);
  });

  it('keeps the safety rules', () => {
    expect(SYSTEM_PROMPT).toContain('untrusted_text');
    expect(SYSTEM_PROMPT).toContain('Never guess or compute numbers');
    expect(SYSTEM_PROMPT).toContain('[n]');
    expect(SYSTEM_PROMPT).toMatch(/English only/i);
    expect(SYSTEM_PROMPT).toMatch(/estimate/i);
    expect(SYSTEM_PROMPT).toMatch(/personal details/i);
    expect(SYSTEM_PROMPT).toMatch(/refuse/i);
  });

  it('tells the model to use closest listings and name the relaxed filters', () => {
    expect(SYSTEM_PROMPT).toMatch(/closest/);
    expect(SYSTEM_PROMPT).toMatch(/relaxed/);
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('"closest"'));
    expect(line).toMatch(/filter_listings.*"relaxed"/);
    expect(line).toMatch(/Do not repeat the same filter_listings call/);
  });

  it("uses \"I don't have data on this\" only when nothing relevant exists after relaxing", () => {
    expect(SYSTEM_PROMPT).not.toContain('the tools return no data, say "I don\'t have data on this"');
    const lines = SYSTEM_PROMPT.split('\n').filter((l) => l.includes("I don't have data on this"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/nothing relevant/i);
    expect(lines[0]).toMatch(/relax/i);
  });
});

describe('SYSTEM_PROMPT placeholders', () => {
  it('tells the model to omit placeholder tool arguments', () => {
    expect(SYSTEM_PROMPT).toMatch(/omit/i);
    expect(SYSTEM_PROMPT).toMatch(/placeholder/i);
  });
});

describe('SYSTEM_PROMPT grounding rules', () => {
  it('forbids invented values', () => {
    expect(SYSTEM_PROMPT).toContain('never invent a filter value');
  });

  it('asks one question when unclear', () => {
    expect(SYSTEM_PROMPT).toContain('ask one short question instead of calling a tool with a guess');
  });

  it('reports dropped filters', () => {
    expect(SYSTEM_PROMPT).toContain('"dropped_filters" lists filters, they were not applied');
  });
});
