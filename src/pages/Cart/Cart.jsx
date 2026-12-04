import { getProduct } from "../../services/productService"
import { useRef, useState } from "react"
import { Link } from "react-router-dom"
import {
  FiArrowLeft, FiArrowRight, FiCheck, FiImage,
  FiMinus, FiPlus, FiShoppingBag, FiTrash2
} from "react-icons/fi"
import { toast } from "react-toastify"

import { storeConfig } from "../../config/storeConfig"
import { useCart } from "../../hooks/useCart"

import CheckoutForm from "../../components/CheckoutForm/CheckoutForm"

import {
  startCheckout
} from "../../services/paymentService"

import {
  formatMoney,
  getSelections,
  getStock
} from "../../utils/cartUtils"

import "./Cart.css"

function CartThumbnail({ image }) {
  const [failed, setFailed] = useState(false)

  return (
    <div className="cart-thumbnail" aria-hidden="true">
      {image && !failed ? (
        <img src={image} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <FiImage />
      )}
    </div>
  )
}

function Cart() {
  const {
    cart,
    removeFromCart,
    clearCart,
    cartTotal,
    updateQuantity,
    refreshProducts
  } = useCart()

  const [showCheckout, setShowCheckout] = useState(false)
  const [checkingCart, setCheckingCart] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmation, setConfirmation] = useState(null)

  const submittingRef = useRef(false)
  const cartBusy = checkingCart || submitting
  const hasProducts = cart.length > 0
  const unitCount = cart.reduce((total, item) => total + item.quantity, 0)

  async function openCheckout() {
    if (submittingRef.current || !cart.length) return
    submittingRef.current = true
    setCheckingCart(true)

    try {
      const ids = [...new Set(cart.map(item => item.productId))]
      const products = (await Promise.all(ids.map(getProduct))).filter(Boolean)
      const updatedCart = refreshProducts(products)
      const changed = updatedCart.length !== cart.length || updatedCart.some((item, index) =>
        item.cartItemId !== cart[index].cartItemId ||
        item.price !== cart[index].price ||
        item.quantity !== cart[index].quantity
      )

      if (changed) {
        toast.info(updatedCart.length
          ? "Actualizamos los precios o las cantidades disponibles. Revisá el carrito antes de continuar."
          : "Los productos del carrito ya no están disponibles.")
        return
      }

      setShowCheckout(true)
    } catch {
      toast.error("No pudimos verificar el carrito. Intentá nuevamente.")
    } finally {
      submittingRef.current = false
      setCheckingCart(false)
    }
  }

  function changeQuantity(item, quantity) {
    const result = updateQuantity(
      item.cartItemId,
      quantity
    )

    if (!result.ok) {
      toast.warning(result.message)
    }
  }

  async function handleConfirmOrder(formData) {
    if (
      submittingRef.current ||
      cart.length === 0
    ) {
      return
    }

    const customer = {
      name: formData.name.trim(),
      phone: formData.phone.trim(),
      address: formData.address.trim()
    }

    if (!customer.name || !customer.phone) {
      toast.warning("Completá nombre y teléfono.")
      return
    }

    submittingRef.current = true
    setSubmitting(true)

    let redirecting = false

    try {
      const notes = formData.notes.trim()

      if (formData.paymentMethod === "whatsapp" && !/^\d{8,15}$/.test(storeConfig.whatsapp)) {
        throw new Error("El comercio todavía no configuró su número de WhatsApp.")
      }
      const result = await startCheckout({
        cart, customer, notes, paymentMethod: formData.paymentMethod,
        deliveryMethod: formData.deliveryMethod, postalCode: formData.postalCode,
        coupon: formData.coupon, expectedTotal: formData.expectedTotal
      })
      if (formData.paymentMethod === "mercadopago") {
        redirecting = true
        window.location.assign(result.redirectUrl)
        return
      }
      const { items, orderId, total, delivery, discount, trackingToken } = result
      const trackingUrl = `/pedido/${trackingToken}`

      const lines = [
        "Hola! Quiero coordinar este pedido:",
        `Pedido: ${orderId}`,
        ""
      ]

      for (const item of items) {
        lines.push(
          `• ${item.name} x${item.quantity} - ${formatMoney(
            item.price * item.quantity
          )}`
        )

        for (
          const [name, value] of Object.entries(
            item.selectedAttributes
          )
        ) {
          lines.push(`  ${name}: ${value}`)
        }
      }

      lines.push(
        "",
        `Entrega: ${delivery.label} · ${formatMoney(delivery.cost)}`,
        ...(discount ? [`Descuento: ${formatMoney(discount)}`] : []),
        `Total: ${formatMoney(total)}`,
        `Seguimiento: ${window.location.origin}${trackingUrl}`,
        "",
        `Nombre: ${customer.name}`,
        `Teléfono: ${customer.phone}`,
        `Dirección: ${customer.address || "-"}`,
        `Notas: ${notes || "-"}`
      )

      const whatsappUrl =
        `https://wa.me/${storeConfig.whatsapp}` +
        `?text=${encodeURIComponent(
          lines.join("\n")
        )}`

      setConfirmation({
        id: orderId,
        trackingUrl,
        total,
        whatsappUrl
      })

      clearCart()
      setShowCheckout(false)

      window.open(
        whatsappUrl,
        "_blank",
        "noopener,noreferrer"
      )
    } catch (error) {
      redirecting = false

      console.error(
        "Error al registrar pedido:",
        error
      )

      toast.error(
        error.message ||
          "No pudimos registrar el pedido. Intentá nuevamente."
      )
    } finally {
      if (!redirecting) {
        submittingRef.current = false
        setSubmitting(false)
      }
    }
  }

  return (
    <div className="cart-page container">
      {hasProducts && (
        <header className="cart-header">
          <div className="cart-heading">
            <span className="cart-heading-icon" aria-hidden="true">
              <FiShoppingBag />
            </span>

            <div>
              <h1>Tu carrito</h1>
              <p>{unitCount} {unitCount === 1 ? "producto" : "productos"}</p>
            </div>
          </div>

          <Link to="/" className="cart-continue">
            <FiArrowLeft aria-hidden="true" />
            Seguir comprando
          </Link>
        </header>
      )}

      {confirmation && (
        <section className="cart-confirmation" role="status">
          <span className="cart-heading-icon" aria-hidden="true"><FiCheck /></span>
          {hasProducts ? <h2>¡Pedido registrado!</h2> : <h1>¡Pedido registrado!</h1>}

          <dl className="cart-confirmation-details">
            <div>
              <dt>Número de pedido</dt>
              <dd>{confirmation.id}</dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>{formatMoney(confirmation.total)}</dd>
            </div>
          </dl>

          <p>Si WhatsApp no se abrió, podés abrirlo para coordinar el pedido.</p>

          <div className="cart-confirmation-actions">
            <a
              href={confirmation.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="cart-primary"
            >
              Abrir pedido en WhatsApp
            </a>
            <Link className="cart-secondary" to={confirmation.trackingUrl}>
              Ver seguimiento del pedido
              <FiArrowRight aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      {!hasProducts && !confirmation && (
        <section className="cart-empty" aria-labelledby="cart-empty-title">
          <div className="cart-empty-icon" aria-hidden="true">
            <FiShoppingBag />
          </div>

          <h1 id="cart-empty-title">Tu carrito está vacío</h1>
          <p>Explorá el catálogo y agregá los productos que quieras comprar.</p>

          <div className="cart-empty-actions">
            <Link to="/" className="cart-primary">
              Explorar productos
              <FiArrowRight aria-hidden="true" />
            </Link>
            <Link to="/favoritos" className="cart-secondary">Ver favoritos</Link>
          </div>
        </section>
      )}

      {hasProducts && (
        <div className="cart-columns">
          <section className="cart-lines" aria-labelledby="cart-lines-title">
            <div className="cart-lines-header">
              <h2 id="cart-lines-title">Productos</h2>
              <button
                type="button"
                className="clear-cart"
                disabled={cartBusy}
                onClick={clearCart}
              >
                <FiTrash2 aria-hidden="true" />
                Vaciar carrito
              </button>
            </div>

            <ul className="cart-list">
              {cart.map(item => {
                const productQuantity = cart
                  .filter(
                    product =>
                      product.productId === item.productId && (!item.variants?.length || product.cartItemId === item.cartItemId)
                  )
                  .reduce((sum, product) => sum + product.quantity, 0)

                const reachedStock =
                  productQuantity >= getStock(item, item.selectedAttributes)
                const selections = Object.entries(getSelections(item.selectedAttributes))

                return (
                  <li key={item.cartItemId} className="cart-item">
                    <CartThumbnail key={item.image} image={item.image} />

                    <div className="cart-info">
                      <h3>{item.name}</h3>

                      {selections.length > 0 && (
                        <dl className="cart-options">
                          {selections.map(([name, value]) => (
                            <div key={name}>
                              <dt>{name}</dt>
                              <dd>{value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}

                      <p className="cart-price">{formatMoney(item.price)} por unidad</p>
                    </div>

                    <div className="cart-item-pricing">
                      <div
                        className="cart-quantity"
                        role="group"
                        aria-label={`Cantidad de ${item.name}`}
                      >
                        <button
                          type="button"
                          aria-label={`Reducir cantidad de ${item.name}`}
                          disabled={cartBusy}
                          onClick={() => changeQuantity(item, item.quantity - 1)}
                        >
                          <FiMinus aria-hidden="true" />
                        </button>

                        <span aria-live="polite">{item.quantity}</span>

                        <button
                          type="button"
                          aria-label={`Aumentar cantidad de ${item.name}`}
                          disabled={cartBusy || reachedStock}
                          title={reachedStock ? "Stock máximo alcanzado" : "Sumar unidad"}
                          onClick={() => changeQuantity(item, item.quantity + 1)}
                        >
                          <FiPlus aria-hidden="true" />
                        </button>
                      </div>

                      <div className="cart-subtotal">
                        <span>Subtotal</span>
                        <strong>{formatMoney(item.price * item.quantity)}</strong>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="remove-item"
                      aria-label={`Quitar ${item.name} del carrito`}
                      disabled={cartBusy}
                      onClick={() => removeFromCart(item.cartItemId)}
                    >
                      <FiTrash2 aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="cart-summary" aria-labelledby="cart-summary-title">
            <h2 id="cart-summary-title">Resumen de compra</h2>

            <dl className="cart-totals">
              <div>
                <dt>{unitCount === 1 ? "Producto" : "Productos"}</dt>
                <dd>{unitCount}</dd>
              </div>
              <div className="cart-total">
                <dt>Subtotal</dt>
                <dd aria-live="polite">{formatMoney(cartTotal)}</dd>
              </div>
            </dl>

            <p>El envío y los descuentos se calculan al finalizar la compra.</p>

            <button
              type="button"
              className="cart-primary"
              disabled={cartBusy}
              onClick={openCheckout}
            >
              {checkingCart ? "Verificando carrito…" : "Finalizar compra"}
              {!checkingCart && <FiArrowRight aria-hidden="true" />}
            </button>
          </section>
        </div>
      )}

      {showCheckout && (
        <CheckoutForm
          cart={cart}
          total={cartTotal}
          submitting={submitting}
          onClose={() => {
            if (!submittingRef.current) {
              setShowCheckout(false)
            }
          }}
          onConfirm={handleConfirmOrder}
        />
      )}
    </div>
  )
}

export default Cart
