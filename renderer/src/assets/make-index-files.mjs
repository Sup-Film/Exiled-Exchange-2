// @ts-check

import fnv1a from "@sindresorhus/fnv1a";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function makeIndexFiles() {
  const LANGUAGES = [
    "en",
    "ru",
    "cmn-Hant",
    "ko",
    "ja",
    "de",
    "es",
    "pt",
    "fr",
    "th",
  ];

  for (const lang of LANGUAGES) {
    const lineStarts = {
      /** @type{Array<{ hash: number, start: number }>} */
      statsByRef: [],
      /** @type{Array<{ hash: number, start: number }>} */
      matchers: [],
    };

    {
      const ndjson = fs.readFileSync(
        path.join(__dirname, `../../public/data/${lang}/stats.ndjson`),
        { encoding: "utf-8" },
      );
      let start = 0;
      while (start !== ndjson.length) {
        const end = ndjson.indexOf("\n", start);
        /** @type {import('./data/interfaces').StatOrGroup} */
        const statOrGroup = JSON.parse(ndjson.slice(start, end));
        const stats =
          "stats" in statOrGroup ? statOrGroup.stats : [statOrGroup];
        for (const stat of stats) {
          lineStarts.statsByRef.push({
            start,
            hash: Number(fnv1a(stat.ref, { size: 32 })),
          });
          for (const matcher of stat.matchers) {
            if (matcher.advanced) {
              lineStarts.matchers.push({
                start,
                hash: Number(fnv1a(matcher.advanced, { size: 32 })),
              });
            } else {
              lineStarts.matchers.push({
                start,
                hash: Number(fnv1a(matcher.string, { size: 32 })),
              });
            }
          }
        }
        start = end + 1;
      }
    }

    {
      const indexData = new Uint32Array(lineStarts.statsByRef.length * 2);
      lineStarts.statsByRef.sort((a, b) => a.hash - b.hash);
      for (let i = 0; i < lineStarts.statsByRef.length; i += 1) {
        indexData[i * 2 + 0] = lineStarts.statsByRef[i].hash;
        indexData[i * 2 + 1] = lineStarts.statsByRef[i].start;
      }
      fs.writeFileSync(
        path.join(__dirname, "../../public/data", lang, "stats-ref.index.bin"),
        indexData,
      );
    }

    {
      const indexData = new Uint32Array(lineStarts.matchers.length * 2);
      lineStarts.matchers.sort((a, b) => a.hash - b.hash);
      for (let i = 0; i < lineStarts.matchers.length; i += 1) {
        indexData[i * 2 + 0] = lineStarts.matchers[i].hash;
        indexData[i * 2 + 1] = lineStarts.matchers[i].start;
      }
      fs.writeFileSync(
        path.join(
          __dirname,
          "../../public/data",
          lang,
          "stats-matcher.index.bin",
        ),
        indexData,
      );
    }
  }

  for (const lang of LANGUAGES) {
    /** @type{Array<{ hash: number, start: number }>} */
    let names;
    /** @type{Array<{ hash: number, start: number }>} */
    let refNames;
    {
      const ndjson = fs.readFileSync(
        path.join(__dirname, `../../public/data/${lang}/items.ndjson`),
        { encoding: "utf-8" },
      );
      let start = 0;
      // records of one item can carry different translated names
      /** @type{Set<string>} */
      const seenNames = new Set();
      // different uniques can share a translated name, index each run of records
      names = [];
      let previousKey = "";
      /** @type{Map<string, typeof refNames[number]>} */
      const startsByRefName = new Map();
      while (start !== ndjson.length) {
        const end = ndjson.indexOf("\n", start);
        /** @type {import('./data/interfaces').BaseType} */
        const item = JSON.parse(ndjson.slice(start, end));
        const refKey = `${item.namespace}::${item.refName}`;
        if (!startsByRefName.has(refKey)) {
          startsByRefName.set(refKey, {
            hash: Number(fnv1a(refKey, { size: 32 })),
            start,
          });
        }
        const nameKey = `${item.namespace}::${item.name}`;
        if (
          item.namespace === "UNIQUE"
            ? nameKey !== previousKey
            : !seenNames.has(nameKey)
        ) {
          names.push({ hash: Number(fnv1a(nameKey, { size: 32 })), start });
          seenNames.add(nameKey);
        }
        previousKey = nameKey;
        start = end + 1;
      }
      refNames = Array.from(startsByRefName.values());
    }

    {
      const indexData = new Uint32Array(names.length * 2);
      names.sort((a, b) => a.hash - b.hash);
      for (let i = 0; i < names.length; i += 1) {
        indexData[i * 2 + 0] = names[i].hash;
        indexData[i * 2 + 1] = names[i].start;
      }
      fs.writeFileSync(
        path.join(__dirname, "../../public/data", lang, "items-name.index.bin"),
        indexData,
      );
    }

    {
      const indexData = new Uint32Array(refNames.length * 2);
      refNames.sort((a, b) => a.hash - b.hash);
      for (let i = 0; i < refNames.length; i += 1) {
        indexData[i * 2 + 0] = refNames[i].hash;
        indexData[i * 2 + 1] = refNames[i].start;
      }
      fs.writeFileSync(
        path.join(__dirname, "../../public/data", lang, "items-ref.index.bin"),
        indexData,
      );
    }
  }
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  makeIndexFiles();
}
