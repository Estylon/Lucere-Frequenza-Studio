# Changelog

All notable changes to Lucere Frequenza Studio. Dates are YYYY-MM-DD.

## Unreleased

### Added
- **Free VRAM / Reload model**: a button next to the engine's state stops the engine the studio started, so that
  the graphics memory goes back to other programs, and starts it again when you want to generate. The page, the
  library, the projects and the LoRA choices stay as they are. `POST /studio/engine?unload` and `?reload`.
- **Convert audio**: a new window, next to Load LoRA, turns an audio file from your computer into MP3, FLAC, WAV,
  M4A (AAC), OGG Vorbis or Opus, at the quality you choose. FFmpeg does it on your computer; tags are kept, and
  the cover picture too in MP3 and FLAC. It works without the engine. `GET` and `POST /studio/convert`.
- **LoRA for the DiT (experimental)**: the Load LoRA window has a second list for the DiT LoRAs made by the DiT
  training of Lucere AFV1 Trainer (metadata `target: dit`). Apply builds a copy of the `dit` folder with the LoRA
  merged in (about 6 GB) and restarts the engine on it (`serve --dit`); going back to the original DiT deletes the
  copy. It can be used together with a LoRA on the language model, which is still applied at once.
- `POST /studio/adapters?dit` chooses the DiT LoRA for the next start; `GET /studio/adapters` also returns `dit`
  and the `kind` of every LoRA.

### Fixed
- **"Apply now" on a freshly installed or updated engine.** The first time its LoRA code runs, the engine builds a
  small helper with the C compiler it ships, and looked for that compiler inside the studio's layered Python
  environment, where it is not. The language model then failed to load ("Failed to find C compiler") and the
  studio fell back to a merged copy of the model for good. The plugin now points the engine at its own compiler.
  If the studio already gave up on your computer, delete `app/data/lora-runtime/refused.json` and start it again.

## 1.1.0 (2026-12-13)

### Added
- **Apply now**: a LoRA on the language model is in use from the next song, with no engine restart and no 4 GB
  merged copy of the model. The same goes for a change of strength, another LoRA, or a return to the base model.
  The studio starts the engine with a small Python environment layered on the engine's own, which adds one vLLM
  plugin (`app/lora-runtime/frequenza_lora.py`); no file of the engine is changed.
- **Folder of your LoRAs** in the Load LoRA window: the LoRAs in a folder of yours (for example the runs folder of
  Lucere AFV1 Trainer) and up to three levels below it are listed and used where they are, without importing them.
- `POST /studio/adapters?folder` sets that folder; `GET /studio/adapters` also returns `folder`, `live`, `maxRank`
  and `problem`; the answer to a choice says `"live": true` when it was applied at once.

### Changed
- A change of LoRA is refused while a song is being made or is waiting in the queue (HTTP 409), so that one song
  is never made with two models.
- The merged copy of the model is now the fallback, used for a LoRA above rank 64, for an engine that does not run
  the BF16 model, and when the language model does not load with the plugin. In that last case the studio starts
  the engine again without it and remembers this for that engine version
  (`app/data/lora-runtime/refused.json`).
- With run-time loading on, the base model rounds its numbers slightly differently: a seed noted with 1.0.0 may
  give a different song.
- The texts about restarting the engine say one to three minutes: a start on a merged copy took about two and a
  half minutes on the test machine, against about one on the base model.

## 1.0.0 (2026-12-13)

- First release: a local studio for ACE Music V1 Flash with projects, presets, bookmarks, A/B comparison, tagged
  exports and Load LoRA (the LoRA merged into a copy of the language model), in English and Italian.
- README: the summary of the model licence corrected.
