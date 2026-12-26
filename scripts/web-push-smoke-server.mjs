import http from "http"
import fs from "fs"
import path from "path"
import { createRequire } from "module"

// Load TS service via tsx register when launched with --import tsx
const { getWebPushPublicKey, isWebPushSendReady } = await import(
  "../backend/src/modules/notifications/web-push.service.ts"
)

const port = Number(process.env.WEB_PUSH_SMOKE_PORT || 4177)
const root = process.cwd()

const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/><title>Ilé web push smoke</title></head>
<body style="font-family:sans-serif;padding:24px;background:#FAFAF8;color:#24483A">
  <h1>Ilé web push smoke</h1>
  <pre id="out">running…</pre>
  <script type="module">
    const out = document.getElementById("out")
    const log = (m) => { out.textContent += "\\n" + m }
    try {
      const r = await fetch("/api/notifications/web-push/public-key")
      const j = await r.json()
      log("public-key status=" + r.status + " configured=" + j.configured + " sendReady=" + j.sendReady + " keyLen=" + (j.publicKey || "").length)
      if (!("serviceWorker" in navigator)) { log("SW unsupported"); throw new Error("no sw") }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" })
      log("SW registered scope=" + reg.scope)
      log("PushManager=" + ("PushManager" in window) + " Notification.permission=" + Notification.permission)
      log("SMOKE_OK")
    } catch (e) {
      log("ERR " + e)
    }
  </script>
</body>
</html>`

const server = http.createServer((req, res) => {
  const url = req.url || "/"
  if (url.startsWith("/api/notifications/web-push/public-key")) {
    const key = getWebPushPublicKey()
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(
      JSON.stringify({
        success: true,
        publicKey: key,
        configured: !!key,
        sendReady: isWebPushSendReady(),
      })
    )
    return
  }
  if (url === "/sw.js") {
    res.writeHead(200, {
      "Content-Type": "application/javascript",
      "Service-Worker-Allowed": "/",
    })
    res.end(fs.readFileSync(path.join(root, "public/sw.js")))
    return
  }
  if (url === "/" || url.startsWith("/push-smoke")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    res.end(html)
    return
  }
  res.writeHead(404)
  res.end("not found")
})

server.listen(port, "127.0.0.1", () => {
  console.log(`SMOKE_SERVER=${port}`)
})
