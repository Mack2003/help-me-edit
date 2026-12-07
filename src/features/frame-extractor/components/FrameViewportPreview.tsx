"use client";

import {
  VideoCropPreview,
  type VideoCropPreviewProps,
} from "@/components/media/VideoCropPreview";

export type FrameViewportPreviewProps = VideoCropPreviewProps;

export function FrameViewportPreview(props: FrameViewportPreviewProps) {
  return <VideoCropPreview {...props} />;
}
