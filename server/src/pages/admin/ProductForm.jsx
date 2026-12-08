import ProductAttributeFields from "./ProductAttributeFields"
import { normalizeProductAttributes } from "../../utils/productAttributes"
import ProductCommerceFields from "./ProductCommerceFields"
import { productCommerceFields } from "../../utils/productCommerce"
import { useState } from "react"

import {
  writeBatch,
  doc,
  collection
} from "firebase/firestore"

import { db } from "../../services/firebase"

import {
  useProductCategories
} from "../../hooks/useProductCategories"

import {
  validateProductNumbers
} from "../../utils/productValidation"

import ProductCategorySelect from "./ProductCategorySelect"

import "./ProductForm.css"

function ProductForm({ onBack }) {
  const emptyProduct = {
    name: "",
    price: "",
    image: "",
    images: [],
    category: "",
    description: "",
    stock: 0,
    active: true,
    attributes: []
  }

  const [products, setProducts] = useState([
    { ...emptyProduct }
  ])

  const [uploading, setUploading] = useState(false)
  const [uploaded, setUploaded] = useState(false)

  const categoryState = useProductCategories()

  // ==============================
  // PRODUCTOS
  // ==============================

  function handleChange(index, field, value) {
    setProducts(previous =>
      previous.map((product, i) =>
        i === index
          ? { ...product, [field]: value }
          : product
      )
    )

    setUploaded(false)
  }

  function handleAddProduct() {
    setProducts(previous => [
      ...previous,
      {
        ...emptyProduct,
        images: [],
        attributes: []
      }
    ])

    setUploaded(false)
  }

  function handleRemoveProduct(index) {
    if (products.length === 1) return

    setProducts(previous =>
      previous.filter((_, i) => i !== index)
    )

    setUploaded(false)
  }

  // ==============================
  // IMÁGENES
  // ==============================

  function handleAddImage(index) {
    setProducts(previous =>
      previous.map((product, i) =>
        i === index
          ? {
              ...product,
              images: [...product.images, ""]
            }
          : product
      )
    )

    setUploaded(false)
  }

  function handleImageChange(
    productIndex,
    imageIndex,
    value
  ) {
    setProducts(previous =>
      previous.map((product, i) => {
        if (i !== productIndex) return product

        const images = [...product.images]
        images[imageIndex] = value

        return { ...product, images }
      })
    )

    setUploaded(false)
  }

  function handleRemoveImage(
    productIndex,
    imageIndex
  ) {
    setProducts(previous =>
      previous.map((product, i) =>
        i === productIndex
          ? {
              ...product,
              images: product.images.filter(
                (_, index) => index !== imageIndex
              )
            }
          : product
      )
    )

    setUploaded(false)
  }

  // ==============================
  // CARACTERÍSTICAS
  // ==============================

  async function handleSubmit(event) {
    event.preventDefault()

    if (uploading) return

    const invalidProduct = products.some(
      product =>
        !product.name.trim() ||
        !product.category.trim()
    )

    if (invalidProduct) {
      alert(
        "Completá nombre y categoría en todos los productos."
      )
      return
    }

    let documents

    try {
      if (products.length > 400) throw new Error("Creá hasta 400 productos por tanda.")
      documents = products.map((product, index) => {
        try {
          const { price, stock } = validateProductNumbers(product)
          const category = categoryState.validateCategory(product.category)
          const attributes = normalizeProductAttributes(product.attributes, { requireInfo: true })
          const image = product.image.trim()
          const images = [image, ...product.images.map(url => url.trim())].filter(Boolean)

          return {
            name: product.name.trim(),
            price,
            image,
            images,
            category,
            description: product.description.trim(),
            stock,
            active: product.active !== false,
            attributes,
            ...productCommerceFields(product, attributes, price)
          }
        } catch (error) {
          throw new Error(`Producto ${index + 1}: ${error.message}`)
        }
      })
    } catch (error) {
      alert(error.message)
      return
    }

    setUploading(true)
    setUploaded(false)

    try {
      const batch = writeBatch(db)
      for (const data of documents) batch.set(doc(collection(db, "products")), data)
      await batch.commit()

      setUploaded(true)

      setTimeout(() => {
        onBack()
      }, 1200)
    } catch (error) {
      console.error(
        "Error al crear productos:",
        error
      )

      alert(
        "Ocurrió un error al subir los productos. Revisá la consola."
      )
    } finally {
      setUploading(false)
    }
  }

  // ==============================
  // VISTA
  // ==============================

  return (
    <div className="product-form-page">
      <div className="product-form-header">
        <div>
          <h2>Agregar productos</h2>
          <p>
            Creá uno o varios productos para tu catálogo
          </p>
        </div>

        <button
          type="button"
          className="product-form-back"
          onClick={onBack}
        >
          ← Volver
        </button>
      </div>

      <form
        className="products-create-form"
        onSubmit={handleSubmit}
      >
        <div className="products-create-list">
          {products.map((product, index) => (
            <article
              key={index}
              className="product-create-card"
            >
              <div className="product-create-header">
                <div>
                  <span className="product-create-number">
                    Producto {index + 1}
                  </span>
                  <h3>Nuevo producto</h3>
                </div>

                {products.length > 1 && (
                  <button
                    type="button"
                    className="product-remove"
                    onClick={() =>
                      handleRemoveProduct(index)
                    }
                  >
                    × Quitar
                  </button>
                )}
              </div>

              <div className="product-create-fields">
                <div className="product-create-field">
                  <label>Nombre</label>
                  <input
                    type="text"
                    value={product.name}
                    placeholder="Ej: Mouse inalámbrico"
                    onChange={event =>
                      handleChange(
                        index,
                        "name",
                        event.target.value
                      )
                    }
                  />
                </div>

                <div className="product-create-field">
                  <label>Precio</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={product.price}
                    placeholder="Ej: 15000"
                    onChange={event =>
                      handleChange(
                        index,
                        "price",
                        event.target.value
                      )
                    }
                  />
                </div>

                <div className="product-create-field">
                  <label
                    htmlFor={`create-category-${index}`}
                  >
                    Categoría
                  </label>

                  <ProductCategorySelect
                    searchable
                    id={`create-category-${index}`}
                    value={product.category}
                    categoryState={categoryState}
                    disabled={uploading}
                    onChange={value =>
                      handleChange(
                        index,
                        "category",
                        value
                      )
                    }
                  />
                </div>

                <ProductCommerceFields product={product} onChange={(field, value) => handleChange(index, field, value)} />
                <div className="product-create-field">
                  <label>Stock</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={product.stock}
                    placeholder="0"
                    onChange={event =>
                      handleChange(
                        index,
                        "stock",
                        event.target.value
                      )
                    }
                  />
                </div>

                <div className="product-create-field product-create-field-full">
                  <label>
                    URL de imagen principal
                  </label>

                  <input
                    type="text"
                    value={product.image}
                    placeholder="https://..."
                    onChange={event =>
                      handleChange(
                        index,
                        "image",
                        event.target.value
                      )
                    }
                  />
                </div>

                <div className="product-create-field product-create-field-full">
                  <label>Imágenes adicionales</label>

                  <p className="product-images-help">
                    Podés agregar todas las fotos que
                    necesites usando sus URLs.
                  </p>

                  {product.images.map(
                    (image, imageIndex) => (
                      <div
                        key={imageIndex}
                        className="product-image-row"
                      >
                        <input
                          type="text"
                          value={image}
                          placeholder={
                            `URL de imagen adicional ${imageIndex + 1}`
                          }
                          onChange={event =>
                            handleImageChange(
                              index,
                              imageIndex,
                              event.target.value
                            )
                          }
                        />

                        <button
                          type="button"
                          className="product-image-remove"
                          onClick={() =>
                            handleRemoveImage(
                              index,
                              imageIndex
                            )
                          }
                        >
                          ×
                        </button>
                      </div>
                    )
                  )}

                  <button
                    type="button"
                    className="product-add-image"
                    onClick={() =>
                      handleAddImage(index)
                    }
                  >
                    ＋ Agregar otra imagen
                  </button>
                </div>

                <div className="product-create-field product-create-field-full">
                  <label>Descripción</label>

                  <textarea
                    value={product.description}
                    rows="4"
                    placeholder="Escribí una descripción general del producto..."
                    onChange={event =>
                      handleChange(
                        index,
                        "description",
                        event.target.value
                      )
                    }
                  />
                </div>
              </div>

              <ProductAttributeFields attributes={product.attributes}
                onChange={attributes => handleChange(index, "attributes", attributes)} />

              <div className="product-create-field product-status-field">
                <label>Estado</label>

                <label className="product-create-active">
                  <input
                    type="checkbox"
                    checked={product.active !== false}
                    onChange={event =>
                      handleChange(
                        index,
                        "active",
                        event.target.checked
                      )
                    }
                  />

                  <span>
                    {product.active
                      ? "Producto activo"
                      : "Producto inactivo"}
                  </span>
                </label>
              </div>

              {product.image && (
                <div className="product-create-preview">
                  <span>Vista previa</span>

                  <img
                    src={product.image}
                    alt={product.name || "Vista previa"}
                    onError={event => {
                      event.currentTarget.style.display = "none"
                    }}
                  />
                </div>
              )}
            </article>
          ))}
        </div>

        <div className="products-create-actions">
          <button
            type="button"
            className="product-add-more"
            onClick={handleAddProduct}
            disabled={uploading}
          >
            ＋ Crear otro producto
          </button>

          <button
            type="submit"
            className={`products-upload ${
              uploaded ? "products-uploaded" : ""
            }`}
            disabled={
              uploading ||
              categoryState.loading ||
              Boolean(categoryState.error) ||
              categoryState.categories.length === 0
            }
          >
            {uploading
              ? "⏳ Subiendo productos..."
              : uploaded
                ? "✓ Productos subidos"
                : `Subir ${products.length} ${
                    products.length === 1
                      ? "producto"
                      : "productos"
                  }`}
          </button>
        </div>
      </form>
    </div>
  )
}

export default ProductForm