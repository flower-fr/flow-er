/**
 * Form component — adapted to FL-UI classes (form-outline, form-control, form-label).
 */

import { h, escapeHtml } from "../core/dom.js?v=105"

/**
 * Creates a form with FL-UI styles (material "filled" fields).
 * @param {Object} config
 * @param {Array} config.fields - [{ name, label, type, required, placeholder, options?, value? }]
 * @param {Object} [config.initialValues={}]
 * @param {Function} config.onSubmit
 * @param {string} [config.submitLabel="Save"]
 * @returns {HTMLElement}
 */
export function createForm(config) {
    const { fields, initialValues = {}, onSubmit, submitLabel = "Save" } = config
    const values = { ...initialValues }

    const formEl = h("form", { novalidate: "novalidate" })

    for (const field of fields) {
        values[field.name] = initialValues[field.name] ?? field.value ?? (field.type === "checkbox" ? false : "")

        let input
        if (field.type === "select") {
            input = h("select", { class: "form-select", name: field.name, id: `field-${field.name}` })
            input.appendChild(h("option", { value: "", textContent: field.placeholder || "— Select —" }))
            for (const opt of field.options || []) {
                input.appendChild(h("option", {
                    value: opt.value, textContent: opt.label,
                    ...(String(values[field.name]) === String(opt.value) ? { selected: true } : {}),
                }))
            }
        } else if (field.type === "textarea") {
            input = h("textarea", {
                class: "form-control", name: field.name, id: `field-${field.name}`,
                placeholder: " ", rows: field.rows || 3,
            })
            input.value = values[field.name]
        } else if (field.type === "checkbox") {
            input = h("input", {
                type: "checkbox", class: "form-check-input",
                name: field.name, id: `field-${field.name}`,
                ...(values[field.name] ? { checked: true } : {}),
            })
        } else {
            input = h("input", {
                type: field.type || "text", class: "form-control",
                name: field.name, id: `field-${field.name}`,
                placeholder: " ",
                ...(field.required ? { required: true } : {}),
                ...(field.min != null ? { min: String(field.min) } : {}),
                ...(field.max != null ? { max: String(field.max) } : {}),
                ...(field.step != null ? { step: String(field.step) } : {}),
            })
            input.value = values[field.name]
        }

        input.addEventListener("input", () => {
            values[field.name] = field.type === "checkbox" ? input.checked : input.value
        })

        // FL-UI floating label: for select/checkbox/datepicker use fl-static
        const isStatic = field.type === "select" || field.type === "checkbox" || field.staticLabel
        const label = h("label", {
            class: `form-label ${isStatic ? "fl-static" : ""}`,
            for: `field-${field.name}`,
            html: escapeHtml(field.label) + (field.required ? " *" : ""),
        })

        if (field.type === "checkbox") {
            formEl.appendChild(h("div", { class: "form-check", style: "margin-bottom:1rem;" }, [input, label]))
        } else {
            formEl.appendChild(h("div", { class: "form-outline" }, [input, label]))
        }
    }

    // Submit button
    const submitBtn = h("button", {
        type: "submit", class: "btn btn-primary",
        style: "width:100%; margin-top:.5rem;",
        textContent: submitLabel,
    })
    formEl.appendChild(submitBtn)

    formEl.addEventListener("submit", (e) => {
        e.preventDefault()
        if (!formEl.checkValidity()) { formEl.reportValidity(); return }
        submitBtn.disabled = true
        submitBtn.textContent = "Saving..."
        Promise.resolve(onSubmit(values))
            .catch((err) => console.error(err))
            .finally(() => { submitBtn.disabled = false; submitBtn.textContent = submitLabel })
    })

    return formEl
}
