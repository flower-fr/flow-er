/**
 * Login view — sign-in page with FL-UI styles.
 */

import { h } from "../core/dom.js?v=104"
import { login } from "../core/store.js?v=104"
import { navigate } from "../core/router.js?v=104"
import { toast } from "../components/toast.js?v=104"
import { mockApi } from "../services/mockData.js?v=104"

export function loginView() {
    const emailInput = h("input", {
        type: "email", class: "form-control", id: "email",
        placeholder: " ", required: true, autocomplete: "email",
    })
    const passwordInput = h("input", {
        type: "password", class: "form-control", id: "password",
        placeholder: " ", required: true, autocomplete: "current-password",
    })
    const errorEl = h("div", { class: "bo-login-error" })
    const submitBtn = h("button", {
        type: "submit", class: "btn btn-primary", style: "width:100%;",
        textContent: "Sign in",
    })

    const form = h("form", {
        onSubmit: async (e) => {
            e.preventDefault()
            errorEl.style.display = "none"
            submitBtn.disabled = true
            submitBtn.textContent = "Signing in..."
            try {
                const { token, user } = await mockApi.login(emailInput.value, passwordInput.value)
                login(user, token)
                toast(`Welcome, ${user.name}!`, "success")
                navigate("/")
            } catch (err) {
                errorEl.textContent = err.message
                errorEl.style.display = "block"
            } finally {
                submitBtn.disabled = false
                submitBtn.textContent = "Sign in"
            }
        },
    }, [
        errorEl,
        h("div", { class: "form-outline" }, [
            emailInput,
            h("label", { class: "form-label", for: "email", textContent: "Email address" }),
        ]),
        h("div", { class: "form-outline" }, [
            passwordInput,
            h("label", { class: "form-label", for: "password", textContent: "Password" }),
        ]),
        h("div", { style: "margin-top:1rem;" }, [submitBtn]),
    ])

    return h("div", { class: "bo-login-page" }, [
        h("div", { class: "bo-login-card" }, [
            h("div", { class: "bo-login-logo", textContent: "⚙️" }),
            h("h1", { class: "bo-login-title", textContent: "Back-Office" }),
            form,
            h("p", {
                class: "bo-text-muted bo-text-center bo-mt-4",
                style: "font-size:.78rem;",
                textContent: "Demo: admin@demo.fr / admin123",
            }),
        ]),
    ])
}
