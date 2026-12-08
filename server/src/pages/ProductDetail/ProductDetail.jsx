import { findVariant, offerInfo, selectionKey } from "../../utils/commerce"
import { useEffect, useRef, useState } from "react"
import { Link, useParams } from "react-router-dom"
import { FiHeart, FiMaximize2, FiShare2, FiShoppingBag } from "react-icons/fi"

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where
} from "firebase/firestore"

import { toast } from "react-toastify"

import { db } from "../../services/firebase"
import { useCart } from "../../hooks/useCart"
import { useFavorites } from "../../hooks/useFavorites"
import { recordProductView } from "../../hooks/useRecentlyViewed"

import PageLoader from "../../components/PageLoader/PageLoader"
import ProductImageModal from "../../components/ProductImageModal/ProductImageModal"
import RelatedProducts from "./RelatedProducts"

import {
  formatMoney,
  getSelectableAttributes,
  getStock,
  validateSelections
} from "../../utils/cartUtils"

import "./ProductDetail.css"
import "./ProductPurchase.css"

// ==============================
// IMAGEN CON REEMPLAZO
// ==============================

function GalleryImage({
  src,
  alt,
  variant = "main",
  onOpen
}) {
  const [failed, setFailed] = useState(false)
  const thumbnail = variant === "thumbnail"

  if (!src || failed) {
    return (
      <span
        role="img"
        aria-label={`Imagen no disponible de ${alt}`}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: thumbnail ? 0 : 12,
          width: "100%",
          height: "100%",
          minHeight: thumbnail ? 0 : 160,
          padding: thumbnail ? 4 : 24,
          boxSizing: "border-box",
          borderRadius: thumbnail ? 4 : 12,
          background: "var(--color-bg)",
          color: "var(--color-text-light)",
          textAlign: "center"
        }}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          style={{
            display: "block",
            flexShrink: 0,
            width: thumbnail ? 24 : 48,
            height: thumbnail ? 24 : 48
          }}
        >
          <rect
            x="3"
            y="3"
            width="18"
            height="18"
            rx="3"
          />
          <circle cx="8" cy="8" r="1.5" />
          <path d="m3 16 5-5 5 5 3-3 5 5" />
        </svg>

        {!thumbnail && (
          <span style={{ fontSize: 14, lineHeight: 1.5 }}>
            Imagen no disponible
          </span>
        )}
      </span>
    )
  }

  const image = (
    <img
      src={src}
      alt={alt}
      className={thumbnail ? undefined : "product-gallery-main-image"}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
    />
  )

  if (!onOpen) return image

  return (
    <button
      type="button"
      className="product-gallery-trigger"
      aria-label={`Ampliar imagen de ${alt}`}
      onClick={onOpen}
    >
      {image}
      <span className="product-gallery-zoom" aria-hidden="true">
        <FiMaximize2 />
      </span>
    </button>
  )
}

// ==============================
// HELPERS
// ==============================

function getImages(product) {
  const images = Array.isArray(product?.images)
    ? product.images
        .filter(
          image =>
            typeof image === "string" &&
            image.trim()
        )
        .map(image => image.trim())
    : []

  if (images.length > 0) return images

  return typeof product?.image === "string" &&
    product.image.trim()
    ? [product.image.trim()]
    : []
}

function getDescription(description) {
  if (Array.isArray(description)) {
    return description
      .map(String)
      .map(text => text.trim())
      .filter(Boolean)
  }

  if (typeof description !== "string") return []

  const text = description.trim()
  if (!text) return []

  try {
    const parsed = JSON.parse(text)

    if (Array.isArray(parsed)) {
      return parsed
        .map(String)
        .map(item => item.trim())
        .filter(Boolean)
    }
  } catch {
    // La descripción también puede ser texto normal.
  }

  return text
    .split(/\.(?=\s|$)/)
    .map(item => item.trim())
    .filter(Boolean)
}

function getOptions(attribute) {
  if (!Array.isArray(attribute?.options)) return []

  return [
    ...new Set(
      attribute.options.filter(
        option =>
          typeof option === "string" &&
          option.trim()
      )
    )
  ]
}

function getQuantityError(next, current, total, available) {
  if (!Number.isSafeInteger(next) || next < 0) {
    return "Ingresá una cantidad válida."
  }

  if (
    next > current &&
    total - current + next > available
  ) {
    return "Stock insuficiente."
  }

  return ""
}

// ==============================
// CONTROL DE CANTIDAD
// ==============================

function QuantityControl({
  value,
  onChange,
  available,
  total,
  label
}) {
  const remaining = Math.max(0, available - total)

  return (
    <div
      className="purchase-quantity-control"
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        aria-label={`Reducir ${label}`}
        disabled={value <= 0}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>

      <input
        type="number"
        inputMode="numeric"
        min="0"
        max={value + remaining}
        step="1"
        value={value}
        aria-label={label}
        onChange={event =>
          onChange(Number(event.target.value))
        }
      />

      <button
        type="button"
        aria-label={`Aumentar ${label}`}
        disabled={remaining <= 0}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  )
}

// ==============================
// DETALLE
// ==============================

function ProductDetail() {
  const { id } = useParams()

  return <ProductDetailContent key={id} id={id} />
}

function ProductDetailContent({ id }) {
  const { cart, addItemsToCart } = useCart()
  const { isFavorite, toggleFavorite } = useFavorites()

  const [product, setProduct] = useState(null)
  const [related, setRelated] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const [selectedImage, setSelectedImage] = useState(0)
  const [openModal, setOpenModal] = useState(false)

  const [rows, setRows] = useState([
    {
      id: 0,
      quantity: 0,
      selectedAttributes: {}
    }
  ])

  const nextRowId = useRef(1)

  // CARGA DEL PRODUCTO

  useEffect(() => {
    let cancelled = false

    async function loadProduct() {
      try {
        const snapshot = await getDoc(
          doc(db, "products", id)
        )

        if (cancelled) return

        if (
          !snapshot.exists() ||
          snapshot.data().active === false
        ) {
          return
        }

        const data = {
          ...snapshot.data(),
          id: snapshot.id
        }

        const hasOptions =
          getSelectableAttributes(data).length > 0

        setProduct(data)
        recordProductView(data.id)

        setRows([
          {
            id: 0,
            quantity:
              !hasOptions && getStock(data) > 0 ? 1 : 0,
            selectedAttributes: {}
          }
        ])

        if (data.category) {
          try {
            const relatedQuery = query(
              collection(db, "products"),
              where("active", "==", true),
              where("category", "==", data.category),
              limit(12)
            )

            const relatedSnapshot = await getDocs(
              relatedQuery
            )

            if (!cancelled) {
              setRelated(
                relatedSnapshot.docs
                  .map(document => ({
                    ...document.data(),
                    id: document.id
                  }))
                  .filter(
                    item =>
                      item.id !== data.id &&
                      item.active !== false
                  )
                  .slice(0, 4)
              )
            }
          } catch (relatedError) {
            console.error(
              "No se pudieron cargar los relacionados:",
              relatedError
            )
          }
        }
      } catch (loadError) {
        console.error(
          "Error al cargar producto:",
          loadError
        )

        if (!cancelled) {
          setError(
            "No pudimos cargar el producto. Intentá nuevamente."
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadProduct()

    return () => {
      cancelled = true
    }
  }, [id])

  useEffect(() => {
    if (!product?.name) return
    const storedTitle = document.title
    const description = document.querySelector('meta[name="description"]')
    const storedDescription = description?.content
    const store = import.meta.env.VITE_STORE_NAME || "Demo Store"
    document.title = `${product.name} | ${store}`
    if (description) description.content = String(product.description || `Conocé ${product.name} en ${store}.`).slice(0, 190)
    return () => {
      document.title = storedTitle.startsWith(`${product.name} |`) ? `${store} | Tienda online` : storedTitle
      if (description) description.content = import.meta.env.VITE_STORE_DESCRIPTION || storedDescription || ""
    }
  }, [product])

  // El modal administra su propio teclado y bloqueo de fondo.
  const selection = rows.find(row => findVariant(product, row.selectedAttributes))?.selectedAttributes
  const variantImage = selection && findVariant(product, selection)?.image
  const images = [...new Set([...(variantImage ? [variantImage] : []), ...getImages(product)])]
  const offer = offerInfo(product)

  // OPCIONES, CANTIDADES Y STOCK

  const selectableAttributes =
    getSelectableAttributes(product)

  const alreadyInCart = cart
    .filter(
      item =>
        (item.productId || item.id) === product?.id
    )
    .reduce(
      (total, item) => total + item.quantity,
      0
    )

  const available = Math.max(
    0,
    getStock(product) - alreadyInCart
  )

  const totalQuantity = rows.reduce(
    (total, row) => total + row.quantity,
    0
  )

  const subtotal =
    (offer.price || 0) * totalQuantity

  function canChangeQuantity(nextQuantity, currentQuantity) {
    const message = getQuantityError(
      nextQuantity,
      currentQuantity,
      totalQuantity,
      available
    )

    if (!message) return true

    if (message === "Stock insuficiente.") {
      toast.warning(
        `Podés agregar hasta ${available} unidades de este producto, sumando todas sus opciones.`
      )
    } else {
      toast.warning(message)
    }

    return false
  }

  function canAddVariantQuantity(options, quantity, rowId) {
    if (!product?.variants?.length) return true
    const key = selectionKey(options)
    const inCart = cart.filter(item => item.productId === product.id &&
      selectionKey(item.selectedAttributes) === key).reduce((sum, item) => sum + item.quantity, 0)
    const inRows = rows.filter(item => item.id !== rowId &&
      selectionKey(item.selectedAttributes) === key).reduce((sum, item) => sum + item.quantity, 0)
    if (quantity + inCart + inRows <= getStock(product, options)) return true
    toast.warning("Elegí una combinación con stock o reducí la cantidad.")
    return false
  }

  function changeRowQuantity(rowId, nextQuantity) {
    const row = rows.find(item => item.id === rowId)

    if (!row) return

    if (nextQuantity > row.quantity && !canAddVariantQuantity(row.selectedAttributes, nextQuantity, row.id)) return
    if (!canChangeQuantity(nextQuantity, row.quantity)) {
      return
    }

    setRows(
      rows.map(item =>
        item.id === rowId
          ? { ...item, quantity: nextQuantity }
          : item
      )
    )
  }

  function changeSingleOptionQuantity(
    attribute,
    option,
    nextQuantity
  ) {
    const existing = rows.find(row =>
      option === null
        ? !row.selectedAttributes[attribute.name]
        : row.selectedAttributes[attribute.name] === option
    )

    if (existing) {
      changeRowQuantity(existing.id, nextQuantity)
      return
    }

    const options = option === null ? {} : { [attribute.name]: option }
    if (
      (nextQuantity > 0 && !canAddVariantQuantity(options, nextQuantity)) ||
      !canChangeQuantity(nextQuantity, 0) ||
      nextQuantity === 0
    ) {
      return
    }

    setRows([
      ...rows,
      {
        id: nextRowId.current++,
        quantity: nextQuantity,
        selectedAttributes:
          option === null
            ? {}
            : { [attribute.name]: option }
      }
    ])
  }

  function addCombination() {
    if (available <= 0) return

    setRows([
      ...rows,
      {
        id: nextRowId.current++,
        quantity: 0,
        selectedAttributes: {}
      }
    ])
  }

  function removeCombination(rowId) {
    const remaining = rows.filter(
      row => row.id !== rowId
    )

    if (remaining.length > 0) {
      setRows(remaining)
      return
    }

    setRows([
      {
        id: nextRowId.current++,
        quantity: 0,
        selectedAttributes: {}
      }
    ])
  }

  function changeAttribute(
    rowId,
    attributeName,
    option,
    required
  ) {
    setRows(previous =>
      previous.map(row => {
        if (row.id !== rowId) return row

        const selectedAttributes = {
          ...row.selectedAttributes
        }

        if (
          !required &&
          selectedAttributes[attributeName] === option
        ) {
          delete selectedAttributes[attributeName]
        } else {
          selectedAttributes[attributeName] = option
        }

        return {
          ...row,
          selectedAttributes
        }
      })
    )
  }

  // AGREGAR TODO AL CARRITO

  function handleAdd() {
    if (
      !product ||
      product.active === false ||
      available <= 0
    ) {
      return
    }

    if (totalQuantity <= 0) {
      toast.warning(
        "Elegí la cantidad de al menos una opción."
      )
      return
    }

    if (totalQuantity > available) {
      toast.warning(
        `Podés agregar hasta ${available} unidades más. Revisá las cantidades.`
      )
      return
    }

    try {
      const activeRows = rows.filter(
        row => row.quantity > 0
      )

      const additions = activeRows.map(row => {
        let selectedAttributes

        try {
          selectedAttributes = validateSelections(
            product,
            row.selectedAttributes
          )
        } catch (selectionError) {
          const rowNumber =
            rows.findIndex(
              item => item.id === row.id
            ) + 1

          const prefix =
            selectableAttributes.length > 1
              ? `Combinación ${rowNumber}: `
              : ""

          throw new Error(
            prefix + selectionError.message
          )
        }

        return {
          product: {
            ...product,
            selectedAttributes
          },
          quantity: row.quantity
        }
      })

      const result = addItemsToCart(additions)

      if (!result.ok) {
        toast.warning(result.message)
        return
      }

      toast.success(
        `${totalQuantity} ${
          totalQuantity === 1
            ? "unidad agregada"
            : "unidades agregadas"
        } al carrito 🛒`
      )

      const remainingStock =
        available - totalQuantity

      setRows([
        {
          id: nextRowId.current++,
          quantity:
            selectableAttributes.length === 0 &&
            remainingStock > 0
              ? 1
              : 0,
          selectedAttributes: {}
        }
      ])
    } catch (selectionError) {
      toast.warning(selectionError.message)
    }
  }

  // ESTADOS DE CARGA

  if (loading) {
    return <PageLoader label="Cargando producto" />
  }

  if (error || !product) {
    return (
      <div className="product-detail-empty container">
        <span>📦</span>
        <h2>{error || "Producto no encontrado"}</h2>
        <Link to="/">Volver al inicio</Link>
      </div>
    )
  }

  // DATOS PARA LA VISTA

  const stock = getStock(product)

  const isAvailable =
    product.active !== false && stock > 0

  const favorite = isFavorite(product.id)

  const informativeAttributes =
    Array.isArray(product.attributes)
      ? product.attributes.filter(
          attribute =>
            attribute &&
            attribute.type !== "select"
        )
      : []

  const descriptionList = getDescription(
    product.description
  )

  const currentImage =
    images[selectedImage] || images[0] || ""

  const singleAttribute =
    selectableAttributes.length === 1
      ? selectableAttributes[0]
      : null

  const canAdd =
    isAvailable &&
    available > 0 &&
    totalQuantity > 0 &&
    totalQuantity <= available

  const noOptions =
    selectableAttributes.length === 0

  const productUrl = `${window.location.origin}/producto/${encodeURIComponent(product.id)}`
  const shareMessage = `Mirá este producto: ${product.name}\n${productUrl}`
  const shareUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`

  return (
    <main className="product-detail container">
      <nav
        className="product-breadcrumb"
        aria-label="Navegación"
      >
        <Link to="/">Inicio</Link>
        <span aria-hidden="true">›</span>

        {product.category && (
          <>
            <Link to={`/categoria/${product.category}`}>
              {product.category}
            </Link>
            <span aria-hidden="true">›</span>
          </>
        )}

        <strong aria-current="page">{product.name}</strong>
      </nav>

      <section className="product-detail-card">
        {/* GALERÍA */}
        <div className="product-gallery">
          <div className="product-gallery-main">
            <GalleryImage
              key={currentImage}
              src={currentImage}
              alt={product.name}
              onOpen={
                currentImage
                  ? () => setOpenModal(true)
                  : undefined
              }
            />

            {images.length > 1 && (
              <div className="product-gallery-counter">
                {selectedImage + 1} / {images.length}
              </div>
            )}
          </div>

          {images.length > 1 && (
            <div className="product-gallery-thumbnails">
              {images.map((image, index) => (
                <button
                  key={`${image}-${index}`}
                  type="button"
                  className={`product-gallery-thumbnail ${
                    selectedImage === index ? "active" : ""
                  }`}
                  onClick={() => setSelectedImage(index)}
                  aria-label={`Ver imagen ${index + 1}`}
                  aria-pressed={selectedImage === index}
                >
                  <GalleryImage
                    src={image}
                    alt={`${product.name} ${index + 1}`}
                    variant="thumbnail"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* INFORMACIÓN */}
        <div className="product-detail-info">
          {product.category && (
            <span className="product-detail-category">
              {product.category}
            </span>
          )}

          <div className="product-detail-heading">
            <h1>{product.name}</h1>

            <div className="product-detail-actions">
              <button
                type="button"
                className="product-detail-favorite"
                aria-label={`Favorito: ${product.name}`}
                aria-pressed={favorite}
                title={favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
                onClick={() => {
                  const result = toggleFavorite(product.id)
                  if (!result.ok) toast.warning(result.message)
                }}
              >
                <FiHeart aria-hidden="true" />
              </button>

              <a
                className="product-detail-share"
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Compartir producto por WhatsApp, se abre en otra pestaña"
                title="Compartir por WhatsApp"
              >
                <FiShare2 aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="product-price-block">
            {offer.oldPrice > 0 && <del>{formatMoney(offer.oldPrice)}</del>}
            <div className="product-current-price">
              <span className="product-detail-price">{formatMoney(offer.price)}</span>
              {offer.discount > 0 && (
                <span className="product-detail-discount">-{offer.discount}%</span>
              )}
            </div>
          </div>

          {descriptionList.length > 0 && (
            <div className="product-detail-description">
              <h2>Descripción</h2>

              <div className="description-content">
                {descriptionList.map((text, index) => (
                  <p key={index}>{text}</p>
                ))}
              </div>
            </div>
          )}

          {informativeAttributes.length > 0 && (
            <section className="product-detail-attributes informative">
              <h2>Características</h2>

              <div className="product-attributes-list">
                {informativeAttributes.map(
                  (attribute, index) => (
                    <div
                      key={`${attribute.name}-${index}`}
                      className="product-detail-attribute"
                    >
                      <div className="product-attribute-header">
                        <span>{attribute.name}</span>
                      </div>

                      <p className="product-attribute-value">
                        {attribute.value || "—"}
                      </p>
                    </div>
                  )
                )}
              </div>
            </section>
          )}

          {/* SELECTOR DE COMPRA */}
          <section
            className="purchase-builder"
            aria-labelledby="purchase-title"
          >
            <div className="purchase-heading">
              <h2 id="purchase-title">
                {noOptions
                  ? "Elegí la cantidad"
                  : "Elegí tus opciones"}
              </h2>

              {!noOptions && <p>Indicá cuántas unidades querés de cada opción.</p>}
            </div>

            {/* SIN OPCIONES */}
            {noOptions && (
              <div className="purchase-simple-row">
                <span>Cantidad</span>

                <QuantityControl
                  value={rows[0]?.quantity || 0}
                  available={available}
                  total={totalQuantity}
                  label="Cantidad del producto"
                  onChange={nextQuantity =>
                    changeRowQuantity(
                      rows[0].id,
                      nextQuantity
                    )
                  }
                />
              </div>
            )}

            {/* UNA CARACTERÍSTICA */}
            {singleAttribute && (
              <div className="purchase-options-section">
                <div className="purchase-section-heading">
                  <h3>{singleAttribute.name}</h3>
                  <span>Cantidad por opción</span>
                </div>

                <div className="purchase-options-list">
                  {getOptions(singleAttribute).map(option => {
                    const selectedRow = rows.find(
                      row =>
                        row.selectedAttributes[
                          singleAttribute.name
                        ] === option
                    )

                    const count =
                      selectedRow?.quantity || 0

                    return (
                      <div
                        key={option}
                        className={`purchase-option-row ${
                          count > 0 ? "is-selected" : ""
                        }`}
                      >
                        <div className="purchase-option-info">
                          <strong>{option}</strong>

                          {count > 0 && (
                            <span>
                              {count}{" "}
                              {count === 1
                                ? "unidad"
                                : "unidades"}
                            </span>
                          )}
                        </div>

                        <QuantityControl
                          value={count}
                          available={available}
                          total={totalQuantity}
                          label={`Cantidad de ${option}`}
                          onChange={nextQuantity =>
                            changeSingleOptionQuantity(
                              singleAttribute,
                              option,
                              nextQuantity
                            )
                          }
                        />
                      </div>
                    )
                  })}

                  {singleAttribute.required === false &&
                    (() => {
                      const unspecified = rows.find(
                        row =>
                          !row.selectedAttributes[
                            singleAttribute.name
                          ]
                      )

                      const count =
                        unspecified?.quantity || 0

                      return (
                        <div
                          className={`purchase-option-row ${
                            count > 0 ? "is-selected" : ""
                          }`}
                        >
                          <div className="purchase-option-info">
                            <strong>Sin especificar</strong>

                            <span>
                              {singleAttribute.name} opcional
                            </span>
                          </div>

                          <QuantityControl
                            value={count}
                            available={available}
                            total={totalQuantity}
                            label="Cantidad sin especificar opción"
                            onChange={nextQuantity =>
                              changeSingleOptionQuantity(
                                singleAttribute,
                                null,
                                nextQuantity
                              )
                            }
                          />
                        </div>
                      )
                    })()}
                </div>

                {getOptions(singleAttribute).length === 0 &&
                  singleAttribute.required !== false && (
                    <p className="purchase-help">
                      No hay opciones disponibles.
                    </p>
                  )}
              </div>
            )}

            {/* VARIAS CARACTERÍSTICAS */}
            {selectableAttributes.length > 1 && (
              <div className="purchase-options-section">
                <p className="purchase-help">
                  Elegí las opciones de cada combinación
                  e indicá su cantidad.
                </p>

                <div className="purchase-combinations">
                  {rows.map((row, index) => (
                    <div
                      key={row.id}
                      className={`purchase-combination ${
                        row.quantity > 0 ? "is-selected" : ""
                      }`}
                    >
                      <div className="purchase-combination-header">
                        <strong>
                          Combinación {index + 1}
                        </strong>

                        {rows.length > 1 && (
                          <button
                            type="button"
                            className="purchase-remove"
                            onClick={() =>
                              removeCombination(row.id)
                            }
                          >
                            Quitar
                          </button>
                        )}
                      </div>

                      {selectableAttributes.map(
                        (attribute, attributeIndex) => {
                          const required =
                            attribute.required !== false

                          const selected =
                            row.selectedAttributes[
                              attribute.name
                            ]

                          const options =
                            getOptions(attribute)

                          return (
                            <div
                              key={`${attribute.name}-${attributeIndex}`}
                              className="purchase-attribute"
                            >
                              <p className="purchase-attribute-label">
                                {attribute.name}

                                <small>
                                  {required
                                    ? "Obligatorio"
                                    : "Opcional"}
                                </small>
                              </p>

                              <div className="purchase-chips">
                                {options.map(option => (
                                  <button
                                    key={option}
                                    type="button"
                                    className={`purchase-chip ${
                                      selected === option
                                        ? "is-selected"
                                        : ""
                                    }`}
                                    aria-pressed={
                                      selected === option
                                    }
                                    onClick={() =>
                                      changeAttribute(
                                        row.id,
                                        attribute.name,
                                        option,
                                        required
                                      )
                                    }
                                  >
                                    {option}
                                    {selected === option
                                      ? " ✓"
                                      : ""}
                                  </button>
                                ))}
                              </div>

                              {options.length === 0 && (
                                <p className="purchase-help">
                                  No hay opciones disponibles.
                                </p>
                              )}
                            </div>
                          )
                        }
                      )}

                      <div className="purchase-combination-quantity">
                        <span>
                          Cantidad de esta combinación
                        </span>

                        <QuantityControl
                          value={row.quantity}
                          available={available}
                          total={totalQuantity}
                          label={`Cantidad de la combinación ${index + 1}`}
                          onChange={nextQuantity =>
                            changeRowQuantity(
                              row.id,
                              nextQuantity
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="purchase-add-combination"
                  disabled={
                    available <= 0 ||
                    rows.length >= available
                  }
                  onClick={addCombination}
                >
                  + Agregar otra combinación
                </button>
              </div>
            )}

            {/* INFORMACIÓN DEL CARRITO */}
            {alreadyInCart > 0 && (
              <p className="purchase-help">
                Ya tenés {alreadyInCart}{" "}
                {alreadyInCart === 1
                  ? "unidad"
                  : "unidades"}{" "}
                de este producto en el carrito.
              </p>
            )}

            {available > 0 && (
              <p className="purchase-help">
                Podés agregar hasta {available}{" "}
                {available === 1
                  ? "unidad más"
                  : "unidades más"}.
              </p>
            )}

            {/* TOTAL AUTOMÁTICO */}
            <div
              className="purchase-summary"
              aria-live="polite"
              aria-atomic="true"
            >
              <div className="purchase-summary-quantity">
                <span>Cantidad total</span>

                <strong>
                  {totalQuantity}{" "}
                  {totalQuantity === 1
                    ? "unidad"
                    : "unidades"}
                </strong>
              </div>

              <div className="purchase-subtotal">
                <span>Subtotal</span>
                <strong>{formatMoney(subtotal)}</strong>
              </div>
            </div>

            <div className="purchase-action">
              <div
                className={`product-detail-stock ${
                  isAvailable ? "available" : "unavailable"
                }`}
              >
                <span className="stock-dot" />

                <span>
                  {!isAvailable
                    ? "Sin stock"
                    : available <= 0
                      ? "Ya agregaste todo el stock disponible"
                      : `Disponible${
                          stock <= 5
                            ? ` · Últimas ${stock} unidades`
                            : ""
                        }`}
                </span>
              </div>

              <button
                type="button"
                className="product-detail-add-button"
                disabled={!canAdd}
                onClick={handleAdd}
              >
                {!isAvailable
                  ? "Producto sin stock"
                  : available <= 0
                    ? "Stock máximo en el carrito"
                    : totalQuantity <= 0
                      ? "Elegí una cantidad"
                      : totalQuantity > available
                        ? "Revisá las cantidades"
                        : `Agregar ${totalQuantity} ${
                            totalQuantity === 1
                              ? "unidad"
                              : "unidades"
                          } al carrito`}
                <FiShoppingBag aria-hidden="true" />
              </button>

              {isAvailable && (
                <p>Verificamos el stock al registrar el pedido.</p>
              )}
            </div>
          </section>
        </div>
      </section>

      {/* PRODUCTOS RELACIONADOS */}
      <RelatedProducts products={related} />

      {/* GALERÍA AMPLIADA */}
      {openModal && (
        <ProductImageModal
          images={images}
          selectedImage={selectedImage}
          productName={product.name}
          onSelect={setSelectedImage}
          onClose={setOpenModal}
        />
      )}
    </main>
  )
}

export default ProductDetail
