/**
 * ViewModel engine — assembles the full back-office page from a flattened
 * viewModel (list + add + card + form + group + global + acl) received
 * from bo/:action/:entity?view=default.
 *
 * Layout:
 *   ┌────────────────────────────┬──────────────────┐
 *   │  listView (left)           │  right panel     │
 *   │  - sortable, scrollable    │  - add form      │
 *   │  - checkboxes + shift-range│  - card detail   │
 *   │  - magnifier → card        │  - group actions │
 *   └────────────────────────────┴──────────────────┘
 *
 * ACL: actions are hidden if the user role is not allowed.
 */

import { h, escapeHtml } from "./dom.js?v=110"
import { createListView } from "../components/listView.js?v=112"
import { createCalendarView } from "../components/calendarView.js?v=120"
import { openMailModal } from "../components/mailComposer.js?v=1"
import { createCardView } from "../components/cardView.js?v=110"
import { openFormView } from "../components/formView.js?v=114"
import { renderProperty, initWidgets, listProperties } from "./propertyRenderer.js?v=115"
import { createT, mergeTranslations } from "./i18n.js?v=110"
import computeScope from "./computeScope.js?v=2"
import { toast } from "../components/toast.js?v=110"

/**
 * Checks if a role is allowed for a given action per the acl viewModel.
 */
function isAllowed(acl, action, userRole) {
    if (!acl) return true
    const allowed = acl[action]
    if (!allowed) return true // no restriction declared
    if (!userRole) return false
    return allowed.includes(userRole)
}

/**
 * Runs an "export" global action: fetch the export config (bo/export/:entity),
 * fetch the rows matching the current add-panel where, and download the XLSX.
 */
async function runGlobalExport(action, entity, getWhere) {
    const cfgRes = await fetch(`/bo/export/${entity}?view=default`, { credentials: "include" })
    if (!cfgRes.ok) return
    const config = await cfgRes.json()
    const cols = Object.keys(config.properties || {}).join(",")
    const params = config.params || {}
    const orderParam = params.order
        ? Object.entries(params.order).map(([k, v]) => (String(v).toLowerCase() === "desc" ? `-${k}` : k)).join(",")
        : (action.order || "")
    const where = getWhere ? getWhere() : ""
    const url = `/core/v1/${entity}?columns=${cols}${orderParam ? `&order=${orderParam}` : ""}&limit=10000` +
        (where ? `&where=${encodeURIComponent(where)}` : "")
    const res = await fetch(url, { credentials: "include" })
    const data = res.ok ? await res.json() : { rows: [] }
    const rows = data.rows || []
    // fileName template: %s resolved from params (ex. "today" -> ISO date)
    const fparams = params.fileName || {}
    const rawToken = (fparams.params && fparams.params[0]) || ""
    const token = rawToken === "today" ? new Date().toISOString().split("T")[0] : rawToken
    const fileName = (fparams.template || "export.xlsx").replace("%s", token)
    const { exportXlsx } = await import("./exportXlsx.js?v=110")
    await exportXlsx(fileName, config, rows)
}

/**
 * Runs an "import" global action: parse the selected XLSX and POST the rows
 * to core/v1, then refresh the list.
 */
async function runGlobalImport(action, entity, file, onRefresh) {
    if (!file) return
    const { importXlsx } = await import("./exportXlsx.js?v=110")
    const rows = await importXlsx(file)
    if (!rows.length) return
    await fetch(`/core/v1/${entity}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(rows),
    })
    if (onRefresh) onRefresh()
}

/**
 * Renders the global actions (export / import / links) from global.json.
 * Called inside the right panel, below the add form. Each action is its own
 * block (some are mini-forms, ex. import + file input), separated by <hr>.
 * @param {Object} ctx - { entity, getWhere, onRefresh }
 */
function renderGlobalActions(globalModel, acl, userRole, container, ctx = {}) {
    if (!globalModel || !globalModel.actions) return
    // Wrapped in a card like the search panel
    const card = h("div", { class: "bo-global-card" })
    const bar = h("div", { class: "bo-global-actions", style: "margin-top:0;padding-top:0;border-top:none;" })
    let first = true
    for (const [key, action] of Object.entries(globalModel.actions)) {
        if (!isAllowed(acl, key, userRole)) continue
        if (!first) bar.appendChild(h("hr", { class: "bo-global-sep" }))
        first = false
        const block = h("div", { class: "bo-global-action" })
        const cls = action.class === "warning" ? "btn-warning" : (action.class ? `btn-${action.class}` : "btn-outline-primary")
        const icon = action.glyph ? `<i class="fas ${action.glyph}"></i> ` : ""
        const label = action.label || key
        if (action.type === "export") {
            block.appendChild(h("button", {
                class: `btn ${cls} btn-sm`,
                html: `${icon}${label}`,
                onClick: () => { runGlobalExport(action, ctx.entity, ctx.getWhere).catch((e) => console.error("[bo2] export failed:", e)) },
            }))
        } else if (action.type === "import" || action.type === "migration") {
            // Mini-form: file input + submit button
            const fileInput = h("input", { type: "file", class: "form-control form-control-sm", accept: ".xlsx" })
            block.appendChild(fileInput)
            block.appendChild(h("button", {
                class: `btn ${cls} btn-sm`,
                html: `${icon}${label}`,
                onClick: () => {
                    if (action.type === "import") {
                        runGlobalImport(action, ctx.entity || action.entity, fileInput.files[0], ctx.onRefresh)
                            .catch((e) => console.error("[bo2] import failed:", e))
                    } else {
                        console.log(`[bo2] global action: ${key}`, action)
                    }
                },
            }))
        } else if (action.type === "link") {
            // Plain link with %s placeholders resolved from action.params
            let href = action.value || "#"
            ;(action.params || []).forEach((p) => { href = href.replace("%s", p) })
            block.appendChild(h("a", { class: `btn ${cls} btn-sm`, href, target: "_blank", rel: "noopener", html: `${icon}${label}` }))
        } else {
            block.appendChild(h("button", {
                class: `btn ${cls} btn-sm`,
                html: `${icon}${label}`,
                onClick: () => console.log(`[bo2] global action: ${key}`, action),
            }))
        }
        bar.appendChild(block)
    }
    if (bar.childNodes.length > 0) {
        card.appendChild(bar)
        container.appendChild(card)
    }
}

/**
 * Collects current search/add field values from a panel.
 */
function collectSearchValues(panel, mergedProps) {
    const values = {}
    for (const key of Object.keys(mergedProps)) {
        
        const host = panel.querySelector(`#field-${key}`)
        if (!host) continue
        if (host._flMulti) { values[key] = host._flMulti.value; continue }
        if (host._flVector) {
            const labels = host._flVector.value
            values[key] = host._flVectorIds ? labels.map((l) => host._flVectorIds[l] != null ? host._flVectorIds[l] : l) : labels
            continue
        }
        if (host._flAutocomplete) { values[key] = host._flAutocomplete.value; continue }
        if (host._flDatepicker) { values[key] = host._flDatepicker.value; continue }
        // duration partage le widget timepicker : hh:mm -> minutes ; 0/vide -> "" (hors where)
        const def0 = mergedProps[key] || {}
        if (def0.type === "duration") {
            const raw = host._flTimepicker ? host._flTimepicker.value : (host.value || "")
            const m = /^(\d{1,2}):(\d{2})/.exec(raw || "")
            const mins = m ? Number(m[1]) * 60 + Number(m[2]) : 0
            values[key] = mins > 0 ? mins : ""
            continue
        }
        if (host._flTimepicker) { values[key] = host._flTimepicker.value; continue }
        if (host._dateFrame) {
            values[key] = host._dateFrame.date || ""
            if (host._dateFrame.dayOfWeekProperty && host._dateFrame.days && host._dateFrame.days.length) {
                values[host._dateFrame.dayOfWeekProperty] = host._dateFrame.days
            }
            continue
        }
        values[key] = host.value !== undefined ? host.value : ""
    }
    return values
}

/**
 * Parses a defaultValue date expression ("today", "today+3", "today-2", ISO date).
 * @returns {Date|null}
 */
function parseDefaultDate(val) {
    if (!val) return new Date()
    if (val === "today") return new Date()
    const m = String(val).match(/^today([+-]\d+)?$/)
    if (m) {
        const d = new Date()
        if (m[1]) d.setDate(d.getDate() + Number(m[1]))
        return d
    }
    const d = new Date(val)
    return isNaN(d.getTime()) ? null : d
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/**
 * Computes the {start, end} ISO range of a frame around a date.
 *   day: the date itself; week: monday-sunday; month: 1st-last of month;
 *   year: academic year, September 1st to August 31st.
 * @param {Date} d
 * @param {string} frame - "day" | "week" | "month" | "year"
 * @returns {{start: string, end: string}}
 */
function frameRange(d, frame) {
    let start, end
    if (frame === "week") {
        const dow = (d.getDay() + 6) % 7 // monday = 0
        start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow)
        end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
    } else if (frame === "month") {
        start = new Date(d.getFullYear(), d.getMonth(), 1)
        end = new Date(d.getFullYear(), d.getMonth() + 1, 0)
    } else if (frame === "year") {
        // Academic year: Sep 1st of the starting year to Aug 31st of the next
        const startYear = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1
        start = new Date(startYear, 8, 1)
        end = new Date(startYear + 1, 7, 31)
    } else {
        start = new Date(d.getFullYear(), d.getMonth(), d.getDate())
        end = start
    }
    return { start: iso(start), end: iso(end) }
}

/**
 * Resolves the effective field definitions of the bo/add search panel from the
 * "bo/add/:entity" config. The "layout" section pilots each field: any attribute
 * declared in layout.<key> overrides properties.<key>, with properties.<key> as
 * the default for backward compatibility. In particular "multiple" is driven by
 * layout.<key>.multiple when present (ex. layout.module_id: { multiple: true }
 * renders a multi-select), otherwise it falls back to properties.<key>.multiple.
 * Field order: layout keys first, then any remaining properties keys.
 * @param {Object} addModel - viewModel "add" ({ properties, layout })
 * @returns {{ keys: string[], defs: Object }} ordered keys and merged definitions
 */
export function addSearchFieldDefs(addModel = {}) {
    const properties = addModel.properties || {}
    const layout = addModel.layout || {}
    const keys = [...Object.keys(layout), ...Object.keys(properties).filter((k) => !(k in layout))]
    const defs = {}
    for (const key of keys) {
        // Layout pilots the field (multiple, required, type, ...); properties is the default
        defs[key] = { ...(properties[key] || {}), ...(layout[key] || {}) }
    }
    return { keys, defs }
}

/**
 * Computes the initial where clause from the add/search panel date+frame field:
 * the date defaults to defaultValue (or today) and the frame (day/week/month/year)
 * gives the between range. Ex: "start_date:between,2026-11-01,2026-11-30".
 * @param {Object} addModel - viewModel "add"
 * @returns {string} where clause ("" when no date+frame field)
 */
export function computeInitialWhere(addModel = {}) {
    const { keys, defs } = addSearchFieldDefs(addModel)
    for (const key of keys) {
        const def = defs[key]
        if (def.type !== "date" || !def.dayOfWeekProperty) continue
        const d = parseDefaultDate(def.defaultValue) || new Date()
        const r = frameRange(d, def.defaultFrame || "day")
        return `${key}:between,${r.start},${r.end}`
    }
    return ""
}

const WEEKDAY_LABELS = ["Lu", "Ma", "Me", "Je", "Ve", "Sa", "Di"] // monday = 0

/**
 * Enumerates all ISO dates in [start, end] whose weekday label is selected.
 * @param {string} startISO - YYYY-MM-DD
 * @param {string} endISO - YYYY-MM-DD
 * @param {Array} dayLabels - e.g. ["Lu", "Ma"]
 * @returns {Array} ISO date strings
 */
function datesInRange(startISO, endISO, dayLabels) {
    const out = []
    const cur = new Date(`${startISO}T00:00:00`)
    const end = new Date(`${endISO}T00:00:00`)
    while (cur <= end) {
        const label = WEEKDAY_LABELS[(cur.getDay() + 6) % 7]
        if (dayLabels.includes(label)) out.push(iso(cur))
        cur.setDate(cur.getDate() + 1)
    }
    return out
}

/**
 * Converts a DD/MM/YYYY date to ISO YYYY-MM-DD for the core API.
 */
function toISODate(v) {
    const m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/)
    if (m) return `${m[3]}-${m[2]}-${m[1]}`
    return String(v).slice(0, 10)
}

/**
 * Builds the core/v1 "where" query string (key:operator,value joined by |)
 * from the search/add field values.
 */
function buildWhere(values, mergedProps, panel = null) {
    const filters = []
    if (values.__keyword) filters.push(`keywords:contains,${values.__keyword}`)
    for (const key of Object.keys(mergedProps)) {
        const def = mergedProps[key]
        const v = values[key]
        if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) continue
        // Propriété link (linkEntity + linkId, ex. group_id sur cours_period) : on ne filtre pas
        // sur la colonne mais sur les id des lignes référencées dans rows[].links (union des fk)
        if (def.linkEntity && def.rows) {
            const selected = (Array.isArray(v) ? v : [v]).map(String)
            const fkIds = new Set()
            const rowsArr = Array.isArray(def.rows) ? def.rows : Object.values(def.rows)
            for (const r of rowsArr) {
                if (selected.includes(String(r.id)) && Array.isArray(r.links)) {
                    for (const l of r.links) fkIds.add(l.fk)
                }
            }
            if (fkIds.size) filters.push(`id:in,${[...fkIds].join(",")}`)
            continue
        }
        if (def.type === "date") {
            // between range depends on the frame selected in the date+frame picker;
            // when weekdays are selected, enumerate all matching dates in the range (in)
            const host = panel ? panel.querySelector(`#field-${key}`) : null
            const df = host && host._dateFrame ? host._dateFrame : null
            const frame = df ? df.frame : (def.defaultFrame || "day")
            const m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/)
            if (m) {
                const r = frameRange(new Date(+m[3], +m[2] - 1, +m[1]), frame)
                const days = df && df.days ? df.days : []
                const dates = days.length ? datesInRange(r.start, r.end, days) : []
                if (dates.length) filters.push(`${key}:in,${dates.join(",")}`)
                else filters.push(`${key}:between,${r.start},${r.end}`)
            } else {
                filters.push(`${key}:>=,${toISODate(v)}`)
            }
        } else if (Array.isArray(v)) {
            // Multi-select widgets hold labels: map them back to ids when modalities exist
            const ids = v.map((x) => {
                if (!def.modalities) return x
                const found = Object.keys(def.modalities).find((k) => def.modalities[k].label === x)
                return found != null ? found : x
            })
            filters.push(`${key}:in,${ids.join(",")}`)
        } else if (def.type === "select" || def.type === "vector" || def.type === "autocomplete") {
            filters.push(`${key}:in,${v}`)
        } else if (def.type === "time" || def.type === "duration") {
            filters.push(`${key}:=,${v}`)
        } else {
            filters.push(`${key}:contains,${v}`)
        }
    }
    return filters.join("|")
}

/**
 * Clears all search/add fields in a panel.
 */
function clearSearchFields(panel, mergedProps) {
    for (const key of Object.keys(mergedProps)) {
        const host = panel.querySelector(`#field-${key}`)
        if (!host) continue
        if (host._flMulti || host._flVector) {
            // Re-init the multi-select empty
            const items = Object.values(mergedProps[key].modalities || {}).map((m) => m.label)
            if (window.flMultiSelect) {
                host.innerHTML = ""
                host._flMulti = window.flMultiSelect(host, { items, selected: [], placeholder: (mergedProps[key].required ? "* " : "") + (mergedProps[key].label || "Select...") })
                host._flVector = host._flMulti
            }
            continue
        }
        if (host._dateFrame && host._dateFrameReset) {
            // Date+frame picker: restore config defaults (defaultValue date, defaultFrame, no weekday)
            host._dateFrameReset()
            continue
        }
        if (host._flDatepicker) {
            // Clear the datepicker input (dispatch input so widgets re-sync)
            const dpInput = host.querySelector("input")
            if (dpInput) {
                dpInput.value = ""
                dpInput.dispatchEvent(new Event("input"))
                dpInput.dispatchEvent(new Event("blur"))
            }
            host.dispatchEvent(new Event("change", { bubbles: true }))
            continue
        }
        if (host._flTimepicker) {
            host._flTimepicker.value = ""
            host.dispatchEvent(new Event("change", { bubbles: true }))
            continue
        }
        if (host.tagName === "SELECT") host.value = ""
        else host.value = ""
        // Notify label sync
        host.dispatchEvent(new Event("change", { bubbles: true }))
    }
}

/**
 * Resolves the "link upsert" group-action aspect (bulk add/remove of links) from
 * an EXPLICIT tab declaration:
 *   tab.links = { entity: "<linkTable>", fk: "<fkCol>", key: "<keyCol>" }
 * with a single form field naming the autocomplete property of the linked entity
 * (autocomplete source + badge labels). The client forces the /core/v1/<entity>
 * route: GET loads the existing links of the selected rows, and the button sends
 * the delta — DELETE (link row ids of x-marked badges) then POST (one link row
 * per added badge x selected row). No post/method/controller/action to declare.
 * @returns {null|{ propKey: string, def: Object, entity: string, fkCol: string, keyCol: string }}
 */
function detectLinkUpsert(tab, groupModel) {
    const links = tab.links
    if (!links || !links.entity || !links.fk || !links.key) return null
    if (!Array.isArray(tab.form) || tab.form.length !== 1) return null
    const propKey = tab.form[0]
    const def = { ...((groupModel.properties || {})[propKey] || {}), ...((tab.layout || {})[propKey] || {}) }
    // Config help, not a detection condition: warn on inconsistency
    if (!def.entity) console.warn(`[bo2] link upsert "${propKey}": property definition not served (add it to the group viewModel properties)`)
    else if (def.linkEntity && def.linkEntity !== links.entity) console.warn(`[bo2] link upsert "${propKey}": linkEntity (${def.linkEntity}) != links.entity (${links.entity})`)
    return { propKey, def, entity: links.entity, fkCol: links.fk, keyCol: links.key }
}

/**
 * Renders the add/search form in the right panel from add.json.
 * @param {Function} [onClear] - Host-provided Clear handler (ex. reload bo/add
 *   and rebuild the panel); when absent, Clear resets the fields locally to
 *   the config defaults captured at build time.
 */
function renderAddPanel(addModel, acl, userRole, container, onSearch, t, onAdd = null, onClear = null) {
    if (!isAllowed(acl, "add", userRole)) return
    const panel = h("div", { class: "bo-card-panel bo-add-panel" })

    // Search keyword bar (plain text input; refresh happens via the refresh button)
    const searchInput = h("input", {
        type: "search",
        class: "form-control",
        id: "bo-search-keyword",
        placeholder: addModel.searchKeywords || (addModel.translations && addModel.translations.searchKeywords) || t("search", "Search..."),
        onInput: () => markDirty(),
    })
    panel.appendChild(h("div", { class: "bo-search", style: "margin-bottom:.75rem;" }, [searchInput]))

    // Filter/add fields in a single-column stack.
    // Field order and merged definitions come from addSearchFieldDefs: the config
    // "layout" section pilots each field (incl. the "multiple" attribute, ex.
    // layout.module_id.multiple), with "properties" as the default (backward compat).
    const { keys, defs: mergedProps } = addSearchFieldDefs(addModel)
    for (const key of keys) {
        const def = mergedProps[key]
        if (def.type === "hidden") continue
        const fieldEl = renderProperty(key, def, "form", "", {}, t, { dateFrame: true })
        if (fieldEl instanceof HTMLElement) {
            panel.appendChild(fieldEl)
            // Any change marks the refresh button as dirty
            fieldEl.addEventListener("input", markDirty)
            fieldEl.addEventListener("change", markDirty)
        }
    }

    // Days multi-select placeholder from translations["Days"]
    for (const k of Object.keys(mergedProps)) {
        if (mergedProps[k].type === "date" && mergedProps[k].dayOfWeekProperty) {
            mergedProps[k].daysLabel = t("Days", "Jours")
        }
    }
    initWidgets(mergedProps, panel)

    // Required fields per layout config (declared before validateAdd uses it)
    const requiredKeys = keys.filter((k) => mergedProps[k] && mergedProps[k].required)

    // --- Mass-add (planification en masse) setup ---
    // When the add config declares "iterators", the add button creates one row
    // per combination of iterator values (cartesian product), instead of a
    // single row. Ported from bo V1 AddForm.triggerScopeChange / computeScope.
    const iterators = addModel.iterators || []
    const identifier = addModel.identifier || []
    const isMassAdd = iterators.length > 0
    // Calendar templates from dataSpecifiers (ex. place.calendar JSON per campus)
    const calendars = (addModel.data && addModel.data.calendar) || null

    // Scope state: computed cartesian product + existing rows (for dedup)
    let scope = []
    let existing = []

    /**
     * Fetches existing rows matching the identifier columns + current scope
     * values, to filter out duplicates before creation (V1 retrieveExistingData).
     */
    async function retrieveExistingData() {
        if (!identifier.length || !scope.length) return []
        const entity = addModel.entity || (addModel.posts && addModel.posts.add && addModel.posts.add.entity)
        if (!entity) return []
        const filters = {}
        const columns = []
        const formValues = collectSearchValues(panel, mergedProps)
        for (const propertyId of identifier) {
            columns.push(propertyId)
            const def = mergedProps[propertyId] || {}
            const isIterator = iterators.includes(propertyId)
            if (isIterator) {
                // Iterator field: collect all distinct values from the scope -> "in" filter
                const values = [...new Set(scope.map((e) => e[propertyId]).filter((v) => v != null && v !== ""))]
                if (values.length) filters[propertyId] = `in,${values.join(",")}`
                continue
            }
            if (def.type === "time") {
                const val = formValues[propertyId]
                if (val) filters[propertyId] = `startsWith,${val}`
            } else if (def.type === "duration") {
                const v = formValues[propertyId]
                if (v != null && v !== "") filters[propertyId] = String(v)
            } else {
                // Non-iterator identifier: use the form value (constant across scope)
                const v = formValues[propertyId]
                if (v != null && v !== "" && !(Array.isArray(v) && !v.length)) {
                    filters[propertyId] = Array.isArray(v) ? `in,${v.join(",")}` : String(v)
                }
            }
        }
        const where = Object.entries(filters).map(([k, v]) => `${k}:${v}`).join("|")
        if (!where) return []
        try {
            const res = await fetch(`/core/v1/${entity}?where=${encodeURIComponent(where)}&columns=${columns.join(",")}`, { credentials: "include" })
            if (!res.ok) return []
            const data = await res.json()
            return data.rows || []
        } catch (e) {
            console.warn("[bo2] retrieveExistingData failed:", e.message)
            return []
        }
    }

    /**
     * Recomputes the scope (cartesian product of iterator values) and the
     * existing rows, then updates the add button count badge.
     * Equivalent of V1 AddForm.triggerScopeChange.
     */
    async function triggerScopeChange() {
        if (!isMassAdd) return
        scope = computeScope(iterators, mergedProps, panel, calendars)
        existing = await retrieveExistingData()
        updateAddButton()
    }

    /**
     * Filters the scope to entries that do not already exist in the database.
     * @returns {Object[]} Entries to create
     */
    /**
     * Builds the full comparison row for a scope entry: iterator values from
     * the entry + non-iterator identifier values from the form (constant
     * across the scope). Used for duplicate detection against existing rows.
     */
    function buildComparisonRow(entry) {
        const formValues = collectSearchValues(panel, mergedProps)
        const row = { ...entry }
        for (const propertyId of identifier) {
            if (iterators.includes(propertyId)) continue // already in entry
            const def = mergedProps[propertyId] || {}
            let v = formValues[propertyId]
            if (v == null || v === "") continue
            if (def.type === "date" && typeof v === "string") {
                const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
                if (m) v = `${m[3]}-${m[2]}-${m[1]}`
            }
            row[propertyId] = v
        }
        return row
    }

    /**
     * Filters the scope to entries that do not already exist in the database.
     * Compares on ALL identifier fields (iterator values from the scope entry
     * + non-iterator values from the form), not just the scope entry keys.
     * @returns {Object[]} Entries to create
     */
    function computeToAdd() {
        if (!isMassAdd) return []
        return scope.filter((entry) => {
            const fullRow = buildComparisonRow(entry)
            return !existing.some((row) => {
                return identifier.every((key) => {
                    const entryVal = fullRow[key]
                    const rowVal = row[key]
                    if (entryVal == null || rowVal == null) return true // skip unset
                    const def = mergedProps[key] || {}
                    if (def.type === "date") {
                        return String(rowVal).slice(0, 10) === String(entryVal).slice(0, 10)
                    }
                    if (def.type === "time") {
                        // row returns HH:MM:SS, form gives HH:MM
                        return String(rowVal).slice(0, 5) === String(entryVal).slice(0, 5)
                    }
                    return String(rowVal) === String(entryVal)
                })
            })
        })
    }

    // --- input-group: [refresh] [clear] [add] ---
    const addLabel = t("add", (addModel.posts && addModel.posts.add && addModel.posts.add.label) || "Add")
    const refreshBtn = h("button", {
        class: "btn btn-outline-primary",
        title: t("refresh", "Refresh"),
        "aria-label": t("refresh", "Refresh"),
        html: "<i class=\"fas fa-sync-alt\"></i>",
        onClick: () => {
            refreshBtn.classList.remove("btn-primary", "bo-btn-dirty")
            refreshBtn.classList.add("btn-outline-primary")
            const kw = panel.querySelector("#bo-search-keyword")
            const values = collectSearchValues(panel, mergedProps)
            if (kw) values.__keyword = kw.value
            onSearch({ where: buildWhere(values, mergedProps, panel) })
        },
    })
    const clearBtn = h("button", {
        class: "btn btn-outline-primary",
        title: t("erase", "Clear"),
        "aria-label": t("erase", "Clear"),
        html: "<i class=\"fas fa-times\"></i>",
        onClick: () => {
            // Host-provided Clear (bo/add reloaded + panel rebuilt); otherwise
            // local reset to the config defaults captured at build time.
            if (onClear) {
                Promise.resolve(onClear()).catch((e) => console.error("[bo2] clear failed:", e))
                return
            }
            // Reset fields to their config defaults (ex: today + default frame), then
            // reload the list with the resulting default where (limit is kept by onSearch)
            clearSearchFields(panel, mergedProps)
            const kw = panel.querySelector("#bo-search-keyword")
            if (kw) kw.value = ""
            refreshBtn.classList.remove("btn-primary", "bo-btn-dirty")
            refreshBtn.classList.add("btn-outline-primary")
            const values = collectSearchValues(panel, mergedProps)
            onSearch({ where: buildWhere(values, mergedProps, panel) })
            validateAdd()
            triggerScopeChange()
        },
    })

    // Add button label + count badge (mass-add mode)
    const addCountSpan = h("span", { class: "fl-add-count", style: "margin-left:.35rem;" })
    const addBtn = h("button", {
        class: "btn btn-warning",
        disabled: true,
        onClick: async () => {
            if (!onAdd) return
            try {
                if (isMassAdd) {
                    // Mass-add: create one row per scope entry (excluding existing)
                    const toAdd = computeToAdd()
                    if (!toAdd.length) return
                    await onAdd(toAdd, mergedProps, { massAdd: true, scope, existing })
                    // Recompute scope after creation (new rows now exist)
                    await triggerScopeChange()
                } else {
                    // Single add: persist the search-panel values as one row
                    const kw = panel.querySelector("#bo-search-keyword")
                    const values = collectSearchValues(panel, mergedProps)
                    if (kw) values.__keyword = kw.value
                    await onAdd(values, mergedProps)
                }
            } catch (e) {
                console.error("[bo2] add failed:", e.message)
            }
        },
    })
    addBtn.appendChild(document.createTextNode(addLabel))
    addBtn.appendChild(addCountSpan)

    function markDirty() {
        refreshBtn.classList.remove("btn-outline-primary")
        refreshBtn.classList.add("btn-primary", "bo-btn-dirty")
        validateAdd()
        triggerScopeChange()
    }

    function updateAddButton() {
        const values = collectSearchValues(panel, mergedProps)
        const formComplete = requiredKeys.every((k) => {
            const v = values[k]
            return v != null && v !== "" && !(Array.isArray(v) && v.length === 0)
        })
        if (isMassAdd) {
            const toAdd = computeToAdd()
            addCountSpan.textContent = toAdd.length > 0 ? `(${toAdd.length})` : ""
            addBtn.disabled = toAdd.length === 0 || !formComplete
        } else {
            const ok = requiredKeys.every((k) => {
                const v = values[k]
                return v != null && v !== "" && !(Array.isArray(v) && v.length === 0)
            })
            addBtn.disabled = !ok
        }
    }

    function validateAdd() {
        updateAddButton()
    }

    // Wire iterator fields to trigger scope recomputation on change.
    // In mass-add mode, any change to an iterator field recomputes the scope.
    if (isMassAdd) {
        for (const key of iterators) {
            const host = panel.querySelector(`#field-${key}`)
            if (!host) continue
            // The generic markDirty listener is already attached above; add a
            // dedicated scope-change listener (debounced via microtask to
            // coalesce rapid successive events from composite widgets).
            let pending = false
            const onIteratorChange = () => {
                if (pending) return
                pending = true
                queueMicrotask(() => { pending = false; triggerScopeChange() })
            }
            host.addEventListener("change", onIteratorChange)
            host.addEventListener("input", onIteratorChange)
            // Composite widgets may dispatch on inner elements
            host.querySelectorAll("input, select, textarea").forEach((el) => {
                el.addEventListener("change", onIteratorChange)
            })
        }
        // Also watch identifier fields that are not iterators (ex. start_time,
        // duration) since they participate in the existing-row detection.
        for (const key of identifier) {
            if (iterators.includes(key)) continue
            const host = panel.querySelector(`#field-${key}`)
            if (!host) continue
            let pending = false
            const onIdentifierChange = () => {
                if (pending) return
                pending = true
                queueMicrotask(() => { pending = false; triggerScopeChange() })
            }
            host.addEventListener("change", onIdentifierChange)
            host.querySelectorAll("input, select, textarea").forEach((el) => {
                el.addEventListener("change", onIdentifierChange)
            })
        }
    }

    // Re-validate on any field change (already wired via markDirty -> validateAdd)
    panel.appendChild(h("div", { class: "bo-input-group", style: "margin-top:.75rem;" }, [
        refreshBtn, clearBtn, addBtn,
    ]))
    validateAdd()
    // Initial scope computation (after widgets are initialized)
    if (isMassAdd) {
        // Defer to next tick so all async widget init (vector fetches) settles
        setTimeout(() => triggerScopeChange(), 0)
    }
    panel._mergedProps = mergedProps // lets the calendar navigation rebuild the where from the add panel
    panel._triggerScopeChange = triggerScopeChange // exposed for external refresh (ex. after clear)
    container.appendChild(panel)
}

/**
 * Main engine: renders a full back-office entity page.
 * @param {Object} viewModel - Flattened viewModel: { list, add, card, form, group, global, acl }
 * @param {Object} options
 * @param {string} options.userRole - Current user role for ACL
 * @param {Array} [options.rows] - Initial data rows for the list
 * @param {Function} [options.onAction] - Callback for server actions (add/update/delete/import/export)
 * @param {Function} [options.reloadListModel] - Async () => fresh "bo/list" viewModel,
 *   reloaded on every list refetch so server-computed link/vector properties
 *   (modalities, rows[].links) stay fresh. Optional: without it, properties
 *   remain those of the initial page load.
 * @param {Function} [options.loadAddModel] - Async () => fresh "bo/add" viewModel,
 *   loaded when the add/search panel is built and reloaded on Clear.
 * @param {Function} [options.loadGroupModel] - Async () => fresh "bo/group" viewModel,
 *   loaded each time the group-actions panel opens.
 * @param {Function} [options.loadFormModel] - Async () => fresh "bo/form" viewModel,
 *   loaded each time the form modal opens.
 *   Without these loaders, the engine falls back to the initial viewModel
 *   entries (ex. demo pages).
 * @returns {HTMLElement} The rendered page element
 */
export function renderBoPage(viewModel, options = {}) {
    const {
        userRole = null, rows = [], onAction = () => {}, onQuery = null,
        consistencyRows = null, reloadListModel = null,
        loadAddModel = null, loadGroupModel = null, loadFormModel = null,
    } = options
    // The translations dictionary is mutated as lazy models load, so t() picks
    // up their translations too (createT reads the dict at call time).
    const translations = mergeTranslations(viewModel)
    const t = createT(translations)
    const mergeModelTranslations = (model) => {
        if (model && model.translations) Object.assign(translations, model.translations)
    }
    const { list: listModel = {}, card: cardModel = {}, global: globalModel = {}, acl = {} } = viewModel
    // add/group/form models are loaded LAZY, when their panel opens (loaders
    // provided by the host page); without loaders, fall back to the initial
    // viewModel entries (ex. demo pages).
    let addModel = viewModel.add || null
    let formModel = viewModel.form || null
    let groupModelCache = null   // bo/group cached while the group panel is open
    let groupModelPromise = null // in-flight bo/group load (deduped)
    // Panel-switch epoch: async panel loads check it before touching the DOM
    // so a stale load cannot clobber a newer panel state.
    let panelEpoch = 0

    const page = h("div", { class: "bo-page bo-container" })

    // --- Split layout ---
    const split = h("div", { class: "bo-split" })

    // Left: list
    const leftCol = h("div", { class: "bo-left-col" })

    // Right: panel (switches between add form / card / group actions)
    const rightPanel = h("div", { class: "bo-right-panel" })

    split.appendChild(leftCol)
    split.appendChild(rightPanel)
    page.appendChild(split)

    // --- List view ---
    let cardViewInstance = null

    // The add/search panel is built ONCE inside a persistent wrapper, then
    // detached / re-attached when the right panel switches mode (card detail,
    // group actions). Destroying and rebuilding it on every switch (previous
    // behavior) reset all the user's search criteria when closing a card or
    // the group-actions panel.
    let addPanelWrapper = null

    function buildAddPanel() {
        if (!addModel) addModel = {}
        addPanelWrapper = h("div", { class: "bo-add-wrapper" })
        renderAddPanel(addModel, acl, userRole, addPanelWrapper, ({ where } = {}) => {
            // Refresh = rebuild query with the search where, keeping current order/limit
            // Clear = initial query (no where) but keeping the current (possibly extended) limit
            refetch({ where: where || "" })
        }, t, async (values, props, meta = {}) => {
            // Add form submit: persist through the add config post action (posts.add), then refresh the list
            const postCfg = (addModel.posts && addModel.posts.add) || addModel.post || null
            const entity = (postCfg && postCfg.entity) || addModel.entity || listModel.entity
            if (meta.massAdd && Array.isArray(values)) {
                // Mass-add: values is an array of scope entries to create.
                // Build the base row from posts.add.body (form fields + static
                // values), then merge each scope entry (iterator values).
                await persistMassAdd({ post: postCfg, fallbackEntity: entity, entries: values, props, panel: getAddPanel(), addModel })
                onAction("add", { entity, values, massAdd: true, count: values.length })
            } else {
                await persistForm({ post: postCfg, fallbackEntity: entity, id: null, values, props })
                onAction("add", { entity, values })
            }
        }, loadAddModel ? clearAddPanel : null)
        // Global actions (export/import) below the add form
        const addPanel = addPanelWrapper.querySelector(".bo-add-panel")
        renderGlobalActions(globalModel, acl, userRole, addPanelWrapper, {
            entity: addModel.entity || listModel.entity,
            getWhere: () => {
                if (!addPanel || !addPanel._mergedProps) return ""
                const kw = addPanel.querySelector("#bo-search-keyword")
                const values = collectSearchValues(addPanel, addPanel._mergedProps)
                if (kw) values.__keyword = kw.value
                return buildWhere(values, addPanel._mergedProps, addPanel)
            },
            onRefresh: () => refetch(),
        })
    }

    /**
     * Returns the add/search panel, whether it is currently attached to the
     * right panel or detached (card/group mode): its criteria stay readable
     * in both states (calendar sync, list group highlight, export where).
     */
    function getAddPanel() {
        return addPanelWrapper ? addPanelWrapper.querySelector(".bo-add-panel") : null
    }

    /**
     * Clears the right panel before showing card/group content. The add/search
     * wrapper is DETACHED (not destroyed) so showAddPanel() can re-attach it
     * later with all the user's search criteria intact.
     */
    function clearRightPanel() {
        if (addPanelWrapper && addPanelWrapper.parentNode === rightPanel) {
            rightPanel.removeChild(addPanelWrapper)
        }
        rightPanel.innerHTML = ""
    }

    async function showAddPanel() {
        const epoch = ++panelEpoch
        rightPanel.classList.remove("bo-wide")
        setWide(false)
        if (!addPanelWrapper) {
            // First build: load bo/add lazily (at panel opening, not page load)
            if (!addModel && loadAddModel) {
                try {
                    addModel = await loadAddModel()
                    mergeModelTranslations(addModel)
                } catch (e) {
                    console.error("[bo2] bo/add load failed:", e.message)
                }
                if (epoch !== panelEpoch) return // panel switched while loading
            }
            buildAddPanel()
        }
        // Drop card/group content, then re-attach the persistent add/search
        // panel with its criteria intact (built once in buildAddPanel)
        for (const child of [...rightPanel.children]) {
            if (child !== addPanelWrapper) rightPanel.removeChild(child)
        }
        if (addPanelWrapper.parentNode !== rightPanel) rightPanel.appendChild(addPanelWrapper)
    }

    /**
     * Clear button of the add/search panel (wired when loadAddModel is provided):
     * RELOAD bo/add, rebuild the panel from the fresh model (fields back to their
     * config defaults) and reload the list with the resulting default where.
     */
    async function clearAddPanel() {
        const epoch = ++panelEpoch
        if (loadAddModel) {
            try {
                addModel = await loadAddModel()
                mergeModelTranslations(addModel)
            } catch (e) {
                // Keep the current model: Clear still resets the fields below
                console.error("[bo2] bo/add reload failed:", e.message)
            }
        }
        if (epoch !== panelEpoch) return // panel switched while loading
        buildAddPanel() // fresh panel = fields at their (fresh) config defaults
        await showAddPanel() // re-attach the new wrapper
        // Reload the list with the default where of the fresh panel
        const panel = getAddPanel()
        if (panel && panel._mergedProps) {
            const kw = panel.querySelector("#bo-search-keyword")
            const values = collectSearchValues(panel, panel._mergedProps)
            if (kw) values.__keyword = kw.value
            refetch({ where: buildWhere(values, panel._mergedProps, panel) })
        } else {
            refetch({ where: "" })
        }
    }

    function showCard(row) {
        ++panelEpoch
        rightPanel.classList.add("bo-wide")
        setWide(true)
        clearRightPanel()
        listView.setActiveRow(row.id) // persist highlight until close
        cardViewInstance = createCardView({
            cardModel,
            row,
            onClose: () => { listView.setActiveRow(null); showAddPanel() },
            t,
            onEdit: async (r) => {
                const epoch = panelEpoch
                // bo/form is loaded when the form opens: fresh config each time.
                if (loadFormModel) {
                    try {
                        formModel = await loadFormModel()
                        mergeModelTranslations(formModel)
                    } catch (e) {
                        console.error("[bo2] bo/form load failed:", e.message)
                        return
                    }
                    if (epoch !== panelEpoch) return // panel switched while loading
                }
                const fm = formModel || {}
                // The form fetches the full row from core/v1 (the list row only has list columns)
                let fullRow = r
                const entity = fm.entity || listModel.entity
                if (entity && r.id != null) {
                    const cols = [...new Set(["id", ...Object.keys(fm.properties || {})])].join(",")
                    const res = await fetch(`/core/v1/${entity}/${r.id}?columns=${cols}`, { credentials: "include" })
                    if (res.ok) {
                        const data = await res.json()
                        if (data.rows && data.rows[0]) fullRow = { ...r, ...data.rows[0] }
                    }
                    // Prefill linkEntity fields (ex. group_id/module_id) from the link tables,
                    // so saving the form without touching them does not wipe existing links
                    const linkSpecs = (fm.post && fm.post.body && fm.post.body.links) || {}
                    for (const [linkEntity, spec] of Object.entries(linkSpecs)) {
                        const from = spec.from || spec.key
                        const lres = await fetch(`/core/v1/${linkEntity}?columns=${spec.key}&where=${spec.fk}:${r.id}`, { credentials: "include" })
                        if (lres.ok) {
                            const ldata = await lres.json()
                            const lrows = Array.isArray(ldata) ? ldata : (ldata.rows || [])
                            fullRow[from] = lrows.map((lr) => String(lr[spec.key]))
                        }
                    }
                }
                openFormView({
                    formModel: fm,
                    row: fullRow,
                    t,
                    onSubmit: async (values) => {
                        const submitEntity = fm.post?.entity || fm.entity || listModel.entity
                        try {
                            await persistForm({ post: fm.post, fallbackEntity: submitEntity, id: r.id, values, props: fm.properties })
                            onAction("update", { entity: submitEntity, id: r.id, values })
                            return true
                        } catch (e) {
                            console.error("[bo2] update failed:", e.message)
                            return false // keep the modal open
                        }
                    },
                })
            },
        })
        rightPanel.appendChild(cardViewInstance.el)
    }

    /**
     * Clears a group form field value, handling both native inputs and FL-UI widget hosts.
     * Used when the group checkbox is unchecked: the property must be group-erased
     * (sent as empty) rather than kept as-is.
     */
    function clearGroupField(key, container) {
        const host = container.querySelector(`#field-${key}`)
        if (!host) return
        if (host._flDatepicker) { host._flDatepicker.value = ""; return }
        if (host._flTimepicker) { host._flTimepicker.value = ""; return }
        if (host._flAutocomplete) { host._flAutocomplete.value = ""; return }
        if (host._flMulti) { host._flMulti.value = []; return }
        if (host._flVector) { host._flVector.value = []; return }
        if (host.tagName === "SELECT" || host.tagName === "INPUT" || host.tagName === "TEXTAREA") {
            host.value = ""
            host.dispatchEvent(new Event("change", { bubbles: true }))
        }
    }

    async function showGroupActions(selectedIds) {
        if (selectedIds.length === 0) {
            // Panel closing: invalidate the cached bo/group so the next opening
            // reloads it fresh.
            groupModelCache = null
            showAddPanel()
            return
        }
        const epoch = ++panelEpoch
        let groupModel = groupModelCache
        if (!groupModel && loadGroupModel) {
            // Panel opening: load bo/group once per opening (deduped while in flight)
            if (!groupModelPromise) {
                groupModelPromise = loadGroupModel()
                    .then((m) => { groupModelCache = m; mergeModelTranslations(m); return m })
                    .catch((e) => { console.error("[bo2] bo/group load failed:", e.message); return null })
                    .finally(() => { groupModelPromise = null })
            }
            groupModel = await groupModelPromise
            if (epoch !== panelEpoch) return // panel switched while loading
            if (!groupModel) { showAddPanel(); return } // load failed: back to add panel
        }
        if (!groupModel) groupModel = viewModel.group || {} // no loader: initial viewModel (demo)
        rightPanel.classList.add("bo-wide")
        setWide(true)
        clearRightPanel()
        // Same card + block layout as the global actions panel (bo2/global):
        // each action is its own block separated by <hr>, buttons shrink to content
        const card = h("div", { class: "bo-global-card" })
        const panel = h("div", { class: "bo-global-actions", style: "margin-top:0;padding-top:0;border-top:none;" })
        // Header with close cross (same btn-close as the form modal): back to the add panel
        const closeBtn = h("button", {
            class: "btn-close",
            textContent: "✕",
            "aria-label": t("close", "Close"),
            onClick: () => { listView.clearSelection(); showAddPanel() },
        })
        card.appendChild(h("div", { style: "display:flex;justify-content:space-between;align-items:center;" }, [
            h("h6", {
                class: "bo-card-section-title",
                style: "margin:0;",
                textContent: `${t("groupedActions", "Group actions")} (${selectedIds.length})`,
            }),
            closeBtn,
        ]))
        panel._mergedPropsHolder = true

        // POST/DELETE one row per selected id, values mapped from post.body.rows:
        // "matchingRow" -> the selected row id, "form" -> the group form field value
        // Only form fields whose group checkbox is checked are sent (V1 flGroupCheck
        // mechanism): unchecked fields are excluded so the property is not group-modified.
        // A checked checkbox with an empty field group-erases the property.
        async function runGroupPost(tab, formEl) {
            const post = tab.post
            let values = {}
            if (tab.form && tab.form.length) {
                values = collectSearchValues(panel, panel._mergedProps || {})
                // Drop values for fields whose group checkbox exists and is unchecked
                if (formEl) {
                    for (const key2 of tab.form) {
                        const check = formEl.querySelector(`.bo-group-check[data-prop="${key2}"]`)
                        if (check && !check.checked) delete values[key2]
                    }
                }
            }
            // date JJ/MM/AAAA -> ISO, like persistForm
            for (const [k, v] of Object.entries(values)) {
                if (typeof v === "string") {
                    const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
                    if (m) values[k] = `${m[3]}-${m[2]}-${m[1]}`
                }
            }
            const mapping = (post.body && post.body.rows) || { id: "matchingRow" }
            const rows = selectedIds.map((id) => {
                const matching = currentRows.find((r) => String(r.id) === String(id)) || { id }
                const row = {}
                for (const [col, target] of Object.entries(mapping)) {
                    if (target === "matchingRow") row[col] = matching[col] != null ? matching[col] : id
                    else if (target === "form") {
                        let v = values[col]
                        // textarea with variables (ex. {prenom} -> row n_first): substitute per row
                        const fdef = (tab.layout && tab.layout[col]) || {}
                        if (fdef.variables && typeof v === "string") {
                            for (const [varName, prop] of Object.entries(fdef.variables)) {
                                v = v.split(`{${varName}}`).join(matching[prop] != null ? String(matching[prop]) : "")
                            }
                        }
                        row[col] = v
                    }
                    else row[col] = target
                }
                return row
            })
            const url = `/${post.controller}/${post.action}${post.entity ? `/${post.entity}` : ""}`
            // PUT sync (core/v1 PUT /:entity/:id with { row, links }): one request per selected
            // row, so link tables (ex. cours_program_group) are synchronized by putAction
            if (post.method === "PUT" && post.action === "v1" && post.body && post.body.links) {
                for (const row of rows) {
                    const rowId = row[post.id || "id"]
                    const rowBody = { ...row }
                    delete rowBody[post.id || "id"]
                    const links = {}
                    for (const [linkEntity, spec] of Object.entries(post.body.links)) {
                        const from = spec.from || spec.key
                        const v = row[from] || []
                        links[linkEntity] = { fk: spec.fk, key: spec.key, values: Array.isArray(v) ? v : [v] }
                    }
                    const res = await fetch(`${url}/${rowId}`, {
                        method: "PUT",
                        credentials: "include",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ row: rowBody, links }),
                    })
                    if (!res.ok) throw new Error(`PUT ${url}/${rowId} -> ${res.status}`)
                }
                await refetch()
                return
            }
            // Multipart whenever the post declares a file field (ex. smtp attachment):
            // endpoints behind upload.single() always expect formData, with or without file
            const fileField = post.body && post.body.file
            const fileInput = fileField ? panel.querySelector(`#field-${fileField}`) : null
            let res
            if (fileField) {
                const fd = new FormData()
                fd.append("rows", JSON.stringify(rows))
                if (fileInput && fileInput.files && fileInput.files[0]) {
                    fd.append("attachment", fileInput.files[0], fileInput.files[0].name)
                }
                res = await fetch(url, { method: post.method || "POST", credentials: "include", body: fd })
            } else {
                const extraKeys = Object.fromEntries(Object.entries(post.body || {}).filter(([k]) => k !== "rows" && k !== "file"))
                const hasExtraKeys = Object.keys(extraKeys).length > 0
                // Body format depends on the target endpoint (V1 postHandler convention):
                // - postAction (POST core/v1/:entity) reads req.body as a bare rows array
                // - deleteAction (DELETE core/v1/:entity) reads req.body.rows
                // - other endpoints (ex. bo/securedForm) read req.body.rows + extra keys (link)
                const bareArray = !hasExtraKeys && post.method !== "DELETE" && post.controller === "core" && post.action === "v1"
                res = await fetch(url, {
                    method: post.method || "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: bareArray ? JSON.stringify(rows) : JSON.stringify({ rows, ...extraKeys }),
                })
            }
            if (!res.ok) throw new Error(`${post.method} ${url} -> ${res.status}`)
            await refetch()
        }

        const tabButtons = []
        // Run a group action: disable all tab buttons while the request is in flight,
        // then re-enable them, reset this action's form and show a success/error toast
        const runAndNotify = async (tab, rebuildForm, formEl) => {
            tabButtons.forEach((b) => { b.disabled = true })
            try {
                await runGroupPost(tab, formEl)
                toast(t("requestRegistered", "Request registered"), "success")
            } catch (e) {
                console.error("[bo2] group action failed:", e.message)
                toast(`${t("error", "Error")}: ${e.message}`, "error")
            } finally {
                tabButtons.forEach((b) => { b.disabled = false })
                if (rebuildForm) rebuildForm()
            }
        }
        /**
         * Renders the "link upsert" aspect (explicit tab.links declaration, see
         * detectLinkUpsert): one badge per existing link over the selected rows
         * (union), each with an active x marking it for deletion, plus an
         * autocompleted input adding new link badges. The client forces the
         * /core/v1/<links.entity> route: GET loads the existing links, and the
         * button sends the delta — DELETE (link row ids of x-marked badges) then
         * POST (one link row per added badge x selected row, skipping rows already
         * linked). Re-picking an x-marked badge in the input cancels its removal.
         */
        function renderLinkUpsertAspect(block, tab, aspect) {
            const { propKey, def, entity, fkCol, keyCol } = aspect
            const url = `/core/v1/${entity}` // route forced by the client
            const label = tab.label || propKey
            const cls = tab.class === "danger" ? "btn-danger" : "btn-warning"

            // Badge state: existing links (union over the selected rows), x-marked
            // removals and newly added badges
            const existing = new Map() // groupId -> { label, links: [{ rowId, linkId }] }
            const removed = new Set()  // groupIds marked for deletion
            const added = new Map()    // groupId -> label
            let loaded = false

            const stripBrackets = (s) => String(s).replace(/^\[/, "").replace(/\]$/, "")
            const labelOf = (gid) => {
                const mod = def.modalities && def.modalities[String(gid)]
                return stripBrackets(mod ? mod.label : String(gid))
            }

            const badgesEl = h("div", { class: "bo-link-badges" })
            const formEl = h("div", { class: "bo-group-form", style: "width:100%;" }, [badgesEl])
            block.appendChild(formEl)

            const btn = h("button", {
                class: `btn ${cls} btn-sm`,
                style: "margin-top:.5rem;",
                textContent: `${label} (${selectedIds.length})`,
                disabled: true,
            })
            tabButtons.push(btn)
            block.appendChild(btn)

            const syncBtn = () => { btn.disabled = !loaded || (removed.size === 0 && added.size === 0) }

            const renderBadges = () => {
                badgesEl.innerHTML = ""
                const kept = [...existing.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label))
                for (const [gid, info] of kept) {
                    const isRemoved = removed.has(gid)
                    badgesEl.appendChild(h("span", {
                        class: `bo-badge${isRemoved ? " bo-badge-removed" : ""}`,
                        "data-id": gid,
                        title: isRemoved ? t("cancelRemoval", "Annuler la suppression") : t("markRemoval", "Marquer pour suppression"),
                    }, [
                        h("span", { class: "bo-badge-label", textContent: info.label }),
                        h("button", {
                            type: "button",
                            class: "bo-badge-x",
                            textContent: "✕",
                            onClick: () => {
                                if (removed.has(gid)) removed.delete(gid)
                                else removed.add(gid)
                                renderBadges()
                                syncBtn()
                            },
                        }),
                    ]))
                }
                for (const [gid, lbl] of [...added.entries()].sort((a, b) => a[1].localeCompare(b[1]))) {
                    badgesEl.appendChild(h("span", { class: "bo-badge bo-badge-added", "data-id": gid }, [
                        h("span", { class: "bo-badge-label", textContent: lbl }),
                        h("button", {
                            type: "button",
                            class: "bo-badge-x",
                            textContent: "✕",
                            title: t("cancelAdd", "Annuler l'ajout"),
                            onClick: () => { added.delete(gid); renderBadges(); syncBtn() },
                        }),
                    ]))
                }
            }

            // Autocompleted input to add a new link badge (ex. pick a group)
            const addHost = h("div", { class: "bo-link-add", id: `field-${propKey}-add` })
            formEl.appendChild(addHost)
            if (window.flAutocomplete && def.entity) {
                const cols = (def.columns || ["id", "name"]).join(",")
                const order = Object.entries(def.order || {}).map(([k, v]) => (String(v).toLowerCase() === "desc" ? `-${k}` : k)).join(",")
                const labelKey = (def.format && def.format[1]) || (def.columns && def.columns[1]) || "name"
                const ac = window.flAutocomplete(addHost, {
                    url: `/core/v1/${def.entity}?columns=${cols}${order ? `&order=${order}` : ""}`,
                    labelKey,
                })
                addHost._flAutocomplete = ac
                const addInput = addHost.querySelector("input")
                if (addInput) addInput.placeholder = def.label || propKey
                addHost.addEventListener("change", () => {
                    const gid = ac.value
                    if (gid == null || gid === "") return
                    const input = addHost.querySelector("input")
                    const lbl = stripBrackets((input && input.value) || labelOf(gid))
                    ac.value = "" // reset the input after each pick
                    const id = String(gid)
                    if (added.has(id)) return
                    if (existing.has(id)) {
                        // Re-picking an x-marked badge cancels its removal
                        if (removed.has(id)) { removed.delete(id); renderBadges(); syncBtn() }
                        return
                    }
                    added.set(id, lbl)
                    renderBadges()
                    syncBtn()
                })
            }

            // Fresh links of the selected rows (the viewModel config rows may be stale)
            const loadLinks = async () => {
                const ids = selectedIds.map(String).join(",")
                const where = encodeURIComponent(`${fkCol}:in,${ids}`)
                const res = await fetch(`${url}?columns=id,${fkCol},${keyCol}&where=${where}`, { credentials: "include" })
                if (!res.ok) throw new Error(`GET ${url} links -> ${res.status}`)
                const data = await res.json()
                const rows = Array.isArray(data) ? data : (data.rows || [])
                existing.clear()
                for (const r of rows) {
                    const gid = String(r[keyCol])
                    if (!existing.has(gid)) existing.set(gid, { label: labelOf(gid), links: [] })
                    existing.get(gid).links.push({ rowId: String(r[fkCol]), linkId: r.id })
                }
                loaded = true
                renderBadges()
                syncBtn()
            }
            loadLinks().catch((e) => {
                console.error("[bo2] link upsert load failed:", e.message)
                toast(`${t("error", "Error")}: ${e.message}`, "error")
            })

            btn.addEventListener("click", async () => {
                tabButtons.forEach((b) => { b.disabled = true })
                try {
                    // Deletes: link row ids of the x-marked badges over the selected rows
                    const deleteIds = []
                    for (const gid of removed) {
                        const info = existing.get(gid)
                        if (info) for (const l of info.links) deleteIds.push(l.linkId)
                    }
                    if (deleteIds.length) {
                        const res = await fetch(url, {
                            method: "DELETE",
                            credentials: "include",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ rows: deleteIds.map((id) => ({ id })) }),
                        })
                        if (!res.ok) throw new Error(`DELETE ${url} -> ${res.status}`)
                    }
                    // Inserts: one link row per added badge x selected row, skipping
                    // rows already actively linked to that badge
                    const rows = []
                    for (const gid of added.keys()) {
                        for (const rowId of selectedIds) {
                            const info = existing.get(gid)
                            const already = info && !removed.has(gid) && info.links.some((l) => l.rowId === String(rowId))
                            if (!already) rows.push({ [fkCol]: rowId, [keyCol]: gid })
                        }
                    }
                    if (rows.length) {
                        const res = await fetch(url, {
                            method: "POST",
                            credentials: "include",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(rows),
                        })
                        if (!res.ok) throw new Error(`POST ${url} -> ${res.status}`)
                    }
                    toast(t("requestRegistered", "Request registered"), "success")
                    await refetch()
                    showGroupActions(selectedIds) // rebuild the panel on fresh links
                } catch (e) {
                    console.error("[bo2] link upsert failed:", e.message)
                    toast(`${t("error", "Error")}: ${e.message}`, "error")
                    tabButtons.forEach((b) => { b.disabled = false })
                    syncBtn()
                }
            })
        }

        let firstTab = true
        for (const [key, tab] of Object.entries(groupModel.tabs || {})) {
            if (!isAllowed(acl, "group", userRole)) continue
            const post = tab.post
            // Link upsert aspect (explicit tab.links declaration): no post needed,
            // the client forces the /core/v1/<links.entity> route (GET/POST/DELETE)
            const linkAspect = detectLinkUpsert(tab, groupModel)
            if (!post && !linkAspect) continue
            if (!firstTab) panel.appendChild(h("hr", { class: "bo-global-sep" }))
            firstTab = false
            const block = h("div", { class: "bo-global-action" })
            panel.appendChild(block)

            if (linkAspect) {
                renderLinkUpsertAspect(block, tab, linkAspect)
                continue
            }

            const label = post.label || key
            const cls = post.class === "danger" ? "btn-danger" : "btn-warning"

            // Rich mail action (tab.mail: true): modal composer for all selected rows
            if (tab.mail) {
                const btn = h("button", {
                    class: `btn ${cls} btn-sm`,
                    textContent: `${label} (${selectedIds.length})`,
                    onClick: () => {
                        const rows = selectedIds
                            .map((id) => currentRows.find((r) => String(r.id) === String(id)) || { id })
                            .map((r) => ({ id: r.id, email: r.email, n_first: r.n_first, n_last: r.n_last }))
                        openMailModal({ t, rows, title: `${label} (${selectedIds.length})` })
                    },
                })
                tabButtons.push(btn)
                block.appendChild(btn)
                continue
            }

            if (tab.form && tab.form.length) {
                // Grouped update: a mini form with the tab fields, then one row per selected id
                const formEl = h("div", { class: "bo-group-form", style: "width:100%;" })
                const mergedProps = {}
                const buildForm = () => {
                    formEl.innerHTML = ""
                    for (const key2 of tab.form) {
                        const def = { ...((groupModel.properties || {})[key2] || {}), ...((tab.layout || {})[key2] || {}) }
                        if (!def.type) continue
                        const initial = def.type === "hidden" && def.value != null ? def.value : ""
                        const fieldEl = renderProperty(key2, def, "form", initial, {}, t)
                        if (!(fieldEl instanceof HTMLElement)) continue

                        // V1 flGroupCheck mechanism: a checkbox in front of each non-required
                        // field. Checked = the property is group-modified (with the field value,
                        // or empty to group-erase). Unchecked = property left untouched.
                        // The checkbox auto-checks when the field changes; unchecking clears the field.
                        const hasCheck = !def.required && def.type !== "hidden" && def.type !== "file" && def.type !== "link"
                        if (!hasCheck) {
                            formEl.appendChild(fieldEl)
                            continue
                        }
                        const check = h("input", {
                            type: "checkbox",
                            class: "form-check-input bo-group-check",
                            "data-prop": key2,
                            "aria-label": t("keepPreviousValue", "Keep previous value"),
                            style: "flex-shrink:0;margin-top:.45rem;",
                        })
                        const wrapper = h("div", {
                            class: "bo-group-field",
                            style: "display:flex;align-items:flex-start;gap:.5rem;",
                        }, [
                            check,
                            h("div", { style: "flex:1;min-width:0;" }, [fieldEl]),
                        ])
                        formEl.appendChild(wrapper)

                        // Auto-check the checkbox when the field value changes.
                        // Widget hosts (datepicker, timepicker, multiselect, autocomplete)
                        // dispatch bubbling change/input events on #field-<key>.
                        let suppressAutoCheck = false
                        const host = fieldEl.querySelector(`#field-${key2}`) || fieldEl
                        const autoCheck = () => { if (!suppressAutoCheck) check.checked = true }
                        host.addEventListener("change", autoCheck)
                        host.addEventListener("input", autoCheck)

                        // Unchecking the checkbox clears the field value (group-erase).
                        check.addEventListener("change", () => {
                            if (check.checked) return
                            suppressAutoCheck = true
                            clearGroupField(key2, formEl)
                            suppressAutoCheck = false
                        })
                    }
                    panel._mergedProps = mergedProps
                    initWidgets(mergedProps, formEl)
                }
                for (const key2 of tab.form) {
                    const def = { ...((groupModel.properties || {})[key2] || {}), ...((tab.layout || {})[key2] || {}) }
                    if (def.type) mergedProps[key2] = def
                }
                buildForm()
                block.appendChild(formEl)
                let confirm = false
                const btn = h("button", {
                    class: `btn ${cls} btn-sm`,
                    style: "margin-top:.5rem;",
                    textContent: `${label} (${selectedIds.length})`,
                    onClick: async () => {
                        if (post.class === "danger" && !confirm) {
                            // Danger actions require a second click to confirm
                            confirm = true
                            btn.textContent = `${t("confirm", "Confirmer")} ? (${selectedIds.length})`
                            return
                        }
                        confirm = false
                        btn.textContent = `${label} (${selectedIds.length})`
                        await runAndNotify(tab, buildForm, formEl)
                    },
                })
                tabButtons.push(btn)
                block.appendChild(btn)
            } else {
                // No form (ex. delete): a single button, danger requires confirmation
                let confirm = false
                const btn = h("button", {
                    class: `btn ${cls} btn-sm`,
                    textContent: `${label} (${selectedIds.length})`,
                    onClick: async () => {
                        if (post.class === "danger" && !confirm) {
                            confirm = true
                            btn.textContent = `${t("confirm", "Confirmer")} ? (${selectedIds.length})`
                            return
                        }
                        confirm = false
                        btn.textContent = `${label} (${selectedIds.length})`
                        await runAndNotify(tab, null)
                    },
                })
                tabButtons.push(btn)
                block.appendChild(btn)
            }
        }
        card.appendChild(panel)
        rightPanel.appendChild(card)
    }

    // Persist a form submit through the action defined in the form config:
    //   post: { method, controller, action, entity, id, body }
    // URL = /<controller>/<action>/<entity> (V1 convention, ex. /core/transaction/cours_room).
    // action "v1" -> body is the row array (+ ?id= for update); other actions (ex. "transaction")
    // -> body is post.body with rows replaced by [row]. Then refresh the list.
    // Dates are sent JJ/MM/AAAA by the pickers -> converted to ISO.
    async function persistForm({ post = null, fallbackEntity = null, id = null, values, props = null }) {
        const cfg = post || { method: "POST", controller: "core", action: "v1", entity: fallbackEntity || listModel.entity }
        // Property defs for date conversion: explicit props (fresh add/form model)
        // first, then the last loaded form model.
        const defs = props || (formModel && formModel.properties) || {}
        const row = {}
        for (const [k, v] of Object.entries(values || {})) {
            const def = defs[k] || {}
            if (def.type === "date" && typeof v === "string") {
                const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
                row[k] = m ? `${m[3]}-${m[2]}-${m[1]}` : v
            } else {
                row[k] = v
            }
        }
        if (id != null) row[cfg.id || "id"] = id
        let url = `/${cfg.controller}/${cfg.action}/${cfg.entity}`
        let body
        if (cfg.method === "PUT" && cfg.action === "v1") {
            // Sync endpoint (core/model): PUT /core/v1/:entity/:id with
            // { row: {dbCol: value}, links: { linkEntity: { fk, key, values } } }
            if (id == null) throw new Error("PUT sync requires an id")
            url += `/${id}`
            const rowBody = {}
            const mapping = (cfg.body && cfg.body.row) || {}
            for (const [dbCol, formField] of Object.entries(mapping)) {
                let v = values[formField] != null ? values[formField] : row[formField]
                if (defs[formField] && defs[formField].type === "date" && typeof v === "string") {
                    const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
                    v = m ? `${m[3]}-${m[2]}-${m[1]}` : v
                }
                rowBody[dbCol] = v
            }
            const links = {}
            for (const [linkEntity, spec] of Object.entries((cfg.body && cfg.body.links) || {})) {
                const from = spec.from || spec.key
                const v = values[from] || []
                links[linkEntity] = { fk: spec.fk, key: spec.key, values: Array.isArray(v) ? v : [v] }
            }
            body = { row: rowBody, links }
        } else if (cfg.action === "v1") {
            if (id != null) url += `?id=${id}`
            body = [row]
        } else {
            body = { ...(cfg.body || {}), rows: [row] }
        }
        const res = await fetch(url, {
            method: cfg.method || "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        })
        if (!res.ok) throw new Error(`${cfg.method || "POST"} ${url} -> ${res.status}`)
        await refetch()
    }

    /**
     * Persists multiple rows at once (mass-add / planification en masse).
     * Builds the base row from posts.add.body (form fields + static values),
     * then merges each scope entry (iterator values: place_id, program_id,
     * level, start_date, ...) into it. POSTs the full array to core/v1.
     *
     * Ported from bo V1 AddForm submit handler.
     *
     * @param {Object} args
     * @param {Object} args.post - posts.add config ({ method, controller, action, entity, body })
     * @param {string} args.fallbackEntity - Entity name fallback
     * @param {Object[]} args.entries - Scope entries (cartesian product of iterators)
     * @param {Object} args.props - Merged property definitions
     * @param {HTMLElement} args.panel - The add/search panel (to read form values)
     * @param {Object} args.addModel - The full add viewModel
     */
    async function persistMassAdd({ post = null, fallbackEntity = null, entries, props = null, panel, addModel }) {
        const cfg = post || { method: "POST", controller: "core", action: "v1", entity: fallbackEntity || listModel.entity }
        const defs = props || {}
        const bodyMapping = (cfg.body || {})
        const entity = cfg.entity || fallbackEntity || listModel.entity

        // Collect current form values (for "form"-target properties in the body mapping)
        const formValues = panel ? collectSearchValues(panel, defs) : {}

        // Identify link properties (autocomplete/vector with linkEntity, ex. group_id, room_id)
        // These are NOT sent in the main row POST; they are inserted into the link
        // tables after the main rows are created.
        const linkProps = {}
        for (const [key, def] of Object.entries(defs)) {
            if (def.linkEntity && def.linkId) {
                linkProps[key] = def
            }
        }

        // Build the base row from the body mapping (V1: "Build the request body"),
        // EXCLUDING link properties (handled separately via link tables)
        const baseRow = {}
        for (const [propertyId, target] of Object.entries(bodyMapping)) {
            if (linkProps[propertyId]) continue // skip link props
            if (target !== "form") {
                // Static value (ex. status: "new")
                baseRow[propertyId] = target
                continue
            }
            const def = defs[propertyId] || {}
            let v = formValues[propertyId]
            // Skip empty values, incl. empty arrays (ex. multi-select left empty:
            // posting [] on an int column would become parseInt([]) = NaN server-side)
            if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue
            if (def.type === "date" && typeof v === "string") {
                const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
                v = m ? `${m[3]}-${m[2]}-${m[1]}` : v
            }
            baseRow[propertyId] = v
        }

        // Complete the base row with every other attribute actually entered in the
        // add panel: all seized attributes must be transmitted to core/v1/:entity on
        // Add, even when posts.add.body does not map them (ex. email/tel_cell on
        // bo/add/cours_teacher, which declares no body mapping). Excluded:
        // - link properties (inserted into the link tables after the main POST)
        // - iterator keys (their per-row values come from the scope entries)
        // - keys already set by the mapping (the mapping wins, incl. static values)
        // Empty values are skipped, as in the mapping path above.
        const iteratorKeys = addModel.iterators || []
        for (const [key, v] of Object.entries(formValues)) {
            if (key in baseRow || linkProps[key] || iteratorKeys.includes(key)) continue
            if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue
            const def = defs[key] || {}
            let val = v
            if (def.type === "date" && typeof val === "string") {
                const m = val.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
                val = m ? `${m[3]}-${m[2]}-${m[1]}` : val
            }
            baseRow[key] = val
        }

        // Merge each scope entry with the base row, EXCLUDING link properties
        // (they are handled separately via the link tables)
        const rows = entries.map((entry) => {
            const row = { ...baseRow }
            for (const [key, value] of Object.entries(entry)) {
                if (linkProps[key]) continue // skip link props in main row
                row[key] = value
            }
            return row
        })

        if (!rows.length) return

        const url = `/${cfg.controller}/${cfg.action}/${cfg.entity}`
        let body
        if (cfg.action === "transaction") {
            body = JSON.stringify({ rows, steps: cfg.steps })
        } else {
            body = JSON.stringify(rows)
        }

        const res = await fetch(url, {
            method: cfg.method || "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body,
        })
        if (!res.ok) throw new Error(`${cfg.method || "POST"} ${url} -> ${res.status}`)

        // --- Link creation (group_id, room_id, ...) ---
        // Two logics depending on whether the link property is an iterator:
        // - Link prop IN iterators: one link value per scope entry (ex. group A
        //   on slot 1, group B on slot 2 — same time slot created per group)
        // - Link prop NOT in iterators: ALL selected values linked to EACH row
        //   (ex. groups A+B both linked to every slot)
        try {
            const result = await res.json()
            const stored = result.stored || []
            const iterators = addModel.iterators || []

            // Extract inserted row IDs from the response
            // Response format: { stored: [{ entitiesToInsert: { <entity>: { rowId } } }] }
            const insertedIds = stored.map((s) => {
                const ent = s.entitiesToInsert && s.entitiesToInsert[entity]
                return ent ? ent.rowId : null
            }).filter((id) => id != null)

            if (insertedIds.length) {
                for (const [propKey, def] of Object.entries(linkProps)) {
                    const linkEntity = def.linkEntity
                    const fk = def.linkId // ex. "period_id" (FK to main entity in link table)
                    // Column name in the link table referencing the foreign entity.
                    // Use the property name (ex. "group_id") which matches the link
                    // table column by convention. def.key ("id") is the FOREIGN
                    // entity's PK — using it here would collide with the link row's
                    // own primary key and cause UPDATEs instead of INSERTs.
                    // Optional def.linkKey overrides the column name if needed.
                    const key = def.linkKey || propKey // ex. "group_id"
                    const isIterator = iterators.includes(propKey)

                    const linkRows = []
                    if (isIterator) {
                        // Logic 1: one link value per scope entry (from the entry itself)
                        entries.forEach((entry, idx) => {
                            const vid = entry[propKey]
                            const rowId = insertedIds[idx]
                            if (vid != null && vid !== "" && rowId != null) {
                                const values = Array.isArray(vid) ? vid : [vid]
                                for (const v of values) {
                                    linkRows.push({ [fk]: rowId, [key]: v })
                                }
                            }
                        })
                    } else {
                        // Logic 2: ALL selected values from the form linked to EACH row
                        const selected = formValues[propKey]
                        const values = (Array.isArray(selected) ? selected : [selected]).filter((v) => v != null && v !== "")
                        for (const rowId of insertedIds) {
                            for (const v of values) {
                                linkRows.push({ [fk]: rowId, [key]: v })
                            }
                        }
                    }

                    if (linkRows.length) {
                        const linkRes = await fetch(`/core/v1/${linkEntity}`, {
                            method: "POST",
                            credentials: "include",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(linkRows),
                        })
                        if (!linkRes.ok) {
                            console.warn(`[bo2] mass-add link insert failed for ${linkEntity}: ${linkRes.status}`)
                        }
                    }
                }
            }
        } catch (e) {
            console.warn("[bo2] mass-add link creation failed:", e.message)
        }

        await refetch()
        toast(t("requestRegistered", "Request registered"), "success")
    }

    // Default sort from list.params.order (e.g. { n_fn: "asc" })
    const orderParam = listModel.params && listModel.params.order
    const defaultOrder = orderParam ? { [Object.keys(orderParam)[0]]: Object.values(orderParam)[0] } : null
    const orderToString = (order) => order
        ? Object.entries(order).map(([k, dir]) => (dir === "desc" ? `-${k}` : k)).join(",")
        : ""

    // Current query state (where / order / limit) — refetched server-side on sort,
    // refresh, clear and load-more. The initial where is set by initPage once
    // bo/add is loaded (computeInitialWhere needs the add model).
    const limitParam = listModel.params && listModel.params.limit
    const initialLimit = !limitParam ? 1000
        : typeof limitParam === "number" ? limitParam
            : (limitParam.md || 1000)
    const query = { where: "", order: orderToString(orderParam || {}), limit: initialLimit }

    let listView = null

    // Server-side refetch of the list with the current query (merged with partial updates).
    // bo/list is reloaded alongside the rows (when reloadListModel is provided):
    // vector/link properties (modalities, rows[].links) are computed server-side
    // by bo/list and would otherwise stay stale after group link upserts or
    // other users' inputs. A bo/list failure must not break the list refresh.
    let currentRows = rows
    async function refetch(partial = {}, { reloadList = true } = {}) {
        if (!onQuery) return
        Object.assign(query, partial)
        const freshListPromise = reloadList && reloadListModel
            ? reloadListModel().catch((e) => { console.warn("[bo2] bo/list reload failed:", e.message); return null })
            : null
        const newRows = await onQuery({ ...query })
        currentRows = newRows
        if (freshListPromise) {
            const freshList = await freshListPromise
            if (freshList) {
                const freshProperties = listProperties(freshList)
                if (listView) listView.setProperties(freshProperties)
                if (calView && calView.setProperties) calView.setProperties(freshProperties)
            }
        }
        if (listView) listView.setRows(newRows, query.limit)
        if (calView) {
            calView.setRows(newRows)
            // Keep the calendar on the current search date (add panel), not on its own nav date
            const panel = getAddPanel()
            const dfHost = panel && panel.querySelector("[data-fl-dateframe]")
            const searchDate = dfHost && dfHost._dateFrame ? dfHost._dateFrame.date : null
            if (searchDate) calView.setDate(searchDate)
        }
    }

    listView = createListView({
        properties: listProperties(listModel),
        rows,
        defaultOrder,
        limitParam,
        limit: 1000,
        onOpenCard: (row) => showCard(row),
        onSelectionChange: (ids) => { showGroupActions(ids).catch((e) => console.error("[bo2] group panel failed:", e)) },
        // Header click = fetch with order (not a local sort)
        onSort: onQuery ? ({ key, dir }) => refetch({ order: `${dir === "desc" ? "-" : ""}${key}` }) : null,
        // Footer ellipsis = refetch current query with doubled limit
        onLoadMore: onQuery ? () => refetch({ limit: query.limit * 2 }) : null,
        // Current add-panel search date (drives the list group highlight/scroll)
        getSearchDate: () => {
            const panel = getAddPanel()
            const host = panel && panel.querySelector("[data-fl-dateframe]")
            return host && host._dateFrame ? host._dateFrame.date : null
        },
        // Planning conflict detection (list params.consistency.conflictResources),
        // computed over the whole table (consistencyRows) so filtered rows stay highlighted
        consistency: listModel.params && listModel.params.consistency,
        consistencyAllRows: consistencyRows,
        t,
    })
    leftCol.appendChild(listView.el)

    // Calendar view (list.params.calendarView, ex. cours_period): Liste/Calendrier toggle above the list
    let calView = null
    let calZone = null
    // Wide-panel state applies to both the list container and the calendar zone (padding-right)
    const setWide = (wide) => {
        listView.el.classList.toggle("bo-has-wide-panel", wide)
        if (calZone) calZone.classList.toggle("bo-has-wide-panel", wide)
    }
    if (listModel.params && listModel.params.calendarView) {
        calView = createCalendarView({
            t,
            onOpenCard: (row) => showCard(row),
            properties: listProperties(listModel),
            calendarView: listModel.params.calendarView,
            // calendar prev/next/today/date: sync the add-panel search date, then refresh list + calendar
            onNavigate: (d) => {
                const panel = getAddPanel()
                const dfHost = panel && panel.querySelector("[data-fl-dateframe]")
                if (dfHost && dfHost._dateFrameSetDate) dfHost._dateFrameSetDate(d)
                if (panel && panel._mergedProps) {
                    const kw = panel.querySelector("#bo-search-keyword")
                    const values = collectSearchValues(panel, panel._mergedProps)
                    if (kw) values.__keyword = kw.value
                    refetch({ where: buildWhere(values, panel._mergedProps, panel) })
                }
            },
        })
        calView.setRows(rows)
        let viewMode = "liste"
        try { viewMode = localStorage.getItem("bo2ViewMode") || "liste" } catch { /* stockage indisponible */ }
        const btnList = h("button", {
            type: "button", class: "btn btn-primary btn-sm active",
            html: "<i class=\"fas fa-list\"></i> " + escapeHtml(t("list", "Liste")),
            onClick: () => setViewMode("liste"),
        })
        const btnCal = h("button", {
            type: "button", class: "btn btn-outline-primary btn-sm",
            html: "<i class=\"fas fa-calendar-week\"></i> " + escapeHtml(t("calendar", "Calendrier")),
            onClick: () => setViewMode("cal"),
        })
        // one single nav line in calendar mode: the Liste/Calendrier switch moves into the calendar nav
        const switchGroup = h("div", { class: "bo-input-group", style: "margin:0;" }, [btnList, btnCal])
        const toolbar = h("div", { class: "bo-view-switch" }, [switchGroup])
        calZone = h("div", { class: "bo-cal-zone" }, [calView.el])
        leftCol.insertBefore(toolbar, listView.el)
        leftCol.appendChild(calZone)
        const setViewMode = (m) => {
            viewMode = m
            try { localStorage.setItem("bo2ViewMode", m) } catch { /* ignore */ }
            btnList.className = `btn btn-sm ${m === "liste" ? "btn-primary active" : "btn-outline-primary"}`
            btnCal.className = `btn btn-sm ${m === "cal" ? "btn-primary active" : "btn-outline-primary"}`
            listView.el.style.display = m === "liste" ? "" : "none"
            calView.el.style.display = m === "cal" ? "" : "none"
            if (m === "liste") {
                // back to list: re-run the animated auto-scroll on the current search date group
                setTimeout(() => listView.scrollToCurrent && listView.scrollToCurrent(), 0)
            }
            if (m === "cal") {
                calView.navEl.insertBefore(switchGroup, calView.navEl.firstChild)
                toolbar.style.display = "none"
            } else {
                toolbar.appendChild(switchGroup)
                toolbar.style.display = ""
            }
        }
        setViewMode(viewMode === "cal" ? "cal" : "liste")
    }

    // Initial load: the add/search panel opens first (loading bo/add lazily at
    // its opening), then the initial rows are fetched with the config default
    // where (computeInitialWhere needs the add model). bo/list is not reloaded
    // here: the host page fetched it for the initial render.
    async function initPage() {
        await showAddPanel()
        query.where = computeInitialWhere(addModel || {})
        await refetch({}, { reloadList: false })
    }
    initPage().catch((e) => console.error("[bo2] init failed:", e))

    return page
}
