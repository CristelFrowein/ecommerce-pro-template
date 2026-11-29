import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import process from "node:process"
import { deleteApp } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"

import createCheckout from "../api/create-checkout.js"
import maintenance from "../api/maintenance.js"
import orders from "../api/orders.js"
import { getAdminApp, getAdminDb } from "../server/firebaseAdmin.js"
import { inventoryLines, readProducts, writeInventory } from "../server/inventory.js"
import { sweepReservations } from "../server/reservations.js"
import { buildImportPreview, readProductExcel } from "../src/utils/productExcelImport.js"

const projectId = "demo-ecommerce-pro-entrega"
if (process.env.GCLOUD_PROJECT !== projectId ||
    process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099") {
  throw new Error("Ejecutá este script con Firebase emulators:exec y el proyecto demo-ecommerce-pro-entrega.")
}

process.env.FIREBASE_PROJECT_ID = projectId
process.env.APP_URL = "http://localhost:3000"
process.env.PAYMENT_MODE = "off"
process.env.CRON_SECRET = randomUUID()

const app = getAdminApp()
const db = getAdminDb()
const run = randomUUID()
const customer = { name: "Cliente de prueba", phone: "1100000000" }

async function request(handler, method, { body, url = "/", authorization } = {}) {
  const response = {
    code: 200,
    headers: {},
    status(code) { this.code = code; return this },
    setHeader(name, value) { this.headers[name] = value },
    json(value) { this.body = value; return this },
    end() { return this }
  }
  await handler({
    method, url, body,
    headers: { "content-type": "application/json", origin: process.env.APP_URL, authorization }
  }, response)
  return response
}

try {
  const buffer = await readFile(new URL("../examples/catalogo-demo.xlsx", import.meta.url))
  const rows = await readProductExcel({ arrayBuffer: async () => new Uint8Array(buffer).buffer })
  const category = { id: `hogar-${run}`, slug: `hogar-${run}`, name: "Hogar de prueba" }
  const preview = buildImportPreview(rows, [], [category], category.slug, {}, new Map())
  assert.equal(preview.length, 2)
  assert.ok(preview.every(row => row.status === "new" && row.product.active === false))

  const firstRef = db.collection("products").doc(`botella-${run}`)
  const secondRef = db.collection("products").doc(`taza-${run}`)
  await Promise.all([
    db.collection("categories").doc(category.id).set(category),
    firstRef.set({ ...preview[0].changes, active: true }),
    secondRef.set({ ...preview[1].changes, active: true })
  ])

  // Reserva concurrente de la única botella con las mismas operaciones de inventario del checkout.
  async function tryReserve(id) {
    const ref = db.collection("orders").doc(id)
    await db.runTransaction(async transaction => {
      const products = await readProducts(db, transaction, [firstRef.id])
      const lines = inventoryLines([{ productId: firstRef.id, quantity: 1 }], products)
      writeInventory(db, transaction, products, lines, -1, 1)
      transaction.set(ref, { reservation: { state: "held", expiresAtMs: Date.now() - 1000, counted: true, lines } })
    })
    return ref
  }
  const attempts = await Promise.allSettled([tryReserve(`a-${run}`), tryReserve(`b-${run}`)])
  const winner = attempts.find(attempt => attempt.status === "fulfilled")
  assert.equal(attempts.filter(attempt => attempt.status === "fulfilled").length, 1)
  assert.match(attempts.find(attempt => attempt.status === "rejected").reason.message, /Stock insuficiente/)
  assert.equal((await firstRef.get()).get("stock"), 0)

  const auth = { authorization: `Bearer ${process.env.CRON_SECRET}` }
  assert.equal((await request(maintenance, "GET")).code, 403)
  const sweeps = await Promise.all([request(maintenance, "GET", auth), request(maintenance, "GET", auth)])
  assert.ok(sweeps.every(response => response.code === 200))
  assert.equal(sweeps.reduce((total, response) => total + response.body.released, 0), 1)
  assert.equal((await firstRef.get()).get("stock"), 1)
  assert.equal((await winner.value.get()).get("reservation.state"), "released")

  const invalidRef = db.collection("orders").doc(`revisar-${run}`)
  const futureRef = db.collection("orders").doc(`vigente-${run}`)
  const expiredAt = Date.now() - 1000
  await Promise.all([
    invalidRef.set({ reservation: { state: "held", expiresAtMs: expiredAt, counted: true,
      lines: [{ productId: `inexistente-${run}`, variantId: null, quantity: 1 }] } }),
    futureRef.set({ reservation: { state: "held", expiresAtMs: Date.now() + 60_000,
      counted: true, lines: [{ productId: firstRef.id, variantId: null, quantity: 1 }] } })
  ])
  assert.deepEqual(await sweepReservations(db, 1, 2), { released: 0, review: 1, errors: 0 })
  assert.equal((await invalidRef.get()).get("paymentReviewRequired"), true)
  assert.equal((await futureRef.get()).get("reservation.state"), "held")

  const price = preview[1].product.price
  const checkout = await request(createCheckout, "POST", { body: {
    requestId: randomUUID(), items: [{ productId: secondRef.id, quantity: 1, price }],
    customer, paymentMethod: "whatsapp", deliveryMethod: "pickup", expectedTotal: price
  } })
  assert.equal(checkout.code, 200, JSON.stringify(checkout.body))
  const trackingUrl = `/api/orders?token=${checkout.body.trackingToken}`
  const tracking = await request(orders, "GET", { url: trackingUrl })
  assert.equal(tracking.body.fulfillment, "received")

  const email = `admin-${run}@example.com`
  const password = randomUUID()
  const account = await getAuth(app).createUser({ email, password })
  await getAuth(app).setCustomUserClaims(account.uid, { admin: true })
  const signIn = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-local", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  })
  assert.equal(signIn.status, 200)
  const { idToken } = await signIn.json()
  const advance = await request(orders, "POST", { authorization: `Bearer ${idToken}`,
    body: { id: checkout.body.orderId, action: "advance", previous: "received" } })
  assert.equal(advance.code, 200, JSON.stringify(advance.body))
  assert.equal((await request(orders, "GET", { url: trackingUrl })).body.fulfillment, "preparing")
  assert.equal((await secondRef.get()).get("stock"), 4)

  console.log("Tienda local verificada: Excel, stock concurrente, vencimiento, pedido por WhatsApp, admin y seguimiento.")
} finally {
  await deleteApp(app)
}
