const TYPES = new Set(['image', 'audio', 'document', 'sticker', 'location', 'contact']);
function apiOrigin(value) {
  const u = new URL(value);
  if (
    u.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
    u.username ||
    u.password ||
    u.pathname !== '/' ||
    u.search ||
    u.hash
  )
    throw Error('La demo requiere una API HTTP local sin credenciales ni rutas.');
  return u.origin;
}
class ApiFailure extends Error {
  constructor(status, code) {
    super(
      status === 401
        ? 'La sesión venció. Vuelve a iniciar sesión.'
        : status === 403
          ? 'La cuenta no tiene permiso para esta operación.'
          : code === 'PROCESSING_IN_PROGRESS'
            ? 'Copiloto aún está procesando. Espera unos segundos y reintenta con el mismo mensaje.'
            : status === 409
              ? 'La operación entró en conflicto. Revisa el diagnóstico antes de repetir.'
              : `Copiloto rechazó la operación (HTTP ${status}, ${code}).`,
    );
    this.status = status;
    this.code = code;
  }
}
async function boundedJson(response) {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > 1048576) {
        await reader.cancel();
        throw Error('Respuesta demasiado grande.');
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    reader.releaseLock();
  }
}
class Bridge {
  constructor(store, url, fetchImpl = fetch) {
    this.store = store;
    this.url = apiOrigin(url);
    this.fetch = fetchImpl;
    this.token = null;
    this.user = null;
    this.connected = false;
    this.busy = false;
    this.lastError = null;
    this.polling = false;
    this.seen = new Map();
  }
  state() {
    return {
      runId: this.store.runId,
      apiUrl: this.url,
      connected: this.connected,
      user: this.user,
      lastError: this.lastError,
      chats: this.store.chats(),
      messages: this.store.messages(),
      busy: this.busy,
    };
  }
  async request(route, method = 'GET', body) {
    // Call sites supply fixed routes or validated server-issued UUIDs only.
    if (
      !/^\/(?:auth\/(?:login|logout)|ready|channels\/(?:status|simulate|events\/[0-9a-f-]{36}(?:\/process)?|outbound\/[0-9a-f-]{36}\/dispatch)|conversations\/[0-9a-f-]{36}\/(?:messages|outbound))(?:\?limit=20&offset=\d+)?$/.test(
        route,
      )
    )
      throw Error('Ruta fuera del alcance del simulador.');
    let response;
    try {
      response = await this.fetch(this.url + route, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: {
          ...(this.token ? { Authorization: 'Bearer ' + this.token } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      this.connected = false;
      throw Error(
        'No hay conexión con Copiloto. El mensaje conserva su identidad para reintentar.',
      );
    }
    const data = response.status === 204 ? null : await boundedJson(response);
    if (!response.ok) {
      if (response.status === 401) {
        this.token = null;
        this.user = null;
        this.connected = false;
      }
      throw new ApiFailure(response.status, /^[A-Z_]+$/.test(data?.code) ? data.code : 'ERROR');
    }
    this.connected = true;
    return data;
  }
  async login(input) {
    if (this.busy) return this.state();
    this.busy = true;
    this.lastError = null;
    try {
      if (
        !input ||
        typeof input.username !== 'string' ||
        typeof input.password !== 'string' ||
        input.username.length > 64 ||
        input.password.length > 128
      )
        throw Error('Revisa usuario y contraseña.');
      if (this.token) await this.request('/auth/logout', 'POST').catch(() => {});
      this.token = null;
      this.user = null;
      const result = await this.request('/auth/login', 'POST', {
        username: input.username,
        password: input.password,
      });
      this.token = result.token;
      if (!['admin', 'atencion'].includes(result.user?.role)) {
        await this.request('/auth/logout', 'POST');
        this.token = null;
        throw Error('Usa una cuenta de atención de la base de demostración.');
      }
      this.user = {
        username: result.user.username,
        displayName: result.user.displayName,
        role: result.user.role,
      };
      const config = await this.request('/channels/status');
      if (
        config.llm?.provider !== 'rules' ||
        config.workerEnabled ||
        config.channels?.some((c) => c.receptionConfigured || c.sendingConfigured)
      )
        throw Error(
          'Este simulador requiere reglas locales, worker apagado y canales reales deshabilitados.',
        );
      await this.request('/ready');
    } catch (error) {
      if (this.token) await this.request('/auth/logout', 'POST').catch(() => {});
      this.token = null;
      this.user = null;
      this.connected = false;
      this.lastError = error.message;
    } finally {
      this.busy = false;
    }
    return this.state();
  }
  async logout() {
    if (this.busy) return this.state();
    if (this.token) await this.request('/auth/logout', 'POST').catch(() => {});
    this.token = null;
    this.user = null;
    this.connected = false;
    this.lastError = null;
    return this.state();
  }
  async send(input) {
    if (this.busy) return this.state();
    this.lastError = null;
    if (
      !input ||
      !this.store.chat(input.chatId) ||
      typeof input.text !== 'string' ||
      (input.attachmentType && !TYPES.has(input.attachmentType))
    ) {
      this.lastError = 'Revisa el chat y el tipo de mensaje.';
      return this.state();
    }
    const type = input.attachmentType ?? null;
    let text = input.text.trim();
    if (type)
      text =
        `[Contenido no textual: ${type}. Requiere atención humana.]` + (text ? '\n' + text : '');
    if (!text || text.length > 10000) {
      this.lastError = 'Escribe entre 1 y 10.000 caracteres.';
      return this.state();
    }
    const message = this.store.queue(input.chatId, text, type);
    return this.deliver(message.id);
  }
  async retry(input) {
    if (this.busy) return this.state();
    const m = input && this.store.get(input.messageId);
    if (!m || m.direction !== 'inbound' || m.status !== 'failed') {
      this.lastError = 'Este mensaje no necesita reintento de transporte.';
      return this.state();
    }
    return this.deliver(m.id);
  }
  async deliver(id) {
    this.busy = true;
    this.lastError = null;
    try {
      if (!this.token) throw Error('Inicia sesión para entregar el mensaje pendiente.');
      let m = this.store.get(id);
      let event;
      if (!m.event_id) {
        const accepted = await this.request('/channels/simulate', 'POST', JSON.parse(m.payload));
        event = accepted.event;
        this.store.update(id, {
          event_id: event.id,
          conversation_id: event.conversationId,
          status: 'accepted',
          error: null,
        });
      } else event = await this.request('/channels/events/' + m.event_id);
      if (event.status === 'received' || event.status === 'processing') {
        this.store.update(id, { status: 'processing', error: null });
        event = await this.request('/channels/events/' + event.id + '/process', 'POST', {});
      }
      this.store.update(id, { status: event.status, error: null, order_id: event.orderId ?? null });
      const outputs = await this.request(
        '/conversations/' + event.conversationId + '/outbound?limit=20&offset=0',
      );
      for (const output of outputs.filter(
        (o) => o.eventId === event.id && o.mode === 'simulated' && o.status === 'pending',
      ))
        await this.request('/channels/outbound/' + output.id + '/dispatch', 'POST', {});
      await this.syncConversation(m.chat_id, event.conversationId);
    } catch (error) {
      this.store.update(id, { status: 'failed', error: error.message });
      this.lastError = error.message;
    } finally {
      this.busy = false;
    }
    return this.state();
  }
  async syncConversation(chatId, id) {
    // Scan pages, never infer identity by name/text. Upper bound protects the UI.
    const seen = this.seen.get(id) || new Set();
    const discovered = [];
    for (let offset = 0; offset < 10000; offset += 20) {
      const messages = await this.request(
        '/conversations/' + id + '/messages?limit=20&offset=' + offset,
      );
      const known = messages.length > 0 && messages.every((m) => seen.has(m.id));
      for (const message of messages) {
        if (
          message.externalMessageId?.startsWith('outbound:') ||
          message.externalMessageId?.startsWith('human-sim:')
        )
          this.store.incoming(chatId, message);
        discovered.push(message.id);
      }
      if (messages.length < 20 || known) {
        for (const key of discovered) seen.add(key);
        this.seen.set(id, seen);
        return;
      }
    }
    throw Error('La campaña alcanzó el límite de historial. Exporta y comienza otra campaña.');
  }
  async refresh() {
    if (this.busy || this.polling || !this.token) return this.state();
    this.polling = true;
    try {
      await this.request('/ready');
      for (const c of this.store.conversations())
        await this.syncConversation(c.chat_id, c.conversation_id);
      this.lastError = null;
    } catch (error) {
      this.lastError = error.message;
    } finally {
      this.polling = false;
    }
    return this.state();
  }
  updateChat(input) {
    try {
      this.store.updateChat(input);
    } catch {
      this.lastError = 'Chat no válido.';
    }
    return this.state();
  }
  newRun() {
    if (this.busy || this.polling) {
      this.lastError = 'Espera a que termine la operación antes de iniciar otra campaña.';
      return this.state();
    }
    this.store.newRun();
    this.seen.clear();
    this.lastError = null;
    return this.state();
  }
}
module.exports = { Bridge, apiOrigin, ApiFailure };
