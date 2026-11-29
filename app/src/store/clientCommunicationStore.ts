import { useEffect, useState } from 'react';
import type { ClientMessage } from '@/types';

type State = { messages: ClientMessage[] };
const storageKey = 'clientCommunicationStore';
const readState = (): State => {
  if (typeof window === 'undefined') return { messages: [] };
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || '{"messages":[]}');
    return { messages: (parsed.messages || []).map((message: any) => ({ ...message, createdAt: new Date(message.createdAt) })) };
  } catch {
    return { messages: [] };
  }
};
let state = readState();
const listeners = new Set<() => void>();
const notify = () => {
  if (typeof window !== 'undefined') localStorage.setItem(storageKey, JSON.stringify(state));
  listeners.forEach((listener) => listener());
};

export function useClientCommunicationStore() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const listener = () => setTick((tick) => tick + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return {
    messages: state.messages,
    getMessagesForFile: (fileId: string) => state.messages.filter((message) => message.fileId === fileId).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    addMessage: (message: Omit<ClientMessage, 'id' | 'createdAt'>) => {
      const saved: ClientMessage = { ...message, id: crypto.randomUUID(), createdAt: new Date() };
      state = { messages: [...state.messages, saved] };
      notify();
      return saved;
    },
  };
}
