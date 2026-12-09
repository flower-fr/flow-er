/**
 * DataTable component — adapted to FL-UI classes (.table, .btn...).
 */

import { h, escapeHtml } from "../core/dom.js?v=104"

/**
 * Creates an FL-UI data table.
 * @param {Object} config
 * @param {Array} config.columns - [{ key, label, render?, sortable? }]
 * @param {Array} config.data
 * @param {number} [config.pageSize=10]
 * @param {Array} [config.actions] - [{ icon, label, onClick(row) }]
 * @param {string} [config.searchPlaceholder]
 * @param {Function} [config.onSearch]
 * @returns {Object} { el, setData, refresh }
 */
export function createDataTable(config) {
    const {
        columns = [],
        data = [],
        pageSize = 10,
        actions = [],
        searchPlaceholder = "Search...",
        onSearch = null,
    } = config

    let currentPage = 1
    let searchQuery = ""
    let sortKey = null
    let sortDir = 1

    const container = h("div", {})

    // --- Search bar ---
    const searchInput = h("input", {
        type: "search",
        class: "form-control",
        placeholder: searchPlaceholder,
        onInput: (e) => {
            searchQuery = e.target.value.toLowerCase()
            currentPage = 1
            render()
        },
    })
    const toolbar = h("div", { class: "bo-toolbar" }, [
        h("div", { class: "bo-search" }, [searchInput]),
    ])

    // --- FL-UI table ---
    const tableEl = h("table", { class: "table" })
    const thead = h("thead")
    const tbody = h("tbody")
    tableEl.appendChild(thead)
    tableEl.appendChild(tbody)
    const tableWrapper = h("div", { class: "bo-table-wrap" }, [tableEl])

    // --- Pagination ---
    const pageInfo = h("span", {})
    const paginationControls = h("div", { class: "bo-pagination-controls" })
    const pagination = h("div", { class: "bo-pagination" }, [pageInfo, paginationControls])

    container.appendChild(toolbar)
    container.appendChild(tableWrapper)
    container.appendChild(pagination)

    function getFilteredData() {
        let result = [...data]
        if (searchQuery) {
            if (onSearch) {
                result = onSearch(searchQuery, result)
            } else {
                result = result.filter((row) =>
                    columns.some((col) =>
                        !col.render && String(row[col.key] ?? "").toLowerCase().includes(searchQuery)
                    )
                )
            }
        }
        if (sortKey) {
            result.sort((a, b) => {
                const va = a[sortKey], vb = b[sortKey]
                if (va == null) return 1
                if (vb == null) return -1
                if (typeof va === "number" && typeof vb === "number") return (va - vb) * sortDir
                return String(va).localeCompare(String(vb)) * sortDir
            })
        }
        return result
    }

    function render() {
        const filtered = getFilteredData()
        const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
        if (currentPage > totalPages) currentPage = totalPages
        const start = (currentPage - 1) * pageSize
        const pageData = filtered.slice(start, start + pageSize)

        // Header
        thead.innerHTML = ""
        const headerRow = h("tr", {})
        for (const col of columns) {
            const th = h("th", { textContent: col.label })
            if (col.sortable) {
                th.style.cursor = "pointer"
                th.addEventListener("click", () => {
                    if (sortKey === col.key) sortDir = -sortDir
                    else { sortKey = col.key; sortDir = 1 }
                    render()
                })
                if (sortKey === col.key) th.textContent = col.label + (sortDir === 1 ? " ↑" : " ↓")
            }
            headerRow.appendChild(th)
        }
        if (actions.length > 0) headerRow.appendChild(h("th", { class: "bo-text-right", textContent: "Actions" }))
        thead.appendChild(headerRow)

        // Body
        tbody.innerHTML = ""
        if (pageData.length === 0) {
            const tr = h("tr", {})
            const td = h("td", {
                colspan: String(columns.length + (actions.length > 0 ? 1 : 0)),
                class: "bo-table-empty",
                textContent: "No data",
            })
            tr.appendChild(td)
            tbody.appendChild(tr)
        }
        for (const row of pageData) {
            const tr = h("tr", {})
            for (const col of columns) {
                const content = col.render ? col.render(row) : escapeHtml(row[col.key] ?? "—")
                const td = h("td", {})
                if (typeof content === "string") td.innerHTML = content
                else if (content instanceof HTMLElement) td.appendChild(content)
                tr.appendChild(td)
            }
            if (actions.length > 0) {
                const actionsTd = h("td", {})
                const actionsDiv = h("div", { class: "bo-row-actions" })
                for (const action of actions) {
                    actionsDiv.appendChild(h("button", {
                        class: "btn btn-outline-secondary btn-sm",
                        title: action.label,
                        html: action.icon,
                        onClick: () => action.onClick(row),
                    }))
                }
                actionsTd.appendChild(actionsDiv)
                tr.appendChild(actionsTd)
            }
            tbody.appendChild(tr)
        }

        // Pagination
        pageInfo.textContent = `${filtered.length} result(s) — page ${currentPage}/${totalPages}`
        paginationControls.innerHTML = ""
        paginationControls.appendChild(h("button", {
            textContent: "‹", disabled: currentPage <= 1,
            onClick: () => { currentPage--; render() },
        }))
        const maxVisible = 5
        let sp = Math.max(1, currentPage - Math.floor(maxVisible / 2))
        let ep = Math.min(totalPages, sp + maxVisible - 1)
        sp = Math.max(1, ep - maxVisible + 1)
        for (let p = sp; p <= ep; p++) {
            paginationControls.appendChild(h("button", {
                textContent: String(p), class: p === currentPage ? "active" : "",
                onClick: () => { currentPage = p; render() },
            }))
        }
        paginationControls.appendChild(h("button", {
            textContent: "›", disabled: currentPage >= totalPages,
            onClick: () => { currentPage++; render() },
        }))
    }

    render()

    return {
        el: container,
        setData(newData) { data.length = 0; data.push(...newData); currentPage = 1; render() },
        refresh: render,
    }
}
