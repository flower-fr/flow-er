/**
 * ListView component — main data table driven by a viewModel "list" definition.
 *
 * Features:
 *   - Sticky header, vertical scroll (default limit 1000 rows) + horizontal scroll
 *   - Default sort from list.params.order (arrow shown, first click inverts)
 *   - Sortable columns (property "anchor": 1st click = asc, 2nd click = desc)
 *   - Primary link magnifier per row opens the detail card
 *   - Row checkboxes + global check-all at top AND bottom
 *   - Shift+click selects (and visually checks) the range from last checked row
 *   - Empty columns hidden; footer shows displayed count + load-more ellipsis
 *   - Active row stays highlighted while the card is open
 */

import { h } from "../core/dom.js?v=110"
import { renderProperty, visibleColumns } from "../core/propertyRenderer.js?v=115"
import { computeConsistencyIssues, isConflictCell } from "../core/consistency.js?v=110"

const DEFAULT_LIMIT = 1000

/**
 * Creates the list view.
 * @param {Object} config
 * @param {Object} config.properties - viewModel list properties
 * @param {Array} config.rows - Data rows
 * @param {Object} [config.defaultOrder] - { key: "asc"|"desc" } from list.params.order
 * @param {Function} [config.onOpenCard] - Called with the row when magnifier clicked
 * @param {Function} [config.onSelectionChange] - Called with selected row ids
 * @param {number} [config.limit=1000] - Max rows rendered (load-more adds 1000)
 * @returns {Object} { el, setRows, getSelection, clearSelection, setActiveRow }
 */
export function createListView(config) {
    let {
        properties = {},
        rows = [],
        defaultOrder = null,
        onOpenCard = () => {},
        onSelectionChange = () => {},
        t = (k, f) => f || k,
        limitParam = null,
        limit = DEFAULT_LIMIT,
        onSort = null,   // async ({ key, dir }) — server-side sort refetch; null = local sort
        onLoadMore = null, // async () — server-side refetch with doubled limit
        getSearchDate = null, // () => search date string (JJ/MM/AAAA or ISO) used to highlight/scroll the current group
        consistency = null, // list params.consistency — planning conflict detection (conflictResources)
        consistencyAllRows = null, // all table rows (unfiltered) used to compute conflicts
    } = config

    // row id -> conflict issues (computed at creation and recomputed on each setRows)
    let issuesById = consistency ? computeConsistencyIssues({ rows: consistencyAllRows || rows, rules: consistency.rules }) : new Map()

    // Default sort from params.order
    let sortKey = defaultOrder ? Object.keys(defaultOrder)[0] : null
    let sortDir = defaultOrder ? (defaultOrder[sortKey] === "desc" ? -1 : 1) : 1
    // Grouping (V1 "group" attribute on the order property, ex. time_slot: group "week")
    let grouping = (sortKey && properties[sortKey] && properties[sortKey].group) || null
    const foldedGroups = new Set() // group prefixes currently folded
    let selected = new Set()
    let lastCheckedIndex = null
    let activeRowId = null
    // Resolve limit from params.limit: number or responsive { md, sd }
    function resolveLimit() {
        if (!limitParam) return limit
        if (typeof limitParam === "number") return limitParam
        // sd = small device (<= 900px), md = medium and up
        return window.matchMedia("(max-width: 900px)").matches
            ? (limitParam.sd || limitParam.md || limit)
            : (limitParam.md || limit)
    }
    let stepLimit = resolveLimit()
    let displayedLimit = stepLimit
    // Re-apply responsive limit on viewport change
    window.matchMedia("(max-width: 900px)").addEventListener("change", () => {
        stepLimit = resolveLimit()
        displayedLimit = Math.max(displayedLimit, stepLimit)
        render()
    })

    const container = h("div", { class: "bo-list-container" })
    const table = h("table", { class: "table bo-list-table" })
    const thead = h("thead")
    const tbody = h("tbody")
    table.appendChild(thead)
    table.appendChild(tbody)
    const tfoot = h("tfoot")
    table.appendChild(tfoot)
    container.appendChild(table)

    function getVisibleCols() {
        return visibleColumns(properties, rows.slice(0, displayedLimit))
    }

    function sortedRows() {
        const result = [...rows]
        if (sortKey) {
            const def = properties[sortKey]
            result.sort((a, b) => {
                const va = a[sortKey]
                const vb = b[sortKey]
                if (va == null && vb == null) return 0
                if (va == null) return 1
                if (vb == null) return -1
                if (def && def.type === "date") return (new Date(va) - new Date(vb)) * sortDir
                if (typeof va === "number" && typeof vb === "number") return (va - vb) * sortDir
                return String(va).localeCompare(String(vb)) * sortDir
            })
        }
        return result
    }

    function rowId(row, index) {
        return row.id != null ? row.id : index
    }

    /* ---------- grouping (month / week / day) on the sorted date/datetime column ---------- */
    const MOIS_FR = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"]
    const DOW_FR = ["Di", "Lu", "Ma", "Me", "Je", "Ve", "Sa"]

    // ISO week number + week-year of a date
    function isoWeekYear(d) {
        const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
        const dayNum = date.getUTCDay() || 7
        date.setUTCDate(date.getUTCDate() + 4 - dayNum) // Thursday of the current week
        const year = date.getUTCFullYear()
        const yearStart = new Date(Date.UTC(year, 0, 1))
        const week = Math.ceil((((date - yearStart) / 86400000) + 1) / 7)
        return { year, week }
    }

    function dateOf(value) {
        const iso = String(value || "").substr(0, 10)
        const d = new Date(`${iso}T00:00:00`)
        return isNaN(d.getTime()) ? null : d
    }

    // Group prefix of a sort value for the current grouping unit
    function groupPrefixOf(value) {
        if (!value) return ""
        if (grouping === "month") return String(value).substr(0, 7)
        if (grouping === "day") return String(value).substr(0, 10)
        if (grouping === "week") {
            const d = dateOf(value)
            if (!d) return String(value)
            const { year, week } = isoWeekYear(d)
            return `${year}-S${String(week).padStart(2, "0")}`
        }
        return String(value)
    }

    // Display label of a group prefix
    function groupLabel(prefix) {
        if (!prefix) return ""
        if (grouping === "month") {
            const [y, m] = prefix.split("-")
            return `${MOIS_FR[Number(m) - 1]} ${y}`
        }
        if (grouping === "week") return prefix
        if (grouping === "day") {
            const d = dateOf(prefix)
            return d ? `${DOW_FR[d.getDay()]} ${prefix.substr(8, 2)}/${prefix.substr(5, 2)}/${prefix.substr(0, 4)}` : prefix
        }
        return prefix
    }

    // Prefix of a date value (JJ/MM/AAAA or ISO) for the current grouping unit
    function prefixOfDate(v) {
        if (!v) return ""
        // normalize JJ/MM/AAAA -> ISO
        const m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/)
        if (m) v = `${m[3]}-${m[2]}-${m[1]}`
        return groupPrefixOf(v)
    }

    // Prefix of the current search date (fallback: today) — scroll target
    function currentGroupPrefix() {
        let v = null
        if (getSearchDate) { try { v = getSearchDate() } catch { /* ignore */ } }
        if (!v) v = new Date().toISOString()
        return prefixOfDate(v)
    }

    // Prefix of today — highlighted in italic (independent of the search date)
    function todayGroupPrefix() {
        return prefixOfDate(new Date().toISOString())
    }

    function notifySelection() {
        onSelectionChange(Array.from(selected))
    }

    function sortArrow(dir) {
        // Triangle without vertical stem: ▲ asc, ▼ desc
        return `<span class="bo-sort-arrow">${dir === 1 ? "▲" : "▼"}</span>`
    }

    function renderHeader(cols) {
        thead.innerHTML = ""
        const tr = h("tr", {})

        const thCheck = h("th", { class: "bo-list-check-col" })
        // Reflect the current selection (ex. all rows checked via this header checkbox)
        const visibleAll = sortedRows().slice(0, displayedLimit)
        const allChecked = visibleAll.length > 0 && visibleAll.every((r, i) => selected.has(rowId(r, i)))
        thCheck.appendChild(h("input", {
            type: "checkbox",
            class: "form-check-input",
            "aria-label": t("checkAll", "Select all"),
            ...(allChecked ? { checked: true } : {}),
            onChange: (e) => {
                const visible = sortedRows().slice(0, displayedLimit)
                if (e.target.checked) visible.forEach((r, i) => selected.add(rowId(r, i)))
                else visible.forEach((r, i) => selected.delete(rowId(r, i)))
                lastCheckedIndex = null
                renderBody()
                renderFooter(getVisibleCols())
                notifySelection()
            },
        }))
        tr.appendChild(thCheck)
        tr.appendChild(h("th", { class: "bo-list-action-col" }))

        for (const key of cols) {
            const def = properties[key]
            const th = h("th", {})
            th.appendChild(document.createTextNode(def.label || key))
            if (def.anchor) {
                th.classList.add("bo-sortable")
                th.setAttribute("role", "button")
                th.setAttribute("tabindex", "0")
                th.addEventListener("click", () => {
                    // First click on the default-sorted column inverts the direction
                    if (sortKey === key) sortDir = -sortDir
                    else { sortKey = key; sortDir = 1 }
                    grouping = (properties[key] && properties[key].group) || null
                    foldedGroups.clear()
                    renderHeader(cols)
                    if (onSort) {
                        // Server-side sort: refetch with order param (partial lists must be re-queried)
                        onSort({ key, dir: sortDir === 1 ? "asc" : "desc" })
                    } else {
                        renderBody()
                        renderFooter(cols) // move counter + stats to the newly sorted column
                    }
                })
                if (sortKey === key) {
                    th.innerHTML += sortArrow(sortDir)
                    // /M /S /J grouping menu on the sorted date/datetime column (V1 behavior)
                    if (def.group && (def.type === "date" || def.type === "datetime")) {
                        const menu = h("span", { class: "bo-group-menu" })
                        for (const g of ["month", "week", "day"]) {
                            const label = t(g === "month" ? "Month" : g === "week" ? "Week" : "Day", g === "month" ? "Mois" : g === "week" ? "Semaine" : "Jour").charAt(0).toUpperCase()
                            const link = h("a", {
                                href: "#",
                                class: `bo-grp-link ${grouping === g ? "active" : ""}`,
                                title: t(g === "month" ? "Month" : g === "week" ? "Week" : "Day", g === "month" ? "Mois" : g === "week" ? "Semaine" : "Jour"),
                                textContent: `/${label}`,
                                onClick: (e) => {
                                    e.preventDefault()
                                    e.stopPropagation() // do not trigger the sort
                                    grouping = g
                                    foldedGroups.clear()
                                    renderHeader(cols)
                                    renderBody()
                                    scrollToCurrentGroup()
                                },
                            })
                            menu.appendChild(link)
                        }
                        th.appendChild(menu)
                    }
                }
            }
            tr.appendChild(th)
        }
        thead.appendChild(tr)
    }

    // Smoothly scroll the list container so the group of the current search date is centered
    // (animated from the current scroll position, not a jump)
    function scrollToCurrentGroup() {
        const prefix = currentGroupPrefix()
        const el = tbody.querySelector(`tr.bo-list-group[data-group="${prefix}"]`)
        if (!el) return
        const rect = el.getBoundingClientRect()
        const crect = container.getBoundingClientRect()
        const target = container.scrollTop + (rect.top - crect.top) - container.clientHeight / 2 + rect.height / 2
        const start = container.scrollTop
        const dist = target - start
        if (Math.abs(dist) < 2) return
        if (typeof requestAnimationFrame !== "function") { container.scrollTop = target; return }
        const duration = Math.min(700, 150 + Math.abs(dist) / 2) // ms, capped
        const t0 = performance.now()
        const step = (now) => {
            const p = Math.min(1, (now - t0) / duration)
            const ease = 1 - Math.pow(1 - p, 3) // easeOutCubic
            container.scrollTop = start + dist * ease
            if (p < 1) requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
    }

    function renderBody() {
        tbody.innerHTML = ""
        const cols = getVisibleCols()
        const visible = sortedRows().slice(0, displayedLimit)

        // Group rows by the sort value prefix when the sorted column carries a "group" attribute
        const useGrouping = !!(grouping && sortKey && properties[sortKey] && properties[sortKey].group)
        const groups = [] // [{ prefix, rows: [{row, i}] }]
        if (useGrouping) {
            for (let i = 0; i < visible.length; i++) {
                const prefix = groupPrefixOf(visible[i][sortKey])
                const last = groups[groups.length - 1]
                if (last && last.prefix === prefix) last.rows.push({ row: visible[i], i })
                else groups.push({ prefix, rows: [{ row: visible[i], i }] })
            }
        }
        const currentPrefix = useGrouping ? todayGroupPrefix() : null

        const renderRow = (row, i) => {
            const id = rowId(row, i)
            const tr = h("tr", { "data-row-id": String(id) })
            if (activeRowId === id) tr.classList.add("bo-row-active")

            const tdCheck = h("td", { class: "bo-list-check-col" })
            const cb = h("input", {
                type: "checkbox",
                class: "form-check-input",
                "aria-label": `${t("selectRow", "Select row")} ${id}`,
                ...(selected.has(id) ? { checked: true } : {}),
                onClick: (e) => {
                    if (e.shiftKey && lastCheckedIndex != null) {
                        const start = Math.min(lastCheckedIndex, i)
                        const end = Math.max(lastCheckedIndex, i)
                        for (let j = start; j <= end; j++) selected.add(rowId(visible[j], j))
                        lastCheckedIndex = i
                        renderBody() // visually check the whole range
                    } else {
                        if (selected.has(id)) selected.delete(id)
                        else selected.add(id)
                        lastCheckedIndex = i
                    }
                    renderFooter(getVisibleCols())
                    notifySelection()
                },
            })
            tdCheck.appendChild(cb)
            tr.appendChild(tdCheck)

            // Magnifier: plain primary link (airy, repeated per row)
            const tdAction = h("td", { class: "bo-list-action-col" })
            tdAction.appendChild(h("a", {
                class: "bo-link-primary bo-open-card",
                href: "#",
                title: t("viewDetails", "View details"),
                "aria-label": t("viewDetails", "View details"),
                html: "<i class=\"fas fa-search\"></i>",
                onClick: (e) => { e.preventDefault(); onOpenCard(row) },
            }))
            tr.appendChild(tdAction)

            for (const key of cols) {
                const def = properties[key]
                // Grouped by day: the group header already shows the day -> detail rows show only the time
                const content = (useGrouping && grouping === "day" && key === sortKey)
                    ? String(row[key] || "").substr(11, 5)
                    : renderProperty(key, def, "list", row[key], row)
                const td = h("td", {})
                // Planning conflict: highlight the configured columns (danger) on conflicting rows
                if (consistency && isConflictCell(issuesById, id, consistency, key)) td.classList.add("bo-cell-danger")
                if (typeof content === "string") td.innerHTML = content || ""
                else if (content instanceof HTMLElement) td.appendChild(content)
                tr.appendChild(td)
            }
            return tr
        }

        if (useGrouping) {
            // One header row per group: fold glyph + label (italic when it is the current group)
            for (const g of groups) {
                const folded = foldedGroups.has(g.prefix)
                const head = h("tr", { class: "bo-list-group", "data-group": g.prefix })
                head.appendChild(h("td", { class: "bo-list-check-col" }))
                const tdFold = h("td", { class: "bo-list-action-col" })
                tdFold.appendChild(h("a", {
                    href: "#",
                    class: "bo-link-primary bo-group-fold",
                    title: folded ? t("unfold", "Déplier") : t("fold", "Plier"),
                    "aria-label": folded ? t("unfold", "Déplier") : t("fold", "Plier"),
                    html: `<i class="fas ${folded ? "fa-angle-down" : "fa-angle-up"}"></i>`,
                    onClick: (e) => {
                        e.preventDefault()
                        if (foldedGroups.has(g.prefix)) foldedGroups.delete(g.prefix)
                        else foldedGroups.add(g.prefix)
                        renderBody()
                    },
                }))
                head.appendChild(tdFold)
                const tdLabel = h("td", {
                    class: `bo-list-group-label ${g.prefix === currentPrefix ? "bo-grp-current" : ""}`,
                    textContent: groupLabel(g.prefix),
                })
                head.appendChild(tdLabel)
                if (cols.length > 1) head.appendChild(h("td", { colspan: String(cols.length - 1) }))
                tbody.appendChild(head)
                for (const { row, i } of g.rows) {
                    const tr = renderRow(row, i)
                    if (folded) tr.style.display = "none"
                    tbody.appendChild(tr)
                }
            }
        } else {
            for (let i = 0; i < visible.length; i++) tbody.appendChild(renderRow(visible[i], i))
        }

        if (visible.length === 0) {
            const tr = h("tr", {})
            tr.appendChild(h("td", {
                colspan: String(cols.length + 2),
                class: "bo-table-empty",
                textContent: t("noData", "No data"),
            }))
            tbody.appendChild(tr)
        }
    }

    /**
     * Computes stats for a column over the visible rows.
     * Numeric column -> sum, mean, stddev, mode.
     * Select/modal column -> distribution per modality.
     */
    function computeColumnStats(key, visible) {
        const def = properties[key] || {}
        const values = visible.map((r) => r[key]).filter((v) => v != null && v !== "")
        if (values.length === 0) return null

        // Select / modal variable -> distribution
        if (def.type === "select" && def.modalities) {
            const dist = {}
            for (const v of values) {
                const label = (def.modalities[String(v)] || {}).label || String(v)
                dist[label] = (dist[label] || 0) + 1
            }
            return { kind: "distribution", dist }
        }

        // Numeric column -> sum, mean, stddev, mode
        const nums = values.map(Number).filter((n) => !isNaN(n))
        if (nums.length === values.length && nums.length > 0) {
            const sum = nums.reduce((a, b) => a + b, 0)
            const mean = sum / nums.length
            const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length
            const stddev = Math.sqrt(variance)
            const freq = {}
            for (const n of nums) freq[n] = (freq[n] || 0) + 1
            const mode = Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0]
            return { kind: "numeric", sum, mean, stddev, mode, count: nums.length }
        }
        return null
    }

    function renderFooter(cols) {
        tfoot.innerHTML = ""
        const all = sortedRows()
        if (all.length === 0) return
        const visible = all.slice(0, displayedLimit)
        const allChecked = visible.length > 0 && visible.every((r, i) => selected.has(rowId(r, i)))
        const tr = h("tr", { class: "bo-list-footer-row" })

        // Cell 1: global checkbox
        const tdCheck = h("td", { class: "bo-list-check-col" })
        tdCheck.appendChild(h("input", {
            type: "checkbox",
            class: "form-check-input",
            "aria-label": t("checkAll", "Select all"),
            ...(allChecked ? { checked: true } : {}),
            onChange: (e) => {
                if (e.target.checked) visible.forEach((r, i) => selected.add(rowId(r, i)))
                else visible.forEach((r, i) => selected.delete(rowId(r, i)))
                lastCheckedIndex = null
                renderBody()
                renderFooter(cols)
                notifySelection()
            },
        }))
        tr.appendChild(tdCheck)

        // Cell 2: magnifier column — selection count + load-more ellipsis below
        const tdAction = h("td", { class: "bo-list-action-col bo-footer-action" })
        const actionStack = h("div", { style: "display:flex;flex-direction:column;align-items:center;gap:.15rem;" }, [
            h("span", { class: "bo-list-count", textContent: selected.size > 0 ? `${selected.size}` : "" }),
        ])
        if (all.length >= displayedLimit) {
            actionStack.appendChild(h("button", {
                class: "btn btn-outline-primary btn-sm bo-load-more",
                title: t("loadMore", "Load 1000 more"),
                "aria-label": t("loadMore", "Load 1000 more"),
                html: "<i class=\"fas fa-ellipsis-h\"></i>",
                onClick: () => {
                    if (onLoadMore) onLoadMore() // server-side refetch with doubled limit
                    else { displayedLimit += stepLimit; renderBody(); renderFooter(cols) }
                },
            }))
        }
        tdAction.appendChild(actionStack)
        tr.appendChild(tdAction)

        // Cells 3+: one per column; the sorted column gets the displayed counter + stats on hover
        for (const key of cols) {
            const td = h("td", { class: "bo-footer-cell" })
            if (key === sortKey) {
                const stats = computeColumnStats(key, visible)
                // "200" when everything is displayed, "200+" when the limit is reached and the load-more button shows
                const counterText = all.length >= displayedLimit ? `${visible.length}+` : `${visible.length}`
                const counter = h("span", { class: "bo-list-count", textContent: counterText })
                td.appendChild(counter)
                if (stats) {
                    td.classList.add("bo-footer-stats")
                    const panel = h("div", { class: "bo-stats-panel" })
                    if (stats.kind === "numeric") {
                        panel.appendChild(h("div", {}, [`Σ ${stats.sum}`]))
                        panel.appendChild(h("div", {}, [`μ ${stats.mean.toFixed(2)}`]))
                        panel.appendChild(h("div", {}, [`σ ${stats.stddev.toFixed(2)}`]))
                        panel.appendChild(h("div", {}, [`mode ${stats.mode}`]))
                    } else {
                        for (const [label, count] of Object.entries(stats.dist)) {
                            panel.appendChild(h("div", {}, [`${label}: ${count}`]))
                        }
                    }
                    td.appendChild(panel)
                }
            }
            tr.appendChild(td)
        }
        tfoot.appendChild(tr)
    }

    function render() {
        const cols = getVisibleCols()
        renderHeader(cols)
        renderBody()
        renderFooter(cols)
    }

    render()
    // After mount, center the list on the group of the current search date
    setTimeout(() => { if (grouping) scrollToCurrentGroup() }, 0)

    return {
        el: container,
        setRows(newRows, newLimit = null) {
            rows = newRows
            selected = new Set()
            lastCheckedIndex = null
            if (newLimit != null) displayedLimit = newLimit
            // Recompute planning conflicts over the new rows (params.consistency)
            issuesById = consistency ? computeConsistencyIssues({ rows: consistencyAllRows || rows, rules: consistency.rules }) : new Map()
            render()
            if (grouping) scrollToCurrentGroup() // refetch -> re-center on the current group
        },
        setDisplayedLimit(n) {
            displayedLimit = n
            render()
        },
        getSelection() { return Array.from(selected) },
        clearSelection() {
            selected = new Set()
            lastCheckedIndex = null
            const cols = getVisibleCols()
            renderHeader(cols) // also unchecks the header select-all checkbox
            renderBody()
            renderFooter(cols)
            notifySelection()
        },
        setActiveRow(id) {
            activeRowId = id
            renderBody()
        },
        // Refresh the property definitions (ex. after a bo/list reload): link/vector
        // cells resolve their labels from def.rows / def.modalities computed
        // server-side by bo/list. Note: sort key and grouping are resolved at
        // creation and are NOT re-derived here.
        setProperties(newProperties) {
            properties = newProperties || {}
            render()
        },
        refresh: render,
        // Re-center on the group of the current search date (used when switching back to list view)
        scrollToCurrent() {
            if (grouping) scrollToCurrentGroup()
        },
    }
}
