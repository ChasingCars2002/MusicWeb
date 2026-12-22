import { readFile } from "node:fs/promises";
import path from "node:path";
import { buildDirectory, unpack } from "./directory";
let loaded: Promise<ReturnType<typeof buildDirectory>> | undefined;
export function serverCatalog() {
  return (loaded ??= readFile(path.join(process.cwd(), "public", "artists.json"), "utf8").then((text) =>
    buildDirectory(unpack(JSON.parse(text))),
  ));
}
