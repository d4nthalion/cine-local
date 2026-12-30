# CineLocal Server

CineLocal como **servicio web del NAS**, alternativa a Video Station / DS Video (Synology la retiró en DSM 7.2.2). Es la misma interfaz que la app de escritorio, pero en el navegador: se entra con los **usuarios de DSM** y cada uno tiene su propio progreso y su lista.

> Rama de pruebas `nas-web`.

## Cómo funciona

```
Navegador ──HTTPS──► DSM (proxy inverso, certificado, bloqueo automático) ──► contenedor «cinelocal» :8095
                                                                               ├─ /media = carpeta de vídeo (con escritura sólo para colocar las descargas)
                                                                               └─ /data  = ajustes, metadatos, sesiones, progreso
```

* **Interfaz:** `src/renderer/` tal cual. `server/web/api.js` sustituye a `preload.js`: el mismo `window.api`, pero hablando con el servidor por HTTP y recibiendo los cambios por Server-Sent Events (`/api/events`). En la web no hay mpv, Discord, Letterboxd ni actualizaciones (`WEB` en `app.js`).
* **Biblioteca:** `server/library.js` reutiliza `scanner.js`, `metadata.js` y `watcher.js` (misma lógica que `main.js`). El progreso, la lista y lo último visto se guardan por usuario en `data/users/<usuario>.json`.
* **Reproducción** (`server/media.js` y `server/web/player.js`). El navegador decide con `canPlayType` qué puede reproducir, igual que Plex o Video Station:

  | Nivel | Cuándo | Qué hace el servidor |
  |---|---|---|
  | `direct` | MP4/WebM con vídeo y audio compatibles | Envía el archivo tal cual, con `Range` para saltar |
  | `remux` | El vídeo es compatible pero el contenedor (MKV) o el audio (AC3, DTS) no | ffmpeg reempaqueta en MP4 fragmentado sin tocar el vídeo y pasa el audio a AAC |
  | `transcode` | El vídeo tampoco es compatible (HEVC en Chrome, H.264 de 10 bits…) | ffmpeg convierte a H.264 1080p con la gráfica Intel del NAS (`CINELOCAL_HWACCEL=vaapi`) |

  En `remux` y `transcode`, para saltar se vuelve a pedir el vídeo desde ese punto (`?start=`). Los subtítulos de texto (internos o `.srt`/`.ass` externos) se convierten a WebVTT y los pinta el propio reproductor. Los internos se extraen una vez y se guardan en `data/cache/subs`. Los de imagen (PGS) aún no.
* **Saltar intro / resumen / créditos:** los tiempos de TheIntroDB, como en la app de escritorio. La intro y los créditos se pueden fijar por archivo en `data/skip-times.json` (ver `server/skip-times.js`), y mandan sobre TheIntroDB.

## Grupos de DSM

Quién entra y qué puede hacer lo deciden dos grupos de DSM (*Panel de control → Grupo*), con estos nombres exactos (se cambian con `ADMIN_GROUP` y `USER_GROUP` en `.env`):

* **`cinelocal-admin`:** carpetas de la biblioteca, clave e idioma de TMDB, escanear, corregir fichas, gestionar las peticiones y descargar con aMule.
* **`cinelocal-user`:** ver, llevar su progreso, sus listas, sus peticiones y sus preferencias de audio, subtítulos y plataformas.

Los dos grupos necesitan *Privilegios de aplicaciones → DSM → Permitir*: la contraseña se comprueba con el inicio de sesión de DSM. Permisos de carpetas no hacen falta (el contenedor lee el vídeo con su propio grupo). En cuanto existe uno de los dos grupos, quien no esté en ninguno no entra (aunque esté en `ADMINS`/`USERS`, que sólo valen mientras no haya grupos), y quien sale de un grupo pierde el acceso, aunque tenga la sesión abierta, en el siguiente minuto.

El servidor lee `/etc/group` del NAS. DSM sustituye ese archivo por otro al cambiar un grupo, y un archivo montado suelto en el contenedor se quedaría con la versión vieja, así que una **tarea programada** de DSM deja una copia en `data/` (*Programador de tareas → Crear → Tarea programada → Script definido por el usuario*; usuario `root`, diaria, cada minuto hasta las 23:59):

```sh
D=/volume1/docker/cinelocal/server/data
cmp -s /etc/group "$D/group" || { cp /etc/group "$D/group.tmp" && chmod 644 "$D/group.tmp" && mv -f "$D/group.tmp" "$D/group"; }
```

Sin esa copia se usa el `/etc/group` montado, y los cambios en los grupos no se ven hasta reiniciar el contenedor.

## App de escritorio

La app de Windows sólo funciona con CineLocal Server: al abrirla pide la dirección del servidor (la primera vez) y el usuario de DSM. `src/main/remote.js` inicia sesión con `client: 'app'` y recibe un token, que se guarda cifrado con `safeStorage`; la contraseña no se guarda. Con eso:

* La biblioteca, los metadatos, el progreso, las listas, las peticiones y las preferencias vienen del servidor, y sus cambios llegan en vivo por `/api/events`.
* Las peticiones llevan `Authorization: Bearer <token>`.
* Para reproducir, `/api/play` con `client: 'app'` da **enlaces firmados** (HMAC, válidos 24 h y sólo para ese vídeo) al archivo tal cual y a sus subtítulos externos. mpv, su generador de miniaturas y, más adelante, LibVLC los abren sin cabeceras ni cookies, y el token de la sesión nunca va en una URL.
* El progreso de mpv se envía al servidor cada 10 s y al cerrar.

## App de Android TV

La app de la tele (repositorio `cine-local-tv`) también va sólo por el servidor, con los mismos usuarios y permisos: pide `/api/library?client=app&slim=1` y reproduce con sus enlaces firmados.

* **Vincular la tele desde la web**, para no escribir la contraseña con el mando: la tele pide `POST /api/tv/link/start` y enseña un código de 6 letras. El usuario lo escribe en *Ajustes → Vincular una tele* (`POST /api/tv/link`, con sesión). Sólo pueden los administradores y a quien uno le da permiso en *Usuarios → Puede vincular una tele* (por defecto, nadie más; `tv` en la regla del usuario y `tvLink` en `/api/me`). La tele pregunta cada 3 s con un secreto que sólo conoce ella (`POST /api/tv/link/poll`) y recibe un token de sesión normal. El código caduca a los 10 min. Como mucho, 10 códigos por IP cada 10 min y 10 fallos por usuario cada 15 min (`tvlink.js`).
* **Actualizaciones:** deja `CineLocal-tv-<versión>.apk` en `data/apps`. `GET /api/apps/tv` da la última versión y `GET /api/apps/tv/<archivo>` la descarga (sólo la última, por su nombre exacto).
* En el **Registro** sale como «Android TV» (por su `User-Agent`), con las acciones «Tele vinculada» y «Actualización de la tele».

## Registro de actividad

Los administradores lo ven en **Registro**. `accesslog.js` apunta en `data/logs/access-AAAA-MM.jsonl` (una línea JSON por evento):

* **Vídeo**: quién ha reproducido o descargado cada archivo, desde qué app e IP, cuánto rato y cuántos datos. Las peticiones de un mismo vídeo (saltos, trozos) se juntan en un solo acceso, que se cierra tras 10 minutos sin actividad; mientras tanto sale «en curso». Android añade `dl=1` al descargar para distinguirlo de una reproducción.
* **Sesiones**: inicios de sesión, intentos fallidos y cierres.
* **Acciones**: abrir el reproductor, marcar como visto, Watchlist, listas, peticiones, ajustes cambiados, escaneos y fichas corregidas.
* **Errores**: los del servidor que le salen a alguien con sesión, y los de la interfaz (web y escritorio), que se envían a `/api/log` (como mucho 20 por minuto y usuario).

Se guardan 12 meses (`CINELOCAL_LOG_MONTHS` para cambiarlo).

## Premios

La ficha enseña los Óscar, Goya, Palma, León y Oso de Oro, Globos de Oro, BAFTA y Emmy de cada título. Salen de Wikidata (gratis y sin clave), a la que sólo se le mandan los números de TMDB. Se guardan en `data/awards.json` y se renuevan solos: cada tres días los títulos recientes y cada mes los demás. `CINELOCAL_AWARDS=off` evita que se pidan de golpe los de toda la biblioteca. En la ficha de una persona salen los suyos, con el título por el que se los dieron.

La pestaña «Premios» de Películas enseña cada gala de los Óscar, Goya, Globos de Oro y BAFTA, con sus categorías, nominados y ganadores. Los datos salen de Wikipedia en inglés, y los títulos y carátulas, de TMDB. Se guardan en `data/galas.json`. Las galas de la temporada se miran cada día, y cada hora los días en que se anuncian las nominaciones o los premios; las antiguas se van pidiendo de una en una, cada tres minutos, hasta tenerlas todas. La primera criba de los Óscar (diciembre) no está en Wikipedia: va a mano en `src/main/cribas.json`.

El perfil tiene un mapa con los países de las películas vistas. El país de cada una es el de origen en TMDB (una coproducción cuenta en todos los suyos) y se guarda en `data/countries.json`: al arrancar, el servidor pide los que falten de la biblioteca y de lo visto por cada usuario.

## Copias de seguridad

Cada día, a partir de las 5, el servidor guarda en un `.tar.gz` las listas, notas, perfiles e historial de todos, las peticiones y los ajustes. No van los vídeos, las sesiones abiertas, las claves de Firebase ni lo que se puede volver a descargar.

- La primera carpeta es siempre `data/copias`. `BACKUP_DIRS` (en `.env`) añade otras, separadas por comas: mejor en otros discos u otro NAS. Si una no está montada, las demás se hacen igual y «Administración» avisa con un «!».
- Se conservan las de los últimos 14 días, una por semana de las 8 últimas, una por mes de los 12 últimos y 5 de las hechas a mano.
- En **Administración › Copias** se ven, se hacen a mano, se descargan (desde la web) y se restauran. Antes de restaurar se guarda otra de cómo está todo, y el servidor se reinicia solo.
- Llevan lo de todos los usuarios y las claves de los ajustes: no las compartas.
- A mano, con el contenedor parado: `tar xzf cinelocal-….tar.gz -C data`.

## Seguridad

* **Usuarios de DSM.** La contraseña se comprueba contra `SYNO.API.Auth` (por POST, con verificación en dos pasos si la tienes) y no se guarda. La sesión de DSM se cierra al momento. CineLocal da su propia cookie de sesión (`HttpOnly`, `SameSite=Strict`, `Secure` tras HTTPS) de 30 días. En disco sólo queda el hash del token.
* **Fuerza bruta:** como mucho 5 intentos fallidos por IP cada 15 min, y 20 en total. Todas las peticiones a DSM salen del propio NAS, así que hay que cortarlas antes de que su bloqueo automático bloquee al servidor.
* **Administradores** (grupo `cinelocal-admin`): los únicos que cambian la biblioteca, la clave de TMDB y las coincidencias, y que gestionan las peticiones. Al resto ni siquiera se les envía la clave. Ver [Grupos de DSM](#grupos-de-dsm).
* **Los vídeos se piden por su id, nunca por ruta.** No hay forma de pedir un archivo fuera de la biblioteca. Los estáticos tampoco salen de su carpeta.
* **Peticiones que cambian algo:** llevan la cabecera `X-CineLocal: 1`, que otra web no puede enviar sin CORS. Junto con `SameSite=Strict`, eso evita CSRF.
* **Cabeceras:** CSP estricta (sin scripts en línea), `X-Frame-Options: DENY`, `nosniff`, `no-referrer` y HSTS tras HTTPS.
* **Contenedor:** usuario sin privilegios (el uid de DSM), carpeta de vídeo con escritura (sólo para colocar lo que descarga aMule; los vídeos se piden por id, nunca por ruta), sistema de archivos de sólo lectura, `cap_drop: ALL` y `no-new-privileges`.
* **Exposición:** sólo por HTTPS, a través del proxy inverso de DSM con el certificado de Let's Encrypt de `tu-nas.synology.me`. Nunca se abre el 8095 en el router. Para lo más seguro, no abras nada y entra por Tailscale o por la VPN.

## Instalación en el NAS

1. *Centro de paquetes* → instala **Container Manager**.
2. Copia el repositorio (al menos `package.json`, `src/` y `server/`) a una carpeta del NAS, por ejemplo `/volume1/docker/cinelocal`.
3. En `server/`, copia `.env.example` como `.env` y ajústalo:
   * `PUID` y `PGID`: salen de `id tu_usuario` por SSH.
   * `VIDEO_GID`: sale de `ls -ln /dev/dri`.
4. Arranca: `cd server && docker compose up -d --build`. También vale desde *Container Manager → Proyecto → Crear*, con la ruta `server/`.
5. Entra en `http://<nas>:8095` con tu usuario de DSM. Desde fuera, por la VPN: `http://10.8.0.1:8095`. Ve a *Ajustes* y pega la clave de TMDB.
6. Para entrar desde internet:
   * En *Panel de control → Portal de inicio de sesión → Avanzado → Proxy inverso*, crea `https://cine.tu-nas.synology.me:443` → `http://localhost:8095`.
   * En *Encabezado personalizado → Crear → WebSocket* (sirve también para los eventos en vivo).
   * Pide un certificado para ese nombre en *Seguridad → Certificado*.
   * Abre el 443 en el router hacia el DS220+.
   * Pon `BIND_HOST=127.0.0.1` en `.env`.

## Descargas con aMule

El servicio `amule` de `docker-compose.yml` ([ngosang/amule](https://github.com/ngosang/docker-amule), aMule 3.2) corre junto a CineLocal. CineLocal le habla por su API REST (`amuleapi`, `http://127.0.0.1:4711/api/v1`, con la contraseña de `AMULE_PASSWORD`) y la interfaz es la de **Descargas** (ver el [README](../README.md#descargas-con-amule)).

```
contenedor «amule» ── /downloads = ${MEDIA_DIR}/@amule  (temp/ a medias, incoming/ terminadas)
contenedor «cinelocal» ── /media = ${MEDIA_DIR}  →  /media/@amule/incoming/X.mkv  ──rename──►  /media/Peliculas/Title (Year).mkv
```

* **Dónde descarga:** en `@amule`, dentro de la propia carpeta compartida de vídeo. El escáner se salta las carpetas que empiezan por `@`, y al ser el mismo montaje que la biblioteca, colocar un vídeo es un `rename`: instantáneo, sin copiar gigas.
* **Qué hace el servidor** (`server/amule/`):
  * `client.js` traduce el API de aMule a lo que espera la interfaz.
  * `service.js` lo consulta cada 4 s y guarda en `data/amule.json` el plan de cada descarga: la ficha de TMDB y la carpeta, relativa a la biblioteca. Al terminar, `organize.js` la renombra en inglés y la mueve; después se vuelve a escanear con la ficha ya fijada (`library.pinMatch`).
  * Lo que no se puede identificar con seguridad queda *pendiente de colocar*.
  * Sólo se tocan las descargas que CineLocal ha visto en curso o ha lanzado él.
* **Permisos:** el contenedor `cinelocal` monta la carpeta de vídeo **con escritura** (sólo esa carpeta; el resto sigue igual: sistema de archivos de sólo lectura, sin capacidades). aMule corre con el mismo usuario (`PUID`) y con `SHARE_GID` como grupo principal, porque las ACL de DSM dan el permiso de la carpeta compartida por grupo y dentro del contenedor no cuentan los grupos secundarios.

### Instalación

1. En `server/.env` añade `AMULE_PASSWORD` (una larga y aleatoria: `head -c 24 /dev/urandom | base64 | tr -dc A-Za-z0-9`) y, si quieres otra, `AMULE_CONFIG` (por defecto `/volume1/docker/amule/config`).
2. Crea las carpetas con tu usuario:
   ```sh
   mkdir -p /volume1/docker/amule/config /volume2/Multimedia/@amule/temp /volume2/Multimedia/@amule/incoming
   chmod 775 /volume1/docker/amule/config   # aMule se niega a arrancar si su carpeta no tiene permisos Unix (las ACL no le valen)
   ```
3. `cd server && docker compose up -d --build`.
4. **Que su API y su control remoto sólo escuchen en el NAS:** con la red del host, aMule abre el 4711 (API) y el 4712 (control remoto) en todas las interfaces. Con el contenedor parado (`docker stop amule`), en `amuleapi.conf` pon `BindAddress=127.0.0.1` y en `amule.conf` (sección `[ExternalConnect]`) `ECAddress=127.0.0.1`, y vuelve a arrancarlo. No abras nunca el 4711 ni el 4712 en el router.
5. **ID alta:** abre en el router hacia el NAS el **4662 TCP** y el **4672 UDP** (el 4665 UDP es opcional). Sin ellos funciona, pero con *ID baja* y más lento; Descargas y Ajustes lo indican.

**Moderadores que descargan en otro NAS** (p. ej. las carpetas de `nas2` de `docker-compose.override.yml`): esas carpetas tienen que poder escribirse en los tres sitios:
1. en el otro NAS, el usuario con el que se montan (`CineLocal`) necesita *Lectura/Escritura* en sus carpetas compartidas;
2. el montaje de File Station no puede ser de sólo lectura (vuelve a montarlas después del paso 1);
3. en `docker-compose.override.yml`, sin `:ro`.

Lo descargado se copia por la red al otro NAS (a un `.part` que se renombra al terminar). Las carpetas en las que no se puede escribir no salen en el selector de destino.

Para actualizar aMule, cambia la versión de la imagen (`ngosang/amule:3.2.0-1`) y `docker compose up -d`. Lo que está a medias y la configuración se conservan.

## Desarrollo en Windows

Sin Docker, contra la carpeta de red y sin pedir contraseña:

```powershell
$env:FFMPEG = 'C:\ruta\ffmpeg.exe'; $env:FFPROBE = 'C:\ruta\ffprobe.exe'
$env:CINELOCAL_DATA = "$env:TEMP\cinelocal-server"; $env:CINELOCAL_LIBRARY = '\\10.8.0.1\Multimedia'
$env:CINELOCAL_AUTH = 'none'; $env:HOST = '127.0.0.1'
node server/index.js
```

`CINELOCAL_AUTH=none` deja entrar a cualquiera como `dev` (o `CINELOCAL_DEV_USER`). Es sólo para probar en local.
