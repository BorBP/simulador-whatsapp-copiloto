import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { AttachmentType, Chat, Message, SimulatorState } from './global';
import './styles.css';

const emptyState: SimulatorState = {
  runId: '',
  apiUrl: '',
  connected: false,
  user: null,
  lastError: null,
  chats: [],
  messages: [],
  busy: false,
};
const dateFormatter = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long' });
const timeFormatter = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit' });
const statusLabel: Record<string, string> = {
  queued: 'Pendiente de enviar',
  accepted: 'Recibido por Copiloto',
  processing: 'Copiloto está procesando',
  completed: 'Procesado por Copiloto',
  human_required: 'Requiere revisión del personal',
  failed: 'Envío pendiente de resolver',
  simulated: 'Respuesta simulada entregada',
  registered: 'Respuesta registrada en Copiloto',
  cancelled: 'Procesamiento cancelado; revisar en Copiloto',
};
const attachments: { type: AttachmentType; icon: IconName; title: string; detail: string }[] = [
  { type: 'image', icon: 'image', title: 'Imagen de ejemplo', detail: 'Foto sintética del pedido' },
  {
    type: 'audio',
    icon: 'mic',
    title: 'Nota de voz de ejemplo',
    detail: 'Audio ficticio · revisión humana',
  },
  {
    type: 'document',
    icon: 'file',
    title: 'Documento de ejemplo',
    detail: 'Archivo ficticio del cliente',
  },
  { type: 'sticker', icon: 'smile', title: 'Sticker de ejemplo', detail: 'Interacción no textual' },
  {
    type: 'location',
    icon: 'pin',
    title: 'Ubicación de ejemplo',
    detail: 'Dirección ficticia de entrega',
  },
  {
    type: 'contact',
    icon: 'person',
    title: 'Contacto de ejemplo',
    detail: 'Datos ficticios de contacto',
  },
];
type IconName =
  | 'chat'
  | 'archive'
  | 'settings'
  | 'search'
  | 'plus'
  | 'menu'
  | 'send'
  | 'smile'
  | 'clip'
  | 'mic'
  | 'file'
  | 'image'
  | 'pin'
  | 'person'
  | 'check'
  | 'doubleCheck'
  | 'clock'
  | 'warning'
  | 'close'
  | 'refresh'
  | 'star'
  | 'mute'
  | 'download'
  | 'code'
  | 'logout'
  | 'arrow';
function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const shapes: Record<IconName, React.ReactNode> = {
    chat: (
      <>
        <path d="M21 11.5a8.4 8.4 0 0 1-1 4 8.5 8.5 0 0 1-7.6 4.6 8.4 8.4 0 0 1-4-1L3 21l1.9-5.4a8.4 8.4 0 0 1-1-4A8.5 8.5 0 0 1 8.5 4a8.4 8.4 0 0 1 4-1h.5a8.5 8.5 0 0 1 8 8v.5Z" />
        <path d="M8 9h8M8 13h5" />
      </>
    ),
    archive: (
      <>
        <rect x="3" y="3" width="18" height="5" rx="1.5" />
        <path d="M5 8v12h14V8M10 12h4" />
      </>
    ),
    settings: (
      <>
        <path d="m9 3-1 3-3 1-2 4 2 3v4l4 3 3-1 3 1 4-3v-4l2-3-2-4-3-1-1-3Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    search: (
      <>
        <circle cx="10.7" cy="10.7" r="6.7" />
        <path d="m16 16 5 5" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    menu: (
      <>
        <circle cx="12" cy="5" r="1" />
        <circle cx="12" cy="12" r="1" />
        <circle cx="12" cy="19" r="1" />
      </>
    ),
    send: (
      <>
        <path d="m3 3 19 9-19 9 4-9-4-9ZM7 12h15" />
      </>
    ),
    smile: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M8 14s1.3 3 4 3 4-3 4-3M8 8h.01M16 8h.01" />
      </>
    ),
    clip: (
      <path d="m8 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9a2 2 0 0 1 7 7l-9 9a1 1 0 0 1-4-4l8-8" />
    ),
    mic: (
      <>
        <rect x="9" y="2" width="6" height="13" rx="3" />
        <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" />
      </>
    ),
    file: (
      <>
        <path d="M14 2H5v20h14V7l-5-5ZM14 2v6h5M8 13h8M8 17h5" />
      </>
    ),
    image: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8" cy="8" r="1.5" />
        <path d="m21 15-6-6L3 21" />
      </>
    ),
    pin: (
      <>
        <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="3" />
      </>
    ),
    person: (
      <>
        <circle cx="12" cy="7" r="4" />
        <path d="M4 22v-3a8 8 0 0 1 16 0v3" />
      </>
    ),
    check: <path d="m4 12 5 5L20 6" />,
    doubleCheck: (
      <>
        <path d="m2 12 5 5L18 6M10 16l2 1L23 6" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v6l4 2" />
      </>
    ),
    warning: (
      <>
        <path d="m12 3 10 18H2L12 3ZM12 9v4M12 17h.01" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    refresh: (
      <>
        <path d="M20 7a8 8 0 1 0 1 8M20 3v5h-5" />
      </>
    ),
    star: <path d="m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1 3-6Z" />,
    mute: (
      <>
        <path d="M11 5 6 9H2v6h4l5 4V5ZM16 9l6 6M22 9l-6 6" />
      </>
    ),
    download: (
      <>
        <path d="M12 3v12m-5-5 5 5 5-5M3 17v4h18v-4" />
      </>
    ),
    code: (
      <>
        <path d="m8 6-6 6 6 6M16 6l6 6-6 6M14 3l-4 18" />
      </>
    ),
    logout: (
      <>
        <path d="M9 3H3v18h6M12 12h10m-4-4 4 4-4 4" />
      </>
    ),
    arrow: <path d="m14 5-7 7 7 7" />,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes[name]}
    </svg>
  );
}
const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
const safeDate = (date: string) =>
  Number.isFinite(Date.parse(date)) ? new Date(date) : new Date(0);
function isSimulatorState(value: unknown): value is SimulatorState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<SimulatorState>;
  return (
    Array.isArray(candidate.chats) &&
    Array.isArray(candidate.messages) &&
    typeof candidate.runId === 'string'
  );
}
function Avatar({ chat, small = false }: { chat: Chat; small?: boolean }) {
  return (
    <span
      className={`avatar${small ? ' avatar-small' : ''}`}
      style={{ backgroundColor: /^#[a-f\d]{6}$/i.test(chat.color) ? chat.color : '#397a63' }}
    >
      {initials(chat.name)}
    </span>
  );
}
function MessageStatus({ message }: { message: Message }) {
  const icon: IconName =
    message.status === 'cancelled'
      ? 'close'
      : message.status === 'failed'
        ? 'warning'
        : message.status === 'queued' || message.status === 'processing'
          ? 'clock'
          : message.status === 'simulated'
            ? 'doubleCheck'
            : 'check';
  return (
    <span
      className={`message-status status-${message.status}`}
      title={statusLabel[message.status] ?? message.status}
      aria-label={statusLabel[message.status] ?? message.status}
    >
      <Icon name={icon} size={16} />
    </span>
  );
}
function Attachment({ type }: { type: string }) {
  const attachment = attachments.find((item) => item.type === type);
  if (!attachment) return null;
  return (
    <div className={`attachment-card attachment-${type}`}>
      <span className="attachment-picture">
        <Icon name={attachment.icon} size={30} />
      </span>
      <span>
        <strong>{attachment.title}</strong>
        <small>{attachment.detail}</small>
        <span className="synthetic-label">Contenido sintético</span>
      </span>
    </div>
  );
}

function App() {
  const [state, setState] = useState<SimulatorState>(emptyState);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'favorite'>('all');
  const [archived, setArchived] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [mutating, setMutating] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState('');
  const [toast, setToast] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const [chatMenu, setChatMenu] = useState(false);
  const [diagnostics, setDiagnostics] = useState(false);
  const [newRunOpen, setNewRunOpen] = useState(false);
  const flight = useRef<Promise<unknown> | null>(null);
  const manual = useRef(false);
  const mounted = useRef(true);
  const previousUser = useRef<string | null>(null);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  async function call<T>(operation: () => Promise<T>, poll = false): Promise<T | null> {
    if (poll && (flight.current || manual.current)) return null;
    if (!poll) {
      if (manual.current) return null;
      manual.current = true;
      setMutating(true);
      setLocalError('');
      if (flight.current) await flight.current.catch(() => {});
    }
    const task = operation();
    flight.current = task;
    try {
      const result = await task;
      if (mounted.current && isSimulatorState(result)) {
        const next = result;
        if (previousUser.current && !next.user) setLoginOpen(true);
        previousUser.current = next.user?.username ?? null;
        setState(next);
      }
      return result;
    } catch {
      if (mounted.current && !poll)
        setLocalError(
          'No se pudo completar la operación. Revisa la conexión y vuelve a intentarlo.',
        );
      return null;
    } finally {
      if (flight.current === task) flight.current = null;
      if (!poll) {
        manual.current = false;
        if (mounted.current) setMutating(false);
      }
    }
  }

  useEffect(() => {
    mounted.current = true;
    void call(() => window.simulator.bootstrap()).then((result) => {
      if (!mounted.current) return;
      setLoaded(true);
      if (result) {
        setSelected(result.chats[0]?.id ?? '');
        setLoginOpen(!result.user);
      }
    });
    const timer = setInterval(() => {
      void call(() => window.simulator.refresh(), true);
    }, 1200);
    return () => {
      mounted.current = false;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  const chat = state.chats.find((item) => item.id === selected) ?? state.chats[0];
  const visibleMessages = useMemo(
    () =>
      state.messages
        .filter((message) => message.chatId === chat?.id)
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    [state.messages, chat?.id],
  );
  const visibleChats = useMemo(
    () =>
      state.chats.filter((item) => {
        if (
          Boolean(item.archived) !== archived ||
          (filter === 'unread' && !item.unread) ||
          (filter === 'favorite' && !item.favorite)
        )
          return false;
        const query = search.trim().toLocaleLowerCase('es');
        return (
          !query ||
          `${item.name} ${item.subtitle}`.toLocaleLowerCase('es').includes(query) ||
          state.messages.some(
            (m) => m.chatId === item.id && m.text.toLocaleLowerCase('es').includes(query),
          )
        );
      }),
    [state.chats, state.messages, search, filter, archived],
  );
  const draft = chat ? (drafts[chat.id] ?? '') : '';
  const busy = mutating || state.busy;
  const setDraft = (value: string) => {
    if (chat) setDrafts((old) => ({ ...old, [chat.id]: value }));
  };
  useEffect(() => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    messagesEnd.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [chat?.id, visibleMessages.length]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (chatMenu) setChatMenu(false);
      if (showAttachments) setShowAttachments(false);
      if (showEmojis) setShowEmojis(false);
      if (!busy && newRunOpen) setNewRunOpen(false);
      if (!busy && loginOpen) {
        setLoginOpen(false);
        setPassword('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chatMenu, showAttachments, showEmojis, newRunOpen, loginOpen, busy]);

  async function send(type?: AttachmentType) {
    if (!chat || busy || !state.user || (!draft.trim() && !type)) return;
    const chatId = chat.id;
    const text = draft;
    const before = new Set(state.messages.map((message) => message.id));
    const result = await call(() =>
      window.simulator.send({ chatId, text, ...(type ? { attachmentType: type } : {}) }),
    );
    if (result?.messages.some((message) => message.chatId === chatId && !before.has(message.id)))
      setDrafts((old) => ({ ...old, [chatId]: '' }));
    setShowAttachments(false);
    setShowEmojis(false);
    composer.current?.focus();
  }
  function chooseChat(item: Chat) {
    setSelected(item.id);
    setChatMenu(false);
    setShowAttachments(false);
    setShowEmojis(false);
    if (item.unread) void call(() => window.simulator.updateChat({ chatId: item.id, unread: 0 }));
  }
  const latest = (id: string) => state.messages.filter((message) => message.chatId === id).at(-1);
  async function login(event: React.FormEvent) {
    event.preventDefault();
    const result = await call(() =>
      window.simulator.login({ username: username.trim(), password }),
    );
    setPassword('');
    if (result?.user) setLoginOpen(false);
    else if (result)
      setLocalError(result.lastError || 'Revisa el usuario y la contraseña de la demo.');
  }
  async function exportReport() {
    const result = await call(() => window.simulator.exportReport());
    if (result?.saved) setToast('Informe de la campaña guardado.');
  }

  return (
    <main className="simulator-shell">
      <aside className="rail" aria-label="Secciones">
        <div className="rail-brand" title="Simulador de mensajería">
          <Icon name="chat" size={27} />
        </div>
        <button
          type="button"
          className={`rail-button ${!archived ? 'active' : ''}`}
          title="Chats"
          aria-label="Chats"
          onClick={() => setArchived(false)}
        >
          <Icon name="chat" />
        </button>
        <button
          type="button"
          className={`rail-button ${archived ? 'active' : ''}`}
          title="Archivados"
          aria-label="Archivados"
          onClick={() => setArchived(true)}
        >
          <Icon name="archive" />
        </button>
        <span className="rail-divider" />
        <button
          type="button"
          className={`rail-button ${diagnostics ? 'active' : ''}`}
          title="Diagnóstico de pruebas"
          aria-label="Diagnóstico de pruebas"
          onClick={() => setDiagnostics((value) => !value)}
        >
          <Icon name="code" />
        </button>
        <div className="rail-bottom">
          <button
            type="button"
            className="rail-button"
            title="Conexión y sesión"
            aria-label="Conexión y sesión"
            onClick={() => setLoginOpen(true)}
          >
            <Icon name="settings" />
          </button>
          <span className="operator-avatar" title={state.user?.displayName ?? 'Sin sesión'}>
            {state.user ? initials(state.user.displayName) : 'D'}
          </span>
        </div>
      </aside>

      <section className="chat-sidebar" aria-label="Lista de conversaciones">
        <header className="sidebar-header">
          <div>
            <h1>{archived ? 'Archivados' : 'Chats'}</h1>
            <span className="demo-pill">DEMO EDUCATIVA</span>
          </div>
          <div className="header-actions">
            <button
              type="button"
              className="icon-button"
              title="Exportar informe"
              aria-label="Exportar informe"
              disabled={busy}
              onClick={() => void exportReport()}
            >
              <Icon name="download" />
            </button>
            <button
              type="button"
              className="new-chat-button"
              title="Nueva campaña"
              aria-label="Nueva campaña"
              disabled={busy}
              onClick={() => setNewRunOpen(true)}
            >
              <Icon name="plus" />
            </button>
          </div>
        </header>
        <label className="search-box">
          <Icon name="search" size={19} />
          <input
            aria-label="Buscar chats"
            placeholder="Buscar un chat o mensaje"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {search && (
            <button
              type="button"
              className="icon-button"
              aria-label="Limpiar búsqueda"
              onClick={() => setSearch('')}
            >
              <Icon name="close" size={16} />
            </button>
          )}
        </label>
        <div className="filter-tabs" role="group" aria-label="Filtros de chats">
          {(
            [
              ['all', 'Todos'],
              ['unread', 'No leídos'],
              ['favorite', 'Favoritos'],
            ] as const
          ).map(([value, title]) => (
            <button
              type="button"
              key={value}
              className={filter === value ? 'selected' : ''}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {title}
            </button>
          ))}
        </div>
        <div className="chat-list">
          {!loaded && <p className="sidebar-empty">Preparando los clientes de prueba…</p>}
          {loaded && !visibleChats.length && (
            <p className="sidebar-empty">
              {archived ? 'No hay chats archivados.' : 'No hay chats con este filtro.'}
            </p>
          )}
          {visibleChats.map((item) => {
            const last = latest(item.id);
            return (
              <button
                type="button"
                className={`chat-row ${chat?.id === item.id ? 'selected' : ''}`}
                key={item.id}
                onClick={() => chooseChat(item)}
                aria-label={`Abrir chat de ${item.name}`}
                aria-current={chat?.id === item.id ? 'true' : undefined}
              >
                <Avatar chat={item} />
                <span className="chat-row-content">
                  <span className="chat-row-top">
                    <strong>{item.name}</strong>
                    <time>{last ? timeFormatter.format(safeDate(last.createdAt)) : 'Nuevo'}</time>
                  </span>
                  <span className="chat-row-bottom">
                    <span className="chat-preview">
                      {last?.direction === 'inbound' && <MessageStatus message={last} />}
                      <span>
                        {last
                          ? last.attachmentType
                            ? (attachments.find((a) => a.type === last.attachmentType)?.title ??
                              last.text)
                            : last.text
                          : item.subtitle}
                      </span>
                    </span>
                    <span className="chat-indicators">
                      {item.muted && <Icon name="mute" size={15} />}{' '}
                      {item.favorite && <Icon name="star" size={14} />}{' '}
                      {item.unread > 0 && (
                        <span className="unread-count">
                          {item.unread > 99 ? '99+' : item.unread}
                        </span>
                      )}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <footer className="sidebar-footer">
          <span
            className={`connection-badge ${state.connected ? 'online' : 'offline'}`}
            role="status"
          >
            <Icon name={state.connected ? 'check' : 'warning'} size={13} />
            <span>{state.connected ? 'Copiloto conectado' : 'Copiloto sin conexión'}</span>
          </span>
          <button
            type="button"
            className="icon-button"
            title="Actualizar conexión"
            aria-label="Actualizar conexión"
            disabled={busy}
            onClick={() => void call(() => window.simulator.refresh())}
          >
            <Icon name="refresh" size={16} />
          </button>
        </footer>
      </section>

      <section className="conversation-area" aria-label="Conversación del cliente virtual">
        {chat ? (
          <>
            <header className="conversation-header">
              <Avatar chat={chat} small />
              <div className="conversation-person">
                <h2>{chat.name}</h2>
                <p>
                  {chat.subtitle} <span className="header-dot">·</span> Cliente virtual
                </p>
              </div>
              <span className="environment-badge">SIMULACIÓN LOCAL</span>
              <button
                type="button"
                className="icon-button"
                title="Buscar mensajes de este cliente"
                aria-label="Buscar mensajes de este cliente"
                onClick={() => {
                  setSearch(chat.name);
                }}
              >
                <Icon name="search" />
              </button>
              <div className="menu-anchor">
                <button
                  type="button"
                  className="icon-button"
                  title="Opciones del chat"
                  aria-label="Opciones del chat"
                  aria-expanded={chatMenu}
                  onClick={() => setChatMenu((value) => !value)}
                >
                  <Icon name="menu" />
                </button>
                {chatMenu && (
                  <div className="dropdown chat-options">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void call(() =>
                          window.simulator.updateChat({
                            chatId: chat.id,
                            favorite: !chat.favorite,
                          }),
                        );
                        setChatMenu(false);
                      }}
                    >
                      <Icon name="star" size={18} />
                      {chat.favorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void call(() =>
                          window.simulator.updateChat({ chatId: chat.id, muted: !chat.muted }),
                        );
                        setChatMenu(false);
                      }}
                    >
                      <Icon name="mute" size={18} />
                      {chat.muted ? 'Activar avisos' : 'Silenciar chat'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void call(() =>
                          window.simulator.updateChat({
                            chatId: chat.id,
                            archived: !chat.archived,
                          }),
                        );
                        setChatMenu(false);
                      }}
                    >
                      <Icon name="archive" size={18} />
                      {chat.archived ? 'Desarchivar chat' : 'Archivar chat'}
                    </button>
                  </div>
                )}
              </div>
            </header>
            {(localError || state.lastError) && (
              <div className="error-banner" role="alert">
                <Icon name="warning" size={18} />
                <span>{localError || state.lastError}</span>
              </div>
            )}
            <div
              className="message-history"
              role="log"
              aria-label={`Mensajes con ${chat.name}`}
              aria-live="polite"
              aria-relevant="additions"
            >
              <div className="simulation-notice">
                <Icon name="chat" size={15} />
                <span>
                  Mensajes de prueba con datos ficticios. Los checks representan estados simulados.
                </span>
              </div>
              {!visibleMessages.length && (
                <div className="conversation-welcome">
                  <span className="welcome-symbol">
                    <Icon name="chat" size={42} />
                  </span>
                  <h3>Un cliente, una conversación</h3>
                  <p>
                    Escribe como este cliente y observa su mensaje en Atención de Copiloto Digital.
                  </p>
                  <small>
                    Los pedidos necesitan la confirmación del trabajador antes de llegar a cocina.
                  </small>
                </div>
              )}
              {visibleMessages.map((message, index) => {
                const previous = visibleMessages[index - 1];
                const date = safeDate(message.createdAt);
                const day = date.toLocaleDateString('es-CL');
                return (
                  <div className="message-entry" key={message.id}>
                    {(!previous ||
                      day !== safeDate(previous.createdAt).toLocaleDateString('es-CL')) && (
                      <div className="day-divider">
                        <span>{dateFormatter.format(date)}</span>
                      </div>
                    )}
                    <article
                      className={`message-bubble ${message.direction === 'inbound' ? 'own-message' : 'restaurant-message'}`}
                      data-message-id={message.id}
                      aria-label={
                        message.direction === 'inbound'
                          ? 'Mensaje del cliente'
                          : 'Respuesta del restaurante'
                      }
                    >
                      {message.direction === 'outbound' && (
                        <div className="restaurant-name">
                          {message.status === 'registered'
                            ? 'Atención del restaurante'
                            : 'Copiloto Digital'}
                        </div>
                      )}
                      {message.attachmentType && <Attachment type={message.attachmentType} />}
                      <p className="message-body">{message.text}</p>
                      {message.status === 'human_required' && (
                        <p className="review-notice">
                          <Icon name="person" size={14} />
                          Revisión del personal
                        </p>
                      )}
                      {message.error && <p className="message-error">{message.error}</p>}
                      {message.status === 'failed' && (
                        <button
                          type="button"
                          className="retry-button"
                          disabled={busy || !state.user}
                          onClick={() =>
                            void call(() => window.simulator.retry({ messageId: message.id }))
                          }
                        >
                          <Icon name="refresh" size={14} />
                          Reintentar envío
                        </button>
                      )}
                      {message.orderId && (
                        <span className="draft-notice">Borrador creado · revisar en Copiloto</span>
                      )}
                      <footer className="bubble-footer">
                        <span className="bubble-status-text">
                          {message.status === 'cancelled'
                            ? 'Procesamiento cancelado'
                            : message.status === 'human_required'
                              ? 'Pendiente de atención'
                              : message.direction === 'outbound'
                                ? message.status === 'registered'
                                  ? 'Respuesta humana simulada'
                                  : 'Respuesta simulada'
                                : message.status === 'queued' || message.status === 'processing'
                                  ? statusLabel[message.status]
                                  : ''}
                        </span>
                        <time dateTime={message.createdAt}>{timeFormatter.format(date)}</time>
                        <MessageStatus message={message} />
                      </footer>
                    </article>
                  </div>
                );
              })}
              <div ref={messagesEnd} />
            </div>
            <div className="composer-area">
              <div className="scenario-prompts" aria-label="Mensajes de ejemplo">
                <span>Probar:</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDraft('Hola, ¿cuál es el menú disponible?');
                    composer.current?.focus();
                  }}
                >
                  Consultar menú
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDraft('Quiero 2 Completo italiano para retiro');
                    composer.current?.focus();
                  }}
                >
                  Pedido para retiro
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDraft('Tengo una alergia y necesito hablar con una persona');
                    composer.current?.focus();
                  }}
                >
                  Solicitar atención
                </button>
              </div>
              {!state.user && (
                <div className="session-notice">
                  <span>Conecta una cuenta de atención de la demo para enviar mensajes.</span>
                  <button type="button" onClick={() => setLoginOpen(true)}>
                    Iniciar sesión
                  </button>
                </div>
              )}
              <form
                className="composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <div className="composer-tools">
                  <div className="menu-anchor composer-anchor">
                    <button
                      type="button"
                      className={`icon-button ${showAttachments ? 'tool-active' : ''}`}
                      title="Adjuntar ejemplo"
                      aria-label="Adjuntar ejemplo"
                      disabled={busy || !state.user}
                      aria-expanded={showAttachments}
                      onClick={() => {
                        setShowAttachments((value) => !value);
                        setShowEmojis(false);
                      }}
                    >
                      <Icon name="plus" size={27} />
                    </button>
                    {showAttachments && (
                      <div className="dropdown attachment-menu">
                        <p>Adjuntos sintéticos</p>
                        {attachments.map((item) => (
                          <button
                            type="button"
                            key={item.type}
                            onClick={() => void send(item.type)}
                          >
                            <span className={`attachment-option-icon type-${item.type}`}>
                              <Icon name={item.icon} size={20} />
                            </span>
                            <span>
                              {item.title}
                              <small>Se deriva a revisión humana</small>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="menu-anchor composer-anchor">
                    <button
                      type="button"
                      className={`icon-button ${showEmojis ? 'tool-active' : ''}`}
                      title="Emojis"
                      aria-label="Emojis"
                      aria-expanded={showEmojis}
                      onClick={() => {
                        setShowEmojis((value) => !value);
                        setShowAttachments(false);
                      }}
                    >
                      <Icon name="smile" size={25} />
                    </button>
                    {showEmojis && (
                      <div className="emoji-menu" role="group" aria-label="Elegir emoji">
                        {[
                          '😀',
                          '😊',
                          '👋',
                          '👍',
                          '❤️',
                          '🙏',
                          '🌭',
                          '🍔',
                          '🍟',
                          '🥤',
                          '📍',
                          '✅',
                        ].map((emoji) => (
                          <button
                            type="button"
                            key={emoji}
                            aria-label={`Agregar ${emoji}`}
                            onClick={() => {
                              setDraft(draft + emoji);
                              composer.current?.focus();
                            }}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <textarea
                  ref={composer}
                  aria-label="Mensaje"
                  placeholder={
                    state.user
                      ? 'Escribe un mensaje'
                      : 'Escribe tu mensaje; inicia sesión para enviarlo'
                  }
                  value={draft}
                  maxLength={10000}
                  rows={1}
                  disabled={busy}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                />
                <button
                  className="send-button"
                  type="submit"
                  title="Enviar mensaje"
                  aria-label="Enviar mensaje"
                  disabled={busy || !state.user || !draft.trim()}
                >
                  {busy ? <span className="spinner" /> : <Icon name="send" size={23} />}
                </button>
              </form>
              <div className="composer-footnote">
                <span>
                  {draft.length
                    ? `${draft.length.toLocaleString('es-CL')} / 10.000`
                    : 'Enter para enviar · Shift+Enter para nueva línea'}
                </span>
                <span>
                  {state.user ? `Sesión: ${state.user.displayName}` : 'Sin sesión de atención'}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="conversation-welcome">
            <Icon name="chat" size={48} />
            <h2>Simulador de mensajería</h2>
            <p>Preparando clientes ficticios…</p>
          </div>
        )}
      </section>

      {diagnostics && (
        <aside className="diagnostic-panel" aria-label="Diagnóstico de pruebas">
          <header>
            <h2>Diagnóstico</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Cerrar diagnóstico"
              onClick={() => setDiagnostics(false)}
            >
              <Icon name="close" />
            </button>
          </header>
          <p className="panel-description">
            Información de la campaña de prueba. No contiene contraseñas ni tokens.
          </p>
          <dl>
            <dt>API del Copiloto</dt>
            <dd>{state.apiUrl || 'Sin configurar'}</dd>
            <dt>Campaña</dt>
            <dd>{state.runId || 'Preparando'}</dd>
            <dt>Conexión</dt>
            <dd>{state.connected ? 'Conectado' : 'Sin conexión'}</dd>
            <dt>Sesión</dt>
            <dd>{state.user ? `${state.user.username} · ${state.user.role}` : 'No iniciada'}</dd>
            <dt>Mensajes locales</dt>
            <dd>{state.messages.length}</dd>
          </dl>
          <h3>Conversación actual</h3>
          {visibleMessages.map((message) => (
            <div className="diagnostic-message" key={message.id}>
              <strong>
                {message.direction === 'inbound' ? 'Cliente' : 'Restaurante'} · {message.status}
              </strong>
              <dl>
                <dt>Mensaje</dt>
                <dd>{message.id}</dd>
                {message.eventId && (
                  <>
                    <dt>Evento</dt>
                    <dd>{message.eventId}</dd>
                  </>
                )}
                {message.orderId && (
                  <>
                    <dt>Borrador</dt>
                    <dd>{message.orderId}</dd>
                  </>
                )}
              </dl>
            </div>
          ))}
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() => void exportReport()}
          >
            <Icon name="download" size={18} />
            Exportar informe
          </button>
        </aside>
      )}

      {loginOpen && (
        <div className="modal-backdrop">
          <section
            className="modal login-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="login-title"
          >
            <button
              type="button"
              className="modal-close icon-button"
              title="Cerrar"
              aria-label="Cerrar acceso"
              disabled={busy}
              onClick={() => {
                setLoginOpen(false);
                setPassword('');
              }}
            >
              <Icon name="close" />
            </button>
            <span className="modal-brand">
              <Icon name="chat" size={30} />
            </span>
            <span className="demo-pill">ENTORNO DE DEMOSTRACIÓN</span>
            <h2 id="login-title">Conectar con Copiloto</h2>
            <p>
              Usa la cuenta de atención del entorno de pruebas. Los clientes del chat son ficticios.
            </p>
            <div className="api-address">
              <span className={`connection-badge ${state.connected ? 'online' : 'offline'}`}>
                <Icon name={state.connected ? 'check' : 'warning'} size={13} />
                <span>{state.connected ? 'En línea' : 'Sin conexión'}</span>
              </span>
              <span>{state.apiUrl || 'Preparando conexión…'}</span>
            </div>
            {state.user ? (
              <>
                <div className="signed-in">
                  <span className="operator-avatar">{initials(state.user.displayName)}</span>
                  <span>
                    <strong>{state.user.displayName}</strong>
                    <small>
                      {state.user.username} · {state.user.role}
                    </small>
                  </span>
                </div>
                <button
                  type="button"
                  className="secondary-button full-width"
                  disabled={busy}
                  onClick={async () => {
                    await call(() => window.simulator.logout());
                    setPassword('');
                  }}
                >
                  <Icon name="logout" size={17} />
                  Cerrar sesión
                </button>
                <button
                  type="button"
                  className="primary-button full-width"
                  onClick={() => setLoginOpen(false)}
                >
                  Volver a los chats
                </button>
              </>
            ) : (
              <form onSubmit={(event) => void login(event)}>
                <fieldset disabled={busy}>
                  <label>
                    Usuario
                    <input
                      aria-label="Usuario"
                      autoComplete="username"
                      spellCheck={false}
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      maxLength={64}
                      required
                      autoFocus
                    />
                  </label>
                  <label>
                    Contraseña
                    <input
                      aria-label="Contraseña"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      maxLength={128}
                      required
                    />
                  </label>
                  <button className="primary-button full-width" type="submit">
                    {busy ? 'Conectando…' : 'Iniciar sesión'}
                  </button>
                </fieldset>
                {(localError || state.lastError) && (
                  <p className="form-error" role="alert">
                    {localError || state.lastError}
                  </p>
                )}
              </form>
            )}
            <p className="modal-footnote">
              La sesión permanece sólo en memoria. No se conecta a cuentas reales de WhatsApp.
            </p>
          </section>
        </div>
      )}
      {newRunOpen && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-run-title"
          >
            <span className="modal-brand">
              <Icon name="refresh" size={28} />
            </span>
            <h2 id="new-run-title">Nueva campaña de prueba</h2>
            <p>
              Se inicia un nuevo historial local con clientes ficticios. Los pedidos y
              conversaciones ya registrados en Copiloto se conservan.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => setNewRunOpen(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={async () => {
                  const result = await call(() => window.simulator.newRun());
                  if (result) {
                    setDrafts({});
                    setSelected(result.chats[0]?.id ?? '');
                    setArchived(false);
                    setFilter('all');
                    setSearch('');
                    setNewRunOpen(false);
                    setToast('Nueva campaña preparada.');
                  }
                }}
              >
                Crear campaña
              </button>
            </div>
          </section>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Icon name="check" size={18} />
          {toast}
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
