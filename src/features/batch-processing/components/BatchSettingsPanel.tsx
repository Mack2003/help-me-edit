"use client";

import { FileAudio, FileImage, FileVideo, Layers } from "lucide-react";
import type { AudioTargetFormat } from "@/features/audio/types";
import type { BatchProfileConfig } from "@/features/batch-processing/types";
import type { ImageTargetFormat } from "@/features/images/types";
import type {
  VideoQualityPreset,
  VideoResolutionPreset,
  VideoTargetFormat,
} from "@/features/videos/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";

export interface BatchSettingsPanelProps {
  profile: BatchProfileConfig;
  counts: { image: number; audio: number; video: number; total: number };
  hasActiveJobs: boolean;
  onUpdateImage: (patch: Partial<BatchProfileConfig["image"]>) => void;
  onUpdateAudio: (patch: Partial<BatchProfileConfig["audio"]>) => void;
  onUpdateVideo: (patch: Partial<BatchProfileConfig["video"]>) => void;
  onProcess: () => void;
}

export function BatchSettingsPanel({
  profile,
  counts,
  hasActiveJobs,
  onUpdateImage,
  onUpdateAudio,
  onUpdateVideo,
  onProcess,
}: BatchSettingsPanelProps) {
  const showAll = counts.total === 0;

  return (
    <Card className="sticky top-20">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Domain Batch Rules</span>
        </CardTitle>
        <CardDescription>
          Each queued file routes automatically to its bounded on-device engine
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Image Batch Settings */}
        {showAll || counts.image > 0 ? (
          <div className="space-y-3 rounded-xl border border-border bg-surface-elevated/60 p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <FileImage className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Images
              </span>
              <Badge variant="neutral" className="font-mono tabular-nums">
                {counts.image} queued
              </Badge>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="batch-img-format">Target Format</Label>
              <Select
                id="batch-img-format"
                value={profile.image.targetFormat}
                onChange={(e) =>
                  onUpdateImage({ targetFormat: e.target.value as ImageTargetFormat })
                }
              >
                <option value="webp">WebP (Recommended)</option>
                <option value="avif">AVIF</option>
                <option value="png">PNG (Lossless)</option>
                <option value="jpeg">JPEG</option>
              </Select>
            </div>

            {profile.image.targetFormat !== "png" ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="batch-img-quality">Quality</Label>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    {profile.image.quality}%
                  </span>
                </div>
                <Slider
                  id="batch-img-quality"
                  min={20}
                  max={100}
                  value={profile.image.quality}
                  onValueChange={(val) => onUpdateImage({ quality: val })}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Audio Batch Settings */}
        {showAll || counts.audio > 0 ? (
          <div className="space-y-3 rounded-xl border border-border bg-surface-elevated/60 p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <FileAudio className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Audio
              </span>
              <Badge variant="neutral" className="font-mono tabular-nums">
                {counts.audio} queued
              </Badge>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="batch-audio-format">Target Format</Label>
              <Select
                id="batch-audio-format"
                value={profile.audio.targetFormat}
                onChange={(e) =>
                  onUpdateAudio({ targetFormat: e.target.value as AudioTargetFormat })
                }
              >
                <option value="opus">Opus (.opus)</option>
                <option value="mp3">MP3 (.mp3)</option>
                <option value="wav">WAV (.wav)</option>
                <option value="flac">FLAC (.flac)</option>
                <option value="aac">AAC (.m4a)</option>
                <option value="ogg">OGG (.ogg)</option>
              </Select>
            </div>

            {profile.audio.targetFormat !== "wav" && profile.audio.targetFormat !== "flac" ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="batch-audio-bitrate">Bitrate</Label>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    {profile.audio.bitrateKbps} kbps
                  </span>
                </div>
                <Slider
                  id="batch-audio-bitrate"
                  min={64}
                  max={320}
                  step={16}
                  value={profile.audio.bitrateKbps}
                  onValueChange={(val) => onUpdateAudio({ bitrateKbps: val })}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Video Batch Settings */}
        {showAll || counts.video > 0 ? (
          <div className="space-y-3 rounded-xl border border-border bg-surface-elevated/60 p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <FileVideo className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Video
              </span>
              <Badge variant="neutral" className="font-mono tabular-nums">
                {counts.video} queued
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="batch-video-format">Format</Label>
                <Select
                  id="batch-video-format"
                  value={profile.video.targetFormat}
                  onChange={(e) =>
                    onUpdateVideo({ targetFormat: e.target.value as VideoTargetFormat })
                  }
                >
                  <option value="mp4">MP4</option>
                  <option value="webm">WebM</option>
                  <option value="mkv">MKV</option>
                  <option value="mov">MOV</option>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="batch-video-res">Resolution</Label>
                <Select
                  id="batch-video-res"
                  value={profile.video.resolutionPreset}
                  onChange={(e) =>
                    onUpdateVideo({
                      resolutionPreset: e.target.value as VideoResolutionPreset,
                    })
                  }
                >
                  <option value="original">Original</option>
                  <option value="1080p">1080p</option>
                  <option value="720p">720p</option>
                  <option value="480p">480p</option>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="batch-video-quality">Quality</Label>
              <Select
                id="batch-video-quality"
                value={profile.video.qualityPreset}
                onChange={(e) =>
                  onUpdateVideo({
                    qualityPreset: e.target.value as VideoQualityPreset,
                  })
                }
              >
                <option value="compact">Compact</option>
                <option value="balanced">Balanced</option>
                <option value="high">High</option>
              </Select>
            </div>
          </div>
        ) : null}

        <Button
          size="lg"
          className="w-full"
          disabled={counts.total === 0 || hasActiveJobs}
          onClick={onProcess}
        >
          {hasActiveJobs
            ? "Processing Batch..."
            : `Run Batch (${counts.total} ${counts.total === 1 ? "File" : "Files"})`}
        </Button>
      </CardContent>
    </Card>
  );
}
