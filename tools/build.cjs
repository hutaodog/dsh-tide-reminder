"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");

const read = name => fs.readFileSync(path.join(SRC, name), "utf8");
const template = read("client.template.js");
const popupCss = read("popup-core.css");
const pluginCss = read("plugin.css");
const css = `${popupCss}\n\n${pluginCss}`;

let client = template;
const replacements = {
  "/*__ENGINE__*/": read("engine.cjs"),
  "/*__OPTIONS__*/": read("options.cjs"),
  "/*__CONTROLLER__*/": read("controller.cjs"),
  "/*__POPUPS__*/": read("popups.cjs"),
  "/*__SOUND__*/": read("sound.cjs"),
  "/*__CSS__*/\"\"": JSON.stringify(css)
};
for (const [marker, source] of Object.entries(replacements)) {
  if (!client.includes(marker)) throw new Error(`Missing build marker: ${marker}`);
  if (source.includes(marker)) throw new Error(`Recursive build marker in source: ${marker}`);
  client = client.split(marker).join(source);
}

fs.writeFileSync(path.join(ROOT, "client.js"), client, "utf8");
console.log(`Built client.js (${Buffer.byteLength(client, "utf8").toLocaleString()} bytes).`);
