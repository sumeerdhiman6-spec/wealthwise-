import { createServerApp } from "../server/index.js";

const app = createServerApp({ serveStatic: false });

export default app;
