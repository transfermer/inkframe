import { platform } from "@platform";

export const getDb = () => platform.getDb();
export const getEnv = () => platform.getEnv();
export { platform };
export * as schema from "./schema";
