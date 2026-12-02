# Christmas Figures Game

Juego web navideño modular en español. Sirve los archivos por HTTP para cargar los módulos de JavaScript (por ejemplo, `python -m http.server 8000`) y abre `http://localhost:8000`.

## Estructura del proyecto

- `index.html`, `username.html`, `game.html`, `inventory.html`, `shop.html`, `profile.html`, `agg.html`, `friends.html`, `gift.html`, `chat.html` y `pvp.html`: bienvenida, autenticación, partida, colección, tienda y funciones sociales.
- `scripts/account/`: validación y formulario de acceso.
- `scripts/ai/`: asistente local de consejos, sin enviar datos a servicios externos.
- `scripts/core/`: configuración, almacenamiento local, navegación y jugador.
- `scripts/data/`: catálogo de personajes, rarezas y recompensas.
- `scripts/data/shop.js`: catálogo de cosméticos, pociones y escudos de la tienda.
- `scripts/firebase/`: autenticación, acceso cliente a Firestore y diagnósticos.
- `scripts/game/`: controlador, reglas locales, ciclo, objetos y controles de la partida.
- `scripts/leaderboard/`: consulta y orden de la clasificación.
- `scripts/pages/` y `scripts/ui/`: puntos de entrada y componentes de interfaz.
- `scripts/pages/main.js` carga de forma dinámica solo el módulo de la página actual; las imágenes de personajes del inventario usan carga diferida del navegador.
- `scripts/ui/social-view.js`: tarjetas seguras de perfiles y amistades; `profile.js`, `agg.js` y `friends.js` gestionan las tres páginas sociales.
- `scripts/firebase/social-live.js`: solicitudes sociales, regalos pendientes, chat, presencia y retos PvP en tiempo real.
- `scripts/ui/gift.js`, `chat.js` y `pvp.js`: interfaces de regalos, chat y duelos.
- `styles/`: hojas de estilo compartidas y específicas de cada página.
- `styles/cosmetics.css`: temas visuales desbloqueables.
- `assets/characters`, `assets/items`, `assets/ui`, `assets/decoration`: imágenes separadas por tipo.

## Firebase y cuentas

La aplicación inicia sesión con correo y contraseña. En Firebase activa **Authentication → Email/Password** y **Cloud Firestore**. En **Authentication → Settings → Authorized domains**, añade el dominio donde publicas el juego (incluido `localhost` para desarrollo). La configuración web se encuentra en `FIREBASE_CONFIG`, al inicio de `scripts/firebase/firebase.js`.

Publica `firestore.rules` y los índices de `firestore.indexes.json` desde Firebase Console o con `firebase deploy --only firestore:rules,firestore:indexes --project christmas-figures-game`. El progreso privado se guarda en `players/{uid}` y los datos de inspección/leaderboard en `publicProfiles/{uid}`. El progreso anterior asociado al mismo propietario se migra al iniciar sesión. La clasificación global se actualiza en tiempo real.

Los perfiles muestran el nombre, UID, descripción y estadísticas del juego; no publican correo ni permiten subir una foto. La búsqueda usa `searchName`. Al volver a entrar al juego, cada jugador existente crea o actualiza su ficha pública; hasta entonces no aparecerá en el directorio ni en la clasificación pública. Las solicitudes se guardan en `friendships/{uidA__uidB}` y requieren aceptación. Cada jugador solo puede editar sus documentos `players/{uid}` y `publicProfiles/{uid}`; las reglas enlazan la información pública con su perfil privado y limitan cada solicitud a sus dos participantes. Despliega las reglas antes de habilitar estas páginas.

El juego ya no usa Firebase Cloud Functions ni requiere desplegarlas. La lógica de aparición, recompensas, rondas y compras se ejecuta en el navegador; las compras usan transacciones de Firestore para evitar conflictos y validar saldo en el flujo normal. **Esto no protege la economía ni valida puntuaciones de forma autoritativa:** los jugadores pueden modificar su propio progreso desde el navegador o mediante solicitudes directas a Firestore. Las reglas no permiten que un usuario escriba el perfil de otra cuenta, pero no pueden demostrar que sus puntos se ganaron jugando ni que sus compras sean legítimas. Para una economía resistente a trampas se necesita lógica en un servidor de confianza. Firestore también tiene cuotas gratuitas y límites de uso; consulta Firebase antes de publicar para evitar excederlos.

### Regalos, chat y PvP

- Las solicitudes de amistad se escuchan en tiempo real mientras el jugador está en el juego. Si está desconectado, la solicitud permanece guardada y aparece al abrir **Amigos**.
- Los regalos de monedas, estrellas y figuras se envían a la bandeja del destinatario. El remitente reserva/descuenta su regalo al enviarlo; el destinatario debe aceptarlo para sumarlo a su cuenta. Si lo rechaza, el remitente puede recuperarlo. Si una figura ya no cabe o se duplicó mientras estaba pendiente, se convierte en 100 monedas. Se mantiene la regla de que cada jugador solo escribe su propio perfil.
- El chat solo funciona entre amigos aceptados. La conversación muestra hasta 50 mensajes recientes; la presencia se actualiza aproximadamente cada 60 segundos y se considera desconectada tras 2 minutos sin actividad. El indicador de escritura expira automáticamente.
- Los retos PvP son partidas simultáneas de 60 segundos. Cada jugador elige y bloquea su propia apuesta; el ganador recibe el pozo y, en empate, cada jugador recupera su apuesta. Si una figura del pozo ya no cabe o se duplicó, se convierte en 100 monedas. Si alguien abandona una partida bloqueada, el reto permite cancelar y recuperar las apuestas tras el tiempo de espera.
- El chat, presencia, notificaciones, regalos y partidas usan Firestore listeners limitados para controlar lecturas. Aun así, cada mensaje, cambio de presencia y actualización de puntuación consume lecturas/escrituras según las cuotas de Firebase.
- Si Firestore muestra `permission-denied` en chat, publica el archivo completo `firestore.rules` actualizado y confirma que la amistad tenga `status: "accepted"`. Para notificaciones PvP, publica también `firestore.indexes.json`; los cambios locales no se aplican automáticamente a Firebase.
- **El PvP y los regalos siguen siendo cliente-only por decisión del proyecto:** el navegador puede falsificar el resultado y el saldo propio. No apuestes bienes importantes ni consideres estos saldos resistentes a trampas.

El botón **Eliminar cuenta** pide confirmar de nuevo la contraseña, borra los documentos propios del juego y luego elimina el usuario de Firebase Authentication. La eliminación entre Firestore y Authentication no puede ser atómica desde el navegador: si Firestore se borra y después falla Authentication, la interfaz lo indica y permite volver a intentar eliminar la cuenta. No pongas contraseñas ni claves de servicio en los HTML o scripts: el código del navegador siempre puede inspeccionarse.

Si ya habías desplegado Cloud Functions, quitarlas de este proyecto local no las borra del proyecto Firebase. Elimínalas desde Firebase Console → Functions para que no queden recursos desplegados.

Los campos de región antiguos se ignoran y se eliminan del perfil al volver a iniciar sesión; el progreso se conserva. Las cantidades se almacenan como cadenas enteras exactas y se muestran con los sufijos K, M, B, T, Qa, Qi, Sx, Sp, Oc, No y Dc.

### Roles y seguridad

Los roles son custom claims de Firebase Authentication: `player`, `support`, `moderator`, `security` y `admin`. Las cuentas que ya tengan claims conservan sus permisos para las bandejas de soporte/reportes y auditoría. La aplicación ya no asigna ni cambia roles: esa operación requiere un entorno de confianza con Firebase Admin SDK y no debe hacerse desde el navegador. En esta versión cliente-only no se agregan roles privilegiados nuevos, porque no se podrían asignar de forma segura. Los roles tampoco validan puntuaciones; las reglas limitan los datos de soporte y reportes a sus dueños y a los roles correspondientes.

El asistente de juego es una ayuda local basada en el estado de la partida; no es un modelo generativo, no llama a una API externa y no modifica las reglas ni las recompensas.

La clasificación solo muestra perfiles con más de 100 estrellas.

## Reglas de juego

- Los regalos normales pueden revelar figuras comunes (56%), raras (25%), épicas (12%), legendarias (4%), secretas (1%) o divinas (2%).
- El Muñeco de nieve es Secreto; Santa Claus es Divino. Nutcracker y Mrs. Claus son Legendarios.
- Los regalos nevados conservan su selección especial entre figuras épicas y legendarias.
- El regalo nevado aparece con un 5% de probabilidad; la estrella de diamante es poco frecuente y suma 300 monedas.
- El Grinch y el elfo quitan vida y no se añaden a la colección.
- Al perder toda la vida comienza otra ronda, pero se conservan estrellas, monedas y figuras. Desde la ronda 6 los objetos caen progresivamente más rápido.
- La tienda permite comprar temas visuales, recuperar vida y adquirir escudos; cada escudo bloquea un golpe y el jugador puede guardar hasta cinco.
- En teclado: **P** pausa, **M** abre el menú y **S** activa o silencia sonidos.
