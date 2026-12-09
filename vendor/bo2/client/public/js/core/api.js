/**
 * API client — fetch wrapper with token management,
 * error handling and JSON. Points to a real API or a mock.
 */

import { getState, logout } from "./store.js?v=104"
import { navigate } from "./router.js?v=104"
import { toast } from "../components/toast.js?v=104"

const API_BASE = "/api" // Adapt to the backend

/**
 * Performs an API request.
 * @param {string} endpoint - e.g. "/users"
 * @param {Object} [options]
 * @param {string} [options.method="GET"]
 * @param {Object} [options.body] - JSON body
 * @param {Object} [options.query] - Query string params
 * @returns {Promise<any>} JSON response data
 */
export async function api(endpoint, options = {}) {
    const { method = "GET", body, query } = options

    let url = API_BASE + endpoint
    if (query) {
        const params = new URLSearchParams(query)
        url += "?" + params.toString()
    }

    const headers = {
        "Content-Type": "application/json",
    }

    const { token } = getState()
    if (token) {
        headers["Authorization"] = `Bearer ${token}`
    }

    let response
    try {
        response = await fetch(url, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined,
        })
    } catch (err) {
        toast("Network error — unable to reach the server.", "error")
        throw new Error("Network error")
    }

    // 401 -> automatic logout
    if (response.status === 401) {
        logout()
        navigate("/login")
        throw new Error("Session expired")
    }

    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
        const message = data.message || `Error ${response.status}`
        throw new Error(message)
    }

    return data
}

/* Convenience shortcuts */
export const apiGet = (endpoint, query) => api(endpoint, { method: "GET", query })
export const apiPost = (endpoint, body) => api(endpoint, { method: "POST", body })
export const apiPut = (endpoint, body) => api(endpoint, { method: "PUT", body })
export const apiPatch = (endpoint, body) => api(endpoint, { method: "PATCH", body })
export const apiDelete = (endpoint) => api(endpoint, { method: "DELETE" })
