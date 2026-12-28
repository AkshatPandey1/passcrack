import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const files = readdirSync("out/_next/static", { recursive: true })
  .filter((f) => /\.(js|woff2|css)$/.test(f))
  .map((f) => "/_next/static/" + f)
  .concat(JSON.parse(readFileSync("lib/dicts.json", "utf8")), ["/ngram.bin"]);
const id = readFileSync(".next/BUILD_ID", "utf8").trim();
writeFileSync(
  "out/sw.js",
  readFileSync("public/sw.js", "utf8")
    .replace(
      /const assets\s*=\s*\[/,
      "const assets=[" + JSON.stringify(files).slice(1, -1) + ",",
    )
    .replace("passcrack-dev", "passcrack-" + id),
);
