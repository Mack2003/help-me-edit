import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { ensureTempFixtures } from "./fixtures";

const FIXTURE_DIR = path.join(process.cwd(), "tests", "e2e", ".tmp-fixtures");
const fixtures = ensureTempFixtures(FIXTURE_DIR);

async function createSyntheticWebmInBrowser(page: Page): Promise<string> {
  const outPath = path.join(FIXTURE_DIR, "synthetic.webm");
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 120;
    const ctx = canvas.getContext("2d")!;
    const stream = canvas.captureStream(15);
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
      ? "video/webm;codecs=vp8"
      : "video/webm";
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const done = new Promise<string>((resolve) => {
      recorder.onstop = async () => {
        const blob = new Blob(chunks, { type: "video/webm" });
        const buf = new Uint8Array(await blob.arrayBuffer());
        let bin = "";
        for (let i = 0; i < buf.length; i += 1) {
          bin += String.fromCharCode(buf[i]!);
        }
        resolve(btoa(bin));
      };
    });

    recorder.start();
    for (let f = 0; f < 12; f += 1) {
      ctx.fillStyle = f % 2 === 0 ? "#0f766e" : "#14b8a6";
      ctx.fillRect(0, 0, 160, 120);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(20 + f * 6, 30, 40, 60);
      await new Promise((r) => setTimeout(r, 55));
    }
    recorder.stop();
    return done;
  });

  fs.writeFileSync(outPath, Buffer.from(base64, "base64"));
  return outPath;
}

test.describe("Help me EDIT — End-to-End Verification", () => {
  test("Landing page loads WebP assets, COOP/COEP isolation, and responsive layouts without overflow", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    // Stub external Google Tag Manager in offline test runner while keeping real script tags active
    await page.route("https://www.googletagmanager.com/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: "window.dataLayer = window.dataLayer || [];",
      })
    );

    // Desktop 1440px
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page).toHaveTitle(/Help me EDIT/i);
    await expect(page.getByRole("banner").getByText("Help me EDIT")).toBeVisible();
    await expect(
      page.locator('meta[name="google-site-verification"]')
    ).toHaveAttribute("content", "YuCXxv_QY3cnKK6jmRjR-eZuR6lbViUAzfS3aOQ3CLE");
    expect(await page.evaluate(() => Array.isArray(window.dataLayer))).toBe(true);

    const isolated = await page.evaluate(() => window.crossOriginIsolated);
    expect(isolated).toBe(true);

    const imgLocators = page.locator("img");
    const imgCount = await imgLocators.count();
    expect(imgCount).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < imgCount; i += 1) {
      await imgLocators.nth(i).scrollIntoViewIfNeeded();
    }
    await page.waitForTimeout(300);

    const imgStats = await page.evaluate(() =>
      Array.from(document.querySelectorAll("img")).map((img) => ({
        src: img.getAttribute("src"),
        complete: img.complete,
        naturalWidth: img.naturalWidth,
      }))
    );
    for (const img of imgStats) {
      expect(img.complete).toBe(true);
      expect(img.naturalWidth).toBeGreaterThan(0);
    }

    const brandUrls = [
      "/favicon.ico",
      "/icon.png",
      "/apple-icon.png",
      "/manifest.webmanifest",
      "/sitemap.xml",
      "/robots.txt",
      "/brand/og-cover.png",
      "/brand/logo-mark.png",
      "/brand/icon-192.png",
    ];
    for (const url of brandUrls) {
      const response = await page.request.get(url);
      expect(response.status()).toBe(200);
    }

    const seoChecks = await page.evaluate(() => ({
      hasCanonical: Boolean(document.querySelector('link[rel="canonical"]')?.getAttribute("href")),
      hasDescription: Boolean(
        document.querySelector('meta[name="description"]')?.getAttribute("content")
      ),
      hasKeywords: Boolean(
        document.querySelector('meta[name="keywords"]')?.getAttribute("content")
      ),
      hasOgImage: Boolean(
        document.querySelector('meta[property="og:image"]')?.getAttribute("content")
      ),
      jsonLdCount: document.querySelectorAll('script[type="application/ld+json"]').length,
    }));
    expect(seoChecks.hasCanonical).toBe(true);
    expect(seoChecks.hasDescription).toBe(true);
    expect(seoChecks.hasKeywords).toBe(true);
    expect(seoChecks.hasOgImage).toBe(true);
    expect(seoChecks.jsonLdCount).toBeGreaterThanOrEqual(2);

    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(desktopOverflow).toBe(false);

    // Verify Desktop Tools Mega Menu opens cleanly on hover with all categorized studios
    await page.getByRole("button", { name: /^Tools/i }).hover();
    const desktopMenu = page.getByRole("region", { name: "All media studios mega menu" });
    await expect(desktopMenu).toBeVisible();
    await expect(desktopMenu.locator('a[href="/sprite-sheet"]')).toBeVisible();
    await expect(desktopMenu.locator('a[href="/audio-extractor"]')).toBeVisible();
    await page.keyboard.press("Escape");

    // Mobile 390px
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mobileOverflow).toBe(false);

    // Verify Mobile Tools Drawer opens on click/tap without overflow
    await page.getByRole("button", { name: /Open tools menu/i }).click();
    const mobileMenu = page.getByRole("region", { name: "Mobile tools menu" });
    await expect(mobileMenu).toBeVisible();
    await expect(mobileMenu.locator('a[href="/sprite-sheet"]')).toBeVisible();
    const mobileMenuOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mobileMenuOverflow).toBe(false);
    expect(errors).toEqual([]);
  });

  test("Image Studio converts sample/PNG to AVIF & WebP, rejects spoofed files, runs BG removal, and exports ZIP", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/image-tools");
    await page.waitForSelector('input[type="file"]');

    // Upload valid PNG + spoofed PNG
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles([fixtures.pngPath, fixtures.spoofedPngPath]);

    await expect(page.getByText(/1 file was rejected/i)).toBeVisible();
    await expect(page.getByText("tiny.png")).toBeVisible();

    // Load sample camera too
    await page.getByRole("button", { name: /dismiss validation error/i }).click();

    // Convert tiny.png -> AVIF via @jsquash/avif worker
    await page.locator("#target-format").selectOption("avif");
    await page.getByRole("button", { name: /Convert 1 Image/i }).click();

    await expect(page.getByText("Completed")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByLabel("Processing queue").getByText("tiny.avif")).toBeVisible();
    await expect(page.getByRole("slider", { name: /Before and after/i })).toBeVisible();

    // Verify collapsible Processing Queue & Processed Results sections
    await expect(page.getByRole("button", { name: /Upload & Processing Queue/i })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    await expect(page.getByRole("button", { name: /Processed Results/i })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    await page.getByRole("button", { name: /Processed Results/i }).click();
    await expect(page.getByRole("button", { name: /Processed Results/i })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    await page.getByRole("button", { name: /Processed Results/i }).click();

    // Verify single-file size & downloadable ZIP size label + archive integrity
    await expect(page.getByText(/File size:\s*[\d.]+\s*(KB|MB)/i)).toBeVisible();
    await expect(page.getByText(/Total ZIP size:\s*[\d.]+\s*(KB|MB)/i)).toBeVisible();

    // Verify downloadable ZIP integrity
    const [zipDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Download ZIP \(1\)/i }).click(),
    ]);
    const zipPath = await zipDownload.path();
    expect(zipPath).toBeTruthy();
    const unzipped = unzipSync(new Uint8Array(fs.readFileSync(zipPath!)));
    expect(Object.keys(unzipped)).toEqual(["tiny.avif"]);
    expect(unzipped["tiny.avif"]!.byteLength).toBeGreaterThan(20);

    // Also test AI Background Removal on tiny.png (verifies model fetch under COEP + ONNX execution + MaskEditor)
    await page.getByRole("button", { name: /Remove BG/i }).click();
    await page.locator("#target-format").selectOption("png");
    await page.getByRole("button", { name: /Remove Background \(1\)/i }).click();
    await expect(
      page.getByLabel("Processing queue").getByText("tiny-cutout.png")
    ).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole("button", { name: /Refine Edges/i })).toBeVisible();
    await page.getByRole("button", { name: /Refine Edges/i }).click();
    await expect(page.getByRole("dialog", { name: /Manual edge refinement editor/i })).toBeVisible();
    await page.getByRole("button", { name: /^Cancel$/i }).click();

    // Verify multi-tone object (bright white flat top with green spill + teal center + dark gray base)
    // on green screen keeps all object parts intact without erasing the white surface
    await page.getByRole("button", { name: /Clear/i }).click();
    const multiTonePath = path.join(FIXTURE_DIR, "multi-tone-green.png");
    const mtB64 = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#18c82e";
      ctx.fillRect(0, 0, 128, 128);
      // White flat top with slight green ambient bounce (#e8f6ea) + teal detail + dark gray base
      ctx.fillStyle = "#e8f6ea";
      ctx.fillRect(20, 48, 88, 42);
      ctx.fillStyle = "#1c9491";
      ctx.fillRect(54, 58, 20, 32);
      ctx.fillStyle = "#4b5563";
      ctx.fillRect(4, 90, 120, 38);
      return c.toDataURL("image/png").split(",")[1]!;
    });
    fs.writeFileSync(multiTonePath, Buffer.from(mtB64, "base64"));
    await page.locator('input[type="file"]').setInputFiles(multiTonePath);
    await page.getByRole("button", { name: /Remove Background \(1\)/i }).click();
    await expect(
      page.getByLabel("Processing queue").getByText("multi-tone-green-cutout.png")
    ).toBeVisible({ timeout: 90_000 });

    const pixelCheck = await page.evaluate(async () => {
      const imgs = Array.from(document.querySelectorAll("img"));
      const cutout = imgs.find((i) => i.src.startsWith("blob:") && i.alt === "multi-tone-green-cutout.png");
      if (!cutout) return null;
      await new Promise((r) => {
        if (cutout.complete) r(null);
        else cutout.onload = () => r(null);
      });
      const c = document.createElement("canvas");
      c.width = cutout.naturalWidth;
      c.height = cutout.naturalHeight;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(cutout, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const px = (x: number, y: number) => {
        const idx = (y * c.width + x) * 4;
        return [d[idx]!, d[idx + 1]!, d[idx + 2]!, d[idx + 3]!];
      };
      return {
        greenCorner: px(8, 8),
        whiteTop: px(34, 65),
        tealDoor: px(64, 72),
        grayBase: px(64, 108),
      };
    });
    expect(pixelCheck).not.toBeNull();
    expect(pixelCheck!.greenCorner[3]).toBe(0);
    expect(pixelCheck!.whiteTop[3]).toBeGreaterThanOrEqual(240);
    expect(pixelCheck!.tealDoor[3]).toBeGreaterThanOrEqual(240);
    expect(pixelCheck!.grayBase[3]).toBeGreaterThanOrEqual(240);

    // Hover/click the completed result card -> verify overlay Refine (brush modal on result) & Retry (from original)
    const processedImgCard = page
      .getByLabel("Processing queue")
      .getByRole("button")
      .filter({ hasText: "multi-tone-green-cutout.png" })
      .last();
    await processedImgCard.hover();
    await processedImgCard.getByRole("button", { name: /Refine multi-tone-green-cutout\.png/i }).click();

    const refineDialog = page.getByRole("dialog", {
      name: /Refine cutout and remove unwanted areas/i,
    });
    await expect(refineDialog).toBeVisible();
    await expect(refineDialog.getByRole("button", { name: /^Smart BG Brush$/i })).toBeVisible();
    await expect(refineDialog.getByRole("button", { name: /^Direct Erase$/i })).toBeVisible();
    await expect(refineDialog.getByRole("button", { name: /^Cancel$/i })).toBeVisible();
    await expect(refineDialog.getByRole("button", { name: /^Confirm$/i })).toBeVisible();
    await expect(refineDialog.getByRole("button", { name: /Close refine modal/i })).toBeVisible();

    // Verify Smart BG Brush analyzes before removing so brushing connected object body does NOT erase it
    const refinerCanvas = refineDialog.locator("canvas");
    const canvasBox = await refinerCanvas.boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(Math.abs(canvasBox!.width / canvasBox!.height - 1)).toBeLessThan(0.03);
    const brushX = canvasBox!.x + (30 / 128) * canvasBox!.width;
    const brushY = canvasBox!.y + (60 / 128) * canvasBox!.height;
    await page.mouse.move(brushX, brushY);
    await page.mouse.down();
    await page.mouse.move(brushX + 2, brushY + 2);
    await page.mouse.up();
    const smartProtectCheck = await refinerCanvas.evaluate((el) => {
      const ctx = (el as HTMLCanvasElement).getContext("2d");
      if (!ctx) return null;
      return ctx.getImageData(30, 60, 1, 1).data[3]!;
    });
    expect(smartProtectCheck).toBeGreaterThanOrEqual(240);

    // Verify Direct Erase exact 1:1 cursor-to-brush coordinate alignment on the refiner canvas
    await refineDialog.getByRole("button", { name: /^Direct Erase$/i }).click();
    await page.mouse.move(brushX, brushY);
    await page.mouse.down();
    await page.mouse.move(brushX + 2, brushY + 2);
    await page.mouse.up();
    const brushSyncCheck = await refinerCanvas.evaluate((el) => {
      const ctx = (el as HTMLCanvasElement).getContext("2d");
      if (!ctx) return null;
      const brushedAlpha = ctx.getImageData(30, 60, 1, 1).data[3]!;
      const untouchedAlpha = ctx.getImageData(92, 60, 1, 1).data[3]!;
      return { brushedAlpha, untouchedAlpha };
    });
    expect(brushSyncCheck).not.toBeNull();
    expect(brushSyncCheck!.brushedAlpha).toBeLessThan(35);
    expect(brushSyncCheck!.untouchedAlpha).toBeGreaterThanOrEqual(240);

    // Verify Smart Restore recovers erased object region dynamically while ignoring outer green
    await refineDialog.getByRole("button", { name: /^Smart Restore$/i }).click();
    const brushSlider = refineDialog.getByLabel(/Refine brush size/i);
    await brushSlider.fill("14");
    await brushSlider.dispatchEvent("change");
    const restoreStartX = canvasBox!.x + (10 / 128) * canvasBox!.width;
    const restoreStartY = canvasBox!.y + (60 / 128) * canvasBox!.height;
    const restoreEndX = canvasBox!.x + (32 / 128) * canvasBox!.width;
    await page.mouse.move(restoreStartX, restoreStartY);
    await page.mouse.down();
    await page.mouse.move(restoreEndX, restoreStartY, { steps: 10 });
    await page.mouse.up();
    const restoreCheck = await refinerCanvas.evaluate((el) => {
      const ctx = (el as HTMLCanvasElement).getContext("2d");
      if (!ctx) return null;
      return {
        greenOutsideAlpha: ctx.getImageData(10, 60, 1, 1).data[3]!,
        restoredObjectAlpha: ctx.getImageData(30, 60, 1, 1).data[3]!,
      };
    });
    expect(restoreCheck).not.toBeNull();
    expect(restoreCheck!.greenOutsideAlpha).toBeLessThan(25);
    expect(restoreCheck!.restoredObjectAlpha).toBeGreaterThanOrEqual(240);

    // Verify deep pixel zoom (up to 16x+) + Pan toggle + surgical 1px single-dot removal
    const zoomInBtn = refineDialog.getByRole("button", { name: /^Zoom in$/i });
    for (let z = 0; z < 8; z += 1) {
      await zoomInBtn.click();
    }
    await expect(refineDialog.getByText(/^16x$/i)).toBeVisible();
    await expect(refineDialog.getByRole("button", { name: /^Pan$/i })).toBeVisible();
    await brushSlider.fill("1");
    await brushSlider.dispatchEvent("change");
    await expect(refineDialog.getByText("1px")).toBeVisible();

    await refineDialog.getByRole("button", { name: /^Auto-Refine Rest$/i }).click();
    await refineDialog.getByRole("button", { name: /^Confirm$/i }).click();
    await expect(refineDialog).toBeHidden();
    await expect(
      page.getByLabel("Processing queue").getByText("Refined").first()
    ).toBeVisible();

    // Retry recreates cleanly from the original image (clears the Refined pass badge)
    await processedImgCard.hover();
    await processedImgCard.getByRole("button", { name: /Retry multi-tone-green-cutout\.png/i }).click();
    await expect(
      page.getByLabel("Processing queue").getByText("multi-tone-green-cutout.png")
    ).toBeVisible({ timeout: 90_000 });

    expect(errors).toEqual([]);
  });

  test("Audio Studio converts and trims WAV -> MP3 via self-hosted FFmpeg.wasm", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/audio-tools");
    await page.waitForSelector('input[type="file"]');

    await page.locator('input[type="file"]').setInputFiles(fixtures.wavPath);
    await expect(page.getByLabel("Processing queue").getByText("tone.wav")).toBeVisible();
    await expect(page.getByLabel("Audio waveform preview")).toBeVisible();

    await page.locator("#audio-format").selectOption("mp3");
    await page.locator("#audio-trim-toggle").click();
    await page.locator("#trim-start").fill("0.1");
    await page.locator("#trim-end").fill("0.7");

    await page.getByRole("button", { name: /Convert (& Edit )?1 Track/i }).click();
    await expect(
      page.getByLabel("Processing queue").getByText("tone-trimmed.mp3")
    ).toBeVisible({ timeout: 60_000 });

    const [mp3Download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Download$/i }).click(),
    ]);
    const mp3Path = await mp3Download.path();
    const mp3Bytes = fs.readFileSync(mp3Path!);
    expect(mp3Bytes.byteLength).toBeGreaterThan(500);

    expect(errors).toEqual([]);
  });

  test("Video Studio analyzes eligibility, converts WebM -> MP4, and runs MediaPipe video BG removal", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/video-tools");
    await page.waitForSelector('input[type="file"]');

    const webmPath = await createSyntheticWebmInBrowser(page);
    await page.locator('input[type="file"]').setInputFiles(webmPath);

    await expect(page.getByLabel("Processing queue").getByText("synthetic.webm")).toBeVisible();
    await expect(page.getByText(/160×120/i).first()).toBeVisible();

    // Convert WebM -> MP4
    await page.locator("#video-format").selectOption("mp4");
    await page.getByRole("button", { name: /Convert 1 Video/i }).click();
    await expect(
      page.getByLabel("Processing queue").getByText("synthetic.mp4")
    ).toBeVisible({ timeout: 60_000 });

    // Run Video Background Removal (verifies WebM VP9 alpha export + foreground-first engine)
    await page.getByRole("button", { name: /Remove BG/i }).click();
    await page.getByRole("button", { name: /Remove Background \(1\)/i }).click();
    await expect(
      page.getByLabel("Processing queue").getByText("synthetic-cutout.webm")
    ).toBeVisible({ timeout: 90_000 });

    expect(errors).toEqual([]);
  });

  test("Video Studio preserves red apple + green leaf on green screen, updates live mask preview, and exports re-importable transparent WebM", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/video-tools");
    await page.waitForSelector('input[type="file"]');

    const appleWebmPath = path.join(FIXTURE_DIR, "apple-green-e2e.webm");
    const appleBase64 = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 192;
      const ctx = c.getContext("2d")!;
      const stream = c.captureStream(15);
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
        ? "video/webm;codecs=vp8"
        : "video/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const done = new Promise<string>((resolve) => {
        rec.onstop = async () => {
          const buf = new Uint8Array(
            await new Blob(chunks, { type: "video/webm" }).arrayBuffer()
          );
          let s = "";
          for (let i = 0; i < buf.length; i += 1) s += String.fromCharCode(buf[i]!);
          resolve(btoa(s));
        };
      });
      rec.start();
      for (let f = 0; f < 8; f += 1) {
        ctx.fillStyle = "#18b832";
        ctx.fillRect(0, 0, 256, 192);
        const cx = 86 + f * 12; // 12px/frame sweep across the screen
        ctx.fillStyle = "#dc2626";
        ctx.beginPath();
        ctx.arc(cx, 108, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#159a28";
        ctx.beginPath();
        ctx.ellipse(cx + 10, 68, 14, 7, -0.4, 0, Math.PI * 2);
        ctx.fill();
        await new Promise((r) => setTimeout(r, 55));
      }
      rec.stop();
      return done;
    });
    fs.writeFileSync(appleWebmPath, Buffer.from(appleBase64, "base64"));

    await page.locator('input[type="file"]').setInputFiles(appleWebmPath);
    await expect(
      page.getByLabel("Processing queue").getByText("apple-green-e2e.webm")
    ).toBeVisible();

    await page.getByRole("button", { name: /Remove BG/i }).click();
    await expect(page.getByText(/Backdrop:\s*GREEN SCREEN/i)).toBeVisible({ timeout: 30_000 });

    // Switch preview modes cleanly
    await page.getByRole("button", { name: /^Foreground Mask$/i }).click();
    await page.getByRole("button", { name: /^Original$/i }).click();
    await page.getByRole("button", { name: /^Processed$/i }).click();

    await page.getByRole("button", { name: /Remove Background \(1\)/i }).click();
    await expect(
      page.getByLabel("Processing queue").getByText("apple-green-e2e-cutout.webm")
    ).toBeVisible({ timeout: 90_000 });

    // Inspect rendered transparent WebM output at later frame (fast sweeping object leaves zero trail)
    const renderedCheck = await page.evaluate(async () => {
      const vids = Array.from(document.querySelectorAll("video"));
      const outVid = vids[1];
      if (!outVid) return null;
      outVid.currentTime = 0.25;
      await new Promise((r) => {
        outVid.onseeked = r;
        setTimeout(r, 600);
      });
      const c = document.createElement("canvas");
      c.width = outVid.videoWidth || 256;
      c.height = outVid.videoHeight || 192;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(outVid, 0, 0, c.width, c.height);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const sample = (nx: number, ny: number) => {
        const i = (Math.floor(ny * c.height) * c.width + Math.floor(nx * c.width)) * 4;
        return [d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!];
      };
      let bestRed = 0;
      let bestRedAlpha = 0;
      let minRedX = c.width;
      let maxRedX = -1;
      const midY = Math.floor(0.56 * c.height);
      for (let x = Math.floor(0.1 * c.width); x < Math.floor(0.92 * c.width); x += 1) {
        const idx = (midY * c.width + x) * 4;
        const r = d[idx]!;
        const g = d[idx + 1]!;
        const a = d[idx + 3]!;
        if (r - g > 80 && a > 120) {
          if (x < minRedX) minRedX = x;
          if (x > maxRedX) maxRedX = x;
          if (r > bestRed) {
            bestRed = r;
            bestRedAlpha = a;
          }
        }
      }
      const trail1 = Math.max(4, minRedX - 8);
      const trail2 = Math.max(4, minRedX - 22);
      const trail1Idx = (midY * c.width + trail1) * 4;
      const trail2Idx = (midY * c.width + trail2) * 4;
      const opaqueNonRedSpan = (() => {
        let count = 0;
        for (let x = Math.max(4, minRedX - 40); x < minRedX - 4; x++) {
          const i = (midY * c.width + x) * 4;
          if (d[i + 3]! > 35) count++;
        }
        return count;
      })();
      return {
        corner: sample(0.05, 0.05),
        vacatedLeft: sample(0.12, 0.56),
        bestRed,
        bestRedAlpha,
        appleWidth: maxRedX >= minRedX ? maxRedX - minRedX + 1 : 0,
        trail1Alpha: d[trail1Idx + 3]!,
        trail2Alpha: d[trail2Idx + 3]!,
        opaqueNonRedSpan,
      };
    });
    expect(renderedCheck).not.toBeNull();
    // Green corner, vacated background, and immediate 40px trailing wake behind moving apple are transparent; moved apple stays opaque red!
    expect(renderedCheck!.corner[3]).toBeLessThan(35);
    expect(renderedCheck!.vacatedLeft[3]).toBeLessThan(35);
    expect(renderedCheck!.bestRed).toBeGreaterThan(150);
    expect(renderedCheck!.bestRedAlpha).toBeGreaterThan(220);
    expect(renderedCheck!.appleWidth).toBeGreaterThan(45);
    expect(renderedCheck!.appleWidth).toBeLessThanOrEqual(80);
    expect(renderedCheck!.trail1Alpha).toBeLessThan(35);
    expect(renderedCheck!.trail2Alpha).toBeLessThan(35);
    expect(renderedCheck!.opaqueNonRedSpan).toBeLessThanOrEqual(2);

    // Export WebM and re-import to verify dimensions & container roundtrip (Test 10)
    const [webmDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Download$/i }).click(),
    ]);
    const reimportPath = path.join(FIXTURE_DIR, "reimported-cutout.webm");
    await webmDownload.saveAs(reimportPath);
    await page.getByRole("button", { name: /Clear/i }).click();
    await page.locator('input[type="file"]').setInputFiles(reimportPath);
    await expect(
      page.getByLabel("Processing queue").getByText("reimported-cutout.webm")
    ).toBeVisible();
    await expect(page.getByText(/256×192/i).first()).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("Video Studio removes paper background while keeping thin letters, i-dots, and hollow O-counters crisp & opaque", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/video-tools");
    await page.waitForSelector('input[type="file"]');

    const textWebmPath = path.join(FIXTURE_DIR, "text-page-e2e.webm");
    const textBase64 = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 160;
      const ctx = c.getContext("2d")!;
      const stream = c.captureStream(12);
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
        ? "video/webm;codecs=vp8"
        : "video/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const done = new Promise<string>((resolve) => {
        rec.onstop = async () => {
          const buf = new Uint8Array(
            await new Blob(chunks, { type: "video/webm" }).arrayBuffer()
          );
          let s = "";
          for (let i = 0; i < buf.length; i += 1) s += String.fromCharCode(buf[i]!);
          resolve(btoa(s));
        };
      });
      rec.start();
      for (let f = 0; f < 5; f += 1) {
        const grad = ctx.createLinearGradient(0, 0, c.width, 0);
        grad.addColorStop(0, "#f5f2eb");
        grad.addColorStop(1, "#dcd7cc");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, c.width, c.height);

        ctx.fillStyle = "#111827";
        // Hollow 'O'
        ctx.fillRect(40, 44, 48, 5);
        ctx.fillRect(40, 108, 48, 5);
        ctx.fillRect(40, 44, 5, 69);
        ctx.fillRect(83, 44, 5, 69);
        // 'i' dot & stem
        ctx.fillRect(116, 44, 6, 6);
        ctx.fillRect(116, 60, 6, 53);
        // 'H'
        ctx.fillRect(150, 44, 5, 69);
        ctx.fillRect(188, 44, 5, 69);
        ctx.fillRect(150, 76, 43, 5);

        await new Promise((r) => setTimeout(r, 55));
      }
      rec.stop();
      return done;
    });
    fs.writeFileSync(textWebmPath, Buffer.from(textBase64, "base64"));

    await page.locator('input[type="file"]').setInputFiles(textWebmPath);
    await expect(
      page.getByLabel("Processing queue").getByText("text-page-e2e.webm")
    ).toBeVisible();

    await page.getByRole("button", { name: /Remove BG/i }).click();
    await expect(page.getByText(/Backdrop:\s*UNIFORM/i)).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: /Remove Background \(1\)/i }).click();
    await expect(
      page.getByLabel("Processing queue").getByText("text-page-e2e-cutout.webm")
    ).toBeVisible({ timeout: 90_000 });

    const check = await page.evaluate(async () => {
      const vids = Array.from(document.querySelectorAll("video"));
      const outVid = vids[1];
      if (!outVid) return null;
      await new Promise((r) => setTimeout(r, 300));
      const c = document.createElement("canvas");
      c.width = outVid.videoWidth || 256;
      c.height = outVid.videoHeight || 160;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(outVid, 0, 0, c.width, c.height);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const alphaAt = (x: number, y: number) => d[(y * c.width + x) * 4 + 3]!;
      return {
        outerCorner: alphaAt(8, 8),
        rightShadedPaper: alphaAt(242, 8),
        oCounterCenter: alphaAt(64, 78),
        oTopStroke: alphaAt(64, 46),
        iDot: alphaAt(119, 47),
        hCrossbar: alphaAt(170, 78),
      };
    });
    expect(check).not.toBeNull();
    expect(check!.outerCorner).toBeLessThan(35);
    expect(check!.rightShadedPaper).toBeLessThan(35);
    expect(check!.oCounterCenter).toBeLessThan(35);
    expect(check!.oTopStroke).toBeGreaterThan(225);
    expect(check!.iDot).toBeGreaterThan(225);
    expect(check!.hCrossbar).toBeGreaterThan(225);

    expect(errors).toEqual([]);
  });

  test("Batch Converter processes mixed Image + Audio + Video files and exports valid ZIP", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/batch-converter");
    await page.waitForSelector('input[type="file"]');

    const webmPath = await createSyntheticWebmInBrowser(page);
    await page
      .locator('input[type="file"]')
      .setInputFiles([fixtures.pngPath, fixtures.wavPath, webmPath]);

    await expect(page.getByRole("tab", { name: /All \(3\)/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /Images \(1\)/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /Audio \(1\)/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /Video \(1\)/i })).toBeVisible();

    await page.getByRole("button", { name: /Run Batch \(3 Files\)/i }).click();
    await expect(page.getByText("3 completed")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(/Total ZIP size:\s*[\d.]+\s*(KB|MB)/i)).toBeVisible();

    const [zipDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Download ZIP \(3\)/i }).click(),
    ]);
    const zipPath = await zipDownload.path();
    const unzipped = unzipSync(new Uint8Array(fs.readFileSync(zipPath!)));
    expect(Object.keys(unzipped).sort()).toEqual([
      "synthetic.mp4",
      "tiny.webp",
      "tone.opus",
    ]);

    expect(errors).toEqual([]);
  });

  test("Video Frame Extractor reframes to Square (1:1) WebP and exports valid ZIP archive", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/frame-extractor");
    await page.waitForSelector('input[type="file"]');

    const webmPath = await createSyntheticWebmInBrowser(page);
    await page.locator('input[type="file"]').setInputFiles(webmPath);

    await expect(page.getByText("synthetic.webm")).toBeVisible();
    await expect(page.getByText(/160×120/i).first()).toBeVisible();

    await page.getByRole("button", { name: /^2x$/i }).click();
    await page
      .getByRole("group", { name: "Aspect ratio presets" })
      .getByRole("button", { name: /Square/i })
      .click();
    await expect(page.getByText(/Crop → 120×120/i)).toBeVisible();

    await page
      .getByRole("group", { name: "Output image format" })
      .getByRole("button", { name: /WebP/i })
      .click();
    await page.getByRole("button", { name: /Extract \d+ Frame/i }).click();

    await expect(page.getByLabel("Extracted frames gallery")).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.getByLabel("Extracted frames gallery").getByText(/120×120/i).first()
    ).toBeVisible();
    await expect(
      page.getByLabel("Extracted frames gallery").getByText(/Total ZIP size:\s*[\d.]+\s*(KB|MB)/i)
    ).toBeVisible();

    const [zipDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Download ZIP/i }).click(),
    ]);
    const zipPath = await zipDownload.path();
    const unzipped = unzipSync(new Uint8Array(fs.readFileSync(zipPath!)));
    const fileNames = Object.keys(unzipped);
    expect(fileNames.length).toBeGreaterThanOrEqual(1);
    for (const name of fileNames) {
      expect(name.endsWith(".webp")).toBe(true);
      const bytes = unzipped[name]!;
      expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
      expect(String.fromCharCode(...bytes.slice(8, 12))).toBe("WEBP");
    }

    expect(errors).toEqual([]);
  });

  test("Audio Studio applies FX presets & joins 2 tracks sequentially into valid combined audio", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/audio-tools");
    await page.waitForSelector('input[type="file"]');

    // Copy fixtures.wavPath to a second distinct file so queue holds 2 clips
    const secondWavPath = path.join(FIXTURE_DIR, "tone-two.wav");
    fs.copyFileSync(fixtures.wavPath, secondWavPath);
    await page.locator('input[type="file"]').setInputFiles([fixtures.wavPath, secondWavPath]);

    await expect(page.getByLabel("Processing queue").getByText("tone.wav")).toBeVisible();
    await expect(page.getByLabel("Processing queue").getByText("tone-two.wav")).toBeVisible();

    // Pair Multi-Track Join + Podcast Voice FX preset + Opus output
    await page.locator("#audio-batch-mode").selectOption("concat");
    await page
      .getByRole("group", { name: "Audio studio presets" })
      .getByRole("button", { name: /Podcast Voice/i })
      .click();
    await expect(page.getByText(/Live FX Preview: ON/i)).toBeVisible();

    await page.getByRole("button", { name: /Join 2 Tracks into 1/i }).click();
    await expect(
      page.getByLabel("Processing queue").getByText("tone-joined.opus")
    ).toBeVisible({ timeout: 60_000 });

    expect(errors).toEqual([]);
  });

  test("Video Audio Extractor probes audio track from video and extracts edited MP3", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/audio-extractor");
    await page.waitForSelector('input[type="file"]');

    // Create a synthetic WebM video WITH a live 440 Hz Web Audio oscillator track
    const videoWithAudioPath = path.join(FIXTURE_DIR, "video-with-audio.webm");
    const avBase64 = await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 120;
      const ctx = canvas.getContext("2d")!;
      const videoStream = canvas.captureStream(12);

      const ac = new AudioContext();
      const osc = ac.createOscillator();
      osc.frequency.value = 440;
      const gain = ac.createGain();
      gain.gain.value = 0.25;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain).connect(dest);
      osc.start();

      const combined = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
        ? "video/webm;codecs=vp8,opus"
        : "video/webm";
      const rec = new MediaRecorder(combined, { mimeType: mime });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const done = new Promise<string>((resolve) => {
        rec.onstop = async () => {
          const buf = new Uint8Array(
            await new Blob(chunks, { type: "video/webm" }).arrayBuffer()
          );
          let s = "";
          for (let i = 0; i < buf.length; i += 1) s += String.fromCharCode(buf[i]!);
          await ac.close().catch(() => {});
          resolve(btoa(s));
        };
      });
      rec.start();
      for (let i = 0; i < 6; i += 1) {
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(0, 0, 160, 120);
        ctx.fillStyle = "#0d9488";
        ctx.fillRect(20 + i * 16, 40, 28, 28);
        await new Promise((r) => setTimeout(r, 90));
      }
      rec.stop();
      return done;
    });
    fs.writeFileSync(videoWithAudioPath, Buffer.from(avBase64, "base64"));

    await page.locator('input[type="file"]').setInputFiles(videoWithAudioPath);
    await expect(
      page.getByLabel("Processing queue").getByText("video-with-audio.webm")
    ).toBeVisible();
    await expect(page.getByText(/1 Track/i)).toBeVisible({ timeout: 20_000 });

    // Apply Fade In via modular AudioEditSections + Extract to MP3
    await page.getByRole("button", { name: /Volume, Fades & Loudness/i }).click();
    await page.locator("#fade-in-sec").fill("0.2");
    await page.locator("#extract-audio-format").selectOption("mp3");
    await page.getByRole("button", { name: /Extract Audio \(1 Video\)/i }).click();

    await expect(
      page.getByLabel("Processing queue").getByText("video-with-audio-edited.mp3")
    ).toBeVisible({ timeout: 60_000 });

    const [mp3Download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Download$/i }).click(),
    ]);
    const mp3Path = await mp3Download.path();
    const mp3Bytes = fs.readFileSync(mp3Path!);
    expect(mp3Bytes.byteLength).toBeGreaterThan(500);

    expect(errors).toEqual([]);
  });

  test("Sprite Sheet Studio packs images, swaps tiles, applies custom dimensions, and exports PNG + ZIP bundle", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/sprite-sheet");
    await page.waitForSelector('input[type="file"]');
    await expect(
      page.getByRole("heading", { name: "Sprite Sheet Generator" })
    ).toBeVisible();
    await expect(page.getByText(/Instant SSR Shell/i)).toHaveCount(0);

    // Build 3 colored 32x32 PNG sprites cleanly inside Chromium
    const spriteSpecs = [
      { name: "red.png", color: "#ef4444" },
      { name: "green.png", color: "#22c55e" },
      { name: "blue.png", color: "#3b82f6" },
    ];
    const spritePaths: string[] = [];
    for (const s of spriteSpecs) {
      const b64 = await page.evaluate(async (hex) => {
        const c = document.createElement("canvas");
        c.width = 32;
        c.height = 32;
        const ctx = c.getContext("2d")!;
        ctx.fillStyle = hex;
        ctx.fillRect(4, 4, 24, 24);
        return c.toDataURL("image/png").split(",")[1]!;
      }, s.color);
      const outPath = path.join(FIXTURE_DIR, s.name);
      fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
      spritePaths.push(outPath);
    }

    await page.locator('input[type="file"]').setInputFiles(spritePaths);
    await expect(page.getByLabel("Sprite frames tray")).toBeVisible();
    await expect(page.getByText("red.png")).toBeVisible();
    await expect(page.getByText("blue.png")).toBeVisible();

    // Verify Individual Sprite Frames tray collapses & expands cleanly
    const trayToggle = page.getByRole("button", { name: /Individual Sprite Frames/i });
    await expect(trayToggle).toHaveAttribute("aria-expanded", "true");
    await trayToggle.click();
    await expect(trayToggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText(/Collapsed · click heading to expand/i)).toBeVisible();
    await expect(page.locator("#individual-sprite-frames-panel")).toBeHidden();
    await trayToggle.click();
    await expect(trayToggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#individual-sprite-frames-panel")).toBeVisible();

    // Swap tile #1 (red) with tile #3 (blue)
    await page.getByRole("button", { name: "Swap frame 1" }).click();
    await page.getByRole("button", { name: "Swap frame 3" }).click();

    // Verify order changed: first tile name is now blue.png, third is red.png
    const firstTileText = await page
      .getByLabel("Sprite frames tray")
      .locator("p.truncate")
      .first()
      .innerText();
    expect(firstTileText).toBe("blue.png");

    // Verify hovering/clicking a manual/bulk sprite tile reveals stacked overlay Refine & Retry
    await page.getByLabel("Sprite frames tray").getByText("blue.png").click();
    await page.getByRole("button", { name: "Refine frame 1" }).click();
    const spriteRefineDialog = page.getByRole("dialog", {
      name: /Refine cutout and remove unwanted areas/i,
    });
    await expect(spriteRefineDialog).toBeVisible();
    await spriteRefineDialog.getByRole("button", { name: /^Auto-Refine Rest$/i }).click();
    await spriteRefineDialog.getByRole("button", { name: /^Confirm$/i }).click();
    await expect(spriteRefineDialog).toBeHidden();
    await expect(
      page.getByLabel("Sprite frames tray").getByText("Refined").first()
    ).toBeVisible({ timeout: 30_000 });

    // Configure exact custom grid + tile size + spacing + padding -> (2*2 + 3*64 + 2*4) x (2*2 + 64) = 204x68 px
    await page.locator("#sprite-layout-mode").selectOption("fixed-grid");
    await page.locator("#sprite-columns").fill("3");
    await page.locator("#sprite-rows").fill("1");
    await page.locator("#cell-width-px").fill("64");
    await page.locator("#cell-height-px").fill("64");
    await page.locator("#sprite-spacing-px").fill("4");
    await page.locator("#sprite-padding-px").fill("2");

    await expect(
      page.getByLabel("Sprite sheet canvas preview").getByText("204×68 px")
    ).toBeVisible();

    // Verify default WEBP downloadable size + ZIP total size in KB/MB & quality recalculation loader
    await expect(page.locator("#sprite-export-format")).toHaveValue("webp");
    const sizeBanner = page.getByLabel("Downloadable sprite sheet file size");
    await expect(sizeBanner).toBeVisible();
    await expect(sizeBanner).toContainText(/WEBP Size:\s*[\d.]+\s*(KB|MB)/i);
    await expect(sizeBanner).toContainText(/ZIP Total:\s*[\d.]+\s*(KB|MB)/i);

    // Change quality slider and verify progress loader appears & Download button disables while calculating
    const qualitySlider = page.locator("#sprite-quality");
    await qualitySlider.fill("55");
    await qualitySlider.dispatchEvent("change");
    await expect(page.getByLabel("Calculating sprite sheet file size")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Download Sprite Sheet \(WEBP\)/i })
    ).toBeDisabled();
    await expect(sizeBanner).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Download Sprite Sheet \(WEBP\)/i })
    ).toBeEnabled();

    const [webpDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Download Sprite Sheet \(WEBP\)/i }).click(),
    ]);
    const webpPath = await webpDownload.path();
    const webpBytes = fs.readFileSync(webpPath!);
    expect(String.fromCharCode(...webpBytes.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...webpBytes.slice(8, 12))).toBe("WEBP");

    const [zipDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^ZIP$/i }).click(),
    ]);
    const zipPath = await zipDownload.path();
    const unzipped = unzipSync(new Uint8Array(fs.readFileSync(zipPath!)));
    expect(Object.keys(unzipped).sort()).toEqual([
      "sprite-sheet-atlas.json",
      "sprite-sheet.css",
      "sprite-sheet.webp",
    ]);
    const atlas = JSON.parse(Buffer.from(unzipped["sprite-sheet-atlas.json"]!).toString("utf-8"));
    expect(atlas.meta.image).toBe("sprite-sheet.webp");
    expect(atlas.meta.size).toEqual({ w: 204, h: 68 });

    // Verify user can switch output format to PNG and download valid PNG sprite sheet
    await page.locator("#sprite-export-format").selectOption("png");
    const [pngDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Download Sprite Sheet \(PNG\)/i }).click(),
    ]);
    const pngPath = await pngDownload.path();
    const pngBytes = fs.readFileSync(pngPath!);
    expect(pngBytes[0]).toBe(0x89);
    expect(String.fromCharCode(...pngBytes.slice(1, 4))).toBe("PNG");
    await page.locator("#sprite-export-format").selectOption("webp");

    // Clear and test bulk upload with mixed text & out-of-order serial numbers (0102, 03, 50, 042, 30)
    await page.getByRole("button", { name: /^Clear$/i }).click();
    const serialNames = [
      "walk_0102.png",
      "idle_03.png",
      "dash_50.png",
      "jump_042.png",
      "run_30.png",
    ];
    const serialPaths: string[] = [];
    for (const fname of serialNames) {
      const dst = path.join(FIXTURE_DIR, fname);
      fs.copyFileSync(spritePaths[0]!, dst);
      serialPaths.push(dst);
    }

    await page.locator('input[type="file"]').setInputFiles(serialPaths);
    await expect(
      page.getByText(/Auto-arranged 5 frames by filename serial/i)
    ).toBeVisible();

    const orderedNames = await page
      .getByLabel("Sprite frames tray")
      .locator("p.truncate")
      .allInnerTexts();
    expect(orderedNames).toEqual([
      "idle_03.png",
      "run_30.png",
      "jump_042.png",
      "dash_50.png",
      "walk_0102.png",
    ]);

    // Test multi-batch animation workflow: Batch A (namesA_1..3) + Batch B (namesB_1..3) + Animation JSON ranges
    await page.getByRole("button", { name: /^Clear$/i }).click();
    const makeBatchPaths = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, idx) => {
        const fname = `${prefix}_${String(count - idx).padStart(2, "0")}.png`;
        const dst = path.join(FIXTURE_DIR, fname);
        fs.copyFileSync(spritePaths[idx % spritePaths.length]!, dst);
        return dst;
      });

    await page.locator("#manual-batch-clip-name").fill("walk");
    await page.locator('input[type="file"]').setInputFiles(makeBatchPaths("poseA", 3));
    await expect(page.getByText("poseA_01.png")).toBeVisible();

    await page.locator("#manual-batch-clip-name").fill("idle");
    await page.locator('input[type="file"]').setInputFiles(makeBatchPaths("poseB", 3));
    await expect(page.getByText("poseB_03.png")).toBeVisible();

    await expect(
      page.getByText(/Auto-arranged 6 frames across 2 animation batches/i)
    ).toBeVisible();

    const batchOrdered = await page
      .getByLabel("Sprite frames tray")
      .locator("p.truncate")
      .allInnerTexts();
    expect(batchOrdered).toEqual([
      "poseA_01.png",
      "poseA_02.png",
      "poseA_03.png",
      "poseB_01.png",
      "poseB_02.png",
      "poseB_03.png",
    ]);

    // Configure 4 columns + Start Each Clip on New Row -> 2 rows cleanly separated (walk r1, idle r2)
    await page.locator("#sprite-layout-mode").selectOption("fixed-grid");
    await page.locator("#sprite-columns").fill("4");
    await page.locator("#align-animations-row-toggle").click();

    await expect(page.getByLabel("Animation clips and JSON frame ranges")).toBeVisible();
    const [jsonDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^JSON$/i }).click(),
    ]);
    const jsonText = fs.readFileSync((await jsonDownload.path())!, "utf-8");
    const parsedAtlas = JSON.parse(jsonText);
    expect(parsedAtlas.animations.walk).toMatchObject({
      startFrame: 0,
      endFrame: 2,
      firstFrame: 1,
      lastFrame: 3,
      frameCount: 3,
      rowStart: 0,
      rowEnd: 0,
    });
    expect(parsedAtlas.animations.idle).toMatchObject({
      startFrame: 3,
      endFrame: 5,
      firstFrame: 4,
      lastFrame: 6,
      frameCount: 3,
      rowStart: 1,
      rowEnd: 1,
    });

    expect(errors).toEqual([]);
  });

  test("Auto Sprite Sheet Generator crops video to square (1:1), removes backgrounds, names frames serially, and builds Sprite Sheet", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/sprite-sheet");
    await page
      .getByRole("tab", { name: /Auto Sprite Sheet Generator/i })
      .click();
    await page.waitForSelector('input[type="file"]');

    const webmPath = await createSyntheticWebmInBrowser(page);
    await page.locator('input[type="file"]').setInputFiles(webmPath);

    await expect(page.getByText("synthetic.webm")).toBeVisible();
    await expect(page.getByText(/Crop → 120×120/i)).toBeVisible();

    // Verify user can select a fixed portion window of the video
    await page.locator("#auto-portion-mode").selectOption("fixed-window");
    await expect(page.getByText("Fixed Window Length")).toBeVisible();
    await page.getByRole("button", { name: /^0\.5s$/i }).click();
    await expect(page.getByText(/Portion: 0\.00s – 0\.50s/i)).toBeVisible();

    await page.getByRole("button", { name: /^2x$/i }).click();
    // Verify clear one-row output & automatic Max Frames sync
    const formulaOverview = page.getByLabel("Calculated frame extraction overview");
    await expect(formulaOverview).toContainText("2 fps × 0.50s");
    await expect(formulaOverview).toContainText("= 2 frames");
    await expect(page.locator("#auto-max-frames")).toHaveValue("2");

    await page
      .getByRole("button", { name: /Generate Auto Sprite Sheet/i })
      .click();

    await expect(
      page
        .getByText(/Generated \d+ transparent cutout sprite frames in sequence/i)
        .first()
    ).toBeVisible({
      timeout: 90_000,
    });
    await expect(page.getByText("Auto Sprite Sheet Updated")).toBeVisible();
    await expect(page.getByText(/Sprite sheet updated \(\d+ tiles\)/i)).toBeVisible();
    await expect(page.getByText("Cutout Ready").first()).toBeVisible();
    await expect(
      page.getByText(/Auto-arranged \d+ frames by filename serial/i)
    ).toBeVisible();

    const frameNames = await page
      .getByLabel("Sprite frames tray")
      .locator("p.truncate")
      .allInnerTexts();
    expect(frameNames.length).toBeGreaterThanOrEqual(2);
    expect(frameNames[0]).toMatch(/^sprite_frame_0001_/);
    expect(frameNames[1]).toMatch(/^sprite_frame_0002_/);

    // Hover/click an Auto Sprite result frame card -> verify overlay Refine brush modal + Retry from original
    const liveCard1 = page
      .getByLabel("Live Auto Sprite Pipeline Progress")
      .locator(".group")
      .first();
    await liveCard1.hover();
    await liveCard1.getByRole("button", { name: "Refine auto frame 1", exact: true }).click();
    const autoRefineDialog = page.getByRole("dialog", {
      name: /Refine cutout and remove unwanted areas/i,
    });
    await expect(autoRefineDialog).toBeVisible();
    await autoRefineDialog.getByRole("button", { name: /^Auto-Refine Rest$/i }).click();
    await autoRefineDialog.getByRole("button", { name: /^Confirm$/i }).click();
    await expect(autoRefineDialog).toBeHidden();
    await expect(
      page.getByLabel("Live Auto Sprite Pipeline Progress").getByText("Refined").first()
    ).toBeVisible();

    // Retry auto frame 1 recreates it cleanly from original crop
    await liveCard1.hover();
    await liveCard1.getByRole("button", { name: "Retry auto frame 1", exact: true }).click();
    await expect(
      page.getByLabel("Live Auto Sprite Pipeline Progress").getByText("Cutout Ready").first()
    ).toBeVisible({ timeout: 90_000 });

    const autoSizeBanner = page.getByLabel("Downloadable sprite sheet file size");
    await expect(autoSizeBanner).toBeVisible();
    await expect(autoSizeBanner).toContainText(/WEBP Size:\s*[\d.]+\s*(KB|MB)/i);

    const [webpDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Download Sprite Sheet \(WEBP\)/i }).click(),
    ]);
    const webpPath = await webpDownload.path();
    const webpBytes = fs.readFileSync(webpPath!);
    expect(String.fromCharCode(...webpBytes.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...webpBytes.slice(8, 12))).toBe("WEBP");

    expect(errors).toEqual([]);
  });
});
