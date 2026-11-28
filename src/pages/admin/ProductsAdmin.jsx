import ProductAttributeFields from "./ProductAttributeFields"
import { normalizeProductAttributes } from "../../utils/productAttributes"
import { emptyProductFilters, productMatchesAdminFilters } from "../../utils/productAdminFilters"
import { sameProductValue, searchWords } from "../../utils/commerce"
import ProductCommerceFields from "./ProductCommerceFields"
import { productCommerceFields } from "../../utils/productCommerce"
import {
  useEffect,
  useRef,
  useState
} from "react"

import {
  collection,
  getDocs,
  deleteDoc,
  runTransaction,
  doc,
  query,
  limit,
  startAfter,
  where
} from "firebase/firestore"

import { db } from "../../services/firebase"

import {
  useProductCategories
} from "../../hooks/useProductCategories"

import {
  validateProductNumbers
} from "../../utils/productValidation"

import ProductCategorySelect from "./ProductCategorySelect"

import "./ProductsAdmin.css"

const PRODUCTS_PER_PAGE = 10

function ProductsAdmin({ onBack }) {
  const [products, setProducts] = useState([])

  const [filters, setFilters] = useState(emptyProductFilters)
  const [filterInput, setFilterInput] = useState(emptyProductFilters)
  const [currentPage, setCurrentPage] = useState(1)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [loadError, setLoadError] = useState("")
  const [hasNextPage, setHasNextPage] = useState(false)
  const [loading, setLoading] = useState(true)

  const [updating, setUpdating] = useState({})
  const [updated, setUpdated] = useState({})

  const pageCursors = useRef([])
  const sourceProducts = useRef(new Map())
  const categoryState = useProductCategories()

  // ==============================
  // CARGAR PRODUCTOS
  // ==============================

  useEffect(() => {
    let cancelled = false

    async function loadProducts() {
      try {
        const productsRef = collection(
          db,
          "products"
        )

        const previousCursor =
          pageCursors.current[currentPage - 1]

        if (
          currentPage > 1 &&
          !previousCursor
        ) {
          throw new Error(
            "No se pudo recuperar la página anterior."
          )
        }

        const terms = searchWords(filters.search)
        const categoryConstraint = filters.category ? [where("category", "==", filters.category)] : []
        const needsFiltering = terms.length || filters.status || filters.stock || filters.features
        const readSize = needsFiltering ? 40 : PRODUCTS_PER_PAGE + 1
        const matching = []
        let cursor = previousCursor

        // El cursor avanza entre documentos leídos y cada página termina en el último resultado mostrado.
        while (matching.length <= PRODUCTS_PER_PAGE) {
          const snapshot = await getDocs(query(productsRef, ...categoryConstraint,
            ...(cursor ? [startAfter(cursor)] : []), limit(readSize)))
          if (cancelled) return

          for (const document of snapshot.docs) {
            const data = document.data()
            if (productMatchesAdminFilters({ ...data, id: document.id }, filters, terms)) {
              matching.push({ document, data })
              if (matching.length > PRODUCTS_PER_PAGE) break
            }
          }

          if (snapshot.size < readSize) break
          cursor = snapshot.docs.at(-1)
        }

        const visible = matching.slice(0, PRODUCTS_PER_PAGE)
        pageCursors.current[currentPage] = visible.at(-1)?.document ?? null
        sourceProducts.current = new Map(visible.map(({ document, data }) => [document.id, data]))
        setProducts(visible.map(({ document, data }) => ({ ...data, id: document.id })))
        setHasNextPage(matching.length > PRODUCTS_PER_PAGE)

        setLoadError("")
      } catch (error) {
        console.error(
          "Error al cargar productos:",
          error
        )

        if (!cancelled) {
          setLoadError(
            "No pudimos cargar los productos. Intentá nuevamente."
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadProducts()

    return () => {
      cancelled = true
    }
  }, [currentPage, loadAttempt, filters])

  function applyFilters(nextFilters) {
    pageCursors.current = []
    setLoading(true)
    setLoadError("")
    setCurrentPage(1)
    setFilters({ ...nextFilters, search: nextFilters.search.trim() })
  }

  function changeFilter(field, value) {
    setFilterInput(previous => ({ ...previous, [field]: value }))
  }

  const filtered = Object.values(filters).some(Boolean)

  function retryProducts() {
    setLoading(true)
    setLoadError("")
    setLoadAttempt(previous => previous + 1)
  }

  // ==============================
  // CAMPOS SIMPLES
  // ==============================

  function handleChange(id, field, value) {
    setProducts(previous =>
      previous.map(product =>
        product.id === id
          ? { ...product, [field]: value }
          : product
      )
    )

    setUpdated(previous => ({
      ...previous,
      [id]: false
    }))
  }

  // ==============================
  // IMÁGENES
  // ==============================

  function getProductImages(product) {
    if (Array.isArray(product.images)) {
      return product.images
    }

    if (
      product.image &&
      typeof product.image === "string"
    ) {
      return [product.image]
    }

    return []
  }

  function handleImageChange(
    productId,
    imageIndex,
    value
  ) {
    setProducts(previous =>
      previous.map(product => {
        if (product.id !== productId) {
          return product
        }

        const images = [
          ...getProductImages(product)
        ]

        images[imageIndex] = value

        return {
          ...product,
          images,
          image: images[0] || ""
        }
      })
    )

    setUpdated(previous => ({
      ...previous,
      [productId]: false
    }))
  }

  function handleAddImage(productId) {
    setProducts(previous =>
      previous.map(product =>
        product.id === productId
          ? {
              ...product,
              images: [
                ...getProductImages(product),
                ""
              ]
            }
          : product
      )
    )

    setUpdated(previous => ({
      ...previous,
      [productId]: false
    }))
  }

  function handleRemoveImage(
    productId,
    imageIndex
  ) {
    setProducts(previous =>
      previous.map(product => {
        if (product.id !== productId) {
          return product
        }

        const images = getProductImages(product)
          .filter(
            (_, index) => index !== imageIndex
          )

        return {
          ...product,
          images,
          image: images[0] || ""
        }
      })
    )

    setUpdated(previous => ({
      ...previous,
      [productId]: false
    }))
  }

  // ==============================
  // GUARDAR CAMBIOS
  // ==============================

  async function handleUpdate(product) {
    if (updating[product.id]) return

    setUpdating(previous => ({
      ...previous,
      [product.id]: true
    }))

    setUpdated(previous => ({
      ...previous,
      [product.id]: false
    }))

    try {
      const validatedNumbers =
        validateProductNumbers(product)

      const category =
        categoryState.validateCategory(
          product.category
        )

      const name = (
        product.name || ""
      ).trim()

      if (!name) {
        throw new Error(
          "Completá el nombre del producto."
        )
      }

      const images = getProductImages(product)
        .map(image => image.trim())
        .filter(Boolean)

      const attributes = normalizeProductAttributes(product.attributes)

      const patch = {
          name,
          price: validatedNumbers.price,
          category,
          description: (
            product.description || ""
          ).trim(),
          stock: validatedNumbers.stock,
          active: product.active !== false,
          image: images[0] || "",
          images,
          attributes,
          ...productCommerceFields(product, attributes, validatedNumbers.price)
      }
      const ref = doc(db, "products", product.id)
      const baseline = sourceProducts.current.get(product.id)
      await runTransaction(db, async transaction => {
        const current = (await transaction.get(ref)).data()
        if (!current || !baseline || Object.keys(patch).some(field =>
          !sameProductValue(current[field], baseline[field])
        )) throw new Error("El producto cambió en el catálogo. Recargá la página antes de guardar.")
        if (current.heldUnits > 0 && !sameProductValue(current.variants || [], patch.variants || [])) {
          throw new Error("Hay unidades reservadas. Podés editar las variantes cuando termine el pago o venza la reserva.")
        }
        transaction.update(ref, patch)
      })
      sourceProducts.current.set(product.id, { ...baseline, ...patch })

      setUpdated(previous => ({
        ...previous,
        [product.id]: true
      }))

      setTimeout(() => {
        setUpdated(previous => ({
          ...previous,
          [product.id]: false
        }))
      }, 2500)
    } catch (error) {
      console.error(
        "Error al actualizar producto:",
        error
      )

      alert(
        error.message ||
        "No se pudo actualizar el producto."
      )
    } finally {
      setUpdating(previous => ({
        ...previous,
        [product.id]: false
      }))
    }
  }

  // ==============================
  // ELIMINAR
  // ==============================

  async function handleDelete(id) {
    const confirmed = window.confirm(
      "¿Seguro que querés eliminar este producto?\n\n" +
      "Esta acción no se puede deshacer."
    )

    if (!confirmed) return

    try {
      await deleteDoc(
        doc(db, "products", id)
      )

      setProducts(previous =>
        previous.filter(
          product => product.id !== id
        )
      )
    } catch (error) {
      console.error(
        "Error al eliminar producto:",
        error
      )

      alert(
        "No se pudo eliminar el producto."
      )
    }
  }

  // ==============================
  // PAGINACIÓN
  // ==============================

  function handleNextPage() {
    if (!hasNextPage) return

    setLoading(true)
    setLoadError("")
    setCurrentPage(previous => previous + 1)
  }

  function handlePreviousPage() {
    if (currentPage === 1) return

    setLoading(true)
    setLoadError("")
    setCurrentPage(previous => previous - 1)
  }

  // ==============================
  // VISTA
  // ==============================

  return (
    <div className="products-admin">
      <div className="products-admin-header">
        <div className="products-admin-title">
          <h2>Productos</h2>

          <p>
            Administrá toda la información
            de tus productos
          </p>
        </div>

        <button
          type="button"
          className="products-back"
          onClick={onBack}
        >
          ← Volver
        </button>
      </div>

      <form className="commerce-admin products-admin-filters" onSubmit={event => {
        event.preventDefault()
        applyFilters(filterInput)
      }}>
        <div className="commerce-admin-grid">
          <label className="products-admin-search">Buscar por nombre, SKU o ID
            <input type="search" value={filterInput.search} placeholder="Ej. remera o SKU-123"
              onChange={event => changeFilter("search", event.target.value)} />
          </label>
          <label>Categoría
            <select value={filterInput.category} onChange={event => changeFilter("category", event.target.value)}>
              <option value="">Todas las categorías</option>
              {categoryState.categories.map(category => <option key={category.id} value={category.slug}>
                {category.name || category.slug}
              </option>)}
            </select>
          </label>
          <label>Estado
            <select value={filterInput.status} onChange={event => changeFilter("status", event.target.value)}>
              <option value="">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </label>
          <label>Stock
            <select value={filterInput.stock} onChange={event => changeFilter("stock", event.target.value)}>
              <option value="">Todo el stock</option>
              <option value="available">Con stock</option>
              <option value="sold-out">Sin stock</option>
            </select>
          </label>
          <label>Características
            <select value={filterInput.features} onChange={event => changeFilter("features", event.target.value)}>
              <option value="">Todos los productos</option>
              <option value="featured">Destacados</option>
              <option value="with-options">Con opciones de elección</option>
              <option value="without-attributes">Sin características</option>
            </select>
          </label>
        </div>
        <div className="commerce-admin-actions">
          <button type="submit">Buscar y filtrar</button>
          <button type="button" onClick={() => {
            setFilterInput(emptyProductFilters)
            applyFilters(emptyProductFilters)
          }}>Limpiar filtros</button>
        </div>
      </form>
      {!loading && !loadError && products.length > 0 && (
        <p className="products-admin-result-count" role="status">
          {products.length} {products.length === 1 ? "producto en esta página" : "productos en esta página"}
        </p>
      )}
      <div className="products-admin-list" aria-busy={loading}>
        {loading ? (
          <div className="products-empty">
            <span>⏳</span>
            <h3>Cargando productos...</h3>
          </div>
        ) : loadError ? (
          <div
            className="products-empty"
            role="alert"
          >
            <p>{loadError}</p>

            <button
              type="button"
              className="products-back"
              onClick={retryProducts}
            >
              Reintentar
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="products-empty">
            <span>📦</span>
            <h3>{filtered ? "No encontramos productos" : "No hay productos"}</h3>
            <p>{filtered ? "Probá con otro término o limpiá los filtros." : "Todavía no hay productos cargados."}</p>
          </div>
        ) : (
          products.map(product => {
            const images =
              getProductImages(product)

            return (
              <article
                key={product.id}
                className="product-admin"
              >
                <aside className="product-admin-sidebar">
                  <div className="product-admin-image">
                    <img
                      src={
                        images[0] ||
                        "https://via.placeholder.com/300x300?text=Sin+imagen"
                      }
                      alt={product.name || "Producto"}
                      onError={event => {
                        event.currentTarget.src =
                          "https://via.placeholder.com/300x300?text=Sin+imagen"
                      }}
                    />
                  </div>

                  <span className="product-admin-id">
                    ID: {product.id}
                  </span>
                </aside>

                <div className="product-admin-content">
                  <div className="product-admin-fields">
                    <div className="product-field">
                      <label>Nombre</label>

                      <input
                        type="text"
                        value={product.name || ""}
                        onChange={event =>
                          handleChange(
                            product.id,
                            "name",
                            event.target.value
                          )
                        }
                      />
                    </div>

                    <div className="product-field">
                      <label>Precio</label>

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={product.price ?? ""}
                        onChange={event =>
                          handleChange(
                            product.id,
                            "price",
                            event.target.value
                          )
                        }
                      />
                    </div>

                    <div className="product-field">
                      <label
                        htmlFor={`edit-category-${product.id}`}
                      >
                        Categoría
                      </label>

                      <ProductCategorySelect
                        searchable
                        id={`edit-category-${product.id}`}
                        value={product.category || ""}
                        categoryState={categoryState}
                        disabled={
                          Boolean(updating[product.id])
                        }
                        onChange={value =>
                          handleChange(
                            product.id,
                            "category",
                            value
                          )
                        }
                      />
                    </div>

                    <ProductCommerceFields product={product} onChange={(field, value) => handleChange(product.id, field, value)} />
                    <div className="product-field">
                      <label>Stock</label>

                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={product.stock ?? 0}
                        onChange={event =>
                          handleChange(
                            product.id,
                            "stock",
                            event.target.value
                          )
                        }
                      />
                    </div>

                    <div className="product-field product-field-full">
                      <label>Descripción</label>

                      <textarea
                        value={
                          product.description || ""
                        }
                        rows="5"
                        placeholder="Descripción del producto..."
                        onChange={event =>
                          handleChange(
                            product.id,
                            "description",
                            event.target.value
                          )
                        }
                      />
                    </div>
                  </div>

                  {/* GALERÍA */}
                  <section className="product-images-admin product-field-full">
                    <div className="product-images-header">
                      <div>
                        <h4>Imágenes del producto</h4>
                        <p>
                          La primera imagen será la principal.
                        </p>
                      </div>

                      <span className="product-images-count">
                        {images.length}{" "}
                        {images.length === 1
                          ? "imagen"
                          : "imágenes"}
                      </span>
                    </div>

                    <div className="product-images-list">
                      {images.length === 0 && (
                        <div className="product-no-images">
                          Todavía no hay imágenes.
                        </div>
                      )}

                      {images.map(
                        (image, imageIndex) => (
                          <div
                            key={imageIndex}
                            className="product-image-admin-row"
                          >
                            <div className="product-image-admin-preview">
                              <img
                                src={
                                  image ||
                                  "https://via.placeholder.com/100x100?text=Sin+imagen"
                                }
                                alt={`Imagen ${imageIndex + 1}`}
                                onError={event => {
                                  event.currentTarget.src =
                                    "https://via.placeholder.com/100x100?text=URL+inválida"
                                }}
                              />
                            </div>

                            <div className="product-image-admin-input">
                              <label>
                                Imagen {imageIndex + 1}

                                {imageIndex === 0 && (
                                  <span className="product-image-main-badge">
                                    Principal
                                  </span>
                                )}
                              </label>

                              <input
                                type="text"
                                value={image}
                                placeholder="https://..."
                                onChange={event =>
                                  handleImageChange(
                                    product.id,
                                    imageIndex,
                                    event.target.value
                                  )
                                }
                              />
                            </div>

                            <button
                              type="button"
                              className="product-image-remove"
                              title="Eliminar imagen"
                              onClick={() =>
                                handleRemoveImage(
                                  product.id,
                                  imageIndex
                                )
                              }
                            >
                              ×
                            </button>
                          </div>
                        )
                      )}
                    </div>

                    <button
                      type="button"
                      className="product-add-image"
                      onClick={() =>
                        handleAddImage(product.id)
                      }
                    >
                      ＋ Agregar otra imagen
                    </button>
                  </section>

                  <ProductAttributeFields attributes={product.attributes}
                    onChange={attributes => handleChange(product.id, "attributes", attributes)} />

                  {/* ESTADO */}
                  <div className="product-field product-status-field">
                    <label>Estado</label>

                    <label className="product-active">
                      <input
                        type="checkbox"
                        checked={
                          product.active !== false
                        }
                        onChange={event =>
                          handleChange(
                            product.id,
                            "active",
                            event.target.checked
                          )
                        }
                      />

                      <span>
                        {product.active !== false
                          ? "Producto activo"
                          : "Producto inactivo"}
                      </span>
                    </label>
                  </div>

                  {/* ACCIONES */}
                  <div className="product-admin-actions">
                    <button
                      type="button"
                      className={`product-update ${
                        updated[product.id]
                          ? "product-updated"
                          : ""
                      }`}
                      disabled={
                        Boolean(updating[product.id])
                      }
                      onClick={() =>
                        handleUpdate(product)
                      }
                    >
                      {updating[product.id]
                        ? "⏳ Actualizando..."
                        : updated[product.id]
                          ? "✓ Actualizado"
                          : "Guardar cambios"}
                    </button>

                    <button
                      type="button"
                      className="product-delete"
                      onClick={() =>
                        handleDelete(product.id)
                      }
                    >
                      🗑 Eliminar
                    </button>
                  </div>
                </div>
              </article>
            )
          })
        )}
      </div>

      {/* PAGINACIÓN */}
      {!loading &&
        !loadError &&
        (products.length > 0 || currentPage > 1) && (
          <nav
            className="products-pagination"
            aria-label="Paginación de productos"
          >
            <button
              type="button"
              className="pagination-button"
              disabled={
                currentPage === 1 || loading
              }
              onClick={handlePreviousPage}
            >
              ← Anterior
            </button>

            <div className="pagination-current">
              <span>Página</span>
              <strong>{currentPage}</strong>
            </div>

            <button
              type="button"
              className="pagination-button"
              disabled={
                !hasNextPage || loading
              }
              onClick={handleNextPage}
            >
              Siguiente →
            </button>
          </nav>
        )}
    </div>
  )
}

export default ProductsAdmin