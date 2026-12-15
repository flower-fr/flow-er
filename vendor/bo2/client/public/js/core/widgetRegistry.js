/**
 * Widget registry — pluggable custom widgets hosted by application modules.
 *
 * A card config can declare an action pointing to a widget:
 *   "actions": {
 *     "addExam": {
 *       "label": "+ Épreuve",
 *       "widget": "mesCours/examForm",
 *       "params": { "entity": "cours_exam", "contextFields": ["program_name", "name"] }
 *     }
 *   }
 *
 * The widget name "<module>/<name>" resolves to the module's client URL:
 *   mesCours/examForm -> /mes-cours/cli/widgets/examForm.js  (ES module, default export)
 * The factory signature: ({ row, params, t, h }) -> { title, body, submitLabel, onSubmit }
 *
 * Built-in (handled by cardView, no module URL):
 *   bo2/card -> opens the standard bo2 edit form for the current row (onEdit)
 */

// module name -> served client widgets base URL
const WIDGET_BASE = {
    mesCours: "/mes-cours/cli/widgets/",
}

// built-in widgets shipped with bo2 itself ("bo2/<name>" -> local ES module)
const BUILTIN_WIDGETS = {
    "bo2/cardList": () => import("../components/cardListWidget.js?v=110"),
    "bo2/mail": () => import("../components/mailComposer.js?v=1"),
}

const cache = {}

/**
 * Registers a widget factory directly (for tests or built-ins).
 * @param {string} name - "<module>/<name>"
 * @param {Function} factory
 */
export function registerWidget(name, factory) {
    cache[name] = factory
}

/**
 * Loads a widget factory by name (dynamic import, cached).
 * @param {string} name - "<module>/<name>"
 * @returns {Promise<Function>}
 */
export async function loadWidget(name) {
    if (cache[name]) return cache[name]
    if (BUILTIN_WIDGETS[name]) {
        const mod_ = await BUILTIN_WIDGETS[name]()
        cache[name] = mod_.default || mod_
        return cache[name]
    }
    const [mod, ...rest] = name.split("/")
    const base = WIDGET_BASE[mod]
    if (!base) throw new Error(`widgetRegistry: unknown module "${mod}"`)
    const url = `${base}${rest.join("/")}.js?v=5` // cache-bust: module static does not send no-store
    const mod_ = await import(/* @vite-ignore */ url)
    cache[name] = mod_.default || mod_
    return cache[name]
}
