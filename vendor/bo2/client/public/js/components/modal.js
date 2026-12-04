/**
 * Modal component — adapted to the FL-UI modal system (.modal-backdrop / .modal).
 */

let modalCounter = 0

/**
 * Opens an FL-UI modal.
 * @param {Object} options
 * @param {string} options.title
 * @param {string|HTMLElement} options.body
 * @param {Array} [options.actions] - [{ label, class, onClick, closeOnClick }]
 * @param {string} [options.modalClass] - Extra class(es) added to the .modal element
 * @param {string} [options.backdropClass] - Extra class(es) added to the backdrop
 * @returns {Object} { close, el }
 */
export function openModal({ title, body, actions = [], modalClass = "", backdropClass = "" }) {
    const id = `bo-modal-${++modalCounter}`

    const backdrop = document.createElement("div")
    backdrop.className = `modal-backdrop${backdropClass ? " " + backdropClass : ""}`
    backdrop.id = id

    const modal = document.createElement("div")
    modal.className = `modal${modalClass ? " " + modalClass : ""}`
    modal.setAttribute("role", "dialog")
    modal.setAttribute("aria-modal", "true")

    // Header
    const header = document.createElement("div")
    header.className = "modal-header"
    const titleEl = document.createElement("h5")
    titleEl.textContent = title
    titleEl.style.margin = "0"
    const closeBtn = document.createElement("button")
    closeBtn.className = "btn-close"
    closeBtn.textContent = "✕"
    closeBtn.setAttribute("aria-label", "Close")
    closeBtn.addEventListener("click", close)
    header.appendChild(titleEl)
    header.appendChild(closeBtn)

    // Body
    const bodyEl = document.createElement("div")
    bodyEl.className = "modal-body"
    if (typeof body === "string") {
        bodyEl.innerHTML = body
    } else if (body instanceof HTMLElement) {
        bodyEl.appendChild(body)
    }

    // Footer with actions
    if (actions.length > 0) {
        const actionsDiv = document.createElement("div")
        actionsDiv.style.cssText = "display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem;"
        for (const action of actions) {
            const btn = document.createElement("button")
            btn.className = `btn ${action.class || "btn-outline-secondary"}`
            btn.textContent = action.label
            btn.addEventListener("click", (e) => {
                const result = action.onClick?.(e, close)
                if (action.closeOnClick !== false && result !== false) close()
            })
            actionsDiv.appendChild(btn)
        }
        bodyEl.appendChild(actionsDiv)
    }

    modal.appendChild(header)
    modal.appendChild(bodyEl)
    backdrop.appendChild(modal)
    document.body.appendChild(backdrop)

    // Open (FL-UI listens for clicks on .modal-backdrop for the nudge effect)
    requestAnimationFrame(() => backdrop.classList.add("open"))

    // Close on Escape (FL-UI already handles it, but we double up for clean removal)
    const onKeydown = (e) => {
        if (e.key === "Escape") close()
    }
    document.addEventListener("keydown", onKeydown)

    let closing = false
    function close() {
        if (closing) return
        closing = true
        backdrop.classList.remove("open")
        backdrop.classList.add("closing")
        setTimeout(() => backdrop.remove(), 220)
        document.removeEventListener("keydown", onKeydown)
    }

    return { close, el: modal }
}

/**
 * Confirmation dialog (promise-based).
 */
export function confirmDialog(message, options = {}) {
    return new Promise((resolve) => {
        openModal({
            title: options.title || "Confirmation",
            body: `<p style="margin:0;">${message}</p>`,
            actions: [
                {
                    label: options.cancelLabel || "Cancel",
                    class: "btn-outline-secondary",
                    onClick: () => resolve(false),
                },
                {
                    label: options.confirmLabel || "Confirm",
                    class: "btn-danger",
                    onClick: () => resolve(true),
                },
            ],
        })
    })
}
