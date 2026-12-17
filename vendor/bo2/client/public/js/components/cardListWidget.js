/**
 * Built-in widget "bo2/cardList" — inline list shown in a card tab.
 *
 * Factory signature (same as module widgets): ({ row, params, t, h }) -> { el }
 *   - params: { entity: "...", <filterKey>: "<rowKey>", ... } — a string param value
 *     naming a key of the card row is resolved to the row value (ex. period_id: "id")
 *   - The widget config is fetched from /bo/cardList/<entity>?view=default
 *     (viewModel <entity>/<view>/cardList.js: properties, query, layout)
 *   - Data is fetched from GET /core/v1/<entity> with columns from layout,
 *     where from query.where (same row-key resolution), order/limit from query
 */

import { h, escapeHtml } from "../core/dom.js?v=110"
import { renderProperty } from "../core/propertyRenderer.js?v=115"

export default function createCardList({ row = {}, params = {}, t = (k, f) => f || k } = {}) {
    // A string param naming a row key maps to the row value (ex. "id" -> row.id)
    const resolve = (v) => (typeof v === "string" && row && v in row ? row[v] : v)
    const resolvedParams = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, resolve(v)]))
    const entity = resolvedParams.entity

    const el = h("div", { class: "bo-cardlist" })

    function showMessage(text, cls) {
        el.innerHTML = ""
        el.appendChild(h("p", { class: `bo-cardlist-msg ${cls}`, textContent: text }))
    }

    function renderRows(model, rows) {
        const properties = model.properties || {}
        const layout = model.layout || {}
        const keys = Object.keys(layout).length ? Object.keys(layout) : Object.keys(properties)

        el.innerHTML = ""
        if (!rows.length) {
            showMessage(t("noData", "Aucune donnée"), "bo-cardlist-empty")
            return
        }
        const table = h("table", { class: "bo-cardlist-table" })
        const thead = h("thead")
        const headRow = h("tr")
        for (const key of keys) {
            const def = { ...(properties[key] || {}), ...(layout[key] || {}) }
            headRow.appendChild(h("th", { textContent: def.label || key }))
        }
        thead.appendChild(headRow)
        table.appendChild(thead)
        const tbody = h("tbody")
        for (const r of rows) {
            const tr = h("tr")
            for (const key of keys) {
                const def = { ...(properties[key] || {}), ...(layout[key] || {}) }
                const cell = renderProperty(key, def, "list", r[key], r, t)
                const td = h("td")
                if (cell instanceof HTMLElement) td.appendChild(cell)
                else td.innerHTML = cell != null ? String(cell) : ""
                tr.appendChild(td)
            }
            tbody.appendChild(tr)
        }
        table.appendChild(tbody)
        el.appendChild(table)
    }

    async function load() {
        if (!entity) {
            showMessage(t("error", "Erreur"), "bo-cardlist-error")
            return
        }
        showMessage(t("loading", "Chargement…"), "bo-cardlist-loading")
        try {
            // The cardList config is served by the list entity itself
            // (ex. /bo/cardList/cours_evaluation_subscription): bo/action natively
            // expands its properties/acl from that entity
            const cfgRes = await fetch(`/bo/cardList/${entity}?view=default`, { credentials: "include" })
            if (!cfgRes.ok) throw new Error(`HTTP ${cfgRes.status}`)
            const model = await cfgRes.json()

            const query = model.query || {}
            const whereParts = Object.entries(query.where || {})
                .map(([k, v]) => `${k}:=,${resolve(v)}`)
            const where = whereParts.join("|")
            const layout = model.layout || {}
            const properties = model.properties || {}
            const keys = Object.keys(layout).length ? Object.keys(layout) : Object.keys(properties)
            // computed link columns (type "link") are not displayed, but the row keys
            // named in their params (ex. evaluation_id, subscription_id) must be fetched
            const linkParamKeys = []
            const colKeys = keys.filter((k) => {
                const def = { ...(properties[k] || {}), ...(layout[k] || {}) }
                if (def.type === "link") {
                    if (Array.isArray(def.params)) linkParamKeys.push(...def.params)
                    return false
                }
                return true
            })
            const cols = [...new Set(["id", ...colKeys, ...linkParamKeys])].join(",")
            const limit = query.limit || 200
            const order = query.order
                ? Object.entries(query.order).map(([k, d]) => (d === "desc" || d === "DESC" ? `-${k}` : k)).join(",")
                : ""
            const url = `/core/v1/${entity}?columns=${cols}&limit=${limit}` +
                (where ? `&where=${encodeURIComponent(where)}` : "") +
                (order ? `&order=${order}` : "")
            const res = await fetch(url, { credentials: "include" })
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data = await res.json()
            const rows = Array.isArray(data) ? data : (data.rows || [])
            renderRows(model, rows)
        } catch (e) {
            showMessage(`${t("error", "Erreur")} : ${escapeHtml(e.message)}`, "bo-cardlist-error")
        }
    }

    load()

    return { el }
}
