// Next.js викликає onRequestError для необроблених помилок на сервері (сторінки, route handlers, server actions).
export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("./lib/errors");
  await logError("web", err, { path: `${request.method} ${request.path}` });
}
