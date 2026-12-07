"use client";

import * as React from "react";
import {
  AudioWaveform,
  ChevronDown,
  ChevronRight,
  Gauge,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Volume2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  AUDIO_EDIT_PRESETS,
  DEFAULT_AUDIO_EDIT_CONFIG,
  hasActiveAudioEdits,
  type AudioCompressorPreset,
  type AudioDenoiseMode,
  type AudioEchoPreset,
  type AudioEditPipelineConfig,
  type AudioFadeCurve,
  type AudioFxPresetId,
  type AudioLoudnessPreset,
  type AudioTrimSilenceMode,
} from "@/lib/audio/audioEffects";

export interface AudioEditSectionsProps {
  fxPreset: AudioFxPresetId;
  edit: AudioEditPipelineConfig;
  selectedDurationSec?: number;
  onApplyFxPreset: (presetId: AudioFxPresetId) => void;
  onUpdateEdit: (patch: Partial<AudioEditPipelineConfig>) => void;
  onResetEdits: () => void;
}

function EditAccordion({
  title,
  icon: Icon,
  badge,
  defaultOpen = false,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-elevated/35">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-surface-elevated cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <Icon className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate text-xs font-semibold text-foreground">{title}</span>
        </div>
        {badge ? (
          <Badge variant="neutral" className="shrink-0 font-mono text-[10px]">
            {badge}
          </Badge>
        ) : null}
      </button>
      {open ? <div className="space-y-3 border-t border-border px-3 py-3">{children}</div> : null}
    </div>
  );
}

/**
 * Modular, domain-independent audio editing controls shared across Audio Studio
 * and the composable Video Audio Extractor.
 */
export function AudioEditSections({
  fxPreset,
  edit,
  selectedDurationSec,
  onApplyFxPreset,
  onUpdateEdit,
  onResetEdits,
}: AudioEditSectionsProps) {
  const active = hasActiveAudioEdits(edit);

  return (
    <div className="space-y-2.5 border-t border-border pt-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>Audio Editing &amp; Mastering</span>
        </span>
        {active ? (
          <button
            type="button"
            onClick={onResetEdits}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset FX
          </button>
        ) : null}
      </div>

      {/* Quick Studio FX Presets */}
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Audio studio presets">
        {AUDIO_EDIT_PRESETS.map((preset) => {
          const isSelected = fxPreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              title={preset.description}
              onClick={() => onApplyFxPreset(isSelected ? "custom" : preset.id)}
              aria-pressed={isSelected}
              className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition-colors cursor-pointer ${
                isSelected
                  ? "border-primary bg-primary/15 text-foreground"
                  : "border-border bg-surface text-muted-foreground hover:text-foreground"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* 1. Volume, Fades & Broadcast Loudness */}
      <EditAccordion
        title="Volume, Fades & Loudness"
        icon={Volume2}
        badge={
          edit.normalizeMode !== "none"
            ? edit.normalizeMode.toUpperCase()
            : edit.gainDb !== 0
            ? `${edit.gainDb > 0 ? "+" : ""}${edit.gainDb} dB`
            : undefined
        }
      >
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="audio-gain-db">Volume Gain</Label>
            <span className="font-mono text-primary">
              {edit.gainDb > 0 ? `+${edit.gainDb}` : edit.gainDb} dB
            </span>
          </div>
          <Slider
            id="audio-gain-db"
            min={-24}
            max={24}
            step={0.5}
            value={edit.gainDb}
            onValueChange={(v) => onUpdateEdit({ gainDb: v })}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="fade-in-sec">Fade In (s)</Label>
            <Input
              id="fade-in-sec"
              type="number"
              min={0}
              max={15}
              step={0.25}
              value={edit.fadeInSec}
              onChange={(e) =>
                onUpdateEdit({ fadeInSec: Math.max(0, Math.min(15, Number(e.target.value) || 0)) })
              }
              className="h-8 font-mono text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="fade-out-sec">Fade Out (s)</Label>
            <Input
              id="fade-out-sec"
              type="number"
              min={0}
              max={15}
              step={0.25}
              value={edit.fadeOutSec}
              onChange={(e) =>
                onUpdateEdit({ fadeOutSec: Math.max(0, Math.min(15, Number(e.target.value) || 0)) })
              }
              className="h-8 font-mono text-xs"
            />
          </div>
        </div>

        {edit.fadeInSec > 0 || edit.fadeOutSec > 0 ? (
          <div className="space-y-1">
            <Label htmlFor="fade-curve-select">Fade Curve</Label>
            <Select
              id="fade-curve-select"
              value={edit.fadeCurve}
              onChange={(e) => onUpdateEdit({ fadeCurve: e.target.value as AudioFadeCurve })}
            >
              <option value="qsin">Smooth Quarter-Sine</option>
              <option value="tri">Linear Ramp</option>
              <option value="exp">Exponential Sweep</option>
              <option value="log">Logarithmic Soft</option>
            </Select>
          </div>
        ) : null}

        <div className="space-y-1">
          <Label htmlFor="loudness-select">Loudness Normalize (EBU R128)</Label>
          <Select
            id="loudness-select"
            value={edit.normalizeMode}
            onChange={(e) => onUpdateEdit({ normalizeMode: e.target.value as AudioLoudnessPreset })}
          >
            <option value="none">Off (Preserve Original Level)</option>
            <option value="streaming-14">Music Streaming (-14 LUFS)</option>
            <option value="podcast-16">Podcast &amp; Voice (-16 LUFS)</option>
            <option value="broadcast-23">Broadcast EBU (-23 LUFS)</option>
            <option value="dynaudnorm">Dynamic Auto-Leveler</option>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="compressor-select">Dynamic Compressor</Label>
          <Select
            id="compressor-select"
            value={edit.compressorMode}
            onChange={(e) => onUpdateEdit({ compressorMode: e.target.value as AudioCompressorPreset })}
          >
            <option value="none">Off</option>
            <option value="vocal">Vocal Clarity (3.5:1)</option>
            <option value="broadcast">Broadcast Glue (5:1)</option>
            <option value="punch">Music Punch (2.8:1)</option>
          </Select>
        </div>

        <div className="flex items-center justify-between pt-1">
          <Label htmlFor="audio-limiter-toggle">True-Peak Anti-Clip Limiter</Label>
          <Switch
            id="audio-limiter-toggle"
            checked={edit.limiterEnabled}
            onCheckedChange={(v) => onUpdateEdit({ limiterEnabled: v })}
          />
        </div>
      </EditAccordion>

      {/* 2. Cut Out Middle, Speed, Pitch & Reverse */}
      <EditAccordion
        title="Cut Out, Speed, Pitch & Reverse"
        icon={Gauge}
        badge={
          edit.speed !== 1 || edit.pitchSemitones !== 0 || edit.reverse || edit.cutMiddleEnabled
            ? "Active"
            : undefined
        }
      >
        <div className="space-y-2 rounded-lg border border-border bg-surface p-2.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="cut-middle-toggle" className="flex items-center gap-1.5">
              <Scissors className="h-3 w-3 text-destructive" aria-hidden="true" />
              <span>Cut Out Middle Section</span>
            </Label>
            <Switch
              id="cut-middle-toggle"
              checked={edit.cutMiddleEnabled}
              onCheckedChange={(v) =>
                onUpdateEdit({
                  cutMiddleEnabled: v,
                  cutMiddleEndSec:
                    v && selectedDurationSec
                      ? Math.min(selectedDurationSec, Math.max(edit.cutMiddleStartSec + 0.5, edit.cutMiddleEndSec))
                      : edit.cutMiddleEndSec,
                })
              }
            />
          </div>
          {edit.cutMiddleEnabled ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="cut-start-sec">Cut Start (s)</Label>
                <Input
                  id="cut-start-sec"
                  type="number"
                  min={0}
                  step={0.1}
                  value={edit.cutMiddleStartSec}
                  onChange={(e) =>
                    onUpdateEdit({ cutMiddleStartSec: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="h-7 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cut-end-sec">Cut End (s)</Label>
                <Input
                  id="cut-end-sec"
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={edit.cutMiddleEndSec}
                  onChange={(e) =>
                    onUpdateEdit({ cutMiddleEndSec: Math.max(0.1, Number(e.target.value) || 0.1) })
                  }
                  className="h-7 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="audio-speed-slider">Playback Speed</Label>
            <span className="font-mono text-primary">{edit.speed.toFixed(2)}×</span>
          </div>
          <Slider
            id="audio-speed-slider"
            min={0.5}
            max={2.0}
            step={0.05}
            value={edit.speed}
            onValueChange={(v) => onUpdateEdit({ speed: v })}
          />
        </div>

        <div className="flex items-center justify-between">
          <Label htmlFor="preserve-pitch-toggle">Preserve Natural Pitch</Label>
          <Switch
            id="preserve-pitch-toggle"
            checked={edit.preservePitch}
            onCheckedChange={(v) => onUpdateEdit({ preservePitch: v })}
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="audio-pitch-slider">Pitch Shift (Semitones)</Label>
            <span className="font-mono text-primary">
              {edit.pitchSemitones > 0 ? `+${edit.pitchSemitones}` : edit.pitchSemitones} st
            </span>
          </div>
          <Slider
            id="audio-pitch-slider"
            min={-12}
            max={12}
            step={1}
            value={edit.pitchSemitones}
            onValueChange={(v) => onUpdateEdit({ pitchSemitones: Math.round(v) })}
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <Label htmlFor="reverse-audio-toggle">Reverse Audio</Label>
          <Switch
            id="reverse-audio-toggle"
            checked={edit.reverse}
            onCheckedChange={(v) => onUpdateEdit({ reverse: v })}
          />
        </div>
      </EditAccordion>

      {/* 3. EQ, Noise Reduction & Silence Trim */}
      <EditAccordion
        title="3-Band EQ, Denoise & Silence"
        icon={Sliders}
        badge={
          edit.denoiseMode !== "none" ||
          edit.trimSilenceMode !== "none" ||
          edit.bassDb !== 0 ||
          edit.midDb !== 0 ||
          edit.trebleDb !== 0
            ? "Active"
            : undefined
        }
      >
        {(
          [
            { id: "eq-bass", label: "Bass (110 Hz)", key: "bassDb" },
            { id: "eq-mid", label: "Mid (1 kHz)", key: "midDb" },
            { id: "eq-treble", label: "Treble (6 kHz)", key: "trebleDb" },
          ] as const
        ).map((band) => {
          const val = edit[band.key];
          return (
            <div key={band.id} className="space-y-1">
              <div className="flex justify-between text-xs">
                <Label htmlFor={band.id}>{band.label}</Label>
                <span className="font-mono text-primary">
                  {val > 0 ? `+${val}` : val} dB
                </span>
              </div>
              <Slider
                id={band.id}
                min={-12}
                max={12}
                step={0.5}
                value={val}
                onValueChange={(v) => onUpdateEdit({ [band.key]: v })}
              />
            </div>
          );
        })}

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="highpass-select">Rumble Cut</Label>
            <Select
              id="highpass-select"
              value={String(edit.highpassHz)}
              onChange={(e) =>
                onUpdateEdit({ highpassHz: Number(e.target.value) as 0 | 80 | 120 })
              }
            >
              <option value="0">Off</option>
              <option value="80">80 Hz (Voice)</option>
              <option value="120">120 Hz (Wind)</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="lowpass-select">Hiss Cut</Label>
            <Select
              id="lowpass-select"
              value={String(edit.lowpassHz)}
              onChange={(e) =>
                onUpdateEdit({ lowpassHz: Number(e.target.value) as 0 | 8000 | 12000 })
              }
            >
              <option value="0">Off</option>
              <option value="12000">12 kHz Smooth</option>
              <option value="8000">8 kHz Radio</option>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="denoise-select">Spectral Noise Reduction</Label>
          <Select
            id="denoise-select"
            value={edit.denoiseMode}
            onChange={(e) => onUpdateEdit({ denoiseMode: e.target.value as AudioDenoiseMode })}
          >
            <option value="none">Off</option>
            <option value="light">Light Room Clean (afftdn -25 dB)</option>
            <option value="moderate">Strong Hiss Clean (afftdn -20 dB)</option>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="silence-select">Auto-Trim Silence</Label>
          <Select
            id="silence-select"
            value={edit.trimSilenceMode}
            onChange={(e) =>
              onUpdateEdit({ trimSilenceMode: e.target.value as AudioTrimSilenceMode })
            }
          >
            <option value="none">Keep Original Timing</option>
            <option value="edges">Trim Start &amp; End Silence</option>
            <option value="all-pauses">Remove Dead-Air Pauses (&gt;0.5s)</option>
          </Select>
        </div>
      </EditAccordion>

      {/* 4. Stereo Width & Echo Space */}
      <EditAccordion
        title="Stereo Imaging & Space FX"
        icon={AudioWaveform}
        badge={
          edit.echoMode !== "none" || Math.abs(edit.stereoWidth - 1) > 0.05
            ? "Active"
            : undefined
        }
      >
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="stereo-width-slider">Stereo Width</Label>
            <span className="font-mono text-primary">
              {Math.round(edit.stereoWidth * 100)}%
            </span>
          </div>
          <Slider
            id="stereo-width-slider"
            min={0}
            max={2}
            step={0.1}
            value={edit.stereoWidth}
            onValueChange={(v) => onUpdateEdit({ stereoWidth: v })}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="echo-select">Echo / Reverb Ambience</Label>
          <Select
            id="echo-select"
            value={edit.echoMode}
            onChange={(e) => onUpdateEdit({ echoMode: e.target.value as AudioEchoPreset })}
          >
            <option value="none">Dry (No Echo)</option>
            <option value="room">Warm Room</option>
            <option value="hall">Atmospheric Hall</option>
            <option value="slapback">Vocal Slapback</option>
          </Select>
        </div>
      </EditAccordion>
    </div>
  );
}

export { DEFAULT_AUDIO_EDIT_CONFIG };
