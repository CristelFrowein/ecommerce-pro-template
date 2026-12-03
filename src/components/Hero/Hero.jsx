import { useEffect, useState } from "react"
import { FiArrowDownRight } from "react-icons/fi"

import { subscribeContent } from "../../services/contentService"

import "./Hero.css"

function Hero() {
  const [banner, setBanner] = useState(null)

  useEffect(() => {
    return subscribeContent(
      "banners",
      state => {
        const selected = state.items.find(
          item => item.id === state.activeBannerId
        )

        setBanner(selected || null)
      },
      error => {
        console.error(
          "Error al cargar banner:",
          error
        )

        setBanner(null)
      }
    )
  }, [])

  function scrollToProducts() {
    const section = document.getElementById(
      "productos"
    )

    if (!section) return

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches

    section.focus({ preventScroll: true })
    section.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "start"
    })
  }

  if (
    !banner ||
    typeof banner.image !== "string" ||
    !banner.image
  ) {
    return null
  }

  return (
    <section className="hero" aria-labelledby="home-hero-title">
      <div className="hero-media" aria-hidden="true">
        <img
          key={banner.image}
          src={banner.image}
          alt=""
          fetchPriority="high"
          onLoad={event => { event.currentTarget.dataset.loaded = "true" }}
        />
      </div>

      <div className="hero-content">
        <h1 id="home-hero-title">{banner.title}</h1>

        {banner.subtitle && (
          <p>{banner.subtitle}</p>
        )}

        {banner.buttonText && (
          <button
            type="button"
            className="hero-btn"
            onClick={scrollToProducts}
          >
            {banner.buttonText}
            <FiArrowDownRight aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  )
}

export default Hero
