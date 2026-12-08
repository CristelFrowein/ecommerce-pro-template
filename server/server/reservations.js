import { FieldValue } from "firebase-admin/firestore"
import { readProducts, writeInventory } from "./inventory.js"

export async function releaseReservation(db, orderRef, reason) {
  return db.runTransaction(async transaction => {
    const order = (await transaction.get(orderRef)).data()
    const reservation = order?.reservation
    if (reservation?.state !== "held") return null
    if (reason === "expired" && reservation.expiresAtMs > Date.now()) return null
    const products = await readProducts(db, transaction, reservation.lines.map(line => line.productId))
    let state = "released"
    try { writeInventory(db, transaction, products, reservation.lines, 1, reservation.counted ? -1 : 0) }
    catch { state = "review" }
    transaction.update(orderRef, {
      reservation: { ...reservation, state }, checkoutState: reason,
      ...(state === "review" || ["pending", "in_process", "authorized"].includes(order.paymentStatus) &&
        order.paymentVerified === true ? { paymentReviewRequired: true } : {}),
      updatedAt: FieldValue.serverTimestamp()
    })
    return state
  })
}

export async function sweepReservations(db, size = 20, maxBatches = 1) {
  const expired = db.collection("orders")
    .where("reservation.state", "==", "held")
    .where("reservation.expiresAtMs", "<=", Date.now())
    .orderBy("reservation.expiresAtMs")
    .limit(size)
  const summary = { released: 0, review: 0, errors: 0 }
  let cursor

  for (let batch = 0; batch < maxBatches; batch += 1) {
    const page = await (cursor ? expired.startAfter(cursor) : expired).get()

    // Limita la cantidad de transacciones simultáneas sobre un mismo catálogo.
    for (let start = 0; start < page.docs.length; start += 5) {
      const outcomes = await Promise.allSettled(page.docs.slice(start, start + 5)
        .map(order => releaseReservation(db, order.ref, "expired")))
      for (const outcome of outcomes) {
        if (outcome.status === "rejected") summary.errors += 1
        else if (outcome.value === "released") summary.released += 1
        else if (outcome.value === "review") summary.review += 1
      }
    }

    if (page.size < size) break
    cursor = page.docs.at(-1)
  }
  return summary
}
