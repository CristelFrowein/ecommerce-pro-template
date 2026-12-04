import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { doc, getDoc } from "firebase/firestore"
import { FiArrowRight, FiHeart } from "react-icons/fi"
import { toast } from "react-toastify"

import { db } from "../../services/firebase"
import { useFavorites } from "../../hooks/useFavorites"
import PageLoader from "../../components/PageLoader/PageLoader"
import ProductCard from "../../components/ProductCard/ProductCard"

import "./Favorites.css"

function Favorites() {
  const { favoriteIds, removeFavorite } = useFavorites()

  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)

  const requestKey = JSON.stringify(favoriteIds)

  useEffect(() => {
    let cancelled = false
    const ids = JSON.parse(requestKey)

    if (ids.length === 0) return

    async function loadFavorites() {
      const entries = []

      // Consultamos en grupos para limitar las solicitudes simultáneas.
      for (let index = 0; index < ids.length; index += 8) {
        if (cancelled) return

        const batch = ids.slice(index, index + 8)

        const responses = await Promise.allSettled(
          batch.map(id =>
            getDoc(doc(db, "products", id))
          )
        )

        if (cancelled) return

        responses.forEach((response, position) => {
          const id = batch[position]

          if (response.status === "rejected") {
            if (response.reason?.code === "permission-denied") {
              entries.push({ id, state: "unavailable" })
              return
            }
            console.error(
              "No se pudo consultar un favorito:",
              response.reason
            )

            entries.push({
              id,
              state: "error"
            })

            return
          }

          const snapshot = response.value

          if (
            !snapshot.exists() ||
            snapshot.data().active === false
          ) {
            entries.push({
              id,
              state: "unavailable"
            })

            return
          }

          entries.push({
            id,
            state: "available",
            product: {
              ...snapshot.data(),
              id: snapshot.id
            }
          })
        })
      }

      if (!cancelled) {
        setResult({
          attempt,
          entries
        })
      }
    }

    loadFavorites()

    return () => {
      cancelled = true
    }
  }, [requestKey, attempt])

  const availableEntries = new Map(
    result?.attempt === attempt
      ? result.entries.map(entry => [entry.id, entry])
      : []
  )
  const entries = favoriteIds.map(id => availableEntries.get(id))
  const loading = entries.some(entry => !entry)

  if (loading) return <PageLoader label="Cargando favoritos" />

  const hasFavorites = favoriteIds.length > 0
  const hasErrors = entries.some(entry => entry.state === "error")

  function handleRemove(id) {
    const response = removeFavorite(id)

    if (!response.ok) {
      toast.warning(response.message)
    }
  }

  return (
    <div className="favorites-page container">
      <header className="favorites-header">
        <div className="favorites-heading">
          <span className="favorites-heading-icon" aria-hidden="true">
            <FiHeart />
          </span>

          <div>
            <h1>Mis favoritos</h1>

            {hasFavorites && (
              <p className="favorites-count">
                {favoriteIds.length} {favoriteIds.length === 1 ? "producto guardado" : "productos guardados"}
              </p>
            )}
          </div>
        </div>

        {hasFavorites && (
          <Link to="/" className="favorites-link">
            Seguir explorando
            <FiArrowRight aria-hidden="true" />
          </Link>
        )}
      </header>

      {!hasFavorites ? (
        <section className="favorites-empty">
          <span className="favorites-empty-icon" aria-hidden="true">
            <FiHeart />
          </span>

          <h2>Todavía no tenés favoritos</h2>

          <p>
            Tocá el corazón de un producto para guardarlo acá.
          </p>

          <Link to="/" className="favorites-primary">
            Explorar productos
            <FiArrowRight aria-hidden="true" />
          </Link>
        </section>
      ) : (
        <>
          {hasErrors && (
            <div className="favorites-error" role="alert">
              <p>
                Algunos productos no pudieron cargarse.
                Podés volver a intentarlo.
              </p>

              <button
                type="button"
                onClick={() =>
                  setAttempt(previous => previous + 1)
                }
              >
                Reintentar
              </button>
            </div>
          )}

          <div className="products-grid favorites-grid">
            {entries.map(entry =>
              entry.state === "available" ? (
                <ProductCard
                  key={entry.id}
                  product={entry.product}
                />
              ) : (
                <article
                  key={entry.id}
                  className="favorite-unavailable"
                >
                  <FiHeart aria-hidden="true" />

                  <h2>
                    {entry.state === "error"
                      ? "No pudimos cargar este producto"
                      : "Producto no disponible"}
                  </h2>

                  <p>
                    {entry.state === "error"
                      ? "Lo conservamos en tus favoritos para que puedas consultar más tarde."
                      : "Este producto ya no está disponible en la tienda."}
                  </p>

                  <button
                    type="button"
                    onClick={() => handleRemove(entry.id)}
                  >
                    Quitar de favoritos
                  </button>
                </article>
              )
            )}
          </div>
        </>
      )}
    </div>
  )
}

export default Favorites
