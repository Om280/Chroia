// Blocking on purpose: sets the surround before first paint. A file because the CSP forbids inline scripts.
try { if (localStorage.getItem('chroia.surround') === 'dark') document.documentElement.dataset.surround = 'dark' } catch { /* private mode */ }
