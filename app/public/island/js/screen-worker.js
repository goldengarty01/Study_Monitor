/* Screen judge, in a background thread so the game stays smooth.
   An image model (CLIP, via transformers.js) compares pictures of your screen with descriptions of study
   material, entertainment, and ordinary neutral screens, and returns a score from -1 (entertainment) to
   +1 (study). Two pictures are judged each time: the whole screen and its centre (where a video usually
   plays), and the more entertaining of the two counts.
   The model (about 90 MB) downloads once and the browser keeps it; screenshots never leave this computer. */
import { pipeline, RawImage, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.1/dist/transformers.min.js";

env.allowLocalModels = false;

const STUDY = [
  "a screenshot of a lecture video with a teacher", "a screenshot of a youtube lecture with equations on a board",
  "presentation slides with bullet points", "a page of a textbook", "a screenshot of a pdf document",
  "a wikipedia article with paragraphs of text", "a dark code editor with lines of programming code",
  "math equations", "handwritten study notes", "an online quiz with questions and answers", "a science diagram",
  "an online course page with lessons",
];
const FUN = [
  "a screenshot of a youtube music video", "a concert with colorful stage lights", "a scene from a movie",
  "a screenshot of netflix with rows of movie posters", "a screenshot of a movie streaming website",
  "a screenshot of instagram with photos and likes", "a social media feed with photos of people and places",
  "short vertical videos like reels", "a screenshot of a video game", "a funny meme", "a cartoon or anime",
  "a sports match on tv", "an online shopping website with product photos and prices", "a twitch live stream",
  "colorful vacation photos",
];
const NEUTRAL = [   // ordinary screens: they absorb doubt instead of tipping the score
  "a computer desktop with icons", "a file explorer window", "google search results", "a settings window",
  "an empty web browser", "an email inbox",
];
const LABELS = [...STUDY, ...FUN, ...NEUTRAL];

let classify = null;
(async () => {
  try {
    let last = -1;
    classify = await pipeline("zero-shot-image-classification", "Xenova/clip-vit-base-patch32", {
      progress_callback: p => {   // download progress, for the "loading 45%" line
        if (p.status !== "progress" || !p.total) return;
        const pct = Math.floor((p.loaded / p.total) * 100);
        if (pct !== last) { last = pct; postMessage({ type: "progress", file: p.file, pct }); }
      },
    });
    postMessage({ type: "ready" });
  } catch (e) {
    postMessage({ type: "error", message: String(e && e.message || e) });
  }
})();

async function judge(bitmap) {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close();
  const image = await RawImage.fromBlob(await canvas.convertToBlob());
  const out = await classify(image, LABELS, { hypothesis_template: "{}" });
  let study = 0, fun = 0;
  for (const { label, score } of out) {
    if (STUDY.includes(label)) study += score;
    else if (FUN.includes(label)) fun += score;
  }
  const top = out.reduce((a, b) => (b.score > a.score ? b : a));
  return { score: study - fun, top: top.label };
}

onmessage = async ({ data }) => {
  if (data.type !== "judge" || !classify) return;
  try {
    const results = [];
    for (const bitmap of data.bitmaps) results.push(await judge(bitmap));
    const worst = results.reduce((a, b) => (b.score < a.score ? b : a));   // the more entertaining picture counts
    postMessage({ type: "score", score: worst.score, top: worst.top, all: results.map(r => +r.score.toFixed(2)) });
  } catch (e) {
    postMessage({ type: "score", score: 0, top: "error: " + String(e && e.message || e) });
  }
};
