const test = require('node:test');
const assert = require('node:assert/strict');
const { Store } = require('../electron/store.cjs');
const { Bridge, apiOrigin } = require('../electron/bridge.cjs');
const ids = {
  event: '00000000-0000-4000-8000-000000000011',
  conversation: '00000000-0000-4000-8000-000000000012',
  out: '00000000-0000-4000-8000-000000000013',
  message: '00000000-0000-4000-8000-000000000014',
};
function fixture() {
  const store = new Store(':memory:');
  let ingests = 0,
    delivered = false,
    lost = false,
    processBusy = false;
  const bodies = [];
  const event = {
    id: ids.event,
    conversationId: ids.conversation,
    status: 'received',
    orderId: null,
  };
  const fetch = async (url, init) => {
    const p = new URL(url).pathname;
    if (p === '/auth/login')
      return Response.json({
        token: 'synthetic-secret',
        user: { username: 'demo', displayName: 'Demo', role: 'atencion' },
      });
    if (p === '/channels/status')
      return Response.json({ llm: { provider: 'rules' }, workerEnabled: false, channels: [] });
    if (p === '/ready') return Response.json({ status: 'ready' });
    if (p === '/channels/simulate') {
      ingests++;
      bodies.push(JSON.parse(init.body));
      if (lost) {
        lost = false;
        throw Error('Lost ACK');
      }
      return Response.json({ event });
    }
    if (p === '/channels/events/' + ids.event) return Response.json(event);
    if (p.endsWith('/process')) {
      if (processBusy) return Response.json({ code: 'PROCESSING_IN_PROGRESS' }, { status: 409 });
      event.status = 'completed';
      return Response.json(event);
    }
    if (p.endsWith('/dispatch')) {
      delivered = true;
      return Response.json({ status: 'simulated' });
    }
    if (p.endsWith('/outbound'))
      return Response.json([
        {
          id: ids.out,
          eventId: ids.event,
          mode: 'simulated',
          status: delivered ? 'simulated' : 'pending',
        },
      ]);
    if (p.endsWith('/messages'))
      return Response.json(
        delivered
          ? [
              {
                id: ids.message,
                conversationId: ids.conversation,
                externalMessageId: 'outbound:' + ids.out,
                direction: 'outbound',
                body: 'Respuesta comprobada',
                createdAt: new Date().toISOString(),
              },
            ]
          : [],
      );
    if (p === '/auth/logout') return new Response(null, { status: 204 });
    throw Error('Unexpected ' + p);
  };
  return {
    store,
    bridge: new Bridge(store, 'http://127.0.0.1:3002', fetch),
    bodies,
    event,
    setBusy(value) {
      processBusy = value;
    },
    setLost() {
      lost = true;
    },
    get ingests() {
      return ingests;
    },
  };
}
test('loopback only and no credentials/path/redirect destination accepted', () => {
  for (const u of [
    'https://evil.example',
    'http://127.0.0.1:3002/a',
    'http://u:p@127.0.0.1:3002',
    'http://127.0.0.1:3002?x',
  ])
    assert.throws(() => apiOrigin(u));
  assert.equal(apiOrigin('http://127.0.0.1:3002'), 'http://127.0.0.1:3002');
});
test('actual delivery, immutable identity, polling deduplication and no token in state/report', async () => {
  const f = fixture();
  try {
    await f.bridge.login({ username: 'demo', password: 'synthetic-password' });
    let s = await f.bridge.send({ chatId: 'cliente-001', text: 'menú' });
    assert.equal(s.messages.length, 2);
    assert.equal(s.messages[0].status, 'completed');
    await f.bridge.refresh();
    await f.bridge.refresh();
    assert.equal(f.store.messages().length, 2);
    assert.equal(f.bodies[0].mode, 'simulated');
    assert.ok(!JSON.stringify(s).includes('synthetic-secret'));
    assert.ok(!JSON.stringify(f.store.report()).includes('synthetic-password'));
  } finally {
    f.store.close();
  }
});
test('lost ACK retries same ID, time and payload; no local message duplicate', async () => {
  const f = fixture();
  try {
    await f.bridge.login({ username: 'demo', password: 'synthetic-password' });
    f.setLost();
    let s = await f.bridge.send({ chatId: 'cliente-001', text: 'Pedido de retiro' });
    assert.equal(s.messages[0].status, 'failed');
    s = await f.bridge.retry({ messageId: s.messages[0].id });
    assert.equal(s.messages.length, 2);
    assert.deepEqual(f.bodies[0], f.bodies[1]);
    assert.equal(f.ingests, 2);
  } finally {
    f.store.close();
  }
});
test('non-text fixture emits explicit human marker, no fabricated binary metadata', async () => {
  const f = fixture();
  try {
    await f.bridge.login({ username: 'demo', password: 'synthetic-password' });
    await f.bridge.send({
      chatId: 'cliente-002',
      text: 'Foto de referencia',
      attachmentType: 'image',
    });
    assert.match(f.bodies[0].text, /Contenido no textual: image/);
    assert.equal(f.bodies[0].attachments, undefined);
    assert.equal(f.store.messages()[0].attachmentType, 'image');
  } finally {
    f.store.close();
  }
});
test('new campaign isolates client identities; unfinished message becomes recoverable after restart', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'simulator-test-'));
  const file = path.join(directory, 'test.sqlite');
  let store = new Store(file);
  const m = store.queue('cliente-001', 'pendiente');
  const before = JSON.parse(m.payload).externalCustomerId;
  store.close();
  store = new Store(file);
  try {
    assert.equal(store.get(m.id).status, 'failed');
    store.newRun();
    const after = store.queue('cliente-001', 'otra campaña');
    assert.notEqual(before, JSON.parse(after.payload).externalCustomerId);
    assert.equal(store.messages().length, 1);
  } finally {
    store.close();
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(directory).startsWith('simulator-test-'));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('in-flight processing stays recoverable, does not create a second event or re-run a finished process', async () => {
  const f = fixture();
  try {
    await f.bridge.login({ username: 'demo', password: 'synthetic-password' });
    f.event.status = 'processing';
    f.setBusy(true);
    let s = await f.bridge.send({ chatId: 'cliente-001', text: 'Pedido en curso' });
    assert.equal(s.messages[0].status, 'failed');
    assert.match(s.messages[0].error, /aún está procesando/);
    f.event.status = 'completed';
    f.setBusy(false);
    s = await f.bridge.retry({ messageId: s.messages[0].id });
    assert.equal(s.messages.length, 2);
    assert.equal(s.messages[0].status, 'completed');
    assert.equal(f.ingests, 1);
  } finally {
    f.store.close();
  }
});

test('SQLite enforces foreign key cascade from messages to chats and indexes messages(run_id, created_at)', () => {
  const store = new Store(':memory:');
  try {
    const fkEnabled = store.db.prepare('PRAGMA foreign_keys').get();
    assert.equal(fkEnabled.foreign_keys, 1);

    const fks = store.db.prepare("PRAGMA foreign_key_list('messages')").all();
    assert.ok(
      fks.some((fk) => fk.table === 'chats' && fk.on_delete === 'CASCADE'),
      'messages debe tener FK a chats con ON DELETE CASCADE.',
    );

    const indexes = store.db.prepare("PRAGMA index_list('messages')").all();
    const hasRunCreatedIndex = indexes.some((idx) => {
      const cols = store.db
        .prepare(`PRAGMA index_info('${idx.name}')`)
        .all()
        .map((c) => c.name);
      return cols.length === 2 && cols[0] === 'run_id' && cols[1] === 'created_at';
    });
    assert.ok(hasRunCreatedIndex, 'Debe existir índice compuesto en messages(run_id, created_at).');

    assert.throws(() => {
      store.queue('chat-inexistente', 'Hola');
    }, /FOREIGN KEY constraint failed/i);

    const msg = store.queue('cliente-001', 'Mensaje válido');
    assert.ok(store.get(msg.id));
    store.db.prepare('DELETE FROM chats WHERE run_id=? AND id=?').run(store.runId, 'cliente-001');
    assert.equal(store.get(msg.id), undefined);
  } finally {
    store.close();
  }
});

test('Store migrates legacy SQLite messages table without foreign key cleanly', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { DatabaseSync } = require('node:sqlite');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'simulator-migrate-'));
  const file = path.join(directory, 'legacy.sqlite');
  const legacyDb = new DatabaseSync(file);
  legacyDb.exec(`
    CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE chats(run_id TEXT,id TEXT,name TEXT,subtitle TEXT,color TEXT,
      favorite INTEGER DEFAULT 0,archived INTEGER DEFAULT 0,muted INTEGER DEFAULT 0,unread INTEGER DEFAULT 0,
      PRIMARY KEY(run_id,id));
    CREATE TABLE messages(id TEXT PRIMARY KEY,run_id TEXT NOT NULL,chat_id TEXT NOT NULL,
      direction TEXT NOT NULL,text TEXT NOT NULL,attachment_type TEXT,status TEXT NOT NULL,error TEXT,
      created_at TEXT NOT NULL,payload TEXT,event_id TEXT,conversation_id TEXT,order_id TEXT,
      external_message_id TEXT,UNIQUE(run_id,external_message_id));
    INSERT INTO meta VALUES('run','legacy-run');
    INSERT INTO chats(run_id,id,name,subtitle,color) VALUES('legacy-run','cliente-001','Camila','Retiro','#9b7ac7');
    INSERT INTO messages(id,run_id,chat_id,direction,text,status,created_at) VALUES('m1','legacy-run','cliente-001','inbound','Hola','completed','2026-11-10T10:00:00.000Z');
    INSERT INTO messages(id,run_id,chat_id,direction,text,status,created_at) VALUES('m-orphan','legacy-run','deleted-chat','inbound','Huérfano','completed','2026-11-10T10:01:00.000Z');
  `);
  legacyDb.close();

  const store = new Store(file);
  try {
    assert.equal(store.runId, 'legacy-run');
    assert.ok(store.get('m1'), 'Debe conservar mensajes válidos tras migrar.');
    assert.equal(
      store.get('m-orphan'),
      undefined,
      'Debe limpiar filas huérfanas antes de activar FK.',
    );
    const fks = store.db.prepare("PRAGMA foreign_key_list('messages')").all();
    assert.ok(fks.some((fk) => fk.table === 'chats' && fk.on_delete === 'CASCADE'));
    const fkErrors = store.db.prepare('PRAGMA foreign_key_check').all();
    assert.equal(fkErrors.length, 0);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Bridge.newRun clears seen message cache across campaigns', async () => {
  const f = fixture();
  try {
    await f.bridge.login({ username: 'demo', password: 'synthetic-password' });
    await f.bridge.send({ chatId: 'cliente-001', text: 'menú' });
    assert.ok(f.bridge.seen.size > 0);
    f.bridge.newRun();
    assert.equal(f.bridge.seen.size, 0);
  } finally {
    f.store.close();
  }
});
