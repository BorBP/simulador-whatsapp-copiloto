# Simulador de mensajería para Copiloto Digital

Aplicación de escritorio Windows para probar conversaciones de clientes ficticios con [Copiloto Digital](https://github.com/BorBP/copiloto-digital). Incluye chats, buscador, filtros, emojis, mensajes, respuestas automáticas y humanas, historial local SQLite, reintentos y diagnóstico. La interfaz representa un chat de mensajería para una demostración educativa; **no conecta teléfonos ni cuentas de WhatsApp y no envía mensajes a Meta**.

Repositorio privado: [BorBP/simulador-whatsapp-copiloto](https://github.com/BorBP/simulador-whatsapp-copiloto). El backend, PostgreSQL, catálogo, asistente y pedidos pertenecen al repositorio de Copiloto. La cuenta de GitHub necesita acceso a ambos repositorios.

## 1. Requisitos de un PC nuevo

- Windows x64; Node.js **24.x** y pnpm **11.25.0**.
- Git y Docker Desktop con motor Linux activos, para instalar el backend local.
- Internet para clonar y descargar las dependencias iniciales.

La [documentación de Copiloto](https://github.com/BorBP/copiloto-digital#readme) explica la instalación de WSL, Docker, Git, Node y pnpm. Con Node instalado:

```powershell
npm.cmd install --global pnpm@11.25.0
node --version
pnpm.cmd --version
git --version
docker compose version
```

Se espera Node `v24.x` y pnpm `11.25.0`. Abrir una PowerShell nueva después de instalar las herramientas.

## 2. Descargar ambos proyectos

Colocar ambos repositorios en carpetas hermanas (`copiloto-digital` y `simulador-whatsapp-copiloto`; también se admite `Copiloto_digital` o la variable `COPILOTO_ROOT`):

```powershell
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\source" | Out-Null
Set-Location "$env:USERPROFILE\source"
git clone --branch main https://github.com/BorBP/copiloto-digital.git
git clone --branch main https://github.com/BorBP/simulador-whatsapp-copiloto.git
```

```text
source/
  copiloto-digital/
  simulador-whatsapp-copiloto/
```

Si las carpetas ya existen, actualizarlas siguiendo el apartado 6; no sobrescribir sus archivos privados ni volver a clonar dentro de ellas. Git Credential Manager puede solicitar acceso a los repositorios; no colocar tokens en las URL.

## 3. Preparar una vez

Con Docker Desktop iniciado, preparar Copiloto desde `main`:

```powershell
Set-Location "$env:USERPROFILE\source\copiloto-digital"
node scripts/prepare-local.mjs
pnpm.cmd install --frozen-lockfile
docker compose up -d --wait postgres
pnpm.cmd build
node scripts/demo-prepare.mjs
```

`prepare-local.mjs` crea `.env` si no existe. `demo-prepare.mjs` aplica las migraciones y crea catálogo y cuentas en la base exclusiva del simulador: **copiloto_simulador_demo**. Si el perfil ya existe, conserva sus claves y datos. No utilizar una base operativa para esta campaña.

Instalar y compilar el simulador:

```powershell
Set-Location "$env:USERPROFILE\source\simulador-whatsapp-copiloto"
pnpm.cmd install --frozen-lockfile
pnpm.cmd check
```

`check` ejecuta las pruebas de bridge/SQLite y compila la interfaz. El simulador no necesita PostgreSQL propio ni contraseñas de la base de datos.

## 4. Iniciar cada sesión

Desde esta carpeta, abrir en orden:

| Acceso                   | Función                                                                         |
| ------------------------ | ------------------------------------------------------------------------------- |
| `01-Iniciar-API.cmd`     | Inicia la API demo en **http://127.0.0.1:3002**. Dejar su terminal abierta.     |
| `02-Abrir-Copiloto.cmd`  | Compila y abre el escritorio de Copiloto para la API 3002 y su perfil separado. |
| `03-Abrir-Simulador.cmd` | Abre este simulador, conservando su campaña local.                              |

Si la API ya está activa, conservar la terminal existente y no abrir otra instancia. Después de reiniciar Windows, iniciar Docker Desktop y ejecutar `docker compose up -d --wait postgres` desde Copiloto antes de abrir la API. `Ctrl+C` detiene la API sin borrar datos.

Para ejecutar sin accesos, en terminales separadas:

```powershell
# En copiloto-digital
node scripts/demo-start.mjs
```

```powershell
# En copiloto-digital, otra terminal
node scripts/demo-desktop.mjs
```

```powershell
# En simulador-whatsapp-copiloto, otra terminal
pnpm.cmd start
```

Consultar **localmente y en privado** `copiloto-digital/.env.demo`. Ingresar en ambas ventanas con `DEMO_ATTENTION_USERNAME` y `DEMO_ATTENTION_PASSWORD`; son la cuenta `demo_atencion` y su clave aleatoria. Para cocina y administración utilizar las otras cuentas de ese archivo y sus claves respectivas. No existen contraseñas públicas predeterminadas. **No subir ni compartir `.env` o `.env.demo`**: el archivo de Copiloto incluye acceso PostgreSQL.

El entorno habitual de Copiloto usa el puerto **3001**; no mezclarlo con esta demo en **3002**. Verificar el servidor indicado en las pantallas de acceso.

## 5. Guion para probar la funcionalidad

1. En un cliente virtual, enviar **menú**. Comprobar la entrada en Copiloto y la respuesta de regreso.
2. Enviar **2 🌭 y 1 🍟 y 3 🥤 para retiro**. El asistente propone productos del catálogo y solicita **«sí, confirmo»** antes de crear un borrador. Con el catálogo inicial son **11.700 CLP**. 🍣 consulta la variedad de handroll; no debe adivinar entre productos.
3. Atención revisa y confirma el borrador para cocina. El cliente recibe su puesto en la fila de espera. Cocina inicia preparación y marca listo; los avisos vuelven al chat sin escribir otro mensaje.
4. En un pedido con dirección y modalidad delivery, Atención abre Cocina y pulsa **Enviar a reparto** cuando sale el repartidor, y **Marcar entregado** al terminar. Listo significa que espera al repartidor; no implica que ya salió. En retiro se informa que está listo para recoger.
5. Para responder manualmente: Atención → **Ver mensajes** → **Tomar conversación** → sección **Respuesta humana al cliente virtual** → escribir y enviar. La respuesta llega una sola vez al chat correcto. En Copiloto, el menú lateral permanece fijo y el historial y respuestas son desplegables.
6. Probar otro cliente y un ejemplo de imagen, audio, documento, sticker, ubicación o contacto. El sistema registra un aviso para revisión humana: los adjuntos son sintéticos, sin OCR, transcripción ni transferencia real de archivos.
7. Detener temporalmente la API, enviar texto y comprobar el fallo. Reiniciarla y usar **Reintentar envío**: conserva el mismo ID y evita pedidos duplicados.
8. Cerrar y reabrir el simulador. Conserva la campaña y mensajes, pero pide iniciar sesión. **Nueva campaña** crea identidades nuevas; no elimina los pedidos guardados en Copiloto.

El asistente conserva durante **30 minutos** un pedido pendiente por cliente, admite plurales y aclaraciones y solicita cantidades explícitas para expresiones como «unas papas» o «cada orden con su porción». Repetir «3 bebidas de 350 ml» actualiza la línea sin sumar otras tres. La confirmación «sí» o «sip» sólo es válida cuando hay una propuesta por emojis o de reactivación pendiente de confirmar y con los datos completos. Alergias, cambios especiales y modificaciones a pedidos ya confirmados requieren personal. La pausa global o una conversación en modo humano suprimen los avisos automáticos.

Al pulsar **Reactivar conversación**, Copiloto recupera una propuesta segura de los últimos 30 minutos y sus aclaraciones, y solicita una confirmación nueva. No crea pedidos ni reprocesa eventos antiguos al reactivar. Reconoce `📍retiro` como modalidad, sin interpretarlo como producto. Si el contexto venció, pide el pedido completo otra vez.

Los checks son estados locales simulados. Los avisos de reparto se basan en el estado registrado por Atención; no hay seguimiento GPS ni envío real a WhatsApp, Uber Eats o PedidosYa.

## 6. Actualizar sin perder datos

Cerrar ambas ventanas y la API. Revisar `git status` en cada clon y guardar primero cualquier cambio propio. Después:

```powershell
Set-Location "$env:USERPROFILE\source\copiloto-digital"
git pull --ff-only
pnpm.cmd install --frozen-lockfile
pnpm.cmd build
node scripts/demo-prepare.mjs
Set-Location ..\simulador-whatsapp-copiloto
git pull --ff-only
pnpm.cmd install --frozen-lockfile
pnpm.cmd check
```

Abrir otra vez los tres accesos. Compilar no actualiza una ventana que ya estaba abierta: **cerrar la copia anterior y abrir `02-Abrir-Copiloto.cmd`**. `git pull` tampoco reemplaza un ejecutable que se instaló anteriormente; generar e instalar un paquete nuevo si se utiliza esa modalidad.

Conservar `.env`, `.env.demo`, el volumen PostgreSQL y el perfil SQLite. No usar `docker compose down -v` ni borrar perfiles para actualizar.

## 7. Diagnóstico y pruebas

Desde Copiloto, sin crear pedidos:

```powershell
node scripts/demo-status.mjs --check-only
```

Sin `--check-only` se crea un pedido ficticio para verificar ingreso, reintento y respuesta. Los resultados quedan en `copiloto-digital/tmp/`. El botón de diagnóstico del simulador muestra IDs de mensaje, evento y borrador; **Exportar informe** guarda la campaña sin contraseñas ni Bearer. Usar únicamente datos ficticios.

Pruebas de este repositorio:

```powershell
pnpm.cmd check
```

Con API demo activa y escritorio demo preparado mediante `node scripts/demo-desktop.mjs --build-only`, desde Copiloto:

```powershell
# En simulador-whatsapp-copiloto
pnpm.cmd test:system
pnpm.cmd test:portable
```

La prueba del portable requiere generarlo antes. Las pruebas conjuntas del simulador usan perfiles temporales, pero registran eventos ficticios en la base demo. Para una regresión de pedidos por emojis, avisos, menú fijo y secciones desplegables **sin modificar el historial demo**, desde Copiloto:

```powershell
node tests/e2e/order-progress-simulator.mjs
```

Esta última crea su propia base y perfiles temporales y los libera al finalizar. Comprueba diez casos, incluidos tres tamaños de ventana. El simulador verifica formato, lint, 12 pruebas unitarias (bridge, SQLite, accesibilidad y resolución de rutas) y compilación con `pnpm.cmd check`. Consultar la decisión arquitectónica en [docs/adr/001-bridge-idempotencia-y-sqlite.md](docs/adr/001-bridge-idempotencia-y-sqlite.md) y las [evidencias y límites de la campaña](https://github.com/BorBP/copiloto-digital/blob/main/docs/TESTEO_SIMULADOR.md). Los ensayos locales no certifican una instalación en otro PC ni una integración real con proveedores.

| Problema                               | Comprobar                                                                                                               |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Falta el proyecto principal            | Carpetas hermanas `copiloto-digital` (o `Copiloto_digital`) y `simulador-whatsapp-copiloto`, o definir `COPILOTO_ROOT`. |
| No abre la ventana                     | Node 24, dependencias y build; usar el acceso correspondiente.                                                          |
| API no responde                        | Docker, PostgreSQL 55432, API 3002 y terminal abierta; ejecutar `demo-status --check-only`.                             |
| Puerto ocupado                         | Conservar una sola instancia de la API demo.                                                                            |
| Falló login                            | Usar las claves privadas de `.env.demo`, no las de otra base/PC.                                                        |
| Sigue apareciendo la interfaz anterior | Cerrar la ventana vieja, actualizar ambos clones y reabrir el acceso desde fuentes.                                     |
| Mensaje a revisión                     | Revisar modo humano, pausa, disponibilidad, alergias o un adjunto no textual.                                           |

## 8. Generar instalador y portable

```powershell
pnpm.cmd package:windows
```

Genera instalador y portable **x64** en `release/`, junto con `manifest.json` y SHA-256. Son paquetes sin firma de editor; verificar su origen y hash. El código fuente no incluye los ejecutables ni los datos de usuario. El paquete contiene sólo el simulador y sigue necesitando API y PostgreSQL.

La API puede configurarse mediante `COPILOTO_API_URL` en el entorno del proceso, exclusivamente a HTTP loopback. `.env.example` es una referencia: el lanzador no carga automáticamente archivos `.env`. No copiar claves de canales ni PostgreSQL al simulador.

SQLite y la sesión se gestionan en Electron principal; el renderer tiene sandbox, sin Node ni token. La contraseña y el Bearer permanecen en memoria. El perfil de Windows está en `%APPDATA%\SimuladorMensajeriaCopiloto`; contiene el historial ficticio y no se sube a Git. El bridge rechaza canales reales activos, workers de canal y modelos remotos en esta demostración.
