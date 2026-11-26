export type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };
export type AssistantMessage = { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] };
export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | AssistantMessage
  | { role: 'tool'; tool_call_id: string; content: string };
export type ToolSpec = { type: 'function'; function: { name: string; description: string; parameters: object } };
export interface ChatRequest { messages: ChatMessage[]; tools: ToolSpec[]; toolChoice?: 'auto' | 'none'; signal?: AbortSignal }
export type ChatEvent = { type: 'text'; text: string } | { type: 'done'; message: AssistantMessage; finishReason?: string };
export interface ChatModel { streamChat(req: ChatRequest): AsyncIterable<ChatEvent> }
