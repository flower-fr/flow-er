/**
 * Products view — catalog CRUD, FL-UI styles.
 */

import { h, escapeHtml, formatPrice } from "../core/dom.js?v=104"
import { layout } from "../components/layout.js?v=104"
import { createDataTable } from "../components/dataTable.js?v=104"
import { openModal, confirmDialog } from "../components/modal.js?v=104"
import { createForm } from "../components/form.js?v=104"
import { toast } from "../components/toast.js?v=104"
import { mockApi } from "../services/mockData.js?v=104"

const CATEGORY_OPTIONS = [
    { value: "Peripherals", label: "Peripherals" },
    { value: "Monitors", label: "Monitors" },
    { value: "Audio", label: "Audio" },
    { value: "Video", label: "Video" },
    { value: "Accessories", label: "Accessories" },
    { value: "Office", label: "Office" },
]
const STATUS_OPTIONS = [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
]

const stockBadge = (stock) => {
    if (stock === 0) return "<span class=\"badge badge-danger\">Out of stock</span>"
    if (stock < 20) return `<span class="badge badge-warning">Low (${stock})</span>`
    return `<span class="badge badge-success">${stock} in stock</span>`
}

export async function productsView() {
    const products = await mockApi.getProducts()

    function openProductModal(product = null) {
        const isEdit = !!product
        const form = createForm({
            fields: [
                { name: "name", label: "Product name", type: "text", required: true, placeholder: "e.g. Mechanical keyboard" },
                { name: "price", label: "Price (€)", type: "number", required: true, min: 0, step: 0.01, placeholder: "0.00" },
                { name: "stock", label: "Stock", type: "number", required: true, min: 0, step: 1, placeholder: "0" },
                { name: "category", label: "Category", type: "select", required: true, options: CATEGORY_OPTIONS },
                { name: "status", label: "Status", type: "select", required: true, options: STATUS_OPTIONS },
            ],
            initialValues: product ? { ...product } : {},
            submitLabel: isEdit ? "Update" : "Create",
            onSubmit: async (values) => {
                try {
                    const payload = { ...values, price: parseFloat(values.price), stock: parseInt(values.stock, 10) }
                    if (isEdit) { await mockApi.updateProduct(product.id, payload); toast("Product updated.", "success") }
                    else { await mockApi.createProduct(payload); toast("Product created.", "success") }
                    modal.close()
                    window.location.reload()
                } catch (err) { toast(err.message, "error") }
            },
        })
        const modal = openModal({
            title: isEdit ? "Edit product" : "New product",
            body: form,
        })
    }

    const table = createDataTable({
        columns: [
            { key: "id", label: "ID", sortable: true },
            { key: "name", label: "Product", sortable: true },
            { key: "category", label: "Category", sortable: true },
            { key: "price", label: "Price", sortable: true, render: (row) => escapeHtml(formatPrice(row.price)) },
            { key: "stock", label: "Stock", sortable: true, render: (row) => stockBadge(row.stock) },
        ],
        data: products,
        pageSize: 5,
        searchPlaceholder: "Search a product...",
        actions: [
            { icon: "✏️", label: "Edit", onClick: (row) => openProductModal(row) },
            {
                icon: "🗑️", label: "Delete",
                onClick: async (row) => {
                    const ok = await confirmDialog(`Delete <strong>${escapeHtml(row.name)}</strong>?`)
                    if (ok) {
                        try { await mockApi.deleteProduct(row.id); toast("Product deleted.", "success"); window.location.reload() }
                        catch (err) { toast(err.message, "error") }
                    }
                },
            },
        ],
    })

    const content = h("div", {}, [
        h("div", { class: "bo-card" }, [
            h("div", { class: "bo-card-header" }, [
                h("span", { class: "bo-card-title", textContent: "Product catalog" }),
                h("button", { class: "btn btn-primary btn-sm", onClick: () => openProductModal() }, ["+ New product"]),
            ]),
            h("div", { class: "bo-card-body" }, [table.el]),
        ]),
    ])

    return layout("Products", content)
}
