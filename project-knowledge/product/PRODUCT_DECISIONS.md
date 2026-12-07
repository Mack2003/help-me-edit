# Product Decisions

| ID | Decision | Rationale | Implications |
|---|---|---|---|
| **PD-01** | **Local-First, Zero-Upload Processing** | Core differentiator is privacy and zero server compute cost; user files must remain on-device. | Limits maximum practical workload to client browser RAM/CPU/GPU; requires honest capability warnings for heavy video AI tasks. |
| **PD-02** | **No Mandatory Accounts or Paywalls for Core Tools** | Matches utility-first workflow expectations; removes friction before trying a tool. | Heavy models/WASM must be cached responsibly and lazy-loaded so unauthenticated visitors do not pay bandwidth costs unnecessarily. |
| **PD-03** | **Pre-Flight Video Eligibility Gate** | Running AI segmentation on a 10-minute 4K video in a browser tab will fail or freeze the device. | Video background removal MUST analyze duration, resolution, codec, and GPU support before starting inference. |
| **PD-04** | **Unified Batch & Single-File Workspace Pattern** | Users often start with 1 file and then drop 10 more. Separate UIs for "single" vs "batch" create friction. | Every tool workspace uses a scalable queue model that feels minimal for 1 file and structured for N files. |
| **PD-05** | **Strip Sensitive EXIF/GPS Metadata by Default (Images)** | Re-encoding via Canvas/jSquash naturally drops EXIF/GPS metadata, protecting user privacy when sharing converted images. | Provide clear documentation; if an "Preserve Metadata" option is ever requested later, make it explicit opt-in. |
| **PD-06** | **Honest Capability Gating Over Silent Failure** | Browser support differs (e.g., Firefox WebCodecs AAC encode, Safari WebGPU/codecs, `SharedArrayBuffer` without COOP/COEP). | UI disables or labels unsupported combinations dynamically using probed device capabilities. |

---

**Related:** [Product Vision](PRODUCT_VISION.md) | [Architectural Decisions](../decisions/ARCHITECTURAL_DECISIONS.md) | [Security Standards](../engineering/SECURITY_STANDARDS.md)
