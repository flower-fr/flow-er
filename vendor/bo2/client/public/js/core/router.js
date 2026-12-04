/**
 * Client-side hash-based router.
 * Handles navigation without page reload, with route guards.
 */

const routes = new Map()
let beforeEachGuard = null
let notFoundHandler = null

/**
 * Registers a route.
 * @param {string} path - Path, e.g. "/users/:id"
 * @param {Function} handler - Receives params, returns HTML string or DOM element
 * @param {Object} [options]
 * @param {boolean} [options.auth] - Requires authentication
 */
export function route(path, handler, options = {}) {
    routes.set(path, { handler, options })
}

/**
 * Sets the global guard (run before each navigation).
 * @param {Function} guard - Receives (toPath), returns true/false or a redirect (string)
 */
export function beforeEach(guard) {
    beforeEachGuard = guard
}

/**
 * Sets the 404 handler.
 * @param {Function} handler
 */
export function notFound(handler) {
    notFoundHandler = handler
}

/**
 * Converts a route pattern to regex and extracts param names.
 * Ex: "/users/:id" -> regex /^\/users\/([^/]+)$/ , params: ["id"]
 */
function matchPath(pattern, path) {
    const paramNames = []
    const regexStr = pattern.replace(/:[^/]+/g, (match) => {
        paramNames.push(match.slice(1))
        return "([^/]+)"
    })
    const regex = new RegExp(`^${regexStr}$`)
    const match = path.match(regex)
    if (!match) return null
    const params = {}
    paramNames.forEach((name, i) => {
        params[name] = decodeURIComponent(match[i + 1])
    })
    return params
}

/**
 * Navigates to the given path.
 * @param {string} path
 */
export function navigate(path) {
    window.location.hash = path
}

/**
 * Returns the current path (without the #).
 */
export function getCurrentPath() {
    return window.location.hash.replace(/^#/, "") || "/"
}

/**
 * Starts the router: listens to hash changes and renders the view.
 * @param {HTMLElement} rootEl - Container element (#app)
 */
export function startRouter(rootEl) {
    async function resolve() {
        const path = getCurrentPath()

        // Global guard
        if (beforeEachGuard) {
            const result = await beforeEachGuard(path)
            if (result !== true) {
                if (typeof result === "string") {
                    navigate(result)
                    return
                }
                return
            }
        }

        // Find matching route
        for (const [pattern, { handler, options }] of routes) {
            const params = matchPath(pattern, path)
            if (params) {
                rootEl.innerHTML = ""
                const result = await handler(params, options)
                if (typeof result === "string") {
                    rootEl.innerHTML = result
                } else if (result instanceof HTMLElement) {
                    rootEl.appendChild(result)
                }
                window.scrollTo(0, 0)
                return
            }
        }

        // 404
        if (notFoundHandler) {
            rootEl.innerHTML = ""
            const result = await notFoundHandler()
            if (typeof result === "string") {
                rootEl.innerHTML = result
            } else if (result instanceof HTMLElement) {
                rootEl.appendChild(result)
            }
        }
    }

    window.addEventListener("hashchange", resolve)
    resolve()
}
