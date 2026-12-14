const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const { mkdirSync } = require('node:fs');
const { dirname } = require('node:path');
const CLIENTS = [
  {
    id: 'cliente-001',
    name: 'Camila · Cliente demo',
    subtitle: 'Retiro en el local',
    color: '#9b7ac7',
  },
  {
    id: 'cliente-002',
    name: 'Diego · Cliente demo',
    subtitle: 'Pedido para delivery',
    color: '#557fa8',
  },
  {
    id: 'cliente-003',
    name: 'Valentina · Cliente demo',
    subtitle: 'Consulta y atención humana',
    color: '#c08755',
  },
];
class Store {
  constructor(file) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS chats(run_id TEXT,id TEXT,name TEXT,subtitle TEXT,color TEXT,
        favorite INTEGER DEFAULT 0,archived INTEGER DEFAULT 0,muted INTEGER DEFAULT 0,unread INTEGER DEFAULT 0,
        PRIMARY KEY(run_id,id));
      CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,run_id TEXT NOT NULL,chat_id TEXT NOT NULL,
        direction TEXT NOT NULL,text TEXT NOT NULL,attachment_type TEXT,status TEXT NOT NULL,error TEXT,
        created_at TEXT NOT NULL,payload TEXT,event_id TEXT,conversation_id TEXT,order_id TEXT,
        external_message_id TEXT,UNIQUE(run_id,external_message_id),
        FOREIGN KEY(run_id,chat_id) REFERENCES chats(run_id,id) ON DELETE CASCADE);
      CREATE INDEX IF NOT EXISTS messages_run_created_at ON messages(run_id,created_at);`);
    this.ensureMessagesForeignKey();
    this.runId = this.db.prepare("SELECT value FROM meta WHERE key='run'").get()?.value;
    if (!this.runId) this.newRun();
    this.db
      .prepare(
        "UPDATE messages SET status='failed',error='El envío se interrumpió. Reintenta conservando su identidad.' WHERE run_id=? AND direction='inbound' AND status IN ('queued','accepted','processing')",
      )
      .run(this.runId);
  }
  ensureMessagesForeignKey() {
    const fks = this.db.prepare("PRAGMA foreign_key_list('messages')").all();
    const hasCascadeChatFk =
      fks.some(
        (fk) =>
          fk.table === 'chats' &&
          String(fk.on_delete).toUpperCase() === 'CASCADE' &&
          fk.from === 'chat_id' &&
          fk.to === 'id',
      ) &&
      fks.some(
        (fk) =>
          fk.table === 'chats' &&
          String(fk.on_delete).toUpperCase() === 'CASCADE' &&
          fk.from === 'run_id' &&
          fk.to === 'run_id',
      );
    if (hasCascadeChatFk) return;
    // SQLite requiere cambiar PRAGMA foreign_keys fuera de la transacción antes de reconstruir la tabla.
    this.db.exec('PRAGMA foreign_keys = OFF; BEGIN;');
    try {
      this.db.exec(`
        DROP TABLE IF EXISTS messages_migrated;
        CREATE TABLE messages_migrated(
          id TEXT PRIMARY KEY,run_id TEXT NOT NULL,chat_id TEXT NOT NULL,
          direction TEXT NOT NULL,text TEXT NOT NULL,attachment_type TEXT,status TEXT NOT NULL,error TEXT,
          created_at TEXT NOT NULL,payload TEXT,event_id TEXT,conversation_id TEXT,order_id TEXT,
          external_message_id TEXT,UNIQUE(run_id,external_message_id),
          FOREIGN KEY(run_id,chat_id) REFERENCES chats(run_id,id) ON DELETE CASCADE
        );
        INSERT INTO messages_migrated(
          id,run_id,chat_id,direction,text,attachment_type,status,error,
          created_at,payload,event_id,conversation_id,order_id,external_message_id
        )
        SELECT m.id,m.run_id,m.chat_id,m.direction,m.text,m.attachment_type,m.status,m.error,
               m.created_at,m.payload,m.event_id,m.conversation_id,m.order_id,m.external_message_id
        FROM messages m
        WHERE EXISTS(SELECT 1 FROM chats c WHERE c.run_id=m.run_id AND c.id=m.chat_id);
        DROP TABLE messages;
        ALTER TABLE messages_migrated RENAME TO messages;
        CREATE INDEX IF NOT EXISTS messages_run_created_at ON messages(run_id,created_at);
        COMMIT;
      `);
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON;');
    }
  }
  newRun() {
    this.runId = randomUUID();
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          "INSERT INTO meta VALUES('run',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        )
        .run(this.runId);
      const add = this.db.prepare(
        'INSERT INTO chats(run_id,id,name,subtitle,color) VALUES(?,?,?,?,?)',
      );
      for (const c of CLIENTS) add.run(this.runId, c.id, c.name, c.subtitle, c.color);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return this.runId;
  }
  chats() {
    return this.db
      .prepare('SELECT * FROM chats WHERE run_id=? ORDER BY id')
      .all(this.runId)
      .map((r) => ({
        id: r.id,
        name: r.name,
        subtitle: r.subtitle,
        color: r.color,
        favorite: !!r.favorite,
        archived: !!r.archived,
        muted: !!r.muted,
        unread: r.unread,
      }));
  }
  chat(id) {
    return this.chats().find((c) => c.id === id);
  }
  updateChat(input) {
    if (!this.chat(input.chatId)) throw Error('Chat no válido.');
    for (const key of ['favorite', 'archived', 'muted', 'unread'])
      if (key in input) {
        const value =
          key === 'unread'
            ? Math.max(0, Math.min(999, Number(input[key]) || 0))
            : input[key]
              ? 1
              : 0;
        this.db
          .prepare('UPDATE chats SET ' + key + '=? WHERE run_id=? AND id=?')
          .run(value, this.runId, input.chatId);
      }
  }
  queue(chatId, text, type) {
    const id = randomUUID();
    const now = new Date().toISOString();
    const payload = {
      channel: 'whatsapp',
      mode: 'simulated',
      externalEventId: 'sim-' + id,
      externalCustomerId: 'sim:' + this.runId + ':' + chatId,
      occurredAt: now,
      text,
    };
    this.db
      .prepare(
        "INSERT INTO messages(id,run_id,chat_id,direction,text,attachment_type,status,created_at,payload) VALUES(?,?,?,'inbound',?,?,'queued',?,?)",
      )
      .run(id, this.runId, chatId, text, type ?? null, now, JSON.stringify(payload));
    return this.get(id);
  }
  get(id) {
    return this.db.prepare('SELECT * FROM messages WHERE id=? AND run_id=?').get(id, this.runId);
  }
  update(id, values) {
    const allowed = ['status', 'error', 'event_id', 'conversation_id', 'order_id'];
    for (const [key, value] of Object.entries(values)) {
      if (!allowed.includes(key)) throw Error('Campo no permitido.');
      this.db
        .prepare('UPDATE messages SET ' + key + '=? WHERE id=? AND run_id=?')
        .run(value ?? null, id, this.runId);
    }
  }
  incoming(chatId, message) {
    if (
      !message ||
      message.direction !== 'outbound' ||
      typeof message.id !== 'string' ||
      typeof message.body !== 'string'
    )
      return;
    const result = this.db
      .prepare(
        "INSERT OR IGNORE INTO messages(id,run_id,chat_id,direction,text,status,created_at,conversation_id,external_message_id) VALUES(?,?,?,'outbound',?,?,?,?,?)",
      )
      .run(
        randomUUID(),
        this.runId,
        chatId,
        message.body,
        message.externalMessageId?.startsWith('human-sim:') ? 'registered' : 'simulated',
        message.createdAt,
        message.conversationId,
        message.id,
      );
    if (result.changes)
      this.db
        .prepare('UPDATE chats SET unread=MIN(unread+1,999) WHERE run_id=? AND id=?')
        .run(this.runId, chatId);
  }
  conversations() {
    return this.db
      .prepare(
        'SELECT DISTINCT chat_id,conversation_id FROM messages WHERE run_id=? AND conversation_id IS NOT NULL',
      )
      .all(this.runId);
  }
  messages() {
    return this.db
      .prepare('SELECT * FROM messages WHERE run_id=? ORDER BY created_at,rowid')
      .all(this.runId)
      .map((r) => ({
        id: r.id,
        chatId: r.chat_id,
        direction: r.direction,
        text: r.text,
        attachmentType: r.attachment_type,
        status: r.status,
        error: r.error,
        createdAt: r.created_at,
        eventId: r.event_id,
        orderId: r.order_id,
      }));
  }
  report() {
    return {
      kind: 'simulator-campaign',
      generatedAt: new Date().toISOString(),
      runId: this.runId,
      realProvidersContacted: false,
      chats: this.chats(),
      messages: this.messages(),
    };
  }
  close() {
    this.db.close();
  }
}
module.exports = { Store, CLIENTS };
