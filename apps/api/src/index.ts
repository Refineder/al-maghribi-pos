import { buildApp } from "./app.js";

const app = await buildApp();

try {
  const { port, host } = app.config;
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
