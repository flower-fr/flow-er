/**
 * Settings view — form with FL-UI styles.
 */

import { h } from "../core/dom.js?v=104"
import { layout } from "../components/layout.js?v=104"
import { createForm } from "../components/form.js?v=104"
import { toast } from "../components/toast.js?v=104"
import { getState } from "../core/store.js?v=104"

export function settingsView() {
    const { user } = getState()

    const form = createForm({
        fields: [
            { name: "siteName", label: "Site name", type: "text", required: true },
            { name: "contactEmail", label: "Contact email", type: "email", required: true },
            { name: "currency", label: "Currency", type: "select", required: true, options: [
                { value: "EUR", label: "EUR (€)" }, { value: "USD", label: "USD ($)" }, { value: "GBP", label: "GBP (£)" },
            ]},
            { name: "itemsPerPage", label: "Items per page", type: "number", min: 5, max: 100, step: 5 },
            { name: "maintenance", label: "Maintenance mode", type: "checkbox" },
            { name: "notifications", label: "Email notifications", type: "checkbox" },
        ],
        initialValues: {
            siteName: "My Shop", contactEmail: user?.email || "", currency: "EUR",
            itemsPerPage: 10, maintenance: false, notifications: true,
        },
        submitLabel: "Save settings",
        onSubmit: async (values) => {
            await new Promise((r) => setTimeout(r, 400))
            localStorage.setItem("bo_settings", JSON.stringify(values))
            toast("Settings saved.", "success")
        },
    })

    const content = h("div", {}, [
        h("div", { class: "bo-card", style: "max-width:600px;" }, [
            h("div", { class: "bo-card-header" }, [
                h("span", { class: "bo-card-title", textContent: "General settings" }),
            ]),
            h("div", { class: "bo-card-body" }, [form]),
        ]),
    ])

    return layout("Settings", content)
}
