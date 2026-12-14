import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

// Bundle the real TypeScript parser in memory so we test exact production code
const built = await build({
  entryPoints: [path.join(ROOT, "src/utils/voiceScriptureParser.ts")],
  bundle: true,
  format: "esm",
  write: false,
  platform: "neutral",
});
const code = built.outputFiles[0].text;
const dataUrl = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const {
  parseVoiceScriptureAlternatives,
  validateCanonicalReference,
  shouldEscalateTranscriptToAI,
} = await import(dataUrl);

function parse(transcript, opts = {}) {
  return parseVoiceScriptureAlternatives([{ transcript, confidence: 0.95 }], opts);
}

test("True Positives: standard & spoken Book + Chapter + Verse references", () => {
  const cases = [
    ["John 3:16", "John 3:16"],
    ["Romans 8:28-30", "Romans 8:28-30"],
    ["Psalm 23:1", "Psalms 23:1"],
    ["John chapter three verse sixteen", "John 3:16"],
    ["First Corinthians chapter thirteen verses four through eight", "1 Corinthians 13:4-8"],
    ["Psalm one nineteen verse one oh five", "Psalms 119:105"],
    ["Psalm one hundred and nineteen verse one hundred and five", "Psalms 119:105"],
    ["Second Timothy chapter one verse seven", "2 Timothy 1:7"],
    ["Church turn with me to the book of Ephesians chapter 2 verse 8", "Ephesians 2:8"],
    ["Let's read Philippians four thirteen in the Amplified", "Philippians 4:13"],
    ["Genesis 1 1", "Genesis 1:1"],
    ["Isaiah 40 verses 29 to 31", "Isaiah 40:29-31"],
    ["1 John chapter 4 verses 7 and 8", "1 John 4:7-8"],
    ["Turn to Acts 2 verse 38", "Acts 2:38"],
    ["Read Mark 11:24", "Mark 11:24"],
    ["Song of Solomon chapter 2 verse 4", "Song of Solomon 2:4"],
    ["Jude verse 24", "Jude 1:24"],
    ["Philemon verses 4 to 6", "Philemon 1:4-6"],
  ];

  for (const [input, expected] of cases) {
    const res = parse(input);
    assert.ok(res, `Expected match for "${input}"`);
    assert.equal(res.formatted, expected, `Input "${input}" -> got "${res.formatted}", expected "${expected}"`);
  }
});

test("True Positives: spoken Bible version detection", () => {
  const r1 = parse("Let's read Philippians 4 verse 13 in the Amplified");
  assert.equal(r1?.formatted, "Philippians 4:13");
  assert.equal(r1?.version, "AMP");

  const r2 = parse("John 3:16 New King James");
  assert.equal(r2?.formatted, "John 3:16");
  assert.equal(r2?.version, "NKJV");

  const r3 = parse("Romans chapter 8 verse 28 NIV");
  assert.equal(r3?.formatted, "Romans 8:28");
  assert.equal(r3?.version, "NIV");
});

test("True Positives: phonetic STT mishearing recovery", () => {
  const cases = [
    ["Philippines 4 verse 13", "Philippians 4:13"],
    ["Collisions chapter 3 verse 23", "Colossians 3:23"],
    ["Efficiencies chapter 6 verse 10", "Ephesians 6:10"],
    ["Have a cook chapter 2 verse 4", "Habakkuk 2:4"],
    ["Filemon verse 6", "Philemon 1:6"],
    ["Revelations 21:4", "Revelation 21:4"],
    ["Sam chapter 23 verse 1", "Psalms 23:1"],
  ];

  for (const [input, expected] of cases) {
    const res = parse(input);
    assert.ok(res, `Expected phonetic match for "${input}"`);
    assert.equal(res.formatted, expected);
  }
});

test("True Positives: n-best alternative recovery", () => {
  const res = parseVoiceScriptureAlternatives([
    { transcript: "have a cup to four", confidence: 0.85 },
    { transcript: "habakkuk chapter 2 verse 4", confidence: 0.88 },
  ]);
  assert.equal(res?.formatted, "Habakkuk 2:4");
});

test("True Negatives: strictly reject book-only, chapter-only, or verse-only", () => {
  const rejects = [
    "Let's talk about Genesis today",
    "In the book of John",
    "Turn to Psalm 23",
    "Romans chapter 8",
    "John 3",
    "First Corinthians 13",
    "Look at chapter 3 verse 16",
    "Verse 16 says for God so loved the world",
    "God bless you church, let us pray together",
  ];

  for (const input of rejects) {
    const res = parse(input);
    assert.equal(res, null, `Expected NULL (reject) for "${input}", but got ${res?.formatted}`);
  }
});

test("True Negatives: reject out-of-bounds chapters and verses", () => {
  const outOfBounds = [
    "John 22:1", // John has 21 chapters
    "John 3:50", // John 3 has 36 verses
    "Psalm 151:1", // Psalms has 150 chapters
    "Obadiah 2:1", // Obadiah has 1 chapter
    "Jude 1:30", // Jude has 25 verses
    "Romans 8:28-50", // Romans 8 has 39 verses
    "Genesis 1:10-5", // Reversed range
  ];

  for (const input of outOfBounds) {
    const res = parse(input);
    assert.equal(res, null, `Expected NULL for out-of-bounds "${input}", got ${res?.formatted}`);
  }
});

test("True Negatives: reject everyday sermon false positives with ambiguous book names", () => {
  const falsePositives = [
    "Mark my words at 3:15 pm we will finish",
    "Mark 3:15 pm",
    "I had a job for 2 years and 3 months",
    "Job 2 3 years ago",
    "Acts of kindness 2 or 3 times",
    "Count the numbers 1 2 3",
    "Numbers 1 2 3 4",
    "Mark 3 15", // Ambiguous book with bare numbers and no scripture cue
    "Job 1 5", // Ambiguous book with bare numbers and no scripture cue
  ];

  for (const input of falsePositives) {
    const res = parse(input);
    assert.equal(res, null, `Expected NULL for false positive "${input}", got ${res?.formatted}`);
  }
});

test("Canonical Gate: strictly validates AI outputs (Gemini / OpenAI) against 66-book bounds", () => {
  assert.equal(
    validateCanonicalReference({
      book: "John",
      chapter: 3,
      verseStart: 16,
      verseEnd: 18,
      confidence: 0.94,
      source: "gemini",
    })?.formatted,
    "John 3:16-18",
  );

  // Hallucinated out-of-bounds verse from an AI must be rejected
  assert.equal(
    validateCanonicalReference({
      book: "John",
      chapter: 3,
      verseStart: 99,
      confidence: 0.99,
      source: "openai",
    }),
    null,
  );

  // Low-confidence AI guess must be rejected
  assert.equal(
    validateCanonicalReference({
      book: "Romans",
      chapter: 8,
      verseStart: 28,
      confidence: 0.55,
      source: "gemini",
    }),
    null,
  );
});

test("Hybrid AI Escalation Heuristic: escalates ambiguous scripture speech, ignores normal preaching", () => {
  assert.equal(
    shouldEscalateTranscriptToAI("Turn to Romans chapter eight drop down to verse twenty six actually twenty eight"),
    true,
  );
  assert.equal(
    shouldEscalateTranscriptToAI("Good morning church, we are so glad you are here today"),
    false,
  );
  assert.equal(
    shouldEscalateTranscriptToAI("Let's praise the Lord together"),
    false,
  );
});
