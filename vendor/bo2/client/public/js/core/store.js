/**
 * Store — centralized state management with subscribe/notify pattern.
 * Lets any component react to state changes.
 */

const state = {
    user: null,          // Logged-in user { id, name, email, role, avatar }
    token: null,         // JWT token (also stored in localStorage)
    isAuthenticated: false,
}

const listeners = new Set()

/**
 * Updates the state and notifies subscribers.
 * @param {Object} partial - State slice to merge
 */
export function setState(partial) {
    Object.assign(state, partial)
    listeners.forEach((fn) => fn(state))
}

/**
 * Returns the current state (read-only recommended).
 */
export function getState() {
    return { ...state }
}

/**
 * Subscribes to state changes.
 * @param {Function} fn - Callback receiving the new state
 * @returns {Function} Unsubscribe function
 */
export function subscribe(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
}

/**
 * Logs in a user: updates state and persists the token.
 */
export function login(user, token) {
    localStorage.setItem("bo_token", token)
    localStorage.setItem("bo_user", JSON.stringify(user))
    setState({ user, token, isAuthenticated: true })
}

/**
 * Logs out the user.
 */
export function logout() {
    localStorage.removeItem("bo_token")
    localStorage.removeItem("bo_user")
    setState({ user: null, token: null, isAuthenticated: false })
}

/**
 * Restores the session from localStorage on startup.
 */
export function restoreSession() {
    const token = localStorage.getItem("bo_token")
    const userStr = localStorage.getItem("bo_user")
    if (token && userStr) {
        try {
            const user = JSON.parse(userStr)
            setState({ user, token, isAuthenticated: true })
        } catch {
            logout()
        }
    }
}
