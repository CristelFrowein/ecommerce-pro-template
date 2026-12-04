import React from "react"
import ReactDOM from "react-dom/client"

import App from "./App.jsx"
import { CartProvider } from "./context/CartProvider.jsx"

import { storeConfig } from "./config/storeConfig"
import { getStoreName } from "./utils/storeUtils"
import { missingFirebaseSetup } from "./services/firebase"

import "./index.css"

if (import.meta.env.PROD) {
  const reloadKey = "store:preload-reload"
  const retryWindow = 30_000

  window.addEventListener("vite:preloadError", event => {
    if (!navigator.onLine) return

    try {
      const now = Date.now()
      const lastReload = Number(window.sessionStorage.getItem(reloadKey) || 0)
      if (now - lastReload < retryWindow) return
      window.sessionStorage.setItem(reloadKey, String(now))
    } catch {
      return
    }

    event.preventDefault()
    window.location.reload()
  })
}

// ==============================
// IDENTIDAD DEL DOCUMENTO
// ==============================

const storeName = getStoreName()

const titleSuffix = String(
  storeConfig.seo?.titleSuffix || ""
).trim()

const hasProductMetadata = Boolean(document.querySelector('meta[property="og:type"][content="product"]'))

if (!hasProductMetadata) document.title = titleSuffix
  ? `${storeName} | ${titleSuffix}`
  : storeName

document.documentElement.lang =
  storeConfig.language || "es"

const descriptionMeta = document.querySelector(
  'meta[name="description"]'
)

if (descriptionMeta && !hasProductMetadata) {
  descriptionMeta.setAttribute(
    "content",
    String(storeConfig.description || "")
  )
}

const faviconLink = document.querySelector(
  'link[rel="icon"]'
)

if (faviconLink) {
  faviconLink.setAttribute(
    "href",
    storeConfig.favicon || "/favicon.svg"
  )

  // Permite utilizar SVG, PNG u otro formato
  // sin conservar un tipo anterior.
  faviconLink.removeAttribute("type")
}

// ==============================
// APLICACIÓN
// ==============================

ReactDOM.createRoot(document.getElementById("root")).render(
  missingFirebaseSetup.length > 0 ? (
    <main className="container store-setup-message">
      <h1>{import.meta.env.DEV ? "Falta configurar Firebase" : "La tienda no está disponible por el momento"}</h1>
      {import.meta.env.DEV && <>
        <p>Completá estas variables en .env.local y reiniciá el servidor de desarrollo.</p>
        <ul>{missingFirebaseSetup.map(key => <li key={key}><code>{key}</code></li>)}</ul>
      </>}
    </main>
  ) : (
    <React.StrictMode>
      <CartProvider>
        <App />
      </CartProvider>
    </React.StrictMode>
  )
)
