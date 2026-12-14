export type AttachmentType = 'image' | 'audio' | 'document' | 'sticker' | 'location' | 'contact';
export type MessageStatus =
  | 'queued'
  | 'accepted'
  | 'processing'
  | 'completed'
  | 'human_required'
  | 'failed'
  | 'simulated'
  | 'registered'
  | 'cancelled';
export interface Chat {
  id: string;
  name: string;
  subtitle: string;
  color: string;
  favorite: boolean;
  archived: boolean;
  muted: boolean;
  unread: number;
}
export interface Message {
  id: string;
  chatId: string;
  direction: 'inbound' | 'outbound';
  text: string;
  attachmentType?: AttachmentType | null;
  status: MessageStatus;
  error?: string | null;
  createdAt: string;
  eventId?: string | null;
  orderId?: string | null;
}
export interface SimulatorState {
  runId: string;
  apiUrl: string;
  connected: boolean;
  user: { username: string; displayName: string; role: string } | null;
  lastError: string | null;
  chats: Chat[];
  messages: Message[];
  busy: boolean;
}
export interface SimulatorApi {
  bootstrap(): Promise<SimulatorState>;
  login(input: { username: string; password: string }): Promise<SimulatorState>;
  logout(): Promise<SimulatorState>;
  send(input: {
    chatId: string;
    text: string;
    attachmentType?: AttachmentType;
  }): Promise<SimulatorState>;
  retry(input: { messageId: string }): Promise<SimulatorState>;
  refresh(): Promise<SimulatorState>;
  updateChat(input: {
    chatId: string;
    favorite?: boolean;
    archived?: boolean;
    muted?: boolean;
    unread?: number;
  }): Promise<SimulatorState>;
  newRun(): Promise<SimulatorState>;
  exportReport(): Promise<{ saved: boolean }>;
}
declare global {
  interface Window {
    simulator: SimulatorApi;
  }
}
