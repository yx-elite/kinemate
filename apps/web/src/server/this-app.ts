/**
 * A web page can point its own name at 127.0.0.1 (DNS rebinding) to read what this app answers: the
 * helper's routes, and the pages, which name your workspaces and their folders. Its requests still
 * carry that name in Host, so only this app's own address passes. Next sets PORT to the port the
 * app listens on. KINEMATE_ALLOWED_HOSTS adds names you chose, split by commas, such as the address
 * a tunnel to your own device gives the app.
 */
export function toThisApp(request: Request): boolean {
  const host = request.headers.get("host");
  const allowed = [`127.0.0.1:${process.env.PORT}`, `localhost:${process.env.PORT}`];
  allowed.push(...(process.env.KINEMATE_ALLOWED_HOSTS ?? "").split(",").map((name) => name.trim()));
  return host !== null && host !== "" && allowed.includes(host);
}
