# Pendiente: objetivos y plan de 2027

Notas para retomar en otro PC (23/12/2026).

## Estado al dejarlo

- Último commit desplegado en el NAS: **75cd96c**, que pone las listas como las colecciones: editor, portada y fondo, Top numerado y añadir títulos desde la lista.
- El escritorio no tiene esto hasta la próxima versión. Android no tiene nada de lo social ni de las listas nuevas.
- **El Wrapped sí cuenta los revisionados**, comprobado leyendo el código, no probado en vivo:
  - Al volver a poner una película vista, pasados 30 s deja de estar vista.
  - Al terminarla se apunta otro «terminada» en el historial.
  - En el Wrapped cuenta como revisionado solo si las dos veces caen en la misma temporada.
  - Dos «terminadas» de la misma película en menos de 3 h cuentan como una.

## Decisión: el videoclub se descarta

El videoclub 3D de la web no se va a seguir. El código sigue ahí y solo lo ven los administradores:
- `server/videoclub.js`
- `server/web/vc/`
- la ruta `/api/videoclub` en `server/index.js`
- `openVideoclub` y `#navVideoclub` en `src/renderer/app.js`
- los datos en `server/data/videoclub.json` en el NAS

Falta decidir si se borra el código o solo se quita el acceso. No se ha tocado nada.

## Ritmo en Letterboxd (perfil Danthalion)

- 419 películas vistas. 298 no tienen fecha (historial importado); el diario con fechas empieza el 5/7/2026.
- Desde septiembre, unas **30–35 al mes**, unas 7–8 por semana. Por meses: septiembre 19, octubre 42, noviembre 32 y diciembre 24 hasta el día 22.
- Nota media 3,58.
- A ese ritmo, en 2027 serían unas 350–400 películas.

## Plan de 2027: lo imprescindible (unas 130)

| Bloque | Pendientes | Notas |
|---|---|---|
| Kaijus de la Toho | unas 30 | **Decidido: todo Godzilla de la Toho**, de 1955 a Final Wars (2004), más Rodan, Mothra, Varan y Gargantuas. Hay que añadir los que faltan en la lista «Kaijus» y sacar lo que no es de la Toho: los King Kong, Gamera, Daimajin, The Host y el MonsterVerse. Ya vistas: Godzilla (1954), Minus One y Minus Zero. |
| Scorsese | 27 | Lista «Martin Scorsese» entera, con los documentales. |
| Kurosawa | 28 | Lista «Akira Kurosawa» entera. Ya vistas: Los siete samuráis y Ran. |
| Bergman, lo importante | unas 14 | Un verano con Mónica, Noche de circo, Sonrisas de una noche de verano, El rostro, El manantial de la doncella, Como en un espejo, Los comulgantes, El silencio, La hora del lobo, La vergüenza, Gritos y susurros, Secretos de un matrimonio, Fanny y Alexander y Saraband. Ya vistas: El séptimo sello, Fresas salvajes, Persona y Sonata de otoño. |
| Nouvelle vague, para empezar | unas 12 | Los 400 golpes, Al final de la escapada, Hiroshima mon amour, El año pasado en Marienbad, Jules y Jim, Vivir su vida, El desprecio, Banda aparte, Pierrot el loco, Disparen sobre el pianista, El bello Sergio y Mi noche con Maud. Ya vista: Cleo de 5 a 7. No hay lista; hay que crearla. |
| Expresionismo alemán | unas 11 | El gabinete del doctor Caligari, El Golem, Las tres luces, Dr. Mabuse, Los nibelungos, El último, Fausto, Metrópolis, Amanecer, La caja de Pandora y M. Ya vista: Nosferatu (1922). No hay lista; hay que crearla. |
| PTA, lo que queda | 5 | Hard Eight, Punch-Drunk Love, The Master, Inherent Vice y Licorice Pizza. |

Además, unas 6 al mes de «Clásicos y famosas» (quedan 108) y «Blockbusters 80s-90s» (quedan 102), sin obligación de acabarlas.

En total salen unas 17 al mes, la mitad del ritmo actual, así que queda sitio para estrenos.

Casi todo esto **falta en la biblioteca**: de Kurosawa 24 de 28, de Scorsese 22, y de Bergman, la nouvelle vague y el expresionismo casi todo. Hay que irlo pidiendo.

## Propuesta: «Mis objetivos» en CineLocal

Falta el visto bueno del usuario. No se ha programado nada.

1. **Una lista puede ser un objetivo.** En el editor de la lista se activa «Objetivo», con una fecha límite y, si se quiere, una cuota mensual.
   - El progreso sale de lo visto en CineLocal y en Letterboxd.
   - Lo visto antes de empezar sale como «ya vista» y no cuenta.
   - La lista lleva una barra «12 / 28» y un estado: «al día», «adelantado» o «te faltan N».
2. **Reto anual** opcional: N películas en el año, contando con el historial (`server/history.js`) y el diario de Letterboxd.
3. **Plan del mes:** reparte lo pendiente de los objetivos según la cuota de cada uno, en orden cronológico dentro de cada bloque y alternando bloques.
   - Sale como fila en Inicio («Tu plan de enero · 4 / 17») y en la página de objetivos.
   - Se puede reordenar o pasar una película al mes siguiente.
4. **Página `/objetivos`**, en el menú de usuario:
   - El reto anual y el plan del mes.
   - Una tarjeta por objetivo con su barra, como el mosaico de listas.
   - Los objetivos terminados, con su fecha.
5. **Wrapped de 2027:** una diapositiva con los objetivos cumplidos y lo cerca que quedaron los demás.

Por qué va en las listas y no como ajuste de la cuenta: los títulos ya viven en listas, así que no hay que duplicarlos. El editor y el orden ya están hechos (`src/main/lists.js` y `viewCollectionEdit` en `src/renderer/app.js`).

### Preguntas abiertas

- **Para quién:** si los objetivos son para todos los usuarios o solo para quien tenga el permiso social. La recomendación es para todos.
- **Watchlist:** si puede ser también un objetivo.
- **Alcance:** primero la web y el escritorio, y Android más adelante.

### Después de programarlo

Montar los objetivos de 2027 del usuario `danthalion` en el NAS:
- Kaijus de la Toho, completo.
- Scorsese y Kurosawa, completos.
- Bergman: las 14 importantes.
- Nouvelle vague: las 12.
- Expresionismo alemán: las 11.
- PTA: lo que queda.
- Clásicos y Blockbusters con 3 al mes cada una.

La Watchlist tiene ahora 7 títulos: The Iron Giant, La lista de Schindler, Casablanca, Infiltrados, The Wailing, Tarde de perros y No es país para viejos.
