import { useEffect, useRef, useState } from "react"

import { getHomeProducts } from "../../services/productService"
import { subscribeContent } from "../../services/contentService"

import CategoryCard from "../../components/CategoryCard/CategoryCard"
import ProductCard from "../../components/ProductCard/ProductCard"
import Hero from "../../components/Hero/Hero"
import RecentlyViewed from "../../components/RecentlyViewed/RecentlyViewed"

import "./Home.css"

function moveCardImage(event) {
  if (event.pointerType !== "mouse" || !window.matchMedia(
    "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)"
  ).matches) return

  const card = event.currentTarget
  const { left, top, width, height } = card.getBoundingClientRect()
  const x = (event.clientX - left) / width - .5
  const y = (event.clientY - top) / height - .5

  card.style.setProperty("--home-image-x", `${x * 12}px`)
  card.style.setProperty("--home-image-y", `${y * 9}px`)
}

function resetCardImage(event) {
  event.currentTarget.style.removeProperty("--home-image-x")
  event.currentTarget.style.removeProperty("--home-image-y")
}

function HomeCard({ children }) {
  return (
    <div
      className="home-card"
      data-home-reveal="card"
      onPointerMove={moveCardImage}
      onPointerLeave={resetCardImage}
    >
      {children}
    </div>
  )
}

function Home() {
  const sections = useRef(null)
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [offers, setOffers] = useState([])

  const [loading, setLoading] = useState(true)
  const [productsError, setProductsError] = useState("")
  const [categoriesError, setCategoriesError] = useState("")

  useEffect(() => {
    return subscribeContent(
      "categories",
      state => {
        setCategories(
          state.items.filter(category => category.slug)
        )

        setCategoriesError("")
      },
      error => {
        console.error(
          "Error al cargar categorías:",
          error
        )

        setCategoriesError(
          "No pudimos cargar las categorías."
        )
      }
    )
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadProducts() {
      try {
        const data = await getHomeProducts()
        if (cancelled) return
        setProducts(data.featured)
        setOffers(data.offers)
      } catch (error) {
        console.error(
          "Error al cargar productos:",
          error
        )

        if (!cancelled) {
          setProductsError(
            "No pudimos cargar los productos. Intentá nuevamente."
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadProducts()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return

    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)")
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting, intersectionRatio } of entries) {
        if (!isIntersecting || intersectionRatio < .06) continue
        if (motion.matches) target.dataset.homeEntered = "true"
        observer.unobserve(target)
      }
    }, { rootMargin: "0px 0px -6% 0px", threshold: .06 })

    for (const element of sections.current.querySelectorAll("[data-home-reveal]:not([data-home-entered])")) {
      observer.observe(element)
    }

    return () => observer.disconnect()
  }, [categories, products, offers])

  return (
    <div className="home-page">
      <Hero />

      <div className="container" ref={sections}>
        {categoriesError && (
          <p role="alert">{categoriesError}</p>
        )}

        {categories.length > 0 && (
          <section className="home-section">
            <h2 className="section-title" data-home-reveal="heading">
              Categorías
            </h2>

            <div className="categories-grid">
              {categories.map(category => (
                <HomeCard key={category.id}>
                  <CategoryCard category={category} />
                </HomeCard>
              ))}
            </div>
          </section>
        )}

        <section
          id="productos"
          className="home-section"
          tabIndex={-1}
          aria-labelledby="home-featured-title"
        >
          <h2 id="home-featured-title" className="section-title" data-home-reveal="heading">
            Productos destacados
          </h2>

          {loading && (
            <p role="status">
              Cargando productos...
            </p>
          )}

          {productsError && (
            <p role="alert">{productsError}</p>
          )}

          {!loading &&
            !productsError &&
            products.length === 0 && (
              <p>
                No hay productos disponibles por el momento.
              </p>
            )}

          <div className="products-grid">
            {products.map(product => (
              <HomeCard key={product.id}>
                <ProductCard product={product} />
              </HomeCard>
            ))}
          </div>
        </section>

        {offers.length > 0 && (
          <section className="home-section home-offers" aria-labelledby="home-offers-title">
            <h2 id="home-offers-title" className="section-title" data-home-reveal="heading">
              Ofertas
            </h2>

            <div className="products-grid">
              {offers.map(product => (
                <HomeCard key={product.id}>
                  <ProductCard product={product} />
                </HomeCard>
              ))}
            </div>
          </section>
        )}

        <RecentlyViewed />
      </div>
    </div>
  )
}

export default Home
