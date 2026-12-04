/**
 * Toast component — notifications using FL-UI/bo-toast styles.
 */

const TOAST_DURATION = 4000

/**
 * Shows a toast notification.
 * @param {string} message
 * @param {"success"|"error"|"warning"|"info"} [type="info"]
 */
export function toast(message, type = "info") {
    const root = document.getElementById("toast-root")
    if (!root) return

    const icons = { success: "✓", error: "✕", warning: "⚠", info: "ℹ" }

    const el = document.createElement("div")
    el.className = `bo-toast ${type}`
    el.innerHTML = `<strong style="margin-right:.4rem;">${icons[type] || "ℹ"}</strong>${message}`

    root.appendChild(el)

    setTimeout(() => {
        el.classList.add("leaving")
        el.addEventListener("animationend", () => el.remove(), { once: true })
    }, TOAST_DURATION)
}
