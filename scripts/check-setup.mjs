import process from "node:process"
import { loadEnv } from "vite"
import { missingFirebaseWebVariables } from "../src/config/firebaseWebEnvironment.js"

const mode = process.argv[2] || "development"
if (!["development", "production"].includes(mode)) {
  console.error("Uso: npm run check:setup -- [development|production]")
  process.exit(1)
}

const env = loadEnv(mode, process.cwd(), "")
const value = key => env[key]?.trim()
const errors = missingFirebaseWebVariables(env).map(key => `Falta ${key}.`)
const requireVariables = keys => {
  for (const key of keys) {
    if (!value(key)) errors.push(`Falta ${key}.`)
  }
}
const webEmulator = env.VITE_USE_FIREBASE_EMULATORS === "true"
const firestoreEmulator = Boolean(value("FIRESTORE_EMULATOR_HOST"))
const authEmulator = Boolean(value("FIREBASE_AUTH_EMULATOR_HOST"))

requireVariables(["FIREBASE_PROJECT_ID", "APP_URL", "CRON_SECRET"])
if (!firestoreEmulator) requireVariables(["FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY"])

if (value("VITE_FIREBASE_PROJECT_ID") && value("FIREBASE_PROJECT_ID") &&
    value("VITE_FIREBASE_PROJECT_ID") !== value("FIREBASE_PROJECT_ID")) {
  errors.push("Firebase Web y el servidor deben apuntar al mismo proyecto.")
}
if (webEmulator !== firestoreEmulator || webEmulator !== authEmulator) {
  errors.push("Configurá los emuladores de Firebase Web, Firestore y Auth juntos.")
}
if (mode === "production" && (webEmulator || firestoreEmulator || authEmulator)) {
  errors.push("Usá los emuladores solo en desarrollo.")
}

if (value("APP_URL")) {
  const url = URL.parse(value("APP_URL"))
  const local = mode === "development" && url?.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(url.hostname)
  if (!url || (url.protocol !== "https:" && !local) || url.origin !== value("APP_URL")) {
    errors.push("APP_URL debe contener el origen exacto, incluido el puerto local si corresponde, sin ruta ni barra final.")
  }
}

const payment = value("PAYMENT_MODE") || "off"
const webPayment = value("VITE_PAYMENT_MODE") || "off"
if (!["off", "test", "live"].includes(payment) || payment !== webPayment) {
  errors.push("PAYMENT_MODE y VITE_PAYMENT_MODE deben coincidir y ser off, test o live.")
}
if (payment === "test" || payment === "live") requireVariables(["MP_ACCESS_TOKEN", "MP_WEBHOOK_SECRET"])

if (errors.length) {
  for (const error of errors) console.error(error)
  process.exitCode = 1
} else {
  console.log(`Configuración completa para ${mode}. Los valores no se imprimieron.`)
}
