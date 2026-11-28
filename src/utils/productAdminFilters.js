import { availableStock, searchWords } from "./commerce.js"

export const emptyProductFilters = {
  search: "",
  category: "",
  status: "",
  stock: "",
  features: ""
}

export function productMatchesAdminFilters(product, filters, terms = searchWords(filters.search)) {
  if (filters.category && filters.category !== product.category) return false
  if (filters.status && (product.active !== false) !== (filters.status === "active")) return false
  if (filters.stock && (availableStock(product) > 0) !== (filters.stock === "available")) return false
  if (filters.features === "featured" && product.featured !== true) return false
  if (filters.features === "with-options" && !product.attributes?.some(attribute => attribute?.type === "select")) return false
  if (filters.features === "without-attributes" && product.attributes?.length) return false
  if (!terms.length) return true

  const words = searchWords([product.id, product.name, product.sku,
    ...(product.variants || []).map(variant => variant?.sku)
  ].join(" "))
  return terms.every(term => words.some(word => word.startsWith(term)))
}
