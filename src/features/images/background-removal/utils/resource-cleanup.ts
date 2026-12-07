export interface DisposableResource {
  dispose?: () => void | Promise<void>;
  close?: () => void;
}

/**
 * Safely closes or disposes temporary media/GPU resources without throwing
 * during cleanup or cancellation unwinds.
 */
export async function safeDispose(resource: DisposableResource | null | undefined): Promise<void> {
  if (!resource) return;
  try {
    if (typeof resource.close === "function") {
      resource.close();
    }
    if (typeof resource.dispose === "function") {
      await resource.dispose();
    }
  } catch {
    // Intentionally ignore cleanup errors during unwind
  }
}

/**
 * Tracks temporary Object URLs created during preview or mask inspection
 * so they can be revoked deterministically on replacement or unmount.
 */
export class ScopedUrlTracker {
  private readonly urls = new Set<string>();

  create(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    this.urls.add(url);
    return url;
  }

  revoke(url: string | undefined): void {
    if (!url) return;
    if (this.urls.delete(url)) {
      URL.revokeObjectURL(url);
    }
  }

  revokeAll(): void {
    for (const url of this.urls) {
      URL.revokeObjectURL(url);
    }
    this.urls.clear();
  }
}
