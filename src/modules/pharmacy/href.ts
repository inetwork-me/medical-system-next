/** Pharmacy links (v16.0). The product page takes the product id as a query param (static export). */
export const PHARMACY_HREF = "/pharmacy"
export const PRODUCTS_HREF = "/pharmacy/products"
export const productHref = (id: string) => `/pharmacy/products/product?id=${encodeURIComponent(id)}`
/** Batches & expiry filtered by one supplier (Suppliers row click). `everywhere`: over every branch the user may see, not the branch of the session. */
export const batchesBySupplierHref = (supplierId: string, everywhere = false) => `/pharmacy/batches?supplier=${encodeURIComponent(supplierId)}${everywhere ? "&branch=all" : ""}`
