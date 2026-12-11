import { logger } from "firebase-functions";
import { onRequest } from "firebase-functions/https";

export { getMetrics } from "./getMetrics";

export const helloWorld = onRequest((request, response) => {
  logger.info("Hello logs!", { structuredData: true });
  response.send("Hello from Firebase!");
});
