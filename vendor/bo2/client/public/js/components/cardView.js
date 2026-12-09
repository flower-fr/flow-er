/**
 * CardView component — read-only detail panel shown in the right panel
 * when the user clicks the magnifier on a list row.
 *
 * Behavior:
 *   - Renders sections from the viewModel "card" layout array
 *   - Empty fields are hidden; following fields shift up to fill the gap
 *     (CSS grid auto-placement), except fields with a full-width class
 *     (e.g. "col-md-12") which always span all columns
 *   - Footer actions come from the config "actions"; widget "bo2/card" triggers onEdit
 */

import { h, escapeHtml } from "../core/dom.js?v=104"
import { renderProperty } from "../core/propertyRenderer.js?v=104"
import { loadWidget } from "../core/widgetRegistry.js?v=104"
import { openModal } from "./modal.js?v=104"

/**
 * Creates the card view.
 * @param {Object} config
 * @param {Object} config.cardModel - viewModel "card" definition (properties + layout)
 * @param {Object} config.row - Data row to display
 * @param {Function} [config.onEdit] - Called when the edit button is clicked
 * @param {Function} [config.onClose] - Called when the close button is clicked
 * @returns {Object} { el, setRow }
 */
export function createCardView(config) {
    const {
        cardModel = {},
        row = {},
        onEdit = () => {},
        onClose = () => {},
        t = (k, f) => f || k,
    } = config

    const properties = cardModel.properties || {}
    const layout = cardModel.layout || []
    const titleLabel = (cardModel.title && cardModel.title.label) || t("details", "Details")

    const container = h("div", { class: "bo-card-panel" })

    let currentRow = row

    function render() {
        container.innerHTML = ""

        // --- Header ---
        const header = h("div", { class: "bo-card-header" }, [
            h("span", { class: "bo-card-title", textContent: titleLabel }),
            h("button", {
                class: "btn-close",
                "aria-label": t("close", "Close"),
                textContent: "✕",
                onClick: () => onClose(),
            }),
        ])
        container.appendChild(header)

        // --- Tabs (optional): when the card config defines "tabs", a sub-menu at the
        // top of the body switches between the detail (default) and tab widgets ---
        const tabsCfg = cardModel.tabs
        const hasTabs = tabsCfg && Object.keys(tabsCfg).length > 0
        let bodyTarget = container
        if (hasTabs) {
            const tabBar = h("div", { class: "bo-card-tabs" })
            const content = h("div", { class: "bo-card-tab-content" })
            const detailPane = h("div", { class: "bo-card-tab-pane active" })
            content.appendChild(detailPane)
            container.appendChild(tabBar)
            container.appendChild(content)
            bodyTarget = detailPane

            const activate = (btn, pane) => {
                tabBar.querySelectorAll(".bo-card-tab").forEach((b) => b.classList.remove("active"))
                btn.classList.add("active")
                content.innerHTML = ""
                content.appendChild(pane)
            }
            const detailBtn = h("button", { type: "button", class: "bo-card-tab active", textContent: titleLabel })
            tabBar.appendChild(detailBtn)
            detailBtn.addEventListener("click", () => activate(detailBtn, detailPane))

            for (const [tabKey, tabCfg] of Object.entries(tabsCfg)) {
                const btn = h("button", { type: "button", class: "bo-card-tab", textContent: tabCfg.label || tabKey })
                tabBar.appendChild(btn)
                btn.addEventListener("click", async () => {
                    const pane = h("div", { class: "bo-card-tab-pane active" })
                    activate(btn, pane)
                    pane.appendChild(h("p", { class: "bo-cardlist-msg bo-cardlist-loading", textContent: t("loading", "Chargement…") }))
                    try {
                        const factory = await loadWidget(tabCfg.widget)
                        // string param naming a row key is mapped to the row value (ex. period_id: "id")
                        const resolvedParams = Object.fromEntries(Object.entries(tabCfg.params || {})
                            .map(([k, v]) => [k, typeof v === "string" && currentRow && v in currentRow ? currentRow[v] : v]))
                        const widget = factory({ row: currentRow, params: resolvedParams, t, h, properties: cardModel.properties || {} })
                        pane.innerHTML = ""
                        pane.appendChild(widget.el || widget.body)
                    } catch (e) {
                        pane.innerHTML = ""
                        pane.appendChild(h("p", { class: "bo-cardlist-msg bo-cardlist-error", textContent: `${t("error", "Erreur")} : ${e.message}` }))
                    }
                })
            }
        }

        // --- Sections ---
        for (const section of layout) {
            const sectionEl = h("div", { class: "bo-card-section" })
            if (section.title) {
                sectionEl.appendChild(h("h6", { class: "bo-card-section-title", textContent: section.title }))
            }
            const grid = h("div", { class: "bo-card-grid" })

            const sectionProps = section.properties || {}
            for (const key of Object.keys(sectionProps)) {
                const def = { ...(properties[key] || {}), ...(sectionProps[key] || {}) }
                const value = currentRow[key]
                const fieldEl = renderProperty(key, def, "card", value, currentRow, t)
                if (fieldEl === null) continue // empty field: hidden, grid shifts up

                // Full-width class (e.g. col-md-12) spans all grid columns
                const cls = sectionProps[key] && sectionProps[key].class
                if (fieldEl instanceof HTMLElement && cls) {
                    fieldEl.style.gridColumn = "1 / -1"
                }
                grid.appendChild(fieldEl)
            }
            sectionEl.appendChild(grid)
            bodyTarget.appendChild(sectionEl)
        }

        // --- Footer: card actions (config "actions") + edit button (PRIMARY = opening/navigation) ---
        const actions = cardModel.actions || {}
        const actionBtns = Object.entries(actions).map(([actionKey, action]) =>
            h("button", {
                type: "button",
                class: `btn btn-sm ${action.class || "btn-primary"} bo-card-action`,
                "data-action": actionKey,
                // glyph and label can coexist (icon + text); a string param naming a row key is mapped to the row value (ex. id: "id")
                ...(action.glyph
                    ? { html: `<i class="fas ${escapeHtml(action.glyph)}"></i>${action.label ? ` ${escapeHtml(action.label)}` : ""}` }
                    : { textContent: action.label || actionKey }),
                title: action.label || actionKey,
                "aria-label": action.label || actionKey,
                onClick: async () => {
                    if (!action.widget) return
                    // built-in action: standard bo2 edit form for the current row
                    if (action.widget === "bo2/card") {
                        onEdit(currentRow)
                        return
                    }
                    const factory = await loadWidget(action.widget)
                    const resolvedParams = Object.fromEntries(Object.entries(action.params || {})
                        .map(([k, v]) => [k, typeof v === "string" && currentRow && v in currentRow ? currentRow[v] : v]))
                    const widget = factory({ row: currentRow, params: resolvedParams, t, h, properties: cardModel.properties || {} })
                    const modal = openModal({
                        title: widget.title || action.label || actionKey,
                        body: widget.body,
                        modalClass: "bo-form-modal",
                        backdropClass: "bo-form-backdrop",
                        // Widgets with embeddedActions render their own step-aware footer
                        actions: widget.embeddedActions ? [] : [
                            { label: t("cancel", "Cancel"), class: "btn-outline-secondary" },
                            {
                                label: widget.submitLabel || t("save", "Save"),
                                class: "btn-warning", // WARNING = reversible create/update
                                closeOnClick: false,
                                onClick: async (_e, close) => {
                                    const result = await widget.onSubmit(widget.getValues ? widget.getValues() : {})
                                    if (result !== false) close()
                                },
                            },
                        ],
                    })
                    if (widget.setClose) widget.setClose(modal.close)
                },
            })
        )
        // Edit is now a configurable action (widget "bo2/card"); no hardcoded button
        const footer = h("div", { class: "bo-card-footer" }, actionBtns)
        bodyTarget.appendChild(footer)
    }

    render()

    return {
        el: container,
        setRow(newRow) {
            currentRow = newRow
            render()
        },
    }
}
