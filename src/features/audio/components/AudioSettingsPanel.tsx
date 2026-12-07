"use client";

import { Combine, Scissors, SlidersHorizontal } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  isLosslessAudioFormat,
  validateCutMiddleRange,
  validateTrimRange,
} from "@/features/audio/services/ffmpegArgs";
import type {
  AudioBatchOperationMode,
  AudioChannelMode,
  AudioJobOptions,
  AudioPreset,
  AudioSampleRate,
  AudioTargetFormat,
} from "@/features/audio/types";
import {
  DEFAULT_AUDIO_EDIT_CONFIG,
  type AudioEditPipelineConfig,
  type AudioFxPresetId,
} from "@/lib/audio/audioEffects";
import { AudioEditSections } from "./AudioEditSections";

export interface AudioSettingsPanelProps {
  options: AudioJobOptions;
  fileCount: number;
  hasActiveJobs: boolean;
  selectedDurationSec?: number;
  onUpdate: (patch: Partial<AudioJobOptions>) => void;
  onApplyPreset: (preset: AudioPreset) => void;
  onApplyFxPreset: (fxPreset: AudioFxPresetId) => void;
  onUpdateEdit: (patch: Partial<AudioEditPipelineConfig>) => void;
  onResetEdits: () => void;
  onProcess: () => void;
}

export function AudioSettingsPanel({
  options,
  fileCount,
  hasActiveJobs,
  selectedDurationSec,
  onUpdate,
  onApplyPreset,
  onApplyFxPreset,
  onUpdateEdit,
  onResetEdits,
  onProcess,
}: AudioSettingsPanelProps) {
  const edit = options.edit ?? DEFAULT_AUDIO_EDIT_CONFIG;
  const lossless = isLosslessAudioFormat(options.targetFormat);
  const batchMode = options.batchMode ?? "individual";

  const trimCheck = options.trimEnabled
    ? validateTrimRange(options.trimStartSec, options.trimEndSec, selectedDurationSec)
    : { valid: true };

  const cutCheck = edit.cutMiddleEnabled
    ? validateCutMiddleRange(
        edit.cutMiddleStartSec,
        edit.cutMiddleEndSec,
        options.trimEnabled,
        options.trimStartSec,
        options.trimEndSec,
        selectedDurationSec
      )
    : { valid: true };

  const ctaLabel =
    hasActiveJobs
      ? "Processing Audio..."
      : fileCount >= 2 && batchMode === "concat"
      ? `Join ${fileCount} Tracks into 1`
      : fileCount >= 2 && batchMode === "mix"
      ? `Mix ${fileCount} Tracks Together`
      : `Convert & Edit ${fileCount > 0 ? fileCount : ""} ${fileCount === 1 ? "Track" : "Tracks"}`;

  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Audio Studio Settings</span>
        </CardTitle>
        <CardDescription>
          Local Web Audio live FX preview + FFmpeg.wasm DSP
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <Alert variant="info" className="text-xs leading-relaxed">
          <span>
            First run loads ~32 MB local FFmpeg core from your app origin (zero external media
            uploads).
          </span>
        </Alert>

        {/* Target Format */}
        <div className="space-y-1.5">
          <Label htmlFor="audio-format">Output Format</Label>
          <Select
            id="audio-format"
            value={options.targetFormat}
            onChange={(e) => onUpdate({ targetFormat: e.target.value as AudioTargetFormat })}
          >
            <option value="opus">Opus (.opus • High efficiency)</option>
            <option value="mp3">MP3 (.mp3 • Universal LAME)</option>
            <option value="wav">WAV (.wav • Uncompressed PCM)</option>
            <option value="flac">FLAC (.flac • Lossless compressed)</option>
            <option value="aac">AAC (.m4a • Apple/Web friendly)</option>
            <option value="ogg">OGG Vorbis (.ogg)</option>
          </Select>
        </div>

        {/* Presets & Bitrate */}
        {!lossless ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Compression Preset</Label>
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
                <Label htmlFor="audio-bitrate">Bitrate</Label>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {options.bitrateKbps} kbps
                </span>
              </div>
              <Slider
                id="audio-bitrate"
                min={64}
                max={320}
                step={16}
                value={options.bitrateKbps}
                onValueChange={(val) => onUpdate({ bitrateKbps: val })}
              />
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {options.targetFormat.toUpperCase()} is lossless — bitrate compression is bypassed.
          </p>
        )}

        {/* Sample Rate & Channels */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-border pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="audio-sample-rate">Sample Rate</Label>
            <Select
              id="audio-sample-rate"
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
            <Label htmlFor="audio-channels">Channels</Label>
            <Select
              id="audio-channels"
              value={options.channels}
              onChange={(e) => onUpdate({ channels: e.target.value as AudioChannelMode })}
            >
              <option value="original">Original</option>
              <option value="stereo">Stereo (2ch)</option>
              <option value="mono">Mono (1ch)</option>
            </Select>
          </div>
        </div>

        {/* Multi-Track Join / Mix when 2+ tracks queued */}
        {fileCount >= 2 ? (
          <div className="space-y-1.5 border-t border-border pt-4">
            <Label htmlFor="audio-batch-mode" className="flex items-center gap-1.5">
              <Combine className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Multi-Track Action ({fileCount} files)</span>
            </Label>
            <Select
              id="audio-batch-mode"
              value={batchMode}
              onChange={(e) =>
                onUpdate({ batchMode: e.target.value as AudioBatchOperationMode })
              }
            >
              <option value="individual">Process Separately (Batch / ZIP)</option>
              <option value="concat">Join Sequentially (Merge Into 1 File)</option>
              <option value="mix">Mix / Layer Simultaneously (Amix)</option>
            </Select>
          </div>
        ) : null}

        {/* Trimming */}
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="audio-trim-toggle" className="flex items-center gap-1.5">
              <Scissors className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Trim Audio Range</span>
            </Label>
            <Switch
              id="audio-trim-toggle"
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
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="trim-start">Start (sec)</Label>
                  <Input
                    id="trim-start"
                    type="number"
                    min={0}
                    step={0.1}
                    value={options.trimStartSec}
                    onChange={(e) =>
                      onUpdate({ trimStartSec: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="font-mono tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="trim-end">End (sec)</Label>
                  <Input
                    id="trim-end"
                    type="number"
                    min={0.1}
                    step={0.1}
                    placeholder="End"
                    value={options.trimEndSec ?? ""}
                    onChange={(e) =>
                      onUpdate({
                        trimEndSec: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>

              {!trimCheck.valid ? (
                <p className="text-xs font-medium text-destructive">{trimCheck.reason}</p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Modular Editing & DSP Sections */}
        <AudioEditSections
          fxPreset={options.fxPreset ?? "custom"}
          edit={edit}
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
            fileCount === 0 || hasActiveJobs || !trimCheck.valid || !cutCheck.valid
          }
          onClick={onProcess}
        >
          {ctaLabel}
        </Button>
      </CardContent>
    </Card>
  );
}
