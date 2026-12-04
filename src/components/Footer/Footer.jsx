import { useState } from "react"
import { Link } from "react-router-dom"
import {
  FiArrowUpRight,
  FiClock,
  FiMail,
  FiMapPin,
  FiPhone
} from "react-icons/fi"
import { FaWhatsapp } from "react-icons/fa"

import { storeConfig } from "../../config/storeConfig"

import {
  getSocialLinks,
  getStoreName,
  getWhatsAppUrl
} from "../../utils/storeUtils"

import "./Footer.css"

function Footer() {
  const [logoFailed, setLogoFailed] = useState(false)
  const storeName = getStoreName()
  const whatsappUrl = getWhatsAppUrl()
  const socialLinks = getSocialLinks()
  const isDemoStore = /^demo store(?: pro)?$/i.test(storeName)
  const logo = isDemoStore ? "/demo-store-pro.svg" : storeConfig.logo

  const email = String(storeConfig.contact?.email || "").trim()
  const phone = String(storeConfig.contact?.phone || "").trim()
  const phoneHref = phone.replace(/[^\d+]/g, "")
  const address = String(storeConfig.contact?.address || "").trim()
  const hours = String(storeConfig.contact?.hours || "").trim()
  const hasContact = Boolean(email || phone || address || hours || whatsappUrl)

  const footerText = String(storeConfig.footer?.text || "").trim()

  const copyright = String(
    storeConfig.footer?.copyrightText || "© {year} {storeName}"
  )
    .replaceAll("{year}", String(new Date().getFullYear()))
    .replaceAll("{storeName}", storeName)

  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div
          className={hasContact
            ? "footer-content footer-content--with-contact"
            : "footer-content"}
        >
          <div className="footer-brand">
            <Link to="/" className="footer-store-name">
              {isDemoStore && !logoFailed ? (
                <img
                  src={logo}
                  alt="Demo Store PRO"
                  className="footer-wordmark"
                  width={184}
                  height={40}
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <>
                  {!isDemoStore && logo && !logoFailed && (
                    <img
                      src={logo}
                      alt=""
                      className="footer-logo"
                      width={38}
                      height={38}
                      onError={() => setLogoFailed(true)}
                    />
                  )}
                  <span>{isDemoStore ? "Demo Store PRO" : storeName}</span>
                </>
              )}
            </Link>

            {footerText && <p>{footerText}</p>}
          </div>

          <div className="footer-navigation">
            <nav className="footer-links" aria-labelledby="footer-shop-title">
              <h2 id="footer-shop-title">Tienda</h2>

              <Link to="/">Inicio</Link>
              <Link to="/buscar">Buscar productos</Link>
              <Link to="/cart">Carrito</Link>
            </nav>

            {socialLinks.length > 0 && (
              <nav
                className="footer-social-section"
                aria-labelledby="footer-social-title"
              >
                <h2 id="footer-social-title">Seguinos</h2>

                <div className="footer-social-links">
                  {socialLinks.map(link => (
                    <a
                      key={`${link.label}-${link.url}`}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${link.label}, se abre en otra pestaña`}
                    >
                      {link.label}
                      <FiArrowUpRight aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </nav>
            )}
          </div>

          {hasContact && (
            <div className="footer-contact">
              <h2>Contacto</h2>

              {email && (
                <a className="footer-contact-item" href={`mailto:${email}`}>
                  <FiMail aria-hidden="true" />
                  <span>{email}</span>
                </a>
              )}

              {phone && (
                phoneHref.length > 1 ? (
                  <a className="footer-contact-item" href={`tel:${phoneHref}`}>
                    <FiPhone aria-hidden="true" />
                    <span>{phone}</span>
                  </a>
                ) : (
                  <p className="footer-contact-item">
                    <FiPhone aria-hidden="true" />
                    <span>{phone}</span>
                  </p>
                )
              )}

              {address && (
                <p className="footer-contact-item">
                  <FiMapPin aria-hidden="true" />
                  <span>{address}</span>
                </p>
              )}

              {hours && (
                <p className="footer-contact-item">
                  <FiClock aria-hidden="true" />
                  <span>{hours}</span>
                </p>
              )}

              {whatsappUrl && (
                <a
                  className="footer-whatsapp"
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Consultar por WhatsApp, se abre en otra pestaña"
                >
                  <FaWhatsapp aria-hidden="true" />
                  <span>Consultar por WhatsApp</span>
                  <FiArrowUpRight aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>

        <div className="footer-bottom">
          <p>{copyright}</p>
        </div>
      </div>
    </footer>
  )
}

export default Footer
