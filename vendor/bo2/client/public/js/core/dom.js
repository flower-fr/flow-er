/**
 * DOM utilities — helpers to create elements and escape HTML.
 */

/**
 * Escapes HTML special characters to prevent XSS injection.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
    if (str == null) return ""
    const div = document.createElement("div")
    div.textContent = String(str)
    return div.innerHTML
}

/**
 * Creates a DOM element with attributes and children.
 * @param {string} tag - Tag name
 * @param {Object} [attrs] - Attributes (class, id, dataset, etc.)
 * @param {Array|string} [children] - Children (elements or text)
 * @returns {HTMLElement}
 */
export function h(tag, attrs = {}, children = []) {
    const el = document.createElement(tag)

    for (const [key, value] of Object.entries(attrs)) {
        if (value == null || value === false) continue
        if (key === "class") {
            el.className = value
        } else if (key === "dataset") {
            Object.assign(el.dataset, value)
        } else if (key.startsWith("on") && typeof value === "function") {
            el.addEventListener(key.slice(2).toLowerCase(), value)
        } else if (key === "html") {
            el.innerHTML = value // use with escapeHtml
        } else if (key === "textContent") {
            el.textContent = value
        } else {
            el.setAttribute(key, value === true ? "" : value)
        }
    }

    const kids = Array.isArray(children) ? children : [children]
    for (const child of kids) {
        if (child == null || child === false) continue
        el.appendChild(typeof child === "string" ? document.createTextNode(child) : child)
    }

    return el
}

/**
 * Formats a number as EUR currency.
 */
export function formatPrice(value) {
    return new Intl.NumberFormat("fr-FR", {
        style: "currency",
        currency: "EUR",
    }).format(value)
}

/**
 * Formats an ISO date string into a readable date (fr-FR).
 */
export function formatDate(isoString) {
    if (!isoString) return "—"
    return new Intl.DateTimeFormat("fr-FR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    }).format(new Date(isoString))
}

/**
 * Generates initials from a name for the avatar.
 */
export function initials(name) {
    if (!name) return "?"
    return name
        .split(" ")
        .map((w) => w[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
}
