// The capture server's current public address (haw-ai-i/heco#24). The server (oracle-us) writes it to
// bushuyeu/capture-endpoint (api.json) whenever its Cloudflare tunnel changes; the page falls back to the address
// in this script tag's data-fallback when GitHub cannot be reached.
window.CAPTURE_API = (function () {
  const fallback = (document.currentScript && document.currentScript.dataset.fallback) || "";
  return fetch("https://raw.githubusercontent.com/bushuyeu/capture-endpoint/main/api.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j && j.api) || fallback)
    .catch(() => fallback);
})();
