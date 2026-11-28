import { searchWords } from "./commerce.js"

export function normalizeProductAttributes(attributes, { requireInfo = false } = {}) {
  const names = new Set()

  return (attributes ?? []).map(attribute => {
    const name = typeof attribute?.name === "string" ? attribute.name.trim() : ""
    if (!name) throw new Error("Completá el nombre de cada característica.")
    const key = searchWords(name).join(" ") || name.toLowerCase()
    if (names.has(key)) throw new Error("Hay características con nombres repetidos.")
    names.add(key)

    if (attribute.type === "info") {
      const value = String(attribute.value ?? "").trim()
      if (requireInfo && !value) throw new Error(`Completá el valor de «${name}».`)
      return { name, type: "info", value }
    }

    if (attribute.type !== "select" || !Array.isArray(attribute.options) ||
      attribute.options.some(option => typeof option !== "string")) {
      throw new Error(`Revisá las opciones de «${name}».`)
    }

    const options = [...new Set(attribute.options.map(option => option.trim()).filter(Boolean))]
    if (!options.length) throw new Error(`Agregá al menos una opción para «${name}».`)
    return { name, type: "select", options, required: attribute.required !== false }
  })
}
