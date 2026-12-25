// Runs before the page draws. Somebody of a company used this phone before, so the outline of the app is what comes. Anybody else gets the one of the sign-in page (src/ui/Waiting.tsx).
try { if (localStorage.getItem('inside') !== null) document.documentElement.dataset.inside = '' } catch { /* Without storage it asks to sign in. */ }
