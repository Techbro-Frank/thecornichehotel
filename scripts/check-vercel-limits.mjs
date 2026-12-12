#!/usr/bin/env node
/**
 * Pre-build guard for the shared Vercel Hobby account.
 *
 * Runs automatically before every `npm run build` (including on Vercel) and
 * stops the deploy with a clear message if a change would eat into the free
 * plan's limits again:
 *   - Image Optimization must stay off (images.unoptimized: true), because
 *     every optimized image view counts against a 300K/month quota shared by
 *     all sites on this account.
 *   - No oversized media in public/: every deploy stores a full copy of it,
 *     and phone photos/videos at full size blew through storage before.
 * Resize photos to <=1920px JPEG/WebP and compress videos before adding them.
 */
import fs from "node:fs";
import path from "node:path";

const MAX_IMAGE_MB = 1.5;
const MAX_VIDEO_MB = 12;
const MAX_PUBLIC_MB = 120;

const problems = [];

const configFile = ["next.config.ts", "next.config.mjs", "next.config.js"].find((f) => fs.existsSync(f));
const config = configFile ? fs.readFileSync(configFile, "utf8") : "";
if (!/unoptimized\s*:\s*true/.test(config)) {
  problems.push(`${configFile ?? "next.config"} must keep images: { unoptimized: true } (Vercel Image Optimization quota).`);
}

let total = 0;
const walk = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(p); continue; }
    const mb = fs.statSync(p).size / 1e6;
    total += mb;
    const ext = path.extname(p).toLowerCase();
    if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"].includes(ext) && mb > MAX_IMAGE_MB)
      problems.push(`${p} is ${mb.toFixed(1)} MB — resize to <=1920px and recompress (limit ${MAX_IMAGE_MB} MB).`);
    if ([".mp4", ".mov", ".webm"].includes(ext) && mb > MAX_VIDEO_MB)
      problems.push(`${p} is ${mb.toFixed(1)} MB — compress it (limit ${MAX_VIDEO_MB} MB).`);
    if ([".heic", ".heif", ".mov"].includes(ext))
      problems.push(`${p}: ${ext} files don't play/show in most browsers — convert to JPEG/MP4 or keep them outside public/.`);
  }
};
walk("public");
if (total > MAX_PUBLIC_MB) problems.push(`public/ is ${total.toFixed(0)} MB in total (limit ${MAX_PUBLIC_MB} MB).`);

if (problems.length) {
  console.error("\n✖ Vercel free-plan guard failed — fix these before deploying:\n");
  for (const p of problems) console.error("  • " + p);
  console.error("\n(See scripts/check-vercel-limits.mjs for why.)\n");
  process.exit(1);
}
console.log(`✓ Vercel free-plan guard passed (public/ ${total.toFixed(1)} MB, image optimization off).`);
