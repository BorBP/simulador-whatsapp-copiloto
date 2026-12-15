# ADR 001: Bridge loopback, SQLite WAL e idempotencia en el simulador

- **Estado:** Aceptado
- **Contexto:** El simulador actúa como fuente educativa local de mensajería para [Copiloto Digital](https://github.com/BorBP/copiloto-digital) sin conectar cuentas de Meta ni teléfonos reales. Debe soportar caídas temporales de la API de Copiloto, reinicios de Electron y cambios de campaña sin duplicar pedidos ni exponer credenciales en el proceso renderer.

## Decisión

1. **Aislamiento de Electron y acceso HTTP restringido (`electron/main.cjs`, `electron/bridge.cjs`):**
   - El renderer corre con sandbox y sin acceso directo a Node ni tokens en disco. Contraseñas y Bearer JWT permanecen en memoria dentro del proceso principal mientras dura la sesión.
   - `COPILOTO_API_URL` solo acepta orígenes HTTP sobre loopback (`127.0.0.1` / `localhost`) y el bridge rechaza canales externos, workers remotos y proveedores reales.

2. **Almacenamiento local SQLite con clave foránea en cascada e índice compuesto (`electron/store.cjs`):**
   - `Store` habilita `PRAGMA journal_mode=WAL` y `PRAGMA foreign_keys=ON`. Las tablas `chats(run_id, id)` y `messages(id, ..., run_id, chat_id, external_message_id)` refuerzan `UNIQUE(run_id, external_message_id)` y `FOREIGN KEY(run_id, chat_id) REFERENCES chats(run_id, id) ON DELETE CASCADE`, más el índice `messages_run_created_at ON messages(run_id, created_at)`.
   - `ensureMessagesForeignKey()` migra bases SQLite creadas por versiones previas limpiando huérfanos y reconstruyendo la tabla bajo transacción controlada cuando falta la clave foránea compuesta.

3. **Identidad inmutable y recuperación de envíos interrumpidos:**
   - Al iniciar, los mensajes salientes del cliente en estados `queued`, `accepted` o `processing` pasan a `failed` conservando `id`, `external_message_id` y carga útil originales, de modo que al pulsar reintento se envía exactamente la misma identidad hacia el backend idempotente de Copiloto.

## Consecuencias

- Las campañas de prueba quedan aisladas por `run_id` y se recuperan ante reinicios o caídas de red local sin dependencias externas ni servidores adicionales.
