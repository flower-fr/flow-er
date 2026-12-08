/**
 * Orders view — list with statuses, FL-UI styles.
 */

import { h, escapeHtml, formatPrice, formatDate } from "../core/dom.js?v=101"
import { layout } from "../components/layout.js?v=101"
import { createDataTable } from "../components/dataTable.js?v=101"
import { openModal } from "../components/modal.js?v=101"
import { mockApi } from "../services/mockData.js?v=101"

const orderStatusBadge = (status) => {
    const map = { "Delivered": "badge-success", "In progress": "badge-info", "Preparing": "badge-warning", "Cancelled": "badge-danger" }
    return `<span class="badge ${map[status] || "badge-info"}">${escapeHtml(status)}</span>`
}

export async function ordersView() {
    const orders = await mockApi.getOrders()

    function showDetail(order) {
        openModal({
            title: `Order ${order.id}`,
            body: `
        <dl class="bo-detail-grid">
          <dt>Customer</dt><dd>${escapeHtml(order.customer)}</dd>
          <dt>Date</dt><dd>${escapeHtml(formatDate(order.date))}</dd>
          <dt>Items</dt><dd>${order.items}</dd>
          <dt>Total</dt><dd><strong>${escapeHtml(formatPrice(order.total))}</strong></dd>
          <dt>Status</dt><dd>${orderStatusBadge(order.status)}</dd>
        </dl>
      `,
            actions: [{ label: "Close", class: "btn-outline-secondary" }],
        })
    }

    const table = createDataTable({
        columns: [
            { key: "id", label: "Reference", sortable: true },
            { key: "customer", label: "Customer", sortable: true },
            { key: "date", label: "Date", sortable: true, render: (row) => escapeHtml(formatDate(row.date)) },
            { key: "items", label: "Items", sortable: true },
            { key: "total", label: "Total", sortable: true, render: (row) => escapeHtml(formatPrice(row.total)) },
            { key: "status", label: "Status", render: (row) => orderStatusBadge(row.status) },
        ],
        data: orders,
        pageSize: 10,
        searchPlaceholder: "Search an order...",
        actions: [{ icon: "👁️", label: "View details", onClick: (row) => showDetail(row) }],
    })

    const content = h("div", {}, [
        h("div", { class: "bo-card" }, [
            h("div", { class: "bo-card-header" }, [
                h("span", { class: "bo-card-title", textContent: "Recent orders" }),
            ]),
            h("div", { class: "bo-card-body" }, [table.el]),
        ]),
    ])

    return layout("Orders", content)
}
