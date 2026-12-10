"use client";

import * as React from "react";
import {
  Check,
  Eraser,
  Eye,
  Hand,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  refineCutoutWithBrushAndAutoScan,
  smartRestoreFromOriginalWithBrush,
} from "@/lib/background-removal/maskMath";
import {
  encodeImageDataToFormat,
  type EncodableImageFormat,
} from "@/lib/media/imageEncoder";

export interface CutoutRefinerBackdropHint {
  backdropType: "green-screen" | "blue-screen" | "white" | "black" | "solid" | "none";
  dominantBorderRgb?: [number, number, number];
}

export interface CutoutRefinerModalProps {
  open: boolean;
  title: string;
  sourceBlob: Blob;
  /** Unedited original image/frame blob enabling dynamic object-aware Smart Restore */
  originalBlob?: Blob;
  backdropHint?: CutoutRefinerBackdropHint;
  outputFormat?: EncodableImageFormat;
  quality?: number;
  lossless?: boolean;
  backgroundHex?: string;
  onConfirm: (refinedBlob: Blob, alphaMask: Uint8Array) => Promise<void> | void;
  onCancel: () => void;
}

type BrushTool = "remove" | "erase" | "restore" | "pan";

interface HistoryFrame {
  rgba: Uint8ClampedArray;
  pass: number;
}

const MAX_UNDO_STEPS = 20;
const MIN_ZOOM = 1;
const MAX_ZOOM = 24;
const ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24] as const;

function computeBrushRadiusPx(brushSize: number, width: number, height: number): number {
  if (brushSize <= 1) return 0.5; // exact 1px single-dot precision
  if (brushSize <= 6) return brushSize * 0.65;
  return Math.max(3, Math.round((brushSize * Math.max(width, height)) / 700));
}

async function decodeBlobToRgba(
  blob: Blob,
  targetDims?: { width: number; height: number }
): Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      const w = targetDims?.width ?? Math.max(1, bitmap.width);
      const h = targetDims?.height ?? Math.max(1, bitmap.height);
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const ctx = off.getContext("2d");
      let rgba: Uint8ClampedArray | null = null;
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, w, h);
        rgba = ctx.getImageData(0, 0, w, h).data;
      }
      bitmap.close();
      if (rgba) return { width: w, height: h, rgba };
    } catch {
      // Fall back to Image element below
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null>(
      (resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const w = targetDims?.width ?? Math.max(1, img.naturalWidth || 1);
          const h = targetDims?.height ?? Math.max(1, img.naturalHeight || 1);
          const off = document.createElement("canvas");
          off.width = w;
          off.height = h;
          const ctx = off.getContext("2d");
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve({ width: w, height: h, rgba: ctx.getImageData(0, 0, w, h).data });
        };
        img.onerror = () => reject(new Error("Could not decode image blob for refining."));
        img.src = url;
      }
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Interactive brush + auto-scan cutout refinement dialog operating strictly on an
 * existing edited result:
 * - Brush over an unwanted area to mark it for removal.
 * - On stroke release (or via "Auto-Refine"), removes the brushed part AND checks
 *   other trapped interior pockets and semi-transparent colored fringes matching it.
 * - Shows the live updated result with Before/After compare, Undo/Redo, top-right X,
 *   and explicit Cancel / Confirm actions.
 */
export function CutoutRefinerModal({
  open,
  title,
  sourceBlob,
  originalBlob,
  backdropHint,
  outputFormat = "png",
  quality = 92,
  lossless = true,
  backgroundHex,
  onConfirm,
  onCancel,
}: CutoutRefinerModalProps) {
  const modalRootRef = React.useRef<HTMLDivElement | null>(null);
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const dimsRef = React.useRef<{ width: number; height: number }>({ width: 1, height: 1 });
  const initialRgbaRef = React.useRef<Uint8ClampedArray | null>(null);
  const originalSourceRgbaRef = React.useRef<Uint8ClampedArray | null>(null);
  const workingRgbaRef = React.useRef<Uint8ClampedArray | null>(null);
  const strokeMaskRef = React.useRef<Uint8Array | null>(null);
  const historyRef = React.useRef<HistoryFrame[]>([]);
  const historyIdxRef = React.useRef<number>(0);
  const passRef = React.useRef<number>(1);
  const isDrawingRef = React.useRef<boolean>(false);
  const isPanningRef = React.useRef<boolean>(false);
  const panStartRef = React.useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const pendingHoldRef = React.useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    canvasPt: { x: number; y: number; cursorX: number; cursorY: number };
    timerId: number;
  } | null>(null);
  const activePointersRef = React.useRef<Map<number, { clientX: number; clientY: number }>>(
    new Map()
  );
  const pinchStartRef = React.useRef<{ dist: number; zoom: number } | null>(null);
  const spacePressedRef = React.useRef<boolean>(false);
  const lastPtRef = React.useRef<{ x: number; y: number } | null>(null);

  const [dims, setDims] = React.useState<{ width: number; height: number }>({
    width: 1,
    height: 1,
  });
  const [viewportBox, setViewportBox] = React.useState<{ width: number; height: number }>({
    width: 640,
    height: 380,
  });
  const [cursorOverlay, setCursorOverlay] = React.useState<{
    visible: boolean;
    xPx: number;
    yPx: number;
  }>({ visible: false, xPx: 0, yPx: 0 });
  const [brushTool, setBrushTool] = React.useState<BrushTool>("remove");
  const [brushSize, setBrushSize] = React.useState<number>(12);
  const [zoom, setZoom] = React.useState<number>(1);
  const [isSpacePan, setIsSpacePan] = React.useState<boolean>(false);
  const [isHoldPanning, setIsHoldPanning] = React.useState<boolean>(false);
  const [showOriginal, setShowOriginal] = React.useState<boolean>(false);
  const [canUndo, setCanUndo] = React.useState<boolean>(false);
  const [canRedo, setCanRedo] = React.useState<boolean>(false);
  const [isConfirming, setIsConfirming] = React.useState<boolean>(false);
  const [statusMessage, setStatusMessage] = React.useState<string>(
    "Brush any unwanted spot or click Auto-Scan to clean borders & trapped pockets."
  );

  const renderCanvas = React.useCallback((overrideShowOriginal?: boolean) => {
    const canvas = canvasRef.current;
    const { width, height } = dimsRef.current;
    const base =
      overrideShowOriginal ?? showOriginal
        ? initialRgbaRef.current
        : workingRgbaRef.current;
    if (!canvas || !base || width <= 0 || height <= 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const stroke = strokeMaskRef.current;
    const out = new Uint8ClampedArray(base);
    if (!(overrideShowOriginal ?? showOriginal) && stroke && isDrawingRef.current) {
      const len = width * height;
      const overlayR = brushTool === "restore" ? 16 : 239;
      const overlayG = brushTool === "restore" ? 185 : brushTool === "remove" ? 115 : 68;
      const overlayB = brushTool === "restore" ? 129 : brushTool === "remove" ? 22 : 68;
      for (let i = 0, p = 0; i < len; i++, p += 4) {
        const s = (stroke[i] ?? 0) / 255;
        if (s > 0.08) {
          const blend = 0.55 * s;
          out[p] = Math.round((out[p] ?? 0) * (1 - blend) + overlayR * blend);
          out[p + 1] = Math.round((out[p + 1] ?? 0) * (1 - blend) + overlayG * blend);
          out[p + 2] = Math.round((out[p + 2] ?? 0) * (1 - blend) + overlayB * blend);
          out[p + 3] = Math.max(out[p + 3] ?? 0, Math.round(160 * s));
        }
      }
    }

    ctx.putImageData(new ImageData(out, width, height), 0, 0);
  }, [brushTool, showOriginal]);

  const syncHistoryFlags = React.useCallback(() => {
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(historyIdxRef.current < historyRef.current.length - 1);
  }, []);

  const pushSnapshot = React.useCallback(
    (rgba: Uint8ClampedArray, pass: number) => {
      const next = historyRef.current.slice(0, historyIdxRef.current + 1);
      next.push({ rgba: new Uint8ClampedArray(rgba), pass });
      if (next.length > MAX_UNDO_STEPS) {
        next.shift();
      }
      historyRef.current = next;
      historyIdxRef.current = next.length - 1;
      syncHistoryFlags();
    },
    [syncHistoryFlags]
  );

  // Decode the edited result Blob + optional original source Blob cleanly whenever modal opens
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const load = async () => {
      const decodedResult = await decodeBlobToRgba(sourceBlob);
      if (cancelled || !decodedResult) return;

      const { width: w, height: h, rgba } = decodedResult;
      const decodedOrig = originalBlob
        ? await decodeBlobToRgba(originalBlob, { width: w, height: h }).catch(() => null)
        : null;
      if (cancelled) return;

      dimsRef.current = { width: w, height: h };
      setDims({ width: w, height: h });
      initialRgbaRef.current = new Uint8ClampedArray(rgba);
      originalSourceRgbaRef.current = decodedOrig
        ? new Uint8ClampedArray(decodedOrig.rgba)
        : null;
      workingRgbaRef.current = new Uint8ClampedArray(rgba);
      strokeMaskRef.current = new Uint8Array(w * h);
      historyRef.current = [{ rgba: new Uint8ClampedArray(rgba), pass: 1 }];
      historyIdxRef.current = 0;
      passRef.current = 1;
      setShowOriginal(false);
      setZoom(1);
      setStatusMessage(
        originalBlob
          ? "Remove Brush erases pockets/fringes · Smart Restore dynamically recovers missing object parts & tiny details."
          : "Brush any area to remove — matching pockets and border fringes are auto-cleaned too."
      );
      syncHistoryFlags();
      requestAnimationFrame(() => {
        if (!cancelled) renderCanvas(false);
      });
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [open, sourceBlob, originalBlob, renderCanvas, syncHistoryFlags]);

  // Escape closes cleanly; Space temporarily activates Hand Pan tool while held
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isConfirming) {
        onCancel();
      } else if (e.code === "Space" && !spacePressedRef.current) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          e.preventDefault();
          spacePressedRef.current = true;
          setIsSpacePan(true);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spacePressedRef.current = false;
        setIsSpacePan(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [open, isConfirming, onCancel]);

  // Measure scroll viewport so canvas CSS size always preserves exact image aspect ratio (zero offset!)
  React.useEffect(() => {
    if (!open) return;
    const el = viewportRef.current;
    if (!el) return;

    const measure = () => {
      const style = window.getComputedStyle(el);
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      const w = Math.max(160, el.clientWidth - padX);
      const h = Math.max(160, el.clientHeight - padY);
      setViewportBox({ width: w, height: h });
    };

    measure();
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

  React.useEffect(() => {
    if (open) {
      renderCanvas(showOriginal);
    }
  }, [open, showOriginal, renderCanvas]);

  const paintBrushDot = (cx: number, cy: number) => {
    const stroke = strokeMaskRef.current;
    const { width, height } = dimsRef.current;
    if (!stroke || width <= 0 || height <= 0) return;

    if (brushSize <= 1) {
      const px = Math.max(0, Math.min(width - 1, Math.floor(cx)));
      const py = Math.max(0, Math.min(height - 1, Math.floor(cy)));
      stroke[py * width + px] = 255;
      return;
    }

    const radius = computeBrushRadiusPx(brushSize, width, height);
    const r2 = radius * radius;
    const centerX = Math.floor(cx) + 0.5;
    const centerY = Math.floor(cy) + 0.5;
    const y0 = Math.max(0, Math.floor(centerY - radius));
    const y1 = Math.min(height - 1, Math.ceil(centerY + radius));
    const x0 = Math.max(0, Math.floor(centerX - radius));
    const x1 = Math.min(width - 1, Math.ceil(centerX + radius));

    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - centerY;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - centerX;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const distNorm = Math.sqrt(d2) / radius;
        const strength = distNorm <= 0.72 ? 1 : (1 - distNorm) / 0.28;
        const val = Math.round(strength * 255);
        const idx = y * width + x;
        if (val > (stroke[idx] ?? 0)) {
          stroke[idx] = val;
        }
      }
    }
  };

  // Keep latest zoom in a ref so native non-passive wheel listeners never read stale closures
  const zoomRef = React.useRef(zoom);
  React.useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  const applyZoom = React.useCallback(
    (targetZoom: number, anchorClientX?: number, anchorClientY?: number) => {
      const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(targetZoom.toFixed(2))));
      const vp = viewportRef.current;
      const canvas = canvasRef.current;
      const currentZoom = zoomRef.current;
      if (!vp || !canvas || clampedZoom === currentZoom) {
        zoomRef.current = clampedZoom;
        setZoom(clampedZoom);
        return;
      }

      const vpRect = vp.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const anchorX = anchorClientX ?? vpRect.left + vpRect.width / 2;
      const anchorY = anchorClientY ?? vpRect.top + vpRect.height / 2;
      const ratioX =
        canvasRect.width > 0
          ? Math.max(0, Math.min(1, (anchorX - canvasRect.left) / canvasRect.width))
          : 0.5;
      const ratioY =
        canvasRect.height > 0
          ? Math.max(0, Math.min(1, (anchorY - canvasRect.top) / canvasRect.height))
          : 0.5;
      const anchorInVpX = anchorX - vpRect.left;
      const anchorInVpY = anchorY - vpRect.top;

      zoomRef.current = clampedZoom;
      setZoom(clampedZoom);
      requestAnimationFrame(() => {
        const vpNow = viewportRef.current;
        const canvasNow = canvasRef.current;
        if (!vpNow || !canvasNow) return;
        const targetCanvasW = canvasNow.clientWidth;
        const targetCanvasH = canvasNow.clientHeight;
        const padLeft = Math.max(0, (vpNow.clientWidth - targetCanvasW) / 2);
        const padTop = Math.max(0, (vpNow.clientHeight - targetCanvasH) / 2);
        vpNow.scrollLeft = Math.max(0, padLeft + ratioX * targetCanvasW - anchorInVpX);
        vpNow.scrollTop = Math.max(0, padTop + ratioY * targetCanvasH - anchorInVpY);
      });
    },
    []
  );

  // Lock background page scroll + intercept non-passive wheel & trackpad pinch inside modal
  // so browser page NEVER zooms or scrolls while user works inside the Refiner panel
  React.useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const rootEl = modalRootRef.current;
    const vpEl = viewportRef.current;

    const onModalWheel = (e: WheelEvent) => {
      if (e.ctrlKey || (vpEl && e.target instanceof Node && vpEl.contains(e.target))) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (vpEl && e.target instanceof Node && vpEl.contains(e.target)) {
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : 0;
        if (Math.abs(delta) >= 0.5) {
          const stepMagnitude = Math.min(
            0.45,
            Math.max(0.05, Math.abs(delta) * (e.ctrlKey ? 0.015 : 0.0025))
          );
          const factor = delta < 0 ? 1 + stepMagnitude : 1 / (1 + stepMagnitude);
          applyZoom(zoomRef.current * factor, e.clientX, e.clientY);
        }
      }
    };

    const onGesturePrevent = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };

    rootEl?.addEventListener("wheel", onModalWheel, { passive: false });
    rootEl?.addEventListener("gesturestart", onGesturePrevent, { passive: false } as AddEventListenerOptions);
    rootEl?.addEventListener("gesturechange", onGesturePrevent, { passive: false } as AddEventListenerOptions);

    return () => {
      document.body.style.overflow = prevOverflow;
      rootEl?.removeEventListener("wheel", onModalWheel);
      rootEl?.removeEventListener("gesturestart", onGesturePrevent);
      rootEl?.removeEventListener("gesturechange", onGesturePrevent);
    };
  }, [open, applyZoom]);

  const stepZoom = React.useCallback(
    (direction: 1 | -1) => {
      if (direction > 0) {
        const next = ZOOM_STEPS.find((z) => z > zoom + 0.05) ?? MAX_ZOOM;
        applyZoom(next);
      } else {
        const next = [...ZOOM_STEPS].reverse().find((z) => z < zoom - 0.05) ?? MIN_ZOOM;
        applyZoom(next);
      }
    },
    [zoom, applyZoom]
  );

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const { width, height } = dimsRef.current;
    if (!canvas || width <= 0 || height <= 0) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    // Account accurately for both exact-aspect canvases and any residual object-contain letterboxing
    const imgAspect = width / height;
    const rectAspect = rect.width / rect.height;
    let contentWidth = rect.width;
    let contentHeight = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (Math.abs(imgAspect - rectAspect) > 0.005) {
      if (imgAspect > rectAspect) {
        contentWidth = rect.width;
        contentHeight = rect.width / imgAspect;
        offsetY = (rect.height - contentHeight) / 2;
      } else {
        contentHeight = rect.height;
        contentWidth = rect.height * imgAspect;
        offsetX = (rect.width - contentWidth) / 2;
      }
    }

    const localX = e.clientX - rect.left - offsetX;
    const localY = e.clientY - rect.top - offsetY;
    return {
      x: Math.max(0, Math.min(width - 1, (localX / contentWidth) * width)),
      y: Math.max(0, Math.min(height - 1, (localY / contentHeight) * height)),
      cursorX: e.clientX - rect.left,
      cursorY: e.clientY - rect.top,
    };
  };

  const runAutoRefinePass = React.useCallback(
    (strokeMask?: Uint8Array, analyzeBeforeRemove = true) => {
      const working = workingRgbaRef.current;
      const { width, height } = dimsRef.current;
      if (!working || width <= 0 || height <= 0) return;

      const nextPass = passRef.current;
      const result = refineCutoutWithBrushAndAutoScan(working, width, height, {
        brushRemoveMask: strokeMask,
        analyzeBeforeRemove,
        backdropHint,
        passLevel: nextPass,
      });

      workingRgbaRef.current = result.rgba;
      passRef.current = nextPass + 1;
      pushSnapshot(result.rgba, passRef.current);
      setShowOriginal(false);
      renderCanvas(false);

      const parts: string[] = [];
      if (result.brushedRemovedPixels > 0) {
        parts.push(
          analyzeBeforeRemove
            ? `${result.brushedRemovedPixels} analyzed bg px removed`
            : `${result.brushedRemovedPixels} brushed px erased`
        );
      }
      if (result.protectedObjectPixels > 0) {
        parts.push(`${result.protectedObjectPixels} object px protected`);
      }
      if (result.autoRefinedPixels > 0) {
        parts.push(`${result.autoRefinedPixels} extra pocket/fringe px auto-refined`);
      }
      setStatusMessage(
        parts.length > 0
          ? `Result updated: ${parts.join(" · ")}.`
          : "No additional trapped pockets or fringes detected; edges clean."
      );
    },
    [backdropHint, pushSnapshot, renderCanvas]
  );

  const clearPendingHold = React.useCallback(() => {
    if (pendingHoldRef.current) {
      window.clearTimeout(pendingHoldRef.current.timerId);
      pendingHoldRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => clearPendingHold();
  }, [clearPendingHold]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    // Two-finger pinch-zoom / pan on touchscreens stays strictly inside canvas container
    if (activePointersRef.current.size === 2 && viewportRef.current) {
      clearPendingHold();
      isDrawingRef.current = false;
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1]!.clientX - pts[0]!.clientX, pts[1]!.clientY - pts[0]!.clientY);
      const midX = (pts[0]!.clientX + pts[1]!.clientX) / 2;
      const midY = (pts[0]!.clientY + pts[1]!.clientY) / 2;
      pinchStartRef.current = { dist: Math.max(10, dist), zoom: zoomRef.current };
      isPanningRef.current = true;
      setIsHoldPanning(true);
      panStartRef.current = {
        x: midX,
        y: midY,
        left: viewportRef.current.scrollLeft,
        top: viewportRef.current.scrollTop,
      };
      return;
    }

    const pt = getCanvasPoint(e);
    if (pt) {
      setCursorOverlay({ visible: true, xPx: pt.cursorX, yPx: pt.cursorY });
    }
    if (
      (brushTool === "pan" || isSpacePan || e.button === 1 || e.button === 2) &&
      viewportRef.current
    ) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      isPanningRef.current = true;
      setIsHoldPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        left: viewportRef.current.scrollLeft,
        top: viewportRef.current.scrollTop,
      };
      return;
    }

    if (showOriginal || isConfirming || !pt) return;
    const { width, height } = dimsRef.current;
    if (!strokeMaskRef.current || strokeMaskRef.current.length !== width * height) {
      strokeMaskRef.current = new Uint8Array(width * height);
    } else {
      strokeMaskRef.current.fill(0);
    }
    e.currentTarget.setPointerCapture(e.pointerId);

    // When zoomed in, pressing & holding (~230ms stationary) switches into Move/Pan mode,
    // while immediate touch/click & move paints cleanly with the brush right away!
    if (zoomRef.current > 1.01) {
      clearPendingHold();
      const startX = e.clientX;
      const startY = e.clientY;
      const timerId = window.setTimeout(() => {
        if (!pendingHoldRef.current || !viewportRef.current) return;
        pendingHoldRef.current = null;
        isDrawingRef.current = false;
        isPanningRef.current = true;
        setIsHoldPanning(true);
        panStartRef.current = {
          x: startX,
          y: startY,
          left: viewportRef.current.scrollLeft,
          top: viewportRef.current.scrollTop,
        };
        setStatusMessage("Dragging zoomed image — release to resume brush.");
      }, 230);
      pendingHoldRef.current = {
        pointerId: e.pointerId,
        clientX: e.clientX,
        clientY: e.clientY,
        canvasPt: pt,
        timerId,
      };
      return;
    }

    isDrawingRef.current = true;
    lastPtRef.current = { x: pt.x, y: pt.y };
    paintBrushDot(pt.x, pt.y);
    renderCanvas(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    }

    // Two-finger pinch zoom + pan
    if (activePointersRef.current.size === 2 && pinchStartRef.current && viewportRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1]!.clientX - pts[0]!.clientX, pts[1]!.clientY - pts[0]!.clientY);
      const midX = (pts[0]!.clientX + pts[1]!.clientX) / 2;
      const midY = (pts[0]!.clientY + pts[1]!.clientY) / 2;
      const nextZoom = pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist);
      applyZoom(nextZoom, midX, midY);
      if (panStartRef.current) {
        viewportRef.current.scrollLeft = panStartRef.current.left - (midX - panStartRef.current.x);
        viewportRef.current.scrollTop = panStartRef.current.top - (midY - panStartRef.current.y);
      }
      return;
    }

    if (isPanningRef.current && panStartRef.current && viewportRef.current) {
      viewportRef.current.scrollLeft =
        panStartRef.current.left - (e.clientX - panStartRef.current.x);
      viewportRef.current.scrollTop =
        panStartRef.current.top - (e.clientY - panStartRef.current.y);
      return;
    }

    const pt = getCanvasPoint(e);
    if (!pt) return;
    setCursorOverlay({ visible: true, xPx: pt.cursorX, yPx: pt.cursorY });

    // Immediate movement cancels hold-to-pan and enters single-touch/move brush cleanly
    if (pendingHoldRef.current && pendingHoldRef.current.pointerId === e.pointerId) {
      const moved = Math.hypot(
        e.clientX - pendingHoldRef.current.clientX,
        e.clientY - pendingHoldRef.current.clientY
      );
      if (moved >= 5) {
        const initialPt = pendingHoldRef.current.canvasPt;
        clearPendingHold();
        isDrawingRef.current = true;
        lastPtRef.current = { x: initialPt.x, y: initialPt.y };
        paintBrushDot(initialPt.x, initialPt.y);
      } else {
        return;
      }
    }

    if (!isDrawingRef.current) return;
    const prev = lastPtRef.current ?? { x: pt.x, y: pt.y };
    const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
    const steps = Math.max(1, Math.ceil(dist * 2));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      paintBrushDot(prev.x + (pt.x - prev.x) * t, prev.y + (pt.y - prev.y) * t);
    }
    lastPtRef.current = { x: pt.x, y: pt.y };
    renderCanvas(false);
  };

  const commitStroke = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (e) {
      activePointersRef.current.delete(e.pointerId);
    } else {
      activePointersRef.current.clear();
    }
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    // Quick click/tap while zoomed (released before hold threshold) applies exact dot removal!
    if (pendingHoldRef.current) {
      const dot = pendingHoldRef.current.canvasPt;
      clearPendingHold();
      isDrawingRef.current = true;
      paintBrushDot(dot.x, dot.y);
    }

    if (isPanningRef.current) {
      isPanningRef.current = false;
      setIsHoldPanning(false);
      panStartRef.current = null;
      return;
    }
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPtRef.current = null;

    const stroke = strokeMaskRef.current;
    const working = workingRgbaRef.current;
    const initial = initialRgbaRef.current;
    const { width, height } = dimsRef.current;
    if (!stroke || !working || !initial) return;

    if (brushTool === "remove") {
      runAutoRefinePass(stroke, true);
    } else if (brushTool === "erase") {
      runAutoRefinePass(stroke, false);
    } else if (brushTool === "restore") {
      const originalSource = originalSourceRgbaRef.current;
      if (originalSource) {
        const result = smartRestoreFromOriginalWithBrush(working, width, height, {
          originalRgba: originalSource,
          restoreBrushMask: stroke,
          backdropHint,
        });
        workingRgbaRef.current = result.rgba;
        pushSnapshot(result.rgba, passRef.current);
        renderCanvas(false);
        const recoveredParts: string[] = [];
        if (result.brushedRestoredPixels > 0) {
          recoveredParts.push(`${result.brushedRestoredPixels} brushed px restored`);
        }
        if (result.smartExpandedPixels > 0) {
          recoveredParts.push(`${result.smartExpandedPixels} adjacent detail px recovered`);
        }
        setStatusMessage(
          recoveredParts.length > 0
            ? `Smart Restore: ${recoveredParts.join(" + ")}.`
            : "Selected pixels were already intact or belonged to exterior backdrop."
        );
      } else {
        const n = width * height;
        const restored = new Uint8ClampedArray(working);
        let touched = 0;
        for (let i = 0, p = 0; i < n; i++, p += 4) {
          const s = (stroke[i] ?? 0) / 255;
          if (s > 0.05) {
            touched++;
            restored[p] = Math.round((restored[p] ?? 0) * (1 - s) + (initial[p] ?? 0) * s);
            restored[p + 1] = Math.round(
              (restored[p + 1] ?? 0) * (1 - s) + (initial[p + 1] ?? 0) * s
            );
            restored[p + 2] = Math.round(
              (restored[p + 2] ?? 0) * (1 - s) + (initial[p + 2] ?? 0) * s
            );
            restored[p + 3] = Math.round(
              (restored[p + 3] ?? 0) * (1 - s) + (initial[p + 3] ?? 0) * s
            );
          }
        }
        workingRgbaRef.current = restored;
        pushSnapshot(restored, passRef.current);
        renderCanvas(false);
        setStatusMessage(
          touched > 0 ? `Restored ${touched} pixels from pre-refine output.` : statusMessage
        );
      }
    }

    stroke.fill(0);
  };

  const handleUndo = () => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const frame = historyRef.current[historyIdxRef.current]!;
    workingRgbaRef.current = new Uint8ClampedArray(frame.rgba);
    passRef.current = frame.pass;
    setShowOriginal(false);
    syncHistoryFlags();
    renderCanvas(false);
  };

  const handleRedo = () => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const frame = historyRef.current[historyIdxRef.current]!;
    workingRgbaRef.current = new Uint8ClampedArray(frame.rgba);
    passRef.current = frame.pass;
    setShowOriginal(false);
    syncHistoryFlags();
    renderCanvas(false);
  };

  const handleReset = () => {
    if (!initialRgbaRef.current) return;
    workingRgbaRef.current = new Uint8ClampedArray(initialRgbaRef.current);
    passRef.current = 1;
    pushSnapshot(workingRgbaRef.current, 1);
    setShowOriginal(false);
    renderCanvas(false);
    setStatusMessage("Reset back to pre-refine edited output.");
  };

  const handleConfirmClick = async () => {
    const working = workingRgbaRef.current;
    const { width, height } = dimsRef.current;
    if (!working || width <= 0 || height <= 0) return;

    setIsConfirming(true);
    try {
      const n = width * height;
      const alphaMask = new Uint8Array(n);
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        alphaMask[i] = working[p + 3] ?? 0;
      }
      const imageData = new ImageData(new Uint8ClampedArray(working), width, height);
      const encoded = await encodeImageDataToFormat(imageData, {
        format: outputFormat,
        quality,
        lossless,
        backgroundHex,
      });
      await onConfirm(encoded.blob, alphaMask);
    } finally {
      setIsConfirming(false);
    }
  };

  if (!open) return null;

  const baseFitScale = Math.min(
    viewportBox.width / Math.max(1, dims.width),
    viewportBox.height / Math.max(1, dims.height)
  );
  const displayScale = Math.max(0.1, baseFitScale * zoom);
  const displayWidth = Math.max(1, Math.round(dims.width * displayScale));
  const displayHeight = Math.max(1, Math.round(dims.height * displayScale));
  const brushRadiusCanvasPx = computeBrushRadiusPx(brushSize, dims.width, dims.height);
  const brushRingDiameterPx = Math.max(
    4,
    Math.round(brushRadiusCanvasPx * 2 * displayScale)
  );

  return (
    <div
      ref={modalRootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Refine cutout and remove unwanted areas"
      className="fixed inset-0 z-50 flex touch-none overscroll-contain items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        {/* Top Bar with Title & Top-Right Cross (X) Button */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground sm:text-base">
                Refine Cutout Result
              </h2>
              <Badge variant="neutral" className="max-w-[240px] truncate font-mono text-[11px]">
                {title}
              </Badge>
              <Badge variant="neutral" className="font-mono text-[10px] tabular-nums">
                {dims.width}×{dims.height} px
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Drag to brush &amp; auto-clean matching pockets · Scroll/pinch to zoom image (to 24x) · Press &amp; hold when zoomed to drag image.
            </p>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={isConfirming}
            aria-label="Close refine modal"
            title="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-elevated text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-foreground cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Brush & Pixel-Zoom Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-surface-elevated/60 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={brushTool === "remove" ? "default" : "outline"}
              onClick={() => setBrushTool("remove")}
              title="Analyzes background vs connected object parts before removing so accidental overlaps never erase the object"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Smart BG Brush</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={brushTool === "erase" ? "default" : "outline"}
              onClick={() => setBrushTool("erase")}
              title="Direct raw pixel eraser without object-surface protection"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Direct Erase</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={brushTool === "restore" ? "default" : "outline"}
              onClick={() => setBrushTool("restore")}
              title="Brush roughly over a missing object part to dynamically recover it and tiny missed adjacent details from the original image"
            >
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Smart Restore</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={brushTool === "pan" ? "default" : "outline"}
              onClick={() => setBrushTool("pan")}
              title="Pan around zoomed pixels (or hold Space while dragging)"
            >
              <Hand className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pan</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => runAutoRefinePass(undefined)}
              disabled={isConfirming}
              title="Automatically scan for remaining trapped background pockets & colored border fringes"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Auto-Refine Rest</span>
            </Button>
          </div>

          <div className="flex min-w-[175px] items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Brush</span>
            <Slider
              aria-label="Refine brush size"
              min={1}
              max={64}
              value={brushSize}
              onValueChange={setBrushSize}
            />
            <span className="w-12 text-right font-mono text-xs tabular-nums text-foreground">
              {brushSize === 1 ? "1px" : `${brushSize}px`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant={showOriginal ? "default" : "outline"}
              onClick={() => setShowOriginal((v) => !v)}
              title="Toggle pre-refine output vs refined result"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showOriginal ? "Viewing Before" : "Compare"}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => stepZoom(-1)}
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom out"
              title="Zoom out (or scroll wheel down)"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <button
              type="button"
              onClick={() => applyZoom(zoom >= MAX_ZOOM ? 1 : zoom * 2)}
              title="Click to cycle zoom (scroll wheel also zooms at cursor up to 24x pixel view)"
              className="min-w-11 rounded border border-border bg-surface px-1.5 py-1 text-center font-mono text-xs tabular-nums text-foreground hover:border-primary/50 cursor-pointer"
            >
              {zoom % 1 === 0 ? `${zoom}x` : `${zoom.toFixed(1)}x`}
            </button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => stepZoom(1)}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in"
              title="Zoom in up to 24x pixel level (or scroll wheel up)"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleUndo}
              disabled={!canUndo || isConfirming}
              aria-label="Undo refine stroke"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRedo}
              disabled={!canRedo || isConfirming}
              aria-label="Redo refine stroke"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleReset}
              disabled={isConfirming}
              aria-label="Reset refine edits"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Scrollable & Wheel-Zoomable Checkerboard Interactive Canvas */}
        <div
          ref={viewportRef}
          className="flex min-h-[300px] flex-1 touch-none overscroll-contain overflow-auto bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] bg-[length:16px_16px] p-4"
        >
          <div
            className="relative m-auto shrink-0"
            style={{ width: `${displayWidth}px`, height: `${displayHeight}px` }}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={(e) => commitStroke(e)}
              onPointerCancel={(e) => commitStroke(e)}
              onContextMenu={(e) => e.preventDefault()}
              onPointerLeave={() => {
                setCursorOverlay((prev) => ({ ...prev, visible: false }));
              }}
              style={{
                width: `${displayWidth}px`,
                height: `${displayHeight}px`,
                imageRendering: displayScale >= 1.5 ? "pixelated" : "auto",
              }}
              className={`block touch-none rounded border border-white/15 shadow-inner ${
                brushTool === "pan" || isSpacePan || isHoldPanning
                  ? "cursor-grab active:cursor-grabbing"
                  : "cursor-crosshair"
              }`}
            />
            {cursorOverlay.visible &&
            !showOriginal &&
            brushTool !== "pan" &&
            !isSpacePan &&
            !isHoldPanning ? (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full border-2 ${
                  brushTool === "restore"
                    ? "border-emerald-400 bg-emerald-500/20"
                    : brushTool === "erase"
                      ? "border-rose-400 bg-rose-500/20"
                      : "border-amber-400 bg-amber-500/20"
                }`}
                style={{
                  left: `${cursorOverlay.xPx}px`,
                  top: `${cursorOverlay.yPx}px`,
                  width: `${brushRingDiameterPx}px`,
                  height: `${brushRingDiameterPx}px`,
                }}
              >
                <span className="h-1 w-1 rounded-full bg-white shadow-xs" />
              </div>
            ) : null}
          </div>
        </div>

        {/* Footer with Status + Explicit Cancel & Confirm Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface px-4 py-3">
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {statusMessage}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onCancel}
              disabled={isConfirming}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                void handleConfirmClick();
              }}
              disabled={isConfirming}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isConfirming ? "Confirming..." : "Confirm"}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
