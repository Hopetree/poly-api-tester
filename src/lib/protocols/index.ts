// src/lib/protocols/index.ts
import type { ProtocolAdapter, ProtocolId } from '../types';
import { chatCompletionsAdapter } from './chatCompletions';
import { responsesAdapter } from './responses';
import { messagesAdapter } from './messages';

export { chatCompletionsAdapter } from './chatCompletions';
export { responsesAdapter } from './responses';
export { messagesAdapter } from './messages';

export const adapters: ProtocolAdapter[] = [
  chatCompletionsAdapter,
  responsesAdapter,
  messagesAdapter,
];

export function getAdapter(id: ProtocolId): ProtocolAdapter | undefined {
  return adapters.find((a) => a.id === id);
}
