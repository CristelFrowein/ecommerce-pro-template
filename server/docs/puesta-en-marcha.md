# Puesta en marcha de una tienda

## 1. Preparar la copia del template

Usá Node 22.12 o superior. Ejecutá `npm ci` en la raíz del proyecto y copiá
`.env.example` a `.env.local`. Completá los valores en el archivo local.

- **Diseño.** Ajustá los colores y la tipografía en `src/index.css`. Revisá el logo, el
  favicon y los textos según la marca. `src/config/storeConfig.js` consume las
  variables `VITE_STORE_*` y define los textos por defecto.
- **Datos.** Para cada entrega, usá un proyecto de Firebase separado del de la demo.
  Registrá una aplicación web y copiá sus valores `VITE_FIREBASE_*`. Habilitá Firestore
  y el método de acceso por correo y contraseña en Firebase Authentication.
- **Servidor.** Cargá `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` y
  `FIREBASE_PRIVATE_KEY` de la cuenta de servicio del mismo proyecto. Las variables con
  prefijo `VITE_` van al navegador. Guardá las credenciales del servidor y los
  secretos de Mercado Pago en variables sin ese prefijo.

Desde la raíz y con Firebase CLI autenticada, publicá las reglas y los índices en el
proyecto elegido. Esperá a que estén activos antes de probar el catálogo.

```bash
firebase deploy --only firestore:rules,firestore:indexes --project TU_PROYECTO
node --env-file=.env.local scripts/set-admin.mjs UID_DEL_ADMIN
node --env-file=.env.local scripts/check-firebase.mjs
npm run check:setup
```

Creá primero el usuario administrador en Firebase Auth y usá su UID en el segundo
comando. Si ya tenía una sesión abierta, cerrala y volvé a entrar para que se aplique el permiso.

## 2. Probar localmente

`npm run dev` sirve la interfaz. Para probar el checkout, el seguimiento y las
acciones del admin que usan `/api`, arrancá con `npx vercel dev`. En ese entorno,
`APP_URL` tiene que ser el origen que abrís en el navegador, por ejemplo
`http://localhost:3000`. Reiniciá el servidor cuando cambies las variables.

Para trabajar con Firebase sin tocar proyectos en la nube, podés iniciar los
emuladores de Auth y Firestore. Usá `demo-ecommerce` como ID del proyecto en Web y servidor,
`VITE_USE_FIREBASE_EMULATORS=true`, `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` y
`FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`. Para ese proyecto local podés usar
`VITE_FIREBASE_API_KEY=demo-local`, `VITE_FIREBASE_AUTH_DOMAIN=demo-ecommerce.firebaseapp.com`
y `VITE_FIREBASE_APP_ID=demo-local`. Usá ambos modos de pago en `off` para
probar pedidos por WhatsApp. El chequeo de configuración pide también un
`CRON_SECRET` local.

```bash
npx firebase-tools emulators:start --only auth,firestore --project demo-ecommerce
```

También podés verificar el Excel, el checkout por WhatsApp y las reservas
concurrentes en un proyecto local exclusivo para esta prueba. Frená antes cualquier
emulador que ya esté usando los puertos 8080 y 9099.

```bash
npx firebase-tools emulators:exec --only auth,firestore --project demo-ecommerce-pro-entrega "node scripts/verify-local-store.mjs"
```

## 3. Preparar Vercel y los pagos

1. Creá el proyecto en Vercel con el preset de Vite. Cargá las variables de
   producción para esa tienda y definí `APP_URL` como el dominio HTTPS que usará
   el público, sin barra al final.
2. Elegí el modo `off`, `test` o `live` y usá el mismo valor en
   `PAYMENT_MODE` y `VITE_PAYMENT_MODE`. En `off` queda el flujo por WhatsApp.
   Para Mercado Pago cargá `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET`. Cuando uses
   cuentas ficticias con la modalidad de prueba que verifica comprador y vendedor,
   cargá también `MP_TEST_BUYER_ID` y `MP_TEST_SELLER_ID`.
3. En Mercado Pago, configurá la notificación de pagos del Checkout Pro a
   `https://TU_DOMINIO/api/mp-webhook`. En la URL de prueba, verificá aprobación,
   rechazo y pago pendiente antes de activar `live`.
4. Cargá `CRON_SECRET` en Vercel y elegí el perfil de mantenimiento en la copia
   que vas a desplegar. El **perfil cliente** requiere Vercel Pro o Enterprise.

```bash
npm run configure:maintenance -- cliente
```

Este comando ajusta `vercel.json`. Confirmá el cambio en la rama que vas a
desplegar. El perfil cliente ejecuta el mantenimiento cada cinco minutos. El
perfil `demo` conserva la programación diaria para Vercel Hobby.
El vencimiento de una reserva empieza a los 25 minutos desde el inicio del
checkout. La liberación efectiva depende de la siguiente ejecución del
mantenimiento o de un flujo que revise esa reserva. Si la programación está
activa y funciona normalmente, el perfil cliente la revisa dentro de los
siguientes cinco minutos.

En [Cron Jobs de Vercel](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)
podés chequear la disponibilidad del intervalo según el plan.

## 4. Validar la entrega

- Creá una categoría y usá [catalogo-demo.xlsx](../examples/catalogo-demo.xlsx).
  Las dos filas empiezan inactivas. En la vista previa agregá un color y stock
  por variante a un producto. Publicá uno solo en el entorno de prueba y verificá
  catálogo, ficha y carrito.
- Probá retiro y envío, un cupón y el total del carrito. Registrá un pedido por
  WhatsApp y comprobá que podés abrir el seguimiento y actualizar la entrega.
- Con Mercado Pago en modo prueba, probá un checkout abandonado y confirmá que
  el stock vuelve al vencer. Verificá también aprobado, rechazado y pendiente.
  Si un pago se aprueba después de liberar el stock, revisá el pedido en el admin
  antes de prepararlo.
- Corré `npm test`, `npm run lint` y `npm run build`. Verificá el dominio,
  la entrada al admin y el recorrido de compra desde el celular antes de entregar.

La demo usa imágenes por URL. En una entrega que incluya carga directa de fotos,
configurá el servicio de almacenamiento del cliente y verificá la subida desde el admin.
