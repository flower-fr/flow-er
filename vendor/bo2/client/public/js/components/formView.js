/**
 * FormView component — editable form rendered in a modal, driven by the
 * viewModel "form" definition (update). Also used for "add".
 *
 * Behavior:
 *   - Sections from layout array, 2-column grid (col-md-12 spans full width)
 *   - Fields rendered via propertyRenderer "form" context
 *   - Date fields initialized with flDatepicker, vector fields with autocomplete
 *   - Submit button is WARNING (reversible update); cancel is outline
 *   - On submit, collects values and calls onSubmit(values)
 */

import { h } from "../core/dom.js?v=110"
import { renderProperty, initWidgets, setFieldError, clearFieldError, linkedIds } from "../core/propertyRenderer.js?v=115"
import { openModal } from "./modal.js?v=110"

/**
 * Collects current values from the rendered form fields.
 * @param {Object} properties - viewModel form properties
 * @param {HTMLElement} formEl - Form container element
 * @returns {Object} Collected values keyed by property name
 */
function collectValues(properties, formEl) {
    const values = {}
    for (const key of Object.keys(properties)) {
        const def = properties[key]
        if (def.type === "hidden") {
            const input = formEl.querySelector(`#field-${key}`)
            values[key] = input ? input.value : ""
            continue
        }
        if (def.type === "date") {
            const host = formEl.querySelector(`#field-${key}`)
            values[key] = host && host._flDatepicker ? host._flDatepicker.value : (host ? host.getAttribute("data-value") : "")
            continue
        }
        if (def.type === "duration") {
            // widget timepicker partagé : hh:mm -> minutes ; vide -> 0 (défaut)
            const host = formEl.querySelector(`#field-${key}`)
            const raw = host && host._flTimepicker ? host._flTimepicker.value : (host ? host.getAttribute("data-value") || "" : "")
            const m = /^(\d{1,2}):(\d{2})/.exec(raw || "")
            values[key] = m ? Number(m[1]) * 60 + Number(m[2]) : 0
            continue
        }
        if (def.type === "time") {
            const host = formEl.querySelector(`#field-${key}`)
            values[key] = host && host._flTimepicker ? host._flTimepicker.value : (host ? host.getAttribute("data-value") : "")
            continue
        }
        if (def.type === "vector" || def.type === "autocomplete") {
            const host = formEl.querySelector(`#field-${key}`)
            if (def.multiple) {
                const labels = host && host._flVector ? host._flVector.value : []
                // entity vector: map selected labels back to ids
                values[key] = host && host._flVectorIds ? labels.map((l) => host._flVectorIds[l] != null ? host._flVectorIds[l] : l) : labels
            } else if (host && host._flAutocomplete) {
                // single vector = autocomplete: the id selected in the widget (not the label)
                values[key] = host._flAutocomplete.value
            } else {
                // single vector with modalities: plain select rendered from the modalities map
                values[key] = host && host.value !== undefined ? host.value : (host ? host.getAttribute("data-value") : "")
            }
            continue
        }
        const field = formEl.querySelector(`#field-${key}`)
        if (def.type === "select" && def.multiple) {
            // Multi-select dropdown (flMultiSelect): host div with _flMulti
            const host = formEl.querySelector(`#field-${key}`)
            values[key] = host && host._flMulti ? host._flMulti.value : []
        } else {
            values[key] = field ? field.value : ""
        }
    }
    return values
}

/**
 * Initializes FL-UI widgets (datepicker, vector autocomplete) on form fields.
 * @param {Object} properties
 * @param {HTMLElement} formEl
 */
/**
 * Creates and opens the form modal.
 * @param {Object} config
 * @param {Object} config.formModel - viewModel "form" or "add" definition
 * @param {Object} config.row - Data row to edit (empty for add)
 * @param {Function} config.onSubmit - Called with collected values; return false to keep modal open
 * @param {Function} [config.onCancel] - Called when cancelled
 * @returns {Object} { close, el, getValues }
 */
export function openFormView(config) {
    const {
        formModel = {},
        row = {},
        onSubmit = () => {},
        onCancel = () => {},
        t = (k, f) => f || k,
    } = config

    const properties = formModel.properties || {}
    const layout = formModel.layout || []
    const links = formModel.links || {}
    const postLabel = (formModel.post && formModel.post.label) || (formModel.posts && formModel.posts.add && formModel.posts.add.label) || t("save", "Save")

    // --- Build form body ---
    const formBody = h("div", { class: "bo-form-view" })
    const mergedProps = {}

    // Sections (same structure as card)
    const sections = Array.isArray(layout) && layout.length > 0
        ? layout
        : [{ title: "", properties: Object.fromEntries(Object.keys(properties).map((k) => [k, {}])) }]

    for (const section of sections) {
        const sectionEl = h("div", { class: "bo-card-section" })
        if (section.title) {
            sectionEl.appendChild(h("h6", { class: "bo-card-section-title", textContent: section.title }))
        }
        const grid = h("div", { class: "bo-card-grid" })

        const sectionProps = section.properties || {}
        for (const key of Object.keys(sectionProps)) {
            // Merge property def with layout overrides and links
            const def = { ...(properties[key] || {}), ...(sectionProps[key] || {}), ...(links[key] || {}) }
            mergedProps[key] = def
            // linkEntity properties (ex. group_id, room_id): current values come from
            // the link config rows whose links reference this row (not from the data row)
            const value = Array.isArray(row[key]) ? row[key]
                : (def.linkEntity && def.rows && row.id != null) ? linkedIds(def, row)
                    : row[key]
            const fieldEl = renderProperty(key, def, "form", value, row, t)
            if (fieldEl instanceof HTMLElement) {
                const cls = sectionProps[key] && sectionProps[key].class
                if (cls) fieldEl.style.gridColumn = "1 / -1"
                grid.appendChild(fieldEl)
            }
        }
        sectionEl.appendChild(grid)
        formBody.appendChild(sectionEl)
    }

    initWidgets(mergedProps, formBody)

    // Clear the required error as soon as the field is filled
    for (const key of Object.keys(mergedProps)) {
        if (!mergedProps[key].required) continue
        const host = formBody.querySelector(`#field-${key}`)
        if (host) {
            host.addEventListener("input", () => clearFieldError(host))
            host.addEventListener("change", () => clearFieldError(host))
        }
    }

    // --- Open in FL-UI modal ---
    const modal = openModal({
        title: formModel.title || t("form", "Form"),
        body: formBody,
        modalClass: "bo-form-modal",
        backdropClass: "bo-form-backdrop",
        actions: [
            {
                label: t("cancel", "Cancel"),
                class: "btn-outline-secondary",
                onClick: () => { onCancel() },
            },
            {
                label: postLabel,
                class: "btn-warning", // WARNING = reversible update
                closeOnClick: false,
                onClick: async (_e, close) => {
                    const values = collectValues(mergedProps, formBody)
                    // Block submit when a required field is empty (red label below the field)
                    let valid = true
                    for (const key of Object.keys(mergedProps)) {
                        if (!mergedProps[key].required) continue
                        const v = values[key]
                        const empty = v == null || v === "" || (Array.isArray(v) && v.length === 0)
                        const host = formBody.querySelector(`#field-${key}`)
                        if (empty) {
                            valid = false
                            if (host) setFieldError(host, t("dataRequired", "Required"))
                        } else if (host) {
                            clearFieldError(host)
                        }
                    }
                    if (!valid) return false
                    const result = await onSubmit(values)
                    if (result !== false) close()
                },
            },
        ],
    })

    return {
        close: modal.close,
        el: modal.el,
        getValues: () => collectValues(properties, formBody),
    }
}
