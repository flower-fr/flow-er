/**
 * Property renderer — maps a viewModel property definition to a FL-UI
 * element, depending on the context: "list" (table cell), "form" (editable
 * field) or "card" (read-only detail panel).
 *
 * Color rules:
 *   PRIMARY (blue)  -> opening / navigation actions
 *   WARNING (orange)-> reversible updates
 *   DANGER (red)    -> irreversible actions (with confirmation)
 */

import { h, escapeHtml } from "./dom.js?v=110"
import { createDateFramePicker } from "../components/dateFramePicker.js?v=110"

/**
 * Formats a date value as DD/MM/YYYY.
 */
function formatDateValue(value) {
    if (!value) return ""
    const d = new Date(value)
    if (isNaN(d.getTime())) return String(value)
    const dd = String(d.getDate()).padStart(2, "0")
    const mm = String(d.getMonth() + 1).padStart(2, "0")
    return `${dd}/${mm}/${d.getFullYear()}`
}

/**
 * Formats a time value as HH:MM (DB returns HH:MM:SS — seconds are entered in minutes, never shown).
 */
function formatTimeValue(value) {
    if (!value) return ""
    const m = String(value).match(/^(\d{2}:\d{2})/)
    return m ? m[1] : String(value)
}

/**
 * Strips seconds from a datetime value ("2026-12-01 09:00:00" -> "2026-12-01 09:00").
 */
function stripSeconds(value) {
    return String(value ?? "").replace(/(\d{2}:\d{2}):\d{2}/g, "$1")
}

/**
 * Formats a duration in minutes: "1h30" when >= 1h, "45mn" otherwise.
 */
function formatDuration(value) {
    const m = Number(value)
    if (isNaN(m) || m < 0) return String(value ?? "")
    if (m >= 60) return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`
    return `${m}mn`
}

/** Minutes -> "hh:mm" for the duration form field (empty value defaults to 00:00). */
function hhMmOf(value) {
    const m = Number(value)
    const n = isNaN(m) || m < 0 ? 0 : m
    return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`
}

/**
 * Resolves a select/vector value to its label using modalities.
 */
function modalityLabel(def, value) {
    if (value == null || value === "") return ""
    const mod = def.modalities && def.modalities[String(value)]
    return mod ? mod.label : String(value)
}

/**
 * Resolves the linked names of a "linkEntity" property for a given row
 * (ex. group_id -> cours_period_group, room_id -> cours_period_room):
 * the rows of the link config whose links contain { fk: row.id }.
 * @param {Object} def - Property definition (with linkEntity, rows, modalities)
 * @param {Object} row - Current list row (uses row.id as the link fk)
 * @returns {string[]} Linked labels (empty array when none)
 */
export function linkedNames(def, row) {
    if (!def || !def.linkEntity || !def.rows || !row || row.id == null) return []
    const rowsArr = Array.isArray(def.rows) ? def.rows : Object.values(def.rows)
    return rowsArr.reduce((acc, r) => {
        if (Array.isArray(r.links) && r.links.some((l) => l.fk === row.id)) {
            const mod = def.modalities && def.modalities[String(r.id)]
            acc.push(mod ? mod.label : (r.name != null ? String(r.name) : String(r.id)))
        }
        return acc
    }, [])
}

/**
 * Resolves the linked ids of a "linkEntity" property for a given row
 * (ex. group_id -> cours_period_group): ids of the link config rows whose
 * links contain { fk: row.id }. Used to prefill multiselects in forms.
 * @returns {string[]} Linked ids
 */
export function linkedIds(def, row) {
    if (!def || !def.linkEntity || !def.rows || !row || row.id == null) return []
    const rowsArr = Array.isArray(def.rows) ? def.rows : Object.values(def.rows)
    return rowsArr.reduce((acc, r) => {
        if (Array.isArray(r.links) && r.links.some((l) => l.fk === row.id)) acc.push(String(r.id))
        return acc
    }, [])
}

/**
 * Renders a property in "list" context (table cell).
 * @returns {string} HTML string for the cell
 */
function renderListCell(key, def, value, row = {}) {
    // link entity (config-driven, ex. group_id in cours_period):
    // strip surrounding [ ] from group names; single value -> the name itself,
    // several values -> "Plusieurs valeurs..." with the full list in a hover dropdown
    if (def.linkEntity && def.rows) {
        const names = linkedNames(def, row)
            .map((n) => String(n).replace(/^\[/, "").replace(/\]$/, ""))
            .filter(Boolean)
        if (names.length === 1) return escapeHtml(names[0])
        if (names.length > 1) {
            const drop = names.map((n) => `<span class="bo-multi-item">${escapeHtml(n)}</span>`).join("")
            return `<span class="bo-multi">${escapeHtml(def.multipleLabel || "Plusieurs valeurs...")}<span class="bo-multi-drop">${drop}</span></span>`
        }
        return ""
    }
    switch (def.type) {
    case "hidden":
        return ""
    case "email":
        return value ? `<a class="bo-link-primary" href="mailto:${escapeHtml(value)}">${escapeHtml(value)}</a>` : ""
    case "phone":
        return value ? `<a class="bo-link-primary" href="tel:${escapeHtml(value)}">${escapeHtml(value)}</a>` : ""
    case "date":
        return escapeHtml(formatDateValue(value))
    case "time":
        return escapeHtml(formatTimeValue(value))
    case "datetime":
        return escapeHtml(stripSeconds(value))
    case "duration":
        return escapeHtml(formatDuration(value))
    case "select":
        return escapeHtml(modalityLabel(def, value))
    case "vector":
    case "autocomplete": {
        // Multiple linked values separated by <br>
        if (Array.isArray(value)) {
            return value
                .map((v) => escapeHtml(modalityLabel(def, v)))
                .filter(Boolean)
                .join("<br>")
        }
        return escapeHtml(modalityLabel(def, value))
    }
    case "link": {
        // Computed link: href from def.value with %s placeholders replaced by the
        // row values named in def.params (ex. params: ["evaluation_id", "subscription_id"])
        if (def.value) {
            let href = def.value
            const params = Array.isArray(def.params) ? def.params : []
            for (const p of params) href = href.replace("%s", escapeHtml(String(row[p] != null ? row[p] : "")))
            const label = def.linkLabel || def.label || "Lien"
            return `<a href="${href}" target="_blank" rel="noopener">${escapeHtml(label)}</a>`
        }
        return value ? `<a href="${escapeHtml(value)}">${escapeHtml(value)}</a>` : ""
    }
    default:
        return escapeHtml(value ?? "")
    }
}

/**
 * Renders a property in "card" context (read-only detail field).
 * Returns null if the value is empty (caller hides the field and
 * shifts the following fields to fill the gap).
 * @returns {HTMLElement|null}
 */
function renderCardField(key, def, value, row = {}) {
    // linkEntity (ex. group_id): same display as the list — single linked name as text,
    // several names as "Plusieurs valeurs..." with the full list in a hover dropdown.
    // Must run before the empty-value test: the value comes from def.rows links, not the row.
    if (def.linkEntity && def.rows) {
        const names = linkedNames(def, row)
            .map((n) => String(n).replace(/^\[/, "").replace(/\]$/, ""))
            .filter(Boolean)
        if (!names.length) return null
        const display = names.length === 1
            ? h("span", { textContent: names[0] })
            : h("span", { class: "bo-multi" }, [
                h("span", { textContent: def.multipleLabel || "Plusieurs valeurs..." }),
                h("span", { class: "bo-multi-drop" }, names.map((n) => h("span", { class: "bo-multi-item", textContent: n }))),
            ])
        return h("div", { class: "form-outline" }, [
            h("div", { class: "form-control bo-card-value", style: "display:flex;align-items:center;" }, [display]),
            h("label", { class: "form-label fl-static", textContent: def.label || key }),
        ])
    }
    // "link" fields are computed (href from def.value + def.params), they have no row value
    if (def.type !== "link" && (value == null || value === "" || (Array.isArray(value) && value.length === 0))) {
        return null
    }
    let display
    switch (def.type) {
    case "hidden":
        return null
    case "email":
        display = h("a", { class: "bo-link-primary", href: `mailto:${value}`, textContent: value })
        break
    case "phone":
        display = h("a", { class: "bo-link-primary", href: `tel:${value}`, textContent: value })
        break
    case "date":
        display = h("span", { textContent: formatDateValue(value) })
        break
    case "time":
        display = h("span", { textContent: formatTimeValue(value) })
        break
    case "datetime":
        display = h("span", { textContent: stripSeconds(value) })
        break
    case "duration":
        display = h("span", { textContent: formatDuration(value) })
        break
    case "select":
        display = h("span", { textContent: modalityLabel(def, value) })
        break
    case "vector":
    case "autocomplete": {
        const labels = (Array.isArray(value) ? value : [value])
            .map((v) => modalityLabel(def, v))
            .filter(Boolean)
        display = h("span", { html: labels.map(escapeHtml).join("<br>") })
        break
    }
    case "link": {
        // Link with %s placeholders replaced by the row values named in def.params
        // (ex. params: ["id"] -> /mes-cours/bo-time-table/<row.id>); fallback to the value
        let href = def.value || "#"
        const params = Array.isArray(def.params) ? def.params : []
        if (params.length) {
            params.forEach((p) => { href = href.replace("%s", escapeHtml(String(row[p] != null ? row[p] : ""))) })
        } else if (value != null && value !== "") {
            href = href.replace("%s", escapeHtml(String(value)))
        }
        display = h("a", { href, textContent: def.label || value, target: "_blank", rel: "noopener" })
        break
    }
    default:
        display = h("span", { textContent: String(value) })
    }
    // Read-only field styled like FL-UI filled input with static label
    return h("div", { class: "form-outline" }, [
        h("div", { class: "form-control bo-card-value", style: "display:flex;align-items:center;" }, [display]),
        h("label", { class: "form-label fl-static", textContent: def.label || key }),
    ])
}

/**
 * Shows a validation error on a field: red border on the control and a small
 * red message below the field.
 * @param {HTMLElement} fieldEl - Any element inside the .form-outline (input, host div...)
 * @param {string} message - Error message
 */
export function setFieldError(fieldEl, message) {
    const outline = fieldEl.closest(".form-outline")
    if (!outline) return
    const control = outline.querySelector(".form-control, .form-select, .fl-multi-toggle")
    if (control) control.classList.add("bo-invalid")
    let err = outline.querySelector(".bo-field-error")
    if (!err) {
        err = h("div", { class: "bo-field-error" })
        outline.appendChild(err)
    }
    err.textContent = message
}

/**
 * Clears the validation error of a field.
 * @param {HTMLElement} fieldEl - Any element inside the .form-outline
 */
export function clearFieldError(fieldEl) {
    const outline = fieldEl.closest(".form-outline")
    if (!outline) return
    const control = outline.querySelector(".form-control, .form-select, .fl-multi-toggle")
    if (control) control.classList.remove("bo-invalid")
    const err = outline.querySelector(".bo-field-error")
    if (err) err.remove()
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^\+?[0-9][0-9 .\-()]{5,19}$/

/**
 * Attaches blur validation to an email/phone input (error shown on focus leave).
 */
function attachFormatValidation(input, def, t) {
    if (!t) return
    const isEmail = def.type === "email"
    const re = isEmail ? EMAIL_RE : PHONE_RE
    const msg = isEmail ? t("invalidEmail", "Invalid email") : t("invalidPhone", "Invalid phone")
    input.addEventListener("blur", () => {
        const v = input.value.trim()
        if (v !== "" && !re.test(v)) setFieldError(input, msg)
        else clearFieldError(input)
    })
    input.addEventListener("input", () => {
        if (!input.classList.contains("bo-invalid")) return
        const v = input.value.trim()
        if (v === "" || re.test(v)) clearFieldError(input)
    })
}


/**
 * Modality entries [id, label] of a vector/select property, ordered by def.rows
 * (the array sorted per the config "order") when present, else by modalities key order.
 * Surrounding [ ] of group names are stripped from labels.
 */
function orderedModalities(def) {
    const strip = (l) => String(l == null ? "" : l).replace(/^\[/, "").replace(/\]$/, "")
    const mods = def.modalities || {}
    if (Array.isArray(def.rows) && def.rows.length) {
        return def.rows.map((r) => [String(r.id), strip((mods[String(r.id)] || {}).label || r.name || r.id)])
    }
    return Object.entries(mods).map(([v, m]) => [v, strip(m.label)])
}

/**
 * Renders a property in "form" context (editable field for add/update).
 * @returns {HTMLElement}
 */
function renderFormField(key, def, value, t = null, opts = {}) {
    const id = `field-${key}`
    let input
    switch (def.type) {
    case "hidden":
        return h("input", { type: "hidden", id, name: key, value: value ?? "" })
    case "email":
        input = h("input", { type: "email", class: "form-control", id, name: key, placeholder: " ", value: value ?? "" })
        break
    case "phone":
        input = h("input", { type: "tel", class: "form-control", id, name: key, placeholder: " ", value: value ?? "" })
        break
    case "date":
        if (def.dayOfWeekProperty && opts.dateFrame) {
            // Composite date+frame picker (search/add panel only; needs mount before init)
            input = h("div", { id, "data-fl-dateframe": "", "data-def": JSON.stringify({ dayOfWeekProperty: def.dayOfWeekProperty, defaultValue: def.defaultValue, defaultFrame: def.defaultFrame }) })
        } else {
            // Simple FL-UI datepicker host div
            input = h("div", { id, "data-fl-datepicker": "", "data-value": value ? formatDateValue(value) : "" })
        }
        break
    case "select": {
        if (def.multiple) {
            // Multi-select dropdown (FL-UI flMultiSelect): host div initialized by caller
            input = h("div", {
                id,
                "data-fl-multiselect": "",
                "data-placeholder": def.label || "Select...",
                "data-value": JSON.stringify(Array.isArray(value) ? value : value != null && value !== "" ? [value] : []),
            })
            // Store modalities for the initializer
            input._modalities = def.modalities || {}
            break
        }
        input = h("select", { class: "form-select", id, name: key })
        input.appendChild(h("option", { value: "", textContent: "" }))
        for (const [val, label] of orderedModalities(def)) {
            input.appendChild(h("option", { value: val, textContent: label }))
        }
        if (value != null && value !== "") input.value = String(value)
        break
    }
    case "vector":
    case "autocomplete": {
        if (!def.multiple) {
            if (def.modalities) {
                // Non-multiple vector with modalities: simple select
                input = h("select", { class: "form-select", id, name: key })
                input.appendChild(h("option", { value: "", textContent: "" }))
                for (const [val, label] of orderedModalities(def)) {
                    input.appendChild(h("option", { value: val, textContent: label }))
                }
                if (value != null && value !== "") input.value = String(value)
                break
            }
            // Non-multiple vector on a linked entity (ex. module_id -> cours_module):
            // autocomplete host initialized by initWidgets (flAutocomplete)
            input = h("div", {
                id,
                "data-fl-autocomplete": def.entity || "",
                "data-value": value != null && value !== "" ? String(value) : "",
                "data-label": (opts.row && def.foreignIdentifier && opts.row[def.foreignIdentifier]) || "",
                "data-def": JSON.stringify({ entity: def.entity, key: def.key || "id", columns: def.columns || ["id", "name"], order: def.order || {} }),
            })
            break
        }
        // Multiple vector: autocomplete multi-select host; initialized by caller
        input = h("div", {
            id,
            "data-fl-vector": def.entity || "",
            "data-multiple": "true",
            "data-value": JSON.stringify(Array.isArray(value) ? value : value != null && value !== "" ? [value] : []),
        })
        break
    }
    case "time":
        // FL-UI timepicker host div (initialized by initWidgets), same widget as the exam form
        input = h("div", { id, "data-fl-timepicker": "", "data-value": formatTimeValue(value) })
        break
    case "duration":
        // Duration stored in minutes, displayed as hh:mm via the same FL-UI timepicker
        // widget as "time" (step 15 min); empty value -> hh:mm placeholder
        input = h("div", { id, "data-fl-timepicker": "", "data-value": (value != null && value !== "") ? hhMmOf(value) : "" })
        break
    case "textarea":
        input = h("textarea", { class: "form-control", id, name: key, rows: "4", placeholder: " ", textContent: value ?? "" })
        break
    case "file":
        input = h("input", { type: "file", class: "form-control form-control-sm", id, name: key })
        break
    case "link":
        return h("div", { class: "form-outline" }, [
            h("a", { href: def.value || "#", textContent: def.label || key, target: "_blank", rel: "noopener" }),
        ])
    default:
        input = h("input", { type: "text", class: "form-control", id, name: key, placeholder: " ", value: value ?? "" })
    }

    // Config-driven disabled (ex. program_name in the cours_period form layout):
    // grayed and non-editable, value still collected on submit
    if (def.disabled) {
        if (input.tagName === "INPUT" || input.tagName === "SELECT" || input.tagName === "TEXTAREA") {
            input.disabled = true
        } else {
            // widget host (datepicker, timepicker, multiselect, autocomplete): block interaction
            input.classList.add("bo-field-disabled")
            input.style.pointerEvents = "none"
            input.style.opacity = "0.6"
        }
    }

    // Email/phone format validation on blur
    if ((def.type === "email" || def.type === "phone") && input.tagName === "INPUT") {
        attachFormatValidation(input, def, t)
    }

    // Label floating rules (single source of truth, mirrored by initWidgets syncLabel):
    //   - date/time: always raised (fl-static); the field shows a fixed mask as in-field placeholder
    //   - simple select: raised only when the select actually has a selected option
    //   - widget host (multi-select): raised when it has a value, hidden (display:none) when
    //     empty so only the widget's own in-field placeholder shows
    //   - other inputs: raised when the value is non-empty
    const isDate = def.type === "date" || def.type === "time"
    const isWidgetHost = (def.type === "select" && def.multiple) || ((def.type === "vector" || def.type === "autocomplete") && def.multiple)
    let hasValue
    if (isDate) hasValue = true
    else if (input.tagName === "SELECT") hasValue = input.value !== ""
    else if (isWidgetHost) hasValue = JSON.parse(input.getAttribute("data-value") || "[]").length > 0
    else hasValue = value != null && value !== ""
    const outline = h("div", { class: "form-outline" }, [
        input,
        h("label", {
            class: `form-label ${hasValue ? "fl-static" : ""}`,
            for: id,
            textContent: (def.required ? "* " : "") + (def.label || key),
            style: isWidgetHost && !hasValue ? "display:none;" : "",
        }),
    ])
    // Toggle the floating label on select change (empty value -> label drops back)
    if (input.tagName === "SELECT") {
        input.addEventListener("change", () => {
            outline.querySelector(".form-label").classList.toggle("fl-static", input.value !== "")
        })
    }
    return outline
}

/**
 * Main entry point: renders a property in the given context.
 * @param {string} key - Property name
 * @param {Object} def - Property definition from viewModel
 * @param {string} context - "list" | "form" | "card"
 * @param {*} value - Current value
 * @param {Object} [row] - Full row (for vector links etc.)
 * @param {Function} [t] - Translation function (for field validation messages)
 * @param {Object} [opts] - Rendering options (opts.dateFrame: enable the date+frame picker in add/search)
 * @returns {HTMLElement|string|null}
 */
export function renderProperty(key, def, context, value, row = {}, t = null, opts = {}) {
    switch (context) {
    case "list":
        return renderListCell(key, def, value, row) // row needed for linkEntity resolution
    case "card":
        return renderCardField(key, def, value, row)
    case "form":
        return renderFormField(key, def, value, t, { ...opts, row }) // row gives the foreign label (vector autocomplete)
    default:
        return escapeHtml(value ?? "")
    }
}

/**
 * Effective list properties: the "layout" map (property key -> override) drives
 * the columns when present, each definition merged over "properties" (backward
 * compatible when no layout). Hidden properties stay in the data (ex. used by
 * group actions) but are not displayed.
 */
export function listProperties(listModel) {
    const props = (listModel && listModel.properties) || {}
    const layout = (listModel && listModel.layout) || {}
    const keys = [...Object.keys(layout), ...Object.keys(props).filter((k) => !(k in layout))]
    const merged = {}
    for (const k of keys) merged[k] = { ...(props[k] || {}), ...(layout[k] || {}) }
    return merged
}

/**
 * Returns the list of property keys that have a non-empty value in the
 * given rows — used to hide empty columns in list view.
 * @param {Object} properties - viewModel properties
 * @param {Array} rows - Data rows
 * @returns {string[]} Visible column keys
 */
export function visibleColumns(properties, rows) {
    return Object.keys(properties).filter((key) => {
        const def = properties[key]
        if (def.type === "hidden") return false
        // linkEntity columns are resolved from the config rows (linkedNames), not from
        // the data row value (which may be absent) — never hide them
        if (def.linkEntity && def.rows) return true
        return rows.some((row) => {
            const v = row[key]
            return v != null && v !== "" && !(Array.isArray(v) && v.length === 0)
        })
    })
}

/**
 * Initializes FL-UI widgets (multi-select dropdown, datepicker, vector)
 * on rendered form fields inside a container.
 * @param {Object} properties - viewModel properties
 * @param {HTMLElement} container - Form container element
 */
export function initWidgets(properties, container) {
    for (const key of Object.keys(properties)) {
        try {
            initWidgetField(key, properties[key], container)
        } catch (err) {
            console.error(`[bo2] widget init failed for "${key}":`, err)
        }
    }
}

function initWidgetField(key, def, container) {
    const host = container.querySelector(`#field-${key}`)
    if (!host) return
    const outline = host.closest(".form-outline")
    const label = outline ? outline.querySelector(".form-label") : null
    // Toggles the floating label when a widget gains/loses its value
    const isHost = (def.type === "select" && def.multiple) || ((def.type === "vector" || def.type === "autocomplete") && def.multiple) || def.type === "date"
    const syncLabel = () => {
        if (!label) return
        const sel = host.querySelector("select")
        const has = host._flMulti ? host._flMulti.value.length > 0
            : host._flVector ? host._flVector.value.length > 0
                : host._flAutocomplete ? host._flAutocomplete.value !== "" && host._flAutocomplete.value != null
                    : host._flDatepicker ? !!host._flDatepicker.value
                        : host._flTimepicker ? !!host._flTimepicker.value
                            : host._dateFrame ? !!host._dateFrame.date
                                : sel ? sel.value !== ""
                                    : false
        const alwaysUp = def.type === "date" || def.type === "time" || def.type === "duration"
        label.classList.toggle("fl-static", alwaysUp || has)
        if (isHost && !alwaysUp) label.style.display = has ? "" : "none"
    }
    if (def.type === "select" && def.multiple && window.flMultiSelect) {
        const items = orderedModalities(def).map(([, label]) => label)
        const selected = JSON.parse(host.getAttribute("data-value") || "[]")
        const labels = selected.map((v) => (def.modalities[String(v)] || {}).label || String(v))
        host._flMulti = window.flMultiSelect(host, {
            items,
            selected: labels,
            placeholder: (def.required ? "* " : "") + (host.getAttribute("data-placeholder") || "Select..."),
        })
        // Observe the toggle's has-value class to sync the label
        const toggle = host.querySelector(".fl-multi-toggle")
        if (toggle) new MutationObserver(syncLabel).observe(toggle, { attributes: true, attributeFilter: ["class"] })
        syncLabel()
    }
    if (def.type === "date" && host.hasAttribute("data-fl-dateframe") && !host._dateFrame) {
        const cfg = JSON.parse(host.getAttribute("data-def") || "{}")
        createDateFramePicker(host, { ...def, ...cfg }, host.getAttribute("data-value"))
        // Sync label + dateFrame value when the datepicker input changes
        // (property assignment does not trigger attribute observers, so listen directly too)
        const dpInput = host.querySelector("input")
        if (dpInput) {
            const notify = () => { syncLabel(); if (host._dateFrame) host.dispatchEvent(new Event("change", { bubbles: true })) }
            new MutationObserver(notify).observe(dpInput, { attributes: true, attributeFilter: ["value"], childList: true, subtree: true })
            dpInput.addEventListener("input", notify)
            dpInput.addEventListener("blur", notify)
        }
        syncLabel()
    } else if (def.type === "date" && window.flDatepicker) {
        host._flDatepicker = window.flDatepicker(host, { value: host.getAttribute("data-value") || "" })
        // Sync label when the datepicker value changes (pick or manual entry)
        const dpInput = host.querySelector("input")
        if (dpInput) new MutationObserver(() => { syncLabel(); host.dispatchEvent(new Event("change", { bubbles: true })) }).observe(dpInput, { attributes: true, attributeFilter: ["value"], childList: true, subtree: true, characterData: true })
        dpInput && dpInput.addEventListener("input", () => { syncLabel(); host.dispatchEvent(new Event("input", { bubbles: true })) })
        dpInput && dpInput.addEventListener("blur", () => { syncLabel(); host.dispatchEvent(new Event("change", { bubbles: true })) })
        syncLabel()
    }
    if ((def.type === "time" || def.type === "duration") && window.flTimepicker) {
        // duration shares the time widget; 15-minute step unless overridden
        host._flTimepicker = window.flTimepicker(host, { value: host.getAttribute("data-value") || "", step: def.step || (def.type === "duration" ? 15 : 30) })
        // Sync label + bubble input/change like the datepicker does
        const tpInput = host.querySelector("input")
        if (tpInput) {
            const notify = () => { syncLabel(); host.dispatchEvent(new Event("change", { bubbles: true })) }
            tpInput.addEventListener("input", () => { syncLabel(); host.dispatchEvent(new Event("input", { bubbles: true })) })
            tpInput.addEventListener("blur", notify)
            tpInput.addEventListener("change", notify)
        }
        syncLabel()
    }
    if ((def.type === "vector" || def.type === "autocomplete") && !def.multiple && host.hasAttribute("data-fl-autocomplete") && window.flAutocomplete) {
        // Autocomplete on the linked entity (ex. /core/v1/cours_module?columns=id,name&order=name)
        const cfg = JSON.parse(host.getAttribute("data-def") || "{}")
        const cols = (cfg.columns || ["id", "name"]).join(",")
        const order = Object.entries(cfg.order || {}).map(([k, v]) => (String(v).toLowerCase() === "desc" ? `-${k}` : k)).join(",")
        const url = `/core/v1/${cfg.entity}?columns=${cols}${order ? `&order=${order}` : ""}`
        host._flAutocomplete = window.flAutocomplete(host, {
            url,
            value: host.getAttribute("data-value") || "",
            label: host.getAttribute("data-label") || "",
        })
        host.addEventListener("change", syncLabel)
        syncLabel()
    }
    if ((def.type === "vector" || def.type === "autocomplete") && def.multiple && window.flMultiSelect) {
        /**
         * Builds multiselect items from [id, label] entries, with bidirectional maps.
         * Duplicate labels (ex. same group name on several campuses) are disambiguated
         * by appending the id, so the label -> id mapping stays unambiguous.
         */
        const buildVectorItems = (entries) => {
            const items = []
            const idByLabel = {}
            const labelById = {}
            const used = new Set()
            for (const [id, rawLabel] of entries) {
                let label = String(rawLabel)
                if (used.has(label)) label = `${label} (#${id})`
                used.add(label)
                idByLabel[label] = String(id)
                labelById[String(id)] = label
                items.push(label)
            }
            return { items, idByLabel, labelById }
        }
        const selVals = JSON.parse(host.getAttribute("data-value") || "[]")
        const placeholder = (def.required ? "* " : "") + (def.label || "Select...")
        const mount = (items, idByLabel, labelById) => {
            host._flVectorIds = idByLabel // label -> id, used at collect time
            const selLabels = selVals.map((v) => {
                if (labelById && labelById[String(v)]) return labelById[String(v)]
                if (idByLabel) {
                    const found = Object.keys(idByLabel).find((l) => String(idByLabel[l]) === String(v))
                    return found || String(v)
                }
                return (def.modalities && def.modalities[String(v)] || {}).label || String(v)
            })
            host._flVector = window.flMultiSelect(host, { items, selected: selLabels, placeholder })
            const toggle = host.querySelector(".fl-multi-toggle")
            if (toggle) new MutationObserver(syncLabel).observe(toggle, { attributes: true, attributeFilter: ["class"] })
            syncLabel()
        }
        if (def.modalities) {
            // modalities-driven vector: items ordered by def.rows (config order),
            // keyed back to their ids; surrounding [ ] of group names are stripped
            const { items, idByLabel, labelById } = buildVectorItems(orderedModalities(def))
            mount(items, idByLabel, labelById)
        } else if (def.entity) {
            // entity vector (ex. cours_module): fetch items from the core API
            const cols = (def.columns || ["id", "name"]).join(",")
            const order = Object.entries(def.order || {}).map(([k, v]) => (String(v).toLowerCase() === "desc" ? `-${k}` : k)).join(",")
            const url = `/core/v1/${def.entity}?columns=${cols}${order ? `&order=${order}` : ""}`
            const labelKey = (def.format && def.format[1]) || (def.columns && def.columns[1]) || "name"
            fetch(url, { credentials: "include" })
                .then((res) => (res.ok ? res.json() : { rows: [] }))
                .then((data) => {
                    const entries = (data.rows || []).map((r) => [
                        r[def.key || "id"],
                        r[labelKey] != null ? String(r[labelKey]) : String(r.id),
                    ])
                    const { items, idByLabel, labelById } = buildVectorItems(entries)
                    mount(items, idByLabel, labelById)
                })
                .catch(() => mount([], null))
        }
    }
}
