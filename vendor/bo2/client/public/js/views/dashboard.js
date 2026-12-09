/**
 * Dashboard view — stats + bar chart, FL-UI styles.
 */

import { h, formatPrice } from "../core/dom.js?v=104"
import { layout } from "../components/layout.js?v=104"
import { mockApi } from "../services/mockData.js?v=104"

export async function dashboardView() {
    const stats = await mockApi.getStats()

    const statCards = [
        { icon: "💰", cls: "blue", label: "Revenue", value: formatPrice(stats.revenue), change: stats.revenueChange },
        { icon: "🛒", cls: "green", label: "Orders", value: String(stats.orders), change: stats.ordersChange },
        { icon: "👥", cls: "orange", label: "Users", value: stats.users.toLocaleString("fr-FR"), change: stats.usersChange },
        { icon: "📦", cls: "purple", label: "Products", value: String(stats.products), change: stats.productsChange },
    ].map((s) => h("div", { class: "bo-stat-card" }, [
        h("div", { class: `bo-stat-icon ${s.cls}`, textContent: s.icon }),
        h("div", {}, [
            h("div", { class: "bo-stat-value", textContent: s.value }),
            h("div", { class: "bo-stat-label", textContent: s.label }),
            h("div", {
                class: `bo-stat-change ${s.change >= 0 ? "up" : "down"}`,
                textContent: `${s.change >= 0 ? "▲" : "▼"} ${Math.abs(s.change)}% this month`,
            }),
        ]),
    ]))

    const statsGrid = h("div", { class: "bo-stats-grid" }, statCards)

    // Bar chart
    const maxValue = Math.max(...stats.chartData.map((d) => d.value))
    const bars = stats.chartData.map((d) =>
        h("div", { class: "bo-chart-bar", style: `height:${(d.value / maxValue) * 100}%;` }, [
            h("span", { class: "bo-chart-bar-value", textContent: (d.value / 1000).toFixed(1) + "k" }),
            h("span", { class: "bo-chart-bar-label", textContent: d.label }),
        ])
    )
    const chart = h("div", { class: "bo-chart" }, bars)

    const content = h("div", {}, [
        statsGrid,
        h("div", { class: "bo-card" }, [
            h("div", { class: "bo-card-header" }, [
                h("span", { class: "bo-card-title", textContent: "Monthly revenue" }),
            ]),
            h("div", { class: "bo-card-body" }, [chart]),
        ]),
    ])

    return layout("Dashboard", content)
}
