"use client";

import { AudioLines, Scissors, SlidersHorizontal } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { AudioEditSections } from "@/features/audio/components/AudioEditSections";
import {
  isLosslessAudioFormat,
  validateCutMiddleRange,
  validateTrimRange,
} from "@/features/audio/services/ffmpegArgs";
import type {
  AudioChannelMode,
  AudioPreset,
  AudioSampleRate,
} from "@/features/audio/types";
import {
  hasActiveAudioEdits,
  type AudioEditPipelineConfig,
  type AudioFxPresetId,
} from "@/lib/audio/audioEffects";
import {
  assessAudioStreamCopy,
  type VideoAudioProbeResult,
} from "@/lib/audio/audioExtractor";
import type {
  ExtractedAudioFormatChoice,
  VideoAudioExtractionOptions,
} from "../types";

export interface VideoAudioSettingsPanelProps {
  options: VideoAudioExtractionOptions;
  selectedProbe?: VideoAudioProbeResult;
  selectedDurationSec?: number;
  fileCount: number;
  hasActiveJobs: boolean;
  onUpdate: (patch: Partial<VideoAudioExtractionOptions>) => void;
  onApplyPreset: (preset: AudioPreset) => void;
  onApplyFxPreset: (fxPreset: AudioFxPresetId) => void;
  onUpdateEdit: (patch: Partial<AudioEditPipelineConfig>) => void;
  onResetEdits: () => void;
  onProcess: () => void;
}

export function VideoAudioSettingsPanel({
  options,
  selectedProbe,
  selectedDurationSec,
  fileCount,
  hasActiveJobs,
  onUpdate,
  onApplyPreset,
  onApplyFxPreset,
  onUpdateEdit,
  onResetEdits,
  onProcess,
}: VideoAudioSettingsPanelProps) {
  const tracks = selectedProbe?.tracks ?? [];
  const activeTrack =
    tracks[Math.max(0, Math.min(tracks.length - 1, options.selectedTrackIndex))];
  const editsActive = hasActiveAudioEdits(options.edit);

  const copyAssessment = assessAudioStreamCopy(
    activeTrack?.codec ?? null,
    options.requestedFormat,
    editsActive || options.trimEnabled
  );

  const lossless = isLosslessAudioFormat(copyAssessment.resolvedFormat);
  const trimCheck = options.trimEnabled
    ? validateTrimRange(options.trimStartSec, options.trimEndSec, selectedDurationSec)
    : { valid: true };
  const cutCheck = options.edit.cutMiddleEnabled
    ? validateCutMiddleRange(
        options.edit.cutMiddleStartSec,
        options.edit.cutMiddleEndSec,
        options.trimEnabled,
        options.trimStartSec,
        options.trimEndSec,
        selectedDurationSec
      )
    : { valid: true };

  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Audio Extraction Studio</span>
        </CardTitle>
        <CardDescription>
          Pairs Mediabunny Track Probe + Audio Editor + FFmpeg.wasm
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Detected Stream Copy / Transcode Info */}
        {selectedProbe ? (
          <Alert variant={selectedProbe.hasAudio ? "info" : "warning"} className="text-xs">
            <span>
              {selectedProbe.hasAudio ? copyAssessment.reason : "Selected video has no audio track."}
            </span>
          </Alert>
        ) : (
          <Alert variant="info" className="text-xs">
            <span>
              Upload MP4, WebM, MKV, or MOV videos to extract untouched tracks or apply full audio edits.
            </span>
          </Alert>
        )}

        {/* Audio Track Selector if video contains multiple audio streams */}
        {tracks.length > 0 ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="video-audio-track" className="flex items-center gap-1.5">
                <AudioLines className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>Source Audio Track</span>
              </Label>
              {copyAssessment.canCopy ? (
                <Badge variant="success" className="text-[10px]">
                  Direct Copy
                </Badge>
              ) : null}
            </div>
            <Select
              id="video-audio-track"
              value={String(options.selectedTrackIndex)}
              onChange={(e) =>
                onUpdate({ selectedTrackIndex: Math.max(0, Number(e.target.value) || 0) })
              }
            >
              {tracks.map((t) => (
                <option key={t.id} value={t.index}>
                  Track #{t.index + 1} — {(t.codec ?? "audio").toUpperCase()}
                  {t.sampleRate ? ` • ${(t.sampleRate / 1000).toFixed(1)} kHz` : ""}
                  {t.numberOfChannels ? ` • ${t.numberOfChannels}ch` : ""}
                  {t.languageCode ? ` (${t.languageCode})` : ""}
                </option>
              ))}
            </Select>
          </div>
        ) : null}

        {/* Extracted Format */}
        <div className="space-y-1.5">
          <Label htmlFor="extract-audio-format">Extracted Audio Format</Label>
          <Select
            id="extract-audio-format"
            value={options.requestedFormat}
            onChange={(e) =>
              onUpdate({ requestedFormat: e.target.value as ExtractedAudioFormatChoice })
            }
          >
            <option value="original">Original Track (Lossless Copy when unedited)</option>
            <option value="mp3">MP3 (.mp3 • Universal LAME)</option>
            <option value="opus">Opus (.opus • Small &amp; crisp)</option>
            <option value="aac">AAC (.m4a • Apple &amp; Web)</option>
            <option value="wav">WAV (.wav • Uncompressed PCM)</option>
            <option value="flac">FLAC (.flac • Lossless compressed)</option>
            <option value="ogg">OGG Vorbis (.ogg)</option>
          </Select>
        </div>

        {/* Bitrate Presets when encoding lossy */}
        {!copyAssessment.canCopy && !lossless ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Quality Preset</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "balanced", label: "Balanced (128k)" },
                    { id: "compact", label: "Compact (80k)" },
                    { id: "high-fidelity", label: "High (256k)" },
                    { id: "lossless", label: "FLAC Lossless" },
                  ] as Array<{ id: AudioPreset; label: string }>
                ).map((preset) => (
                  <Button
                    key={preset.id}
                    size="sm"
                    variant={options.preset === preset.id ? "default" : "outline"}
                    onClick={() => onApplyPreset(preset.id)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="extract-bitrate">Bitrate</Label>
                <span className="font-mono text-xs text-muted-foreground">
                  {options.bitrateKbps} kbps
                </span>
              </div>
              <Slider
                id="extract-bitrate"
                min={64}
                max={320}
                step={16}
                value={options.bitrateKbps}
                onValueChange={(val) => onUpdate({ bitrateKbps: val })}
              />
            </div>
          </div>
        ) : null}

        {!copyAssessment.canCopy ? (
          <div className="grid grid-cols-2 gap-2.5 border-t border-border pt-3">
            <div className="space-y-1.5">
              <Label htmlFor="extract-sample-rate">Sample Rate</Label>
              <Select
                id="extract-sample-rate"
                value={String(options.sampleRate)}
                onChange={(e) => {
                  const raw = e.target.value;
                  onUpdate({
                    sampleRate: raw === "original" ? "original" : (Number(raw) as AudioSampleRate),
                  });
                }}
              >
                <option value="original">Original</option>
                <option value="48000">48.0 kHz</option>
                <option value="44100">44.1 kHz</option>
                <option value="16000">16.0 kHz (Voice)</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="extract-channels">Channels</Label>
              <Select
                id="extract-channels"
                value={options.channels}
                onChange={(e) => onUpdate({ channels: e.target.value as AudioChannelMode })}
              >
                <option value="original">Original</option>
                <option value="stereo">Stereo (2ch)</option>
                <option value="mono">Mono (1ch)</option>
              </Select>
            </div>
          </div>
        ) : null}

        {/* Optional Trim Range */}
        <div className="space-y-2.5 border-t border-border pt-3">
          <div className="flex items-center justify-between">
            <Label htmlFor="extract-trim-toggle" className="flex items-center gap-1.5">
              <Scissors className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Trim Extracted Clip</span>
            </Label>
            <Switch
              id="extract-trim-toggle"
              checked={options.trimEnabled}
              onCheckedChange={(checked) =>
                onUpdate({
                  trimEnabled: checked,
                  trimEndSec:
                    checked && options.trimEndSec === undefined && selectedDurationSec
                      ? Number(selectedDurationSec.toFixed(1))
                      : options.trimEndSec,
                })
              }
            />
          </div>

          {options.trimEnabled ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="extract-trim-start">Start (sec)</Label>
                <Input
                  id="extract-trim-start"
                  type="number"
                  min={0}
                  step={0.1}
                  value={options.trimStartSec}
                  onChange={(e) =>
                    onUpdate({ trimStartSec: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="extract-trim-end">End (sec)</Label>
                <Input
                  id="extract-trim-end"
                  type="number"
                  min={0.1}
                  step={0.1}
                  placeholder="End"
                  value={options.trimEndSec ?? ""}
                  onChange={(e) =>
                    onUpdate({ trimEndSec: e.target.value ? Number(e.target.value) : undefined })
                  }
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}
          {!trimCheck.valid ? (
            <p className="text-xs font-medium text-destructive">{trimCheck.reason}</p>
          ) : null}
        </div>

        {/* Composable Shared Audio Editing Fragment */}
        <AudioEditSections
          fxPreset={options.fxPreset}
          edit={options.edit}
          selectedDurationSec={selectedDurationSec}
          onApplyFxPreset={onApplyFxPreset}
          onUpdateEdit={onUpdateEdit}
          onResetEdits={onResetEdits}
        />

        {!cutCheck.valid ? (
          <p className="text-xs font-medium text-destructive">{cutCheck.reason}</p>
        ) : null}

        <Button
          size="lg"
          className="w-full"
          disabled={
            fileCount === 0 ||
            hasActiveJobs ||
            !trimCheck.valid ||
            !cutCheck.valid ||
            (selectedProbe ? !selectedProbe.hasAudio : false)
          }
          onClick={onProcess}
        >
          {hasActiveJobs
            ? "Extracting Audio..."
            : `Extract Audio (${fileCount || 0} ${fileCount === 1 ? "Video" : "Videos"})`}
        </Button>
      </CardContent>
    </Card>
  );
}
